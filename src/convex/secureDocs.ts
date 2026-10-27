import { mutation, query, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin } from "./auth";

/**
 * 🔐 الخزنة — الوثائق ومفاتيح التوقيع والأسرار
 * Secure document vault — signing keys, credentials, and secrets.
 * Access is strictly admin-gated: every read/write requires a valid
 * admin session token. Nothing here is ever exposed publicly.
 */

export const listDocs = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const docs = await ctx.db.query("secureDocs").order("desc").collect();
    // Never return values in the list — only metadata. Values are fetched
    // one-by-one through getDocValue when the admin explicitly reveals one.
    return docs.map((d) => ({
      _id: d._id,
      name: d.name,
      description: d.description,
      category: d.category,
      isSecret: d.isSecret,
      valueLength: d.value.length,
      updatedAt: d.updatedAt,
      // 📦 صفوف الأرشيف (ملف مرفوع يدوياً) — تُميَّز في الواجهة عن المستند النصي
      kind: d.kind ?? "value",
      size: d.size,
      mime: d.mime,
    }));
  },
});

export const getDocValue = query({
  args: { token: v.string(), id: v.id("secureDocs") },
  handler: async (ctx, { token, id }) => {
    await requireAdmin(ctx, token);
    const doc = await ctx.db.get(id);
    if (!doc) throw new Error("المستند غير موجود / Document not found");
    return { name: doc.name, value: doc.value };
  },
});

export const upsertDoc = mutation({
  args: {
    token: v.string(),
    id: v.optional(v.id("secureDocs")),
    name: v.string(),
    description: v.optional(v.string()),
    category: v.string(),
    isSecret: v.boolean(),
    value: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const name = args.name.trim();
    if (!name) throw new Error("الاسم مطلوب / Name is required");
    const now = Date.now();
    if (args.id) {
      await ctx.db.patch(args.id, {
        name,
        description: args.description?.trim() || undefined,
        category: args.category,
        isSecret: args.isSecret,
        value: args.value,
        updatedAt: now,
      });
      return { ok: true, id: args.id };
    }
    // Upsert by name: updating an existing entry keeps one record per name.
    const existing = await ctx.db
      .query("secureDocs")
      .withIndex("by_name", (q) => q.eq("name", name))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        description: args.description?.trim() || undefined,
        category: args.category,
        isSecret: args.isSecret,
        value: args.value,
        updatedAt: now,
      });
      return { ok: true, id: existing._id };
    }
    const id = await ctx.db.insert("secureDocs", {
      name,
      description: args.description?.trim() || undefined,
      category: args.category,
      isSecret: args.isSecret,
      value: args.value,
      updatedAt: now,
    });
    return { ok: true, id };
  },
});

export const deleteDoc = mutation({
  args: { token: v.string(), id: v.id("secureDocs") },
  handler: async (ctx, { token, id }) => {
    await requireAdmin(ctx, token);
    const doc = await ctx.db.get(id);
    await ctx.db.delete(id);
    // صف أرشيف ملف: نُحرّر محتواه أيضاً كي لا تبقى بقايا تشغل حصة الـ 1GB.
    if (doc?.storageId) {
      try {
        await ctx.storage.delete(doc.storageId as any);
      } catch {
        // الملف محذوف أصلاً — السجل رُحِّل فلا نُفشل الحذف.
      }
    }
    return { ok: true };
  },
});

// ── 📦 الأرشيف العام — رفع يدوي من لوحة التحكم ───────────────────────────────

/** حدّ رفع واحد للملف — أثقل من ذلك يحتاج واتساب المنصة مباشرة. */
const ARCHIVE_MAX_BYTES = 50 * 1024 * 1024;

/**
 * رفع ملف إلى الأرشيف العام من لوحة التحكم (يدوي بالكامل — لا رفع آلي).
 * 🚫 منع التكرار: نفس الاسم ونفس الحجم داخل الخزنة = نفس الملف مرفقاً سابقاً،
 * فتُستبعد النسخة الجديدة وتُحرَّر مساحتها فوراً بدل أن تهدر خطة التخزين.
 */
export const uploadFile = mutation({
  args: {
    token: v.string(),
    name: v.string(),
    description: v.optional(v.string()),
    category: v.string(),
    storageId: v.string(),
    size: v.number(),
    mime: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const name = args.name.trim();
    if (!name) throw new Error("اسم الملف مطلوب / File name is required");
    if (!args.storageId.trim()) throw new Error("ملف تالف (معرّف تخزين فارغ) — أعد رفعه");
    if (!(args.size > 0) || args.size > ARCHIVE_MAX_BYTES)
      throw new Error("حجم الملف غير صالح — الحد الأقصى 50MB للملف الواحد");

    const existing = await ctx.db
      .query("secureDocs")
      .withIndex("by_name", (q) => q.eq("name", name))
      .first();
    if (existing && existing.size === args.size) {
      try {
        await ctx.storage.delete(args.storageId as any);
      } catch {
        // لا نُفشل الرد بسبب فشل تحرير المكرّر — المهم ألّا يُسجَّل تكراراً.
      }
      return { ok: true, id: existing._id, duplicate: true };
    }

    const id = await ctx.db.insert("secureDocs", {
      name,
      description: args.description?.trim() || undefined,
      category: args.category,
      isSecret: false,
      value: "",
      kind: "file",
      storageId: args.storageId,
      size: args.size,
      mime: args.mime,
      updatedAt: Date.now(),
    });
    return { ok: true, id, duplicate: false };
  },
});

/** رابط تنزيل مؤقّت لصف أرشيف (admin-only — لا رابط دائم يتسرب). */
export const getFileUrl = query({
  args: { token: v.string(), id: v.id("secureDocs") },
  handler: async (ctx, { token, id }) => {
    await requireAdmin(ctx, token);
    const doc = await ctx.db.get(id);
    if (!doc?.storageId) throw new Error("لا يوجد ملف مرتبط بهذا السجل");
    const url = await ctx.storage.getUrl(doc.storageId as any);
    if (!url) throw new Error("محتوى الملف لم يعد متاحاً في التخزين");
    return { name: doc.name, url };
  },
});

/**
 * CLI-only importer (internal function — never callable from the client).
 * Used by scripts/vault-import.sh via `convex run internal`, which requires
 * either a logged-in Convex session or a deploy key — both are deployment
 * admin operations, so this is safe.
 */
export const importDoc = internalMutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    category: v.string(),
    isSecret: v.boolean(),
    value: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("secureDocs")
      .withIndex("by_name", (q) => q.eq("name", args.name))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        description: args.description?.trim() || undefined,
        category: args.category,
        isSecret: args.isSecret,
        value: args.value,
        updatedAt: Date.now(),
      });
      return { id: existing._id, updated: true };
    }
    const id = await ctx.db.insert("secureDocs", {
      name: args.name,
      description: args.description?.trim() || undefined,
      category: args.category,
      isSecret: args.isSecret,
      value: args.value,
      updatedAt: Date.now(),
    });
    return { id, updated: false };
  },
});
