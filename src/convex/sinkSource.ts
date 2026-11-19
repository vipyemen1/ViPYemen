import { internalMutation, internalQuery, query } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin } from "./auth";
import type { TableNames } from "./_generated/dataModel";

/**
 * 🏭 مصدر التوزيع — قراءة السجلات التجميعية للمزامنة إلى Supabase
 * ---------------------------------------------------------------
 * «النسخة الآمنة» من توزيع الباك اند:
 *
 *   • Convex = مصدر الحقيقة الوحيد. لا شيء هنا يغيّر مسار كتابة واحداً
 *     في التطبيق — كل الكتابات تبقى كما هي تماماً.
 *   • Supabase = مستودع أرشيفي للسجلات التي تنمو بلا سقف
 *     (emailLog · archiveLog · channelPauseLog · loginAttempts · platformUsage)
 *     فتخرج من حصة التخزين 0.5GB في Convex إلى قاعدة بيانات مجانية أخرى.
 *
 * هذا الملف بيئة V8 (استعلامات/طفرات فقط) — ملف الـNode actions
 * (`supabaseSink.ts`) يستوردها عبر `internal.*` لأن ملفات "use node"
 * لا يجوز أن تصدّر استعلامات أو طفرات.
 */

/** الجدول المُزامَن — لا يُضاف جدول إلا هنا وفي المخطط (SQL) معاً. */
export const MIRROR_SOURCES = [
  "emailLog",
  "archiveLog",
  "channelPauseLog",
  "loginAttempts",
  "platformUsage",
] as const;

export type MirrorSource = (typeof MIRROR_SOURCES)[number];

/** سقف الصفوف للاستدعاء الواحد — يبقى استهلاك I/O تافهاً ضمن الخطة المجانية. */
export const PAGE_LIMIT = 200;

/** مفتاح الحالة في جدول الإعدادات (لا يتطلب تغيير المخطط). */
export const MIRROR_STATUS_KEY = "supabaseMirrorStatus";

/**
 * تمرير صفحة من جدول مُسجَّل منذ نقطة تقدّم معيّنة (الأقدم أولاً).
 * الترشيح على `_creationTime` (ليس فهرساً) لكن النتيجة محدودة بـ PAGE_LIMIT
 * والجداول موضوعة أصلاً بترتيب زمني — التكلفة تافهة عند هذه الحجم.
 */
export const pageSince = internalQuery({
  args: {
    source: v.string(),
    since: v.number(),
    limit: v.number(),
  },
  handler: async (ctx, { source, since, limit }) => {
    if (!(MIRROR_SOURCES as readonly string[]).includes(source)) {
      throw new Error(`مصدر مزامنة غير معروف: ${source}`);
    }
    const table = source as TableNames;
    const rows = await ctx.db
      .query(table)
      .filter((q) => q.gt(q.field("_creationTime"), since))
      .order("asc")
      .take(Math.min(Math.max(Math.floor(limit), 1), PAGE_LIMIT));

    return rows.map((row) => {
      const doc = row as Record<string, unknown> & {
        _id: string;
        _creationTime: number;
      };
      return { id: doc._id, createdAt: doc._creationTime, doc };
    });
  },
});

/** حفظ حالة المزامنة (يقرأها لوحة التحكم عبر mirrorStatus). */
export const saveStatus = internalMutation({
  args: { status: v.any() },
  handler: async (ctx, { status }) => {
    const existing = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", MIRROR_STATUS_KEY))
      .first();
    if (existing) await ctx.db.patch(existing._id, { value: status });
    else await ctx.db.insert("settings", { key: MIRROR_STATUS_KEY, value: status });
  },
});

/** حالة الطبقات القابلة لإعادة البناء (بصمة public_cache وآخر تنظيف). */
export const SYNC_STATE_KEY = "storageGovernorState";

export const readSyncState = internalQuery({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", SYNC_STATE_KEY))
      .first();
    return (row?.value ?? {}) as Record<string, unknown>;
  },
});

export const saveSyncState = internalMutation({
  args: { state: v.any() },
  handler: async (ctx, { state }) => {
    const existing = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", SYNC_STATE_KEY))
      .first();
    if (existing) await ctx.db.patch(existing._id, { value: state });
    else await ctx.db.insert("settings", { key: SYNC_STATE_KEY, value: state });
    return { ok: true as const };
  },
});

/** قراءة الحالة داخل أكشن الفحص (بلا جلسة — لا تُعيد سوى ملخّص العدّادات). */
export const readMirrorStatus = internalQuery({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", MIRROR_STATUS_KEY))
      .first();
    return (row?.value ?? null) as MirrorStatus | null;
  },
});

/** حالة المزامنة للإدارة: المصادر + آخر تشغيل + العدادات + أي خطأ. */
export const mirrorStatus = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const row = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", MIRROR_STATUS_KEY))
      .first();
    const stateRow = await ctx.db
      .query("settings")
      .withIndex("by_key", (q) => q.eq("key", SYNC_STATE_KEY))
      .first();
    const state = (stateRow?.value ?? {}) as Record<string, unknown>;
    return {
      sources: [...MIRROR_SOURCES] as string[],
      status: (row?.value ?? null) as MirrorStatus | null,
      governor: {
        pruned: typeof state.warehousePruned === "number" ? state.warehousePruned : null,
        retentionDays:
          typeof state.warehouseRetentionDays === "number" ? state.warehouseRetentionDays : null,
        prunedAt: typeof state.warehousePrunedAt === "number" ? state.warehousePrunedAt : null,
        error: typeof state.warehousePruneError === "string" ? state.warehousePruneError : null,
      },
    };
  },
});

/** شكل الحالة الذي يحفظه action المزامنة. */
export type MirrorStatus = {
  configured: boolean;
  ok: boolean;
  lastRunAt?: number;
  mirrored?: number;
  perSource?: Record<string, number>;
  cursor?: number;
  error?: string | null;
  reason?: string;
};
