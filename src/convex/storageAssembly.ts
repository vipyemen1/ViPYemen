"use node";

/**
 * 🧩 تجميع الرفع المجزّأ — يُستدعى بعد رفع كل أجزاء الملف الكبير.
 * يقرأ الأجزاء من تخزين Convex، يتحقق من الحجم وبصمة SHA-256 (خادمياً)،
 * يخزّن الملف النهائي، يسجّله في فهرس الملفات، ثم يحذف الأجزاء المؤقتة.
 * لا يثق بأي بيانات من العميل: البصمة تُعاد حسابها من المحتوى الفعلي.
 */
import { action } from "./_generated/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { createHash } from "node:crypto";
import { api, internal } from "./_generated/api";

const HASH_RE = /^[a-f0-9]{64}$/;
const MAX_SIZE = 50 * 1024 * 1024;
const MAX_CHUNKS = 32;

export const assemble = action({
  args: {
    sha256: v.string(),
    name: v.string(),
    mime: v.string(),
    size: v.number(),
    kind: v.string(),
    chunkIds: v.array(v.string()),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    storageId: string;
    name: string;
    mime: string;
    size: number;
    kind: string;
    deduped: boolean;
    sha256: string;
  }> => {
    const hash = args.sha256.trim().toLowerCase();
    if (!HASH_RE.test(hash)) throw new ConvexError("بصمة الملف غير صالحة");
    if (args.size <= 0 || args.size > MAX_SIZE) throw new ConvexError("حجم الملف غير صالح");
    if (args.chunkIds.length < 1 || args.chunkIds.length > MAX_CHUNKS)
      throw new ConvexError("عدد أجزاء الملف غير صالح");
    if (new Set(args.chunkIds).size !== args.chunkIds.length)
      throw new ConvexError("أجزاء مكررة — أعد المحاولة");

    const parts: Buffer[] = [];
    let total = 0;
    for (const id of args.chunkIds) {
      const blob = await ctx.storage.get(id as any);
      if (!blob) throw new ConvexError("جزء من الملف مفقود — أعد الرفع من جديد");
      const buffer = Buffer.from(await blob.arrayBuffer());
      total += buffer.length;
      if (total > MAX_SIZE) throw new ConvexError("حجم الملف يتجاوز 50MB");
      parts.push(buffer);
    }
    if (total !== args.size) throw new ConvexError("حجم الملف النهائي لا يطابق الأصل");

    const full = Buffer.concat(parts);
    const actual = createHash("sha256").update(full).digest("hex");
    if (actual !== hash) throw new ConvexError("بصمة الملف لا تطابق المحتوى — أعد الرفع");

    const finalBlob = new Blob([full], { type: args.mime || "application/octet-stream" });
    const storageId = await ctx.storage.store(finalBlob);

    let registered: {
      storageId: string;
      name: string;
      mime: string;
      size: number;
      kind: string;
      deduped: boolean;
    };
    try {
      registered = await ctx.runMutation(api.storage.registerUpload, {
        sha256: hash,
        storageId,
        name: args.name.slice(0, 180),
        mime: args.mime.slice(0, 100) || "application/octet-stream",
        size: total,
        kind: args.kind,
      });
    } catch (err) {
      try { await ctx.storage.delete(storageId as any); } catch { /* ignore */ }
      throw err;
    }

    // تنظيف الأجزاء بعد نجاح التجميع والتسجيل.
    for (const id of args.chunkIds) {
      try { await ctx.storage.delete(id as any); } catch { /* ignore */ }
    }
    try {
      await ctx.runMutation(internal.storage.removeChunkRecords, {
        storageIds: args.chunkIds,
      });
    } catch {
      /* سجل الأجزاء يُنظَّف تلقائياً بعد 30 دقيقة */
    }

    return {
      storageId: registered.storageId,
      name: registered.name,
      mime: registered.mime,
      size: registered.size,
      kind: registered.kind,
      deduped: registered.deduped,
      sha256: hash,
    };
  },
});
