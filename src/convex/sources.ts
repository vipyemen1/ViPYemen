/**
 * 🗂️ سجل المصادر + قاعدة إخفاء هوية المصادر (Source Anonymity)
 *
 * القسم الحادي عشر من وثيقة الحكم يجعل هذا الملف الحدّ الفاصل بين:
 *  • الطبقة الداخلية (Internal Data Layer): أسماء المتاجر/الصفحات/الشركات،
 *    الروابط الأصلية، ملاحظات المزامنة — تُقرأ من لوحة التحكم فقط.
 *  • الطبقة العامة (Public Data Layer): الإعلان مجرّداً من أي إشارة للمصدر.
 *
 * الضمانات التقنية المطبَّقة هنا:
 *  1. حقول المصدر في `submissions`/`ads`/`offers` ليست ضمن قائمة
 *     `PUBLIC_FIELDS` البيضاء ولا ضمن إسقاطات `ads.ts`/`offers.ts` العامة.
 *  2. لا يوجد أي استعلام عام في هذا الملف — كل ما هنا محمي بـ requireAdmin.
 *  3. الإشارة الاختيارية "يتبع …" لا تُبنى إلا إذا فعّلها المسؤول صراحةً
 *     (showSourceBadge === true) — والافتراضي مخفي تماماً.
 *  4. `scripts/check-source-anonymity.mjs` يتحقق آلياً في CI من عدم تسرّب
 *     أي حقل داخلي إلى الواجهة العامة.
 */
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireAdmin } from "./auth";

/** أنواع المصادر المدعومة (داخلية — لا تظهر للمستخدم النهائي). */
export const SOURCE_KINDS = [
  "platform",
  "page",
  "store",
  "company",
  "whatsapp",
  "facebook",
  "telegram",
  "other",
] as const;

/** الأقسام القابلة للربط بمصدر. */
export const SOURCE_CATEGORIES = ["jobs", "real_estate", "emarket", "offers", "all"] as const;

/** أقل تكرار مزامنة مسموح — حماية الخطة المجانية من الانفجارات. */
export const MIN_SYNC_MINUTES = 15;
export const MAX_SYNC_MINUTES = 24 * 60;

const MAX_NAME = 120;
const MAX_URL = 500;
const MAX_NOTES = 600;

function clean(input: string, max: number): string {
  return input
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function assertKind(kind: string): void {
  if (!(SOURCE_KINDS as readonly string[]).includes(kind)) {
    throw new ConvexError("نوع المصدر غير معتمد");
  }
}

function assertCategory(category: string | undefined): void {
  if (category === undefined) return;
  if (!(SOURCE_CATEGORIES as readonly string[]).includes(category)) {
    throw new ConvexError("القسم المرتبط بالمصدر غير معتمد");
  }
}

function normalizeSyncMinutes(minutes: number | undefined): number | undefined {
  if (minutes === undefined) return undefined;
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new ConvexError("تكرار المزامنة يجب أن يكون صفراً (يدوي) أو عدداً موجباً من الدقائق");
  }
  if (minutes === 0) return undefined; // بلا مزامنة آلية
  if (minutes < MIN_SYNC_MINUTES) {
    throw new ConvexError(`أقل تكرار مزامنة مسموح هو ${MIN_SYNC_MINUTES} دقيقة (حماية الخطة المجانية)`);
  }
  if (minutes > MAX_SYNC_MINUTES) {
    throw new ConvexError(`أقصى تكرار مزامنة مسموح هو ${MAX_SYNC_MINUTES} دقيقة`);
  }
  return Math.round(minutes);
}

function assertHttpUrl(url: string | undefined): void {
  if (url === undefined || url === "") return;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ConvexError("رابط المصدر غير صالح — يجب أن يبدأ بـ http أو https");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ConvexError("رابط المصدر يجب أن يكون http أو https فقط");
  }
}

/** سجل تعديل المصدر داخل تاريخ الطلب (للشفافية داخل اللوحة فقط). */
async function pushHistory(
  ctx: MutationCtx,
  id: import("./_generated/dataModel").Id<"submissions">,
  action: string,
  note: string,
  actor: string
): Promise<void> {
  const row = await ctx.db.get(id);
  if (!row) return;
  const history = row.history ?? [];
  history.push({ by: actor, at: Date.now(), action, note });
  await ctx.db.patch(id, { history: history.slice(-50), updatedAt: Date.now() });
}

