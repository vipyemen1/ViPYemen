import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireAdmin } from "./auth";

/** حدود الملفات المعلنة — يفرضها الخادم لا الواجهة فقط. */
export const FILE_LIMITS = {
  image: 5 * 1024 * 1024,
  video: 50 * 1024 * 1024,
  pdf: 10 * 1024 * 1024,
  document: 10 * 1024 * 1024,
  other: 10 * 1024 * 1024,
  maxFiles: 6,
} as const;

const STORAGE_QUOTA = 1_000_000_000; // الخطة المجانية في Convex
const ORPHAN_AGE_MS = 30 * 60 * 1000; // الملف غير المرتبط يُحذف بعد 30 دقيقة
const GOVERNOR_MAX_ASSETS = 500; // سقف الفحص في الدورة الواحدة — حماية الحصة
const HASH_RE = /^[a-f0-9]{64}$/;

type AttachmentLike = {
  name: string;
  storageId: string;
  kind: string;
  sha256?: string;
  size?: number;
  mime?: string;
};

function limitFor(kind: string): number {
  if (kind === "image") return FILE_LIMITS.image;
  if (kind === "video") return FILE_LIMITS.video;
  if (kind === "pdf") return FILE_LIMITS.pdf;
  return FILE_LIMITS.document;
}

async function bumpSetting(ctx: MutationCtx, key: string, by = 1) {
  const row = await ctx.db
    .query("settings")
    .withIndex("by_key", (q) => q.eq("key", key))
    .first();
  const current = typeof row?.value === "number" ? row.value : 0;
  if (row) await ctx.db.patch(row._id, { value: current + by });
  else await ctx.db.insert("settings", { key, value: by });
}

/** عنوان رفع مباشر — يبقى كما هو، والتحقق النهائي يتم في registerUpload. */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

/**
 * 🔎 فحص مسبق بالبصمة قبل الرفع (تستخدمه الواجهة عبر عميل HTTP).
 * يعيد معرّف التخزين الموجود لإعادة استخدامه بدل رفع نسخة جديدة.
 */
export const findBySha256 = query({
  args: { sha256: v.string() },
  handler: async (ctx, { sha256 }) => {
    const hash = sha256.trim().toLowerCase();
    if (!HASH_RE.test(hash)) return null;
    const asset = await ctx.db
      .query("fileAssets")
      .withIndex("by_hash", (q) => q.eq("sha256", hash))
      .first();
    if (!asset) return null;
    const url = await ctx.storage.getUrl(asset.storageId);
    if (!url) return null;
    return {
      storageId: asset.storageId,
      name: asset.name,
      mime: asset.mime,
      size: asset.size,
      kind: asset.kind,
      url,
    };
  },
});

/**
 * 📥 تسجيل ملف مرفوع عبر رابط التخزين: يمنع التكرار بالبصمة، يفرض الحدود،
 * ويحذف النسخة الجديدة فوراً إن كانت موجودة مسبقاً. refs=0 حتى يُربط بإعلان.
 */
export const registerUpload = mutation({
  args: {
    sha256: v.string(),
    storageId: v.string(),
    name: v.string(),
    mime: v.string(),
    size: v.number(),
    kind: v.string(),
  },
  handler: async (ctx, args) => {
    const hash = args.sha256.trim().toLowerCase();
    if (!HASH_RE.test(hash)) throw new ConvexError("بصمة الملف غير صالحة (SHA-256)");
    if (!args.storageId.trim()) throw new ConvexError("ملف تالف — لا يوجد معرّف تخزين");
    if (args.size <= 0) throw new ConvexError("ملف فارغ أو تالف");
    if (args.size > 50 * 1024 * 1024) throw new ConvexError("الملف يتجاوز 50MB");
    if (args.size > limitFor(args.kind))
      throw new ConvexError(
        `حجم الملف يتجاوز حد ${args.kind === "image" ? "الصورة 5MB" : args.kind === "video" ? "الفيديو 50MB" : "المستند 10MB"}`
      );

    let existing = await ctx.db
      .query("fileAssets")
      .withIndex("by_hash", (q) => q.eq("sha256", hash))
      .first();
    // فهرس قديم لملف حُذف من التخزين يدوياً = صف تالف؛ لا تُعِد استخدامه.
    if (existing && !(await ctx.storage.getUrl(existing.storageId))) {
      await ctx.db.delete(existing._id);
      existing = null;
    }
    const now = Date.now();
    if (existing) {
      if (existing.storageId !== args.storageId) {
        try {
          await ctx.storage.delete(args.storageId as any);
        } catch {
          /* قد يكون حُذف مسبقاً */
        }
      }
      await ctx.db.patch(existing._id, { lastUsedAt: now });
      await bumpSetting(ctx, "storageDuplicatesPrevented");
      return {
        deduped: true as const,
        storageId: existing.storageId,
        name: existing.name,
        mime: existing.mime,
        size: existing.size,
        kind: existing.kind,
      };
    }

    await ctx.db.insert("fileAssets", {
      sha256: hash,
      storageId: args.storageId,
      name: args.name.slice(0, 180),
      mime: args.mime.slice(0, 100),
      size: args.size,
      kind: args.kind,
      refs: 0,
      createdAt: now,
      lastUsedAt: now,
    });
    return {
      deduped: false as const,
      storageId: args.storageId,
      name: args.name,
      mime: args.mime,
      size: args.size,
      kind: args.kind,
    };
  },
});

