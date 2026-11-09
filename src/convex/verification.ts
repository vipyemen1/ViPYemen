/**
 * ✅ محرك توثيق جهة النشر — «لا إعلان بلا تأكيد حقيقي»
 *
 * الهدف: ثقة العملاء والمصداقية. كل إعلان أو عرض يظهر على المنصة يجب أن
 * تكون جهته معروفة، وأن يُتأكَّد فعلياً — بالتواصل مع صاحب الإعلان — أنّ
 * الإعلان قائم والمنتج/الخدمة/العرض متوفر، ثم يُعاد التأكيد دورياً.
 *
 * الحالات:
 *   pending    — أُضيف ولم يُتواصل مع الناشر بعد (مهلة أولى محدودة).
 *   contacted  — تم التواصل، بانتظار تأكيد التوفر.
 *   confirmed  — مؤكَّد فعلياً (اسم من أكّد + الوسيلة + الوقت + موعد المراجعة).
 *   recheck    — حان موعد إعادة التأكيد (مهلة سماح قصيرة قبل الإخفاء).
 *   expired    — لم يُوثَّق/لم يُجدَّد في الوقت ⇒ يُخفى آلياً من واجهات المنصة.
 *   unavailable— الناشر أكّد انتهاء الإعلان/نفاد المنتج ⇒ يُخفى فوراً.
 *
 * الأثر: أي إخفاء هنا **لا يحذف** الإعلان ولا تاريخه؛ يوقفه عن واجهات
 * المنصة فقط (platformExpiresAt) ويبقى كاملاً في لوحة التحكم والأرشيف.
 */
import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { DAY_MS } from "./platformExpiry";

/** سياسة التوثيق — أرقام واضحة وموثّقة تُستخدم في اللوحة وفي المحرك الآلي. */
export const VERIFY_POLICY = {
  /** مهلة توثيق الإعلان الجديد (منذ النشر) قبل إخفائه آلياً */
  newAdGraceDays: 5,
  /** مهلة الإعلانات القديمة عند أول تشغيل للآلية (ترحيل تدريجي آمن) */
  legacyGraceDays: 14,
  /** دورة إعادة التأكيد بعد كل تأكيد ناجح */
  recheckDays: 45,
  /** سماح إضافي بعد موعد إعادة التأكيد قبل الإخفاء */
  recheckGraceDays: 7,
  /** أقصى عدد مدخلات في سجل التوثيق لكل إعلان */
  maxHistory: 30,
} as const;

type Verification = {
  state: string;
  attempts?: number;
  lastContactAt?: number;
  confirmedAt?: number;
  confirmedBy?: string;
  method?: string;
  note?: string;
  nextCheckAt?: number;
  graceUntil?: number;
  history?: unknown[];
};

/** يضيف مدخل سجل توثيق ويُبقي الطول محدوداً (تاريخ كامل بلا تضخّم). */
export function pushVerificationHistory(
  history: unknown[] | undefined,
  entry: Record<string, unknown>
): unknown[] {
  return [...(history ?? []), entry].slice(-VERIFY_POLICY.maxHistory);
}

/**
 * التشغيل اليومي: ترحيل الإعلانات القديمة، إخفاء ما لم يُوثَّق، ورفع
 * الإعلانات المؤكَّدة التي حان موعد مراجعتها إلى حالة `recheck`.
 * مقيّد بعدد صغير من العناصر لكل تشغيل (حماية الحصة والذاكرة).
 */