// ─────────────────────────────────────────────────────────────────────
// طبقة عامة آمنة (تُستدعى من استعلامات الواجهة العامة)
// ─────────────────────────────────────────────────────────────────────

/**
 * الإشارة العامة الاختيارية "يتبع …".
 * تُرجع null افتراضياً — لا شيء يظهر إلا بتفعيل صريح من المسؤول.
 */
export function publicSourceBadge(row: {
  showSourceBadge?: boolean;
  internalSourceRef?: string;
}): string | null {
  if (row.showSourceBadge !== true) return null;
  const name = (row.internalSourceRef ?? "").trim();
  if (!name) return null;
  return `يتبع ${name}`;
}

// ─────────────────────────────────────────────────────────────────────
// لوحة التحكم — إدارة المصادر
// ─────────────────────────────────────────────────────────────────────

export const list = query({
  args: { token: v.string(), category: v.optional(v.string()) },
  handler: async (ctx: QueryCtx, { token, category }) => {
    await requireAdmin(ctx, token);
    const rows = await ctx.db.query("sources").order("desc").take(500);
    return category ? rows.filter((r) => !r.category || r.category === category || r.category === "all") : rows;
  },
});

export const create = mutation({
  args: {
    token: v.string(),
    name: v.string(),
    kind: v.string(),
    category: v.optional(v.string()),
    url: v.optional(v.string()),
    notes: v.optional(v.string()),
    syncFrequencyMinutes: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.token);
    assertKind(args.kind);
    assertCategory(args.category);
    const name = clean(args.name, MAX_NAME);
    if (name.length < 2) throw new ConvexError("اسم المصدر قصير جداً");
    const url = args.url ? clean(args.url, MAX_URL) : undefined;
    assertHttpUrl(url);
    const sync = normalizeSyncMinutes(args.syncFrequencyMinutes);

    // منع التكرار: لا مصدران بنفس الاسم في نفس القسم
    const existing = await ctx.db.query("sources").withIndex("by_category", (q) => q.eq("category", args.category)).collect();
    if (existing.some((r) => r.name.trim() === name)) {
      throw new ConvexError("يوجد مصدر بنفس الاسم في هذا القسم");
    }

    const now = Date.now();
    return ctx.db.insert("sources", {
      name,
      kind: args.kind,
      category: args.category,
      url,
      notes: args.notes ? clean(args.notes, MAX_NOTES) : undefined,
      active: true,
      syncFrequencyMinutes: sync,
      createdBy: admin.name ?? admin.email,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    token: v.string(),
    id: v.id("sources"),
    name: v.optional(v.string()),
    kind: v.optional(v.string()),
    category: v.optional(v.string()),
    url: v.optional(v.string()),
    notes: v.optional(v.string()),
    active: v.optional(v.boolean()),
    syncFrequencyMinutes: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.id);
    if (!row) throw new ConvexError("المصدر غير موجود");

    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.name !== undefined) {
      const name = clean(args.name, MAX_NAME);
      if (name.length < 2) throw new ConvexError("اسم المصدر قصير جداً");
      patch.name = name;
      // تحديث الاسم المنسوخ داخل السجلات المرتبطة (denormalized)
      const bound = await ctx.db
        .query("submissions")
        .withIndex("by_source", (q) => q.eq("sourceId", args.id))
        .take(500);
      for (const sub of bound) {
        await ctx.db.patch(sub._id, { internalSourceRef: name });
      }
    }
    if (args.kind !== undefined) {
      assertKind(args.kind);
      patch.kind = args.kind;
    }
    if (args.category !== undefined) {
      assertCategory(args.category);
      patch.category = args.category;
    }
    if (args.url !== undefined) {
      const url = args.url ? clean(args.url, MAX_URL) : "";
      assertHttpUrl(url || undefined);
      patch.url = url || undefined;
    }
    if (args.notes !== undefined) patch.notes = args.notes ? clean(args.notes, MAX_NOTES) : undefined;
    if (args.active !== undefined) patch.active = args.active;
    if (args.syncFrequencyMinutes !== undefined) {
      patch.syncFrequencyMinutes = normalizeSyncMinutes(args.syncFrequencyMinutes);
    }

    await ctx.db.patch(args.id, patch);
    return { ok: true };
  },
});