/**
 * ربط مرفق بإعلان: يزيد refs ويعيد معرّف التخزين الفريد.
 * تُستدعى من submit فقط، ويمكنها تنظيف نسخة مكررة رُفعت بالخطأ.
 */
export async function trackAttachment(
  ctx: MutationCtx,
  att: AttachmentLike
): Promise<AttachmentLike> {
  if (!att.sha256 || !HASH_RE.test(att.sha256)) return att;
  const hash = att.sha256.toLowerCase();
  const now = Date.now();
  let existing = await ctx.db
    .query("fileAssets")
    .withIndex("by_hash", (q) => q.eq("sha256", hash))
    .first();
  if (existing && !(await ctx.storage.getUrl(existing.storageId))) {
    await ctx.db.delete(existing._id);
    existing = null;
  }
  if (existing) {
    if (existing.storageId !== att.storageId) {
      try {
        await ctx.storage.delete(att.storageId as any);
      } catch {
        /* ignore */
      }
    }
    await ctx.db.patch(existing._id, {
      refs: existing.refs + 1,
      lastUsedAt: now,
    });
    return { ...att, storageId: existing.storageId };
  }
  await ctx.db.insert("fileAssets", {
    sha256: hash,
    storageId: att.storageId,
    name: att.name.slice(0, 180),
    mime: (att.mime ?? "application/octet-stream").slice(0, 100),
    size: att.size ?? 0,
    kind: att.kind,
    refs: 1,
    createdAt: now,
    lastUsedAt: now,
  });
  return att;
}

/** تحرير مرفقات إعلان محذوف — يحذف الملف فعلياً عند آخر ارتباط. */
export async function releaseAttachments(
  ctx: MutationCtx,
  attachments: AttachmentLike[] | undefined
) {
  for (const att of attachments ?? []) {
    const asset = await ctx.db
      .query("fileAssets")
      .withIndex("by_storage", (q) => q.eq("storageId", att.storageId))
      .first();
    if (asset) {
      const refs = Math.max(0, asset.refs - 1);
      await ctx.db.patch(asset._id, { refs, lastUsedAt: Date.now() });
      if (refs === 0) {
        try {
          await ctx.storage.delete(asset.storageId as any);
        } catch {
          /* ignore */
        }
        await ctx.db.delete(asset._id);
      }
    } else {
      try {
        await ctx.storage.delete(att.storageId as any);
      } catch {
        /* ignore */
      }
    }
  }
}

/** تسجيل جزء مؤقت من رفع مجزّأ — يضمن تنظيف الأجزاء المهجورة. */
export const registerChunk = mutation({
  args: { storageId: v.string(), sessionKey: v.string(), size: v.number() },
  handler: async (ctx, { storageId, sessionKey, size }) => {
    if (!storageId.trim()) throw new ConvexError("جزء الملف غير صالح");
    if (size <= 0 || size > 8 * 1024 * 1024) throw new ConvexError("حجم الجزء غير صالح");
    await ctx.db.insert("uploadChunks", {
      storageId,
      sessionKey: sessionKey.slice(0, 180),
      size,
      createdAt: Date.now(),
    });
    return { ok: true as const };
  },
});