export const enforceDue = internalMutation({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const now = Date.now();
    const cap = Math.min(Math.max(args.limit ?? 250, 20), 400);
    let initialized = 0;
    let contacted = 0;
    let hidden = 0;
    let recheck = 0;

    const subs = await ctx.db.query("submissions").withIndex("by_created").order("desc").take(cap * 2);
    for (const s of subs) {
      if (s.status !== "published") continue;
      if (s.platformExpiresAt && s.platformExpiresAt <= now) continue; // مخفي أصلاً
      const ver = s.verification as Verification | undefined;

      // 1) ترحيل الإعلانات المنشورة قبل تفعيل الآلية: مهلة كاملة تُمنح مرة واحدة.
      if (!ver) {
        await ctx.db.patch(s._id, {
          verification: {
            state: "pending",
            attempts: 0,
            graceUntil: now + VERIFY_POLICY.legacyGraceDays * DAY_MS,
            history: [
              {
                at: now,
                action: "verification_initialized",
                by: "محرك التوثيق",
                note: "منح مهلة توثيق للإعلان المنشور قبل تفعيل آلية التحقق.",
              },
            ],
          },
          updatedAt: now,
        });
        initialized += 1;
        continue;
      }

      const deadline =
        ver.graceUntil ??
        (s.publishedAt ?? s.createdAt) + VERIFY_POLICY.newAdGraceDays * DAY_MS;

      if ((ver.state === "pending" || ver.state === "contacted") && now > deadline) {
        await ctx.db.patch(s._id, {
          platformExpiresAt: now,
          verification: {
            ...ver,
            state: "expired",
            history: pushVerificationHistory(ver.history, {
              at: now,
              action: "auto_hidden_unverified",
              by: "محرك التوثيق",
              note: "لم يُؤكَّد وجود الإعلان وجهة نشره خلال المهلة ⇒ أُخفي من واجهات المنصة.",
            }),
          },
          updatedAt: now,
        });
        hidden += 1;
        continue;
      }

      if (ver.state === "confirmed" && ver.nextCheckAt) {
        if (now > ver.nextCheckAt + VERIFY_POLICY.recheckGraceDays * DAY_MS) {
          await ctx.db.patch(s._id, {
            platformExpiresAt: now,
            verification: {
              ...ver,
              state: "expired",
              history: pushVerificationHistory(ver.history, {
                at: now,
                action: "auto_hidden_stale",
                by: "محرك التوثيق",
                note: "انتهت صلاحية التأكيد ولم يُجدَّد ⇒ أُخفي حتى إعادة التأكيد.",
              }),
            },
            updatedAt: now,
          });
          hidden += 1;
        } else if (now > ver.nextCheckAt) {
          await ctx.db.patch(s._id, {
            verification: {
              ...ver,
              state: "recheck",
              history: pushVerificationHistory(ver.history, {
                at: now,
                action: "recheck_due",
                by: "محرك التوثيق",
                note: "حان موعد إعادة تأكيد توفر الإعلان لدى جهة النشر.",
              }),
            },
            updatedAt: now,
          });
          recheck += 1;
        }
      }
    }

    const offers = await ctx.db.query("offers").take(Math.min(cap, 120));
    for (const o of offers) {
      if (o.status !== "published") continue;
      if (o.platformExpiresAt && o.platformExpiresAt <= now) continue;
      const ver = o.verification as Verification | undefined;
      if (!ver) {
        await ctx.db.patch(o._id, {
          verification: {
            state: "pending",
            attempts: 0,
            graceUntil: now + VERIFY_POLICY.legacyGraceDays * DAY_MS,
            history: [
              {
                at: now,
                action: "verification_initialized",
                by: "محرك التوثيق",
                note: "منح مهلة توثيق للعرض المنشور قبل تفعيل آلية التحقق.",
              },
            ],
          },
        });
        initialized += 1;
        continue;
      }
      const deadline =
        ver.graceUntil ?? o.createdAt + VERIFY_POLICY.newAdGraceDays * DAY_MS;
      if ((ver.state === "pending" || ver.state === "contacted") && now > deadline) {
        await ctx.db.patch(o._id, {
          platformExpiresAt: now,
          verification: {
            ...ver,
            state: "expired",
            history: pushVerificationHistory(ver.history, {
              at: now,
              action: "auto_hidden_unverified",
              by: "محرك التوثيق",
              note: "لم يُؤكَّد توفّر العرض خلال المهلة ⇒ أُخفي من واجهات المنصة.",
            }),
          },
        });
        hidden += 1;
        continue;
      }
      if (ver.state === "confirmed" && ver.nextCheckAt && now > ver.nextCheckAt) {
        if (now > ver.nextCheckAt + VERIFY_POLICY.recheckGraceDays * DAY_MS) {
          await ctx.db.patch(o._id, {
            platformExpiresAt: now,
            verification: {
              ...ver,
              state: "expired",
              history: pushVerificationHistory(ver.history, {
                at: now,
                action: "auto_hidden_stale",
                by: "محرك التوثيق",
                note: "انتهت صلاحية تأكيد العرض ولم يُجدَّد ⇒ أُخفي.",
              }),
            },
          });
          hidden += 1;
        } else {
          await ctx.db.patch(o._id, {
            verification: {
              ...ver,
              state: "recheck",
              history: pushVerificationHistory(ver.history, {
                at: now,
                action: "recheck_due",
                by: "محرك التوثيق",
                note: "حان موعد إعادة تأكيد توفّر العرض.",
              }),
            },
          });
          recheck += 1;
        }
      }
    }

    if (hidden > 0) {
      await ctx.db.insert("notifications", {
        title: "⏳ إخفاء إعلانات غير موثّقة",
        message: `أُخفي ${hidden} إعلاناً/عرضاً من واجهات المنصة لعدم تأكيد وجودها وجهة نشرها — راجع مركز إدارة الإعلانات والعروض.`,
        category: "offers",
        createdAt: now,
      });
    }

    return { initialized, hidden, recheck, contacted, at: now };
  },
});
