import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { sha256Hex } from "./auth";

/**
 * ⭐ نظام التقييمات — نجوم فقط (1..5) + خيار جاهز واحد.
 * لا يوجد أي حقل نص حر في الجدول ولا في الوسائط: يستحيل نشر تعليق أو إساءة.
 */
const PRESETS = ["excellent", "veryGood", "good", "acceptable"] as const;
const SUBJECT_TYPES = ["submission", "offer"] as const;
const HOUR = 3_600_000;
const MAX_PER_HOUR = 8;

function presetFor(stars: number): string {
  if (stars >= 5) return "excellent";
  if (stars === 4) return "veryGood";
  if (stars === 3) return "good";
  return "acceptable";
}

function summarize(rows: { stars: number }[]): { average: number; count: number } {
  const count = rows.length;
  if (count === 0) return { average: 0, count: 0 };
  const total = rows.reduce((sum, r) => sum + r.stars, 0);
  return { average: Math.round((total / count) * 10) / 10, count };
}

async function assertSubject(
  ctx: { db: { get: (id: never) => Promise<unknown> } },
  subjectType: string,
  subjectId: string
): Promise<void> {
  const doc =
    subjectType === "submission"
      ? await ctx.db.get(subjectId as Id<"submissions"> as never)
      : await ctx.db.get(subjectId as Id<"offers"> as never);
  if (!doc) throw new ConvexError("العنصر غير موجود");
}

/** متوسط التقييم وعدد المقيّمين لعنصر واحد. */
export const summary = query({
  args: { subjectType: v.string(), subjectId: v.string() },
  handler: async (ctx, { subjectType, subjectId }) => {
    if (!SUBJECT_TYPES.includes(subjectType as (typeof SUBJECT_TYPES)[number])) {
      return { average: 0, count: 0 };
    }
    const rows = await ctx.db
      .query("ratings")
      .withIndex("by_subject", (q) =>
        q.eq("subjectType", subjectType).eq("subjectId", subjectId)
      )
      .take(2000);
    return summarize(rows);
  },
});

/** ملخّصات دفعة واحدة — لبطاقات القسم بلا استعلام لكل بطاقة. */
export const summaries = query({
  args: {
    subjects: v.array(
      v.object({ subjectType: v.string(), subjectId: v.string() })
    ),
  },
  handler: async (ctx, { subjects }) => {
    const out: Record<string, { average: number; count: number }> = {};
    for (const s of subjects.slice(0, 60)) {
      if (!SUBJECT_TYPES.includes(s.subjectType as (typeof SUBJECT_TYPES)[number])) continue;
      const rows = await ctx.db
        .query("ratings")
        .withIndex("by_subject", (q) =>
          q.eq("subjectType", s.subjectType).eq("subjectId", s.subjectId)
        )
        .take(2000);
      out[`${s.subjectType}:${s.subjectId}`] = summarize(rows);
    }
    return out;
  },
});

/**
 * إضافة تقييم. لا نصوص حرة؛ ولا يُقبل إلا نجوم 1..5 وخيار جاهز مطابق.
 * مفتاح المقيّم: هاتف مجزّأ (SHA-256) أو معرّف متصفح عشوائي.
 */
export const submit = mutation({
  args: {
    subjectType: v.string(),
    subjectId: v.string(),
    stars: v.number(),
    preset: v.string(),
    phone: v.optional(v.string()),
    clientId: v.optional(v.string()),
  },
  handler: async (ctx, { subjectType, subjectId, stars, preset, phone, clientId }) => {
    if (!SUBJECT_TYPES.includes(subjectType as (typeof SUBJECT_TYPES)[number])) {
      throw new ConvexError("نوع التقييم غير مدعوم");
    }
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw new ConvexError("التقييم يجب أن يكون من 1 إلى 5 نجوم");
    }
    if (!PRESETS.includes(preset as (typeof PRESETS)[number]) || preset !== presetFor(stars)) {
      throw new ConvexError("الخيار الجاهز لا يطابق عدد النجوم");
    }
    await assertSubject(ctx, subjectType, subjectId);

    const digits = (phone ?? "").replace(/\D/g, "");
    const anon = (clientId ?? "").trim();
    let raterKey: string;
    if (digits.length >= 7) {
      raterKey = `p:${await sha256Hex(digits)}`;
    } else if (anon.length >= 8 && anon.length <= 80) {
      raterKey = `c:${await sha256Hex(anon)}`;
    } else {
      throw new ConvexError("تعذّر التحقق من هوية المقيّم");
    }

    const now = Date.now();
    const recent = await ctx.db
      .query("ratings")
      .withIndex("by_rater", (q) => q.eq("raterKey", raterKey).gt("createdAt", now - HOUR))
      .take(MAX_PER_HOUR + 1);
    if (recent.length >= MAX_PER_HOUR) {
      throw new ConvexError("تجاوزت حد التقييمات المسموح في الساعة — حاول لاحقاً");
    }

    const existing = await ctx.db
      .query("ratings")
      .withIndex("by_subject", (q) =>
        q.eq("subjectType", subjectType).eq("subjectId", subjectId)
      )
      .take(2000);
    if (existing.some((r) => r.raterKey === raterKey)) {
      throw new ConvexError("لقد قيّمت هذا العنصر مسبقاً");
    }

    await ctx.db.insert("ratings", {
      subjectType,
      subjectId,
      stars,
      preset,
      raterKey,
      createdAt: now,
    });

    return summarize([...existing, { stars }]);
  },
});