/** حذف سجلات الأجزاء بعد تجميعها بنجاح. */
export const removeChunkRecords = internalMutation({
  args: { storageIds: v.array(v.string()) },
  handler: async (ctx, { storageIds }) => {
    const wanted = new Set(storageIds);
    const rows = await ctx.db.query("uploadChunks").take(500);
    for (const row of rows) {
      if (wanted.has(row.storageId)) await ctx.db.delete(row._id);
    }
    return { removed: rows.filter((r) => wanted.has(r.storageId)).length };
  },
});

/** تنظيف دوري: ملفات رُفعت ولم تُربط بإعلان خلال 30 دقيقة. */
export const cleanupOrphans = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - ORPHAN_AGE_MS;
    const rows = await ctx.db
      .query("fileAssets")
      .withIndex("by_used")
      .order("asc")
      .take(500);
    let removed = 0;
    let bytes = 0;
    for (const row of rows) {
      if (row.refs > 0 || row.lastUsedAt > cutoff) continue;
      try {
        await ctx.storage.delete(row.storageId as any);
        bytes += row.size;
        removed += 1;
      } catch {
        /* continue */
      }
      await ctx.db.delete(row._id);
    }
    // أجزاء الرفع المجزّأ المهجورة (لم تُجمَّع خلال 30 دقيقة)
    const chunks = await ctx.db
      .query("uploadChunks")
      .withIndex("by_created")
      .order("asc")
      .take(500);
    for (const chunk of chunks) {
      if (chunk.createdAt > cutoff) continue;
      try {
        await ctx.storage.delete(chunk.storageId as any);
        bytes += chunk.size;
        removed += 1;
      } catch {
        /* ignore */
      }
      await ctx.db.delete(chunk._id);
    }
    if (removed > 0) {
      await bumpSetting(ctx, "storageOrphansCleaned", removed);
      await bumpSetting(ctx, "storageOrphanBytesCleaned", bytes);
    }
    return { removed, bytes };
  },
});

/** تنظيف يدوي فوري من لوحة التخزين. */
export const cleanupOrphansNow = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const cutoff = Date.now() - ORPHAN_AGE_MS;
    const rows = await ctx.db
      .query("fileAssets")
      .withIndex("by_used")
      .order("asc")
      .take(1000);
    let removed = 0;
    let bytes = 0;
    for (const row of rows) {
      if (row.refs > 0 || row.lastUsedAt > cutoff) continue;
      try {
        await ctx.storage.delete(row.storageId as any);
        bytes += row.size;
        removed += 1;
      } catch {
        /* ignore */
      }
      await ctx.db.delete(row._id);
    }
    const chunks = await ctx.db
      .query("uploadChunks")
      .withIndex("by_created")
      .order("asc")
      .take(1000);
    for (const chunk of chunks) {
      if (chunk.createdAt > cutoff) continue;
      try {
        await ctx.storage.delete(chunk.storageId as any);
        bytes += chunk.size;
        removed += 1;
      } catch {
        /* ignore */
      }
      await ctx.db.delete(chunk._id);
    }
    if (removed > 0) {
      await bumpSetting(ctx, "storageOrphansCleaned", removed);
      await bumpSetting(ctx, "storageOrphanBytesCleaned", bytes);
    }
    return { removed, bytes };
  },
});

/**
 * 🧹 حاكم التخزين: يزيل السجلات التالفة والمكررة غير المرتبطة فقط.
 *
 * لا يلمس أي ملف مرتبط بإعلان (refs > 0) حتى لا يكسر مرفقاً حياً؛ الملفات
 * المكررة التي لها ارتباطات تبقى كما هي لأنها قد تكون مرجعاً قديماً. يعمل
 * مرة واحدة يومياً وبسقف 500 سجل، فلا يستهلك من حصة Convex المجانية شيئاً
 * يُذكر. النتيجة تُسجَّل في عدّادات لوحة التخزين.
 */