/**
 * ⚙️ ضبط الأتمتة لمصدر: نمط التشغيل + اسم متغيّر البيئة للمفتاح +
 * محادثة إشعار البيع. لا يغيّر أي إعلان منشور (الطبقة الداخلية فقط).
 */
export const setAutomation = mutation({
  args: {
    token: v.string(),
    id: v.id("sources"),
    mode: v.optional(v.union(v.literal("auto"), v.literal("api"), v.literal("manual"))),
    secretEnvVar: v.optional(v.string()),
    notifyChatId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const row = await ctx.db.get(args.id);
    if (!row) throw new ConvexError("المصدر غير موجود");
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.mode !== undefined) patch.mode = args.mode;
    if (args.secretEnvVar !== undefined) {
      const name = args.secretEnvVar.trim().toUpperCase();
      if (name && !/^[A-Z][A-Z0-9_]{2,59}$/.test(name)) {
        throw new ConvexError("اسم متغيّر البيئة غير صالح (A-Z و 0-9 و _ فقط)");
      }
      patch.secretEnvVar = name || undefined;
    }
    if (args.notifyChatId !== undefined) {
      const chat = args.notifyChatId.trim().slice(0, 80);
      if (chat && !/^@[A-Za-z0-9_]{4,64}$|^-?\d{6,20}$/.test(chat)) {
        throw new ConvexError("محادثة الإشعار يجب أن تكون @username أو معرّفاً رقمياً");
      }
      patch.notifyChatId = chat || undefined;
    }
    await ctx.db.patch(args.id, patch);
    return { ok: true };
  },
});

/**
 * حذف مصدر: يفكّ الربط عن كل السجلات المرتبطة (بلا حذف أي إعلان)،
 * ويُبقي أرشيف التليجرام كما هو (القسم ١١.٤).
 */
export const remove = mutation({
  args: { token: v.string(), id: v.id("sources") },
  handler: async (ctx, { token, id }) => {
    await requireAdmin(ctx, token);
    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("المصدر غير موجود");

    let detached = 0;
    const bound = await ctx.db
      .query("submissions")
      .withIndex("by_source", (q) => q.eq("sourceId", id))
      .take(500);
    for (const sub of bound) {
      await ctx.db.patch(sub._id, {
        sourceId: undefined,
        internalSourceRef: undefined,
        sourceUrl: undefined,
        showSourceBadge: false,
        updatedAt: Date.now(),
      });
      detached++;
    }
    const ads = await ctx.db.query("ads").collect();
    for (const ad of ads.filter((a) => a.sourceId === id)) {
      await ctx.db.patch(ad._id, { sourceId: undefined, internalSourceRef: undefined, sourceUrl: undefined });
      detached++;
    }
    const offers = await ctx.db.query("offers").collect();
    for (const offer of offers.filter((o) => o.sourceId === id)) {
      await ctx.db.patch(offer._id, { sourceId: undefined, internalSourceRef: undefined, sourceUrl: undefined });
      detached++;
    }

    await ctx.db.delete(id);
    return { ok: true, detached };
  },
});

// ─────────────────────────────────────────────────────────────────────
// ربط الإعلانات/العروض بمصادرها الداخلية
// ─────────────────────────────────────────────────────────────────────

/**
 * ربط طلب/إعلان بمصدره الداخلي (أو فكّ الربط عند sourceId = null).
 * الحقل لا يخرج لأي واجهة عامة؛ يُستهلك في اللوحة ورسائل الأرشيف فقط.
 */
export const attachToSubmission = mutation({
  args: {
    token: v.string(),
    submissionId: v.id("submissions"),
    sourceId: v.optional(v.id("sources")),
    sourceUrl: v.optional(v.string()),
    showSourceBadge: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.token);
    const sub = await ctx.db.get(args.submissionId);
    if (!sub) throw new ConvexError("الطلب غير موجود");

    if (!args.sourceId) {
      await ctx.db.patch(args.submissionId, {
        sourceId: undefined,
        internalSourceRef: undefined,
        sourceUrl: undefined,
        showSourceBadge: false,
        updatedAt: Date.now(),
      });
      await pushHistory(ctx, args.submissionId, "source_detached", "فُكّ ربط المصدر الداخلي", admin.name ?? admin.email);
      return { ok: true, internalSourceRef: null };
    }

    const source = await ctx.db.get(args.sourceId);
    if (!source) throw new ConvexError("المصدر غير موجود");
    if (!source.active) throw new ConvexError("المصدر معطّل — فعّله أولاً من إدارة المصادر");

    const url = args.sourceUrl ? clean(args.sourceUrl, MAX_URL) : source.url;
    assertHttpUrl(url);
    const showBadge = args.showSourceBadge === true;

    await ctx.db.patch(args.submissionId, {
      sourceId: source._id,
      internalSourceRef: source.name,
      sourceUrl: url,
      showSourceBadge: showBadge,
      sourceSyncedAt: Date.now(),
      updatedAt: Date.now(),
    });
    await pushHistory(
      ctx,
      args.submissionId,
      "source_attached",
      `رُبط بالمصدر الداخلي: ${source.name}${showBadge ? " (إشارة ظاهرة)" : ""}`,
      admin.name ?? admin.email
    );
    return { ok: true, internalSourceRef: source.name };
  },
});