export const dedupeAndRepair = internalMutation({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const cap = Math.min(Math.max(Math.floor(limit ?? GOVERNOR_MAX_ASSETS), 1), 800);
    const rows = await ctx.db.query("fileAssets").take(cap);
    const keep = new Map<string, (typeof rows)[number]>();
    let duplicates = 0;
    let broken = 0;
    let bytes = 0;

    for (const row of rows) {
      let url: string | null = null;
      try {
        url = await ctx.storage.getUrl(row.storageId as any);
      } catch {
        url = null;
      }
      if (!url || row.size <= 0) {
        // الملف تالف/غير قابل للقراءة: نحاول تحرير كائن التخزين ثم الصف.
        try {
          await ctx.storage.delete(row.storageId as any);
        } catch {
          /* كائن مفقود أصلاً */
        }
        await ctx.db.delete(row._id);
        broken += 1;
        bytes += Math.max(0, row.size);
        continue;
      }

      const existing = keep.get(row.sha256);
      if (!existing) {
        keep.set(row.sha256, row);
        continue;
      }
      // الملف المرتبط ليس نسخة مكررة قابلة للحذف — قد تعتمد عليه واجهة قديمة.
      if (existing.refs > 0 || row.refs > 0) continue;
      const winner = existing.lastUsedAt >= row.lastUsedAt ? existing : row;
      const loser = winner._id === existing._id ? row : existing;
      if (winner.storageId !== loser.storageId) {
        try {
          await ctx.storage.delete(loser.storageId as any);
          bytes += Math.max(0, loser.size);
        } catch {
          /* الملف قد يكون محذوفاً مسبقاً */
        }
      }
      await ctx.db.delete(loser._id);
      keep.set(row.sha256, winner);
      duplicates += 1;
    }

    if (duplicates > 0) await bumpSetting(ctx, "storageDuplicatesRemoved", duplicates);
    if (broken > 0) await bumpSetting(ctx, "storageBrokenRemoved", broken);
    if (duplicates > 0 || broken > 0) {
      await bumpSetting(ctx, "storageGovernorBytesFreed", bytes);
      const at = await ctx.db
        .query("settings")
        .withIndex("by_key", (q) => q.eq("key", "storageGovernorAt"))
        .first();
      if (at) await ctx.db.patch(at._id, { value: Date.now() });
      else await ctx.db.insert("settings", { key: "storageGovernorAt", value: Date.now() });
    }
    return { scanned: rows.length, duplicates, broken, bytes };
  },
});

/** تسجيل ملف مرفوض في الواجهة (للإحصاء فقط — لا يخزن المحتوى). */
export const recordRejected = mutation({
  args: { reason: v.string() },
  handler: async (ctx, { reason }) => {
    await bumpSetting(ctx, "storageRejectedFiles");
    if (!reason.trim()) throw new ConvexError("سبب الرفض مطلوب");
    return { ok: true as const };
  },
});

/** 📊 لوحة مراقبة التخزين للإدارة. */
export const stats = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const assets = await ctx.db.query("fileAssets").take(5000);
    const chunks = await ctx.db.query("uploadChunks").take(2000);
    const settings = await ctx.db.query("settings").take(500);
    const value = (key: string) => {
      const row = settings.find((s) => s.key === key);
      return typeof row?.value === "number" ? row.value : 0;
    };
    const totalBytes =
      assets.reduce((sum, a) => sum + a.size, 0) +
      chunks.reduce((sum, c) => sum + c.size, 0);
    const orphanBytes =
      assets.filter((a) => a.refs === 0).reduce((sum, a) => sum + a.size, 0) +
      chunks.reduce((sum, c) => sum + c.size, 0);
    return {
      totalFiles: assets.length,
      uniqueFiles: assets.length,
      linkedFiles: assets.filter((a) => a.refs > 0).length,
      orphanFiles: assets.filter((a) => a.refs === 0).length + chunks.length,
      pendingChunks: chunks.length,
      totalBytes,
      orphanBytes,
      duplicatesPrevented: value("storageDuplicatesPrevented"),
      rejectedFiles: value("storageRejectedFiles"),
      orphansCleaned: value("storageOrphansCleaned"),
      orphanBytesCleaned: value("storageOrphanBytesCleaned"),
      duplicatesRemoved: value("storageDuplicatesRemoved"),
      brokenRemoved: value("storageBrokenRemoved"),
      governorBytesFreed: value("storageGovernorBytesFreed"),
      governorAt: value("storageGovernorAt") || null,
      quotaBytes: STORAGE_QUOTA,
      usedPercent: Math.min(100, Math.round((totalBytes / STORAGE_QUOTA) * 1000) / 10),
      warning: totalBytes >= STORAGE_QUOTA * 0.9 ? "danger" : totalBytes >= STORAGE_QUOTA * 0.8 ? "warning" : "ok",
    };
  },
});