/** ربط إعلان ترويجي أو عرض بمصدره الداخلي. */
export const attachToItem = mutation({
  args: {
    token: v.string(),
    kind: v.union(v.literal("ad"), v.literal("offer")),
    itemId: v.string(),
    sourceId: v.optional(v.id("sources")),
    sourceUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token);
    const source = args.sourceId ? await ctx.db.get(args.sourceId) : null;
    if (args.sourceId && !source) throw new ConvexError("المصدر غير موجود");
    if (source && !source.active) throw new ConvexError("المصدر معطّل — فعّله أولاً");

    const url = args.sourceUrl ? clean(args.sourceUrl, MAX_URL) : source?.url;
    assertHttpUrl(url);
    const patch = {
      sourceId: source?._id,
      internalSourceRef: source?.name,
      sourceUrl: url,
    };

    if (args.kind === "ad") {
      const ad = await ctx.db.normalizeId("ads", args.itemId);
      if (!ad) throw new ConvexError("الإعلان غير موجود");
      await ctx.db.patch(ad, patch);
    } else {
      const offer = await ctx.db.normalizeId("offers", args.itemId);
      if (!offer) throw new ConvexError("العرض غير موجود");
      await ctx.db.patch(offer, patch);
    }
    return { ok: true, internalSourceRef: source?.name ?? null };
  },
});

// ─────────────────────────────────────────────────────────────────────
// تقارير داخلية (لوحة التحكم فقط)
// ─────────────────────────────────────────────────────────────────────

/** مؤشرات الإخفاء: كم عنصراً مرتبط بمصدر، وكم مصدراً نشطاً. */
export const getAnonymityStatus = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const sources = await ctx.db.query("sources").take(500);
    const subs = await ctx.db.query("submissions").take(1000);
    const ads = await ctx.db.query("ads").take(200);
    const offers = await ctx.db.query("offers").take(200);

    return {
      sourcesTotal: sources.length,
      sourcesActive: sources.filter((s) => s.active).length,
      submissionsBound: subs.filter((s) => !!s.internalSourceRef).length,
      submissionsWithBadge: subs.filter((s) => s.showSourceBadge === true).length,
      adsBound: ads.filter((a) => !!a.internalSourceRef).length,
      offersBound: offers.filter((o) => !!o.internalSourceRef).length,
      /** القاعدة الحاكمة: لا شيء يُعرض للجمهور افتراضياً */
      publicExposure: subs.filter((s) => s.showSourceBadge === true).length,
    };
  },
});

/** بحث إداري عن طلب لربطه بمصدر (لأن القائمة قد تكون طويلة). */
export const findSubmissions = query({
  args: { token: v.string(), search: v.string() },
  handler: async (ctx, { token, search }) => {
    await requireAdmin(ctx, token);
    const s = search.trim().toLowerCase();
    const rows = await ctx.db.query("submissions").withIndex("by_created").order("desc").take(200);
    const filtered = s
      ? rows.filter((r) => r.title.toLowerCase().includes(s) || r.fullName.toLowerCase().includes(s) || r.phone.includes(s))
      : rows;
    return filtered.slice(0, 20).map((r) => ({
      _id: r._id,
      title: r.title,
      fullName: r.fullName,
      category: r.category,
      status: r.status,
      internalSourceRef: r.internalSourceRef ?? null,
      sourceUrl: r.sourceUrl ?? null,
      showSourceBadge: r.showSourceBadge === true,
    }));
  },
});
