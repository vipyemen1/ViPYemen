/**
 * 🔑 مفاتيح القنوات القابلة للربط من لوحة التحكم
 *
 * لماذا هذا الملف؟
 *  كان ربط تيليجرام ويوتيوب يعتمد على متغيرات البيئة وحدها، فلا يمكن
 *  إضافتها أو تحديثها إلا من خادم Convex. الآن يمكن للإدارة لصقها مباشرة
 *  من «قسم النشر التلقائي» داخل لوحة التحكم، وتُحفظ في جدول الإعدادات،
 *  ثم يعمل النشر التلقائي فوراً.
 *
 * قاعدة الأولوية (مطبَّقة في كل مكان):
 *   1) متغير بيئة Convex إن وُجد ← الأهم والأدوم
 *   2) القيمة المحفوظة من لوحة التحكم
 *   3) القيمة الافتراضية الثابتة (القناة الافتراضية)
 * وبذلك لا ينكسر النشر إن حُذفت قيمة من اللوحة، ولا تتوقف المنصة إن لم تُضبط.
 *
 * ⚠️ ملاحظة أمنية: هذه المفاتيح تُخزَّن في قاعدة بيانات Convex. وحرصاً على
 *   بقاء النسخ الاحتياطية متطابقة، أضف نفس المفاتيح إلى أسرار المستودع
 *   ومتغيرات Convex (Production) و Supabase عند كل تغيير.
 */
import { v, ConvexError } from "convex/values";
import { action, internalAction, internalMutation, internalQuery, mutation, query, type ActionCtx } from "./_generated/server";
import { internal, api } from "./_generated/api";
import { requireAdmin } from "./auth";

export const TELEGRAM_KEYS = ["telegramBotToken", "telegramChatIds"] as const;
export const YOUTUBE_KEYS = [
  "youtubeClientId",
  "youtubeClientSecret",
  "youtubeRefreshToken",
] as const;

export type TelegramKey = (typeof TELEGRAM_KEYS)[number];
export type YouTubeKey = (typeof YOUTUBE_KEYS)[number];

export interface TelegramRuntimeConfig {
  token: string;
  chatIds: string[];
  /** مصدر كل قيمة: env (متغير بيئة) | settings (لوحة التحكم) | default */
  tokenSource: "env" | "settings" | "default";
  chatSource: "env" | "settings" | "default";
}

export interface YouTubeRuntimeConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  ready: boolean;
  missing: string[];
  source: Record<YouTubeKey, "env" | "settings" | "none">;
}

/** القناة الافتراضية للمنصة — تُستعمل فقط إن لم تُضبط أي قيمة. */
export const TELEGRAM_CHAT_DEFAULT = "@vipyemen77";

/** أي سياق فيه قارئ قاعدة البيانات (استعلام · تغيير · فعل). */
type DbCtx = { db: any };

async function readSetting(ctx: DbCtx, key: string): Promise<string> {
  const row = await ctx.db
    .query("settings")
    .withIndex("by_key", (q: any) => q.eq("key", key))
    .first();
  return typeof row?.value === "string" ? row.value.trim() : "";
}

/** تيليجرام: متغير البيئة أولاً ثم لوحة التحكم ثم القناة الافتراضية. */
export async function resolveTelegramConfig(ctx: DbCtx): Promise<TelegramRuntimeConfig> {
  const envToken = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
  const envChats = (process.env.TELEGRAM_CHAT_ID ?? "").trim();
  const savedToken = await readSetting(ctx, "telegramBotToken");
  const savedChats = await readSetting(ctx, "telegramChatIds");

  const chatIds = envChats
    ? envChats.split(",").map((c) => c.trim()).filter(Boolean)
    : savedChats
      ? savedChats.split(",").map((c) => c.trim()).filter(Boolean)
      : [TELEGRAM_CHAT_DEFAULT];

  return {
    token: envToken || savedToken,
    chatIds,
    tokenSource: envToken ? "env" : savedToken ? "settings" : "default",
    chatSource: envChats ? "env" : savedChats ? "settings" : "default",
  };
}

/** يوتيوب: متغير البيئة أولاً ثم القيم المحفوظة من اللوحة. */
export async function resolveYouTubeConfig(ctx: DbCtx): Promise<YouTubeRuntimeConfig> {
  const env: Record<YouTubeKey, string> = {
    youtubeClientId: (process.env.YOUTUBE_CLIENT_ID ?? "").trim(),
    youtubeClientSecret: (process.env.YOUTUBE_CLIENT_SECRET ?? "").trim(),
    youtubeRefreshToken: (process.env.YOUTUBE_REFRESH_TOKEN ?? "").trim(),
  };
  const out: Record<string, string> = {};
  const source = {} as Record<YouTubeKey, "env" | "settings" | "none">;
  for (const key of YOUTUBE_KEYS) {
    if (env[key]) {
      out[key] = env[key];
      source[key] = "env";
    } else {
      const saved = await readSetting(ctx, key);
      out[key] = saved;
      source[key] = saved ? "settings" : "none";
    }
  }
  const missing = YOUTUBE_KEYS.filter((k) => !out[k]);
  return {
    clientId: out.youtubeClientId,
    clientSecret: out.youtubeClientSecret,
    refreshToken: out.youtubeRefreshToken,
    ready: missing.length === 0,
    missing,
    source,
  };
}

/** قراءة داخلية أثناء النشر الآلي (بلا تحقق جلسة). */
export const getTelegramInternal = internalQuery({
  args: {},
  handler: async (ctx) => resolveTelegramConfig(ctx),
});

/** قراءة داخلية ليوتيوب أثناء النشر الآلي. */
export const getYouTubeInternal = internalQuery({
  args: {},
  handler: async (ctx) => resolveYouTubeConfig(ctx),
});

/**
 * الأفعال (actions) في Convex لا تصل إلى قاعدة البيانات مباشرة، فتقرأ
 * الإعدادات عبر استعلام داخلي — بنفس القيم تماماً بلا ازدواج للمنطق.
 */
export async function telegramConfigForAction(ctx: ActionCtx): Promise<TelegramRuntimeConfig> {
  return await ctx.runQuery(internal.channelKeys.getTelegramInternal, {});
}

export async function youTubeConfigForAction(ctx: ActionCtx): Promise<YouTubeRuntimeConfig> {
  return await ctx.runQuery(internal.channelKeys.getYouTubeInternal, {});
}

/**
 * حالة المفاتيح للوحة التحكم — **أسماء الحقول ومصدرها فقط، بلا أي قيمة**,
 * فلا تُسرَّب الأسرار إلى المتصفح إطلاقاً.
 */
export const getStatus = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const tg = await resolveTelegramConfig(ctx);
    const yt = await resolveYouTubeConfig(ctx);
    return {
      telegram: {
        ready: !!tg.token && tg.chatIds.length > 0,
        hasToken: !!tg.token,
        hasChatIds: tg.chatIds.length > 0,
        chatCount: tg.chatIds.length,
        tokenSource: tg.tokenSource,
        chatSource: tg.chatSource,
      },
      youtube: {
        ready: yt.ready,
        missing: yt.missing,
        source: yt.source,
      },
    };
  },
});

/** حفظ مفاتيح تيليجرام من لوحة التحكم. */
export const saveTelegram = mutation({
  args: {
    token: v.string(),
    botToken: v.optional(v.string()),
    chatIds: v.optional(v.string()),
  },
  handler: async (ctx, { token, botToken, chatIds }) => {
    await requireAdmin(ctx, token);

    if (botToken !== undefined) {
      const value = botToken.trim();
      if (value && !/^\d{6,}:[\w-]{30,}$/.test(value)) {
        throw new ConvexError(
          "صيغة توكن البوت غير صحيحة — يجب أن يكون بالشكل 123456789:ABCdef... كما يعطيه @BotFather"
        );
      }
      await upsert(ctx, "telegramBotToken", value);
    }
    if (chatIds !== undefined) {
      const value = chatIds
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean)
        .join(",");
      await upsert(ctx, "telegramChatIds", value);
    }
    const cfg = await resolveTelegramConfig(ctx);
    return {
      ok: true,
      ready: !!cfg.token && cfg.chatIds.length > 0,
      tokenSource: cfg.tokenSource,
      chatSource: cfg.chatSource,
    };
  },
});

/** حفظ مفاتيح يوتيوب من لوحة التحكم. */
export const saveYouTube = mutation({
  args: {
    token: v.string(),
    clientId: v.optional(v.string()),
    clientSecret: v.optional(v.string()),
    refreshToken: v.optional(v.string()),
  },
  handler: async (ctx, { token, clientId, clientSecret, refreshToken }) => {
    await requireAdmin(ctx, token);
    const pairs: [YouTubeKey, string | undefined][] = [
      ["youtubeClientId", clientId],
      ["youtubeClientSecret", clientSecret],
      ["youtubeRefreshToken", refreshToken],
    ];
    for (const [key, value] of pairs) {
      if (value === undefined) continue;
      const v2 = value.trim();
      if (!v2) continue; // حقل فارغ = لا تُغيّر القيمة المحفوظة
      await upsert(ctx, key, v2);
    }
    const cfg = await resolveYouTubeConfig(ctx);
    return { ok: true, ready: cfg.ready, missing: cfg.missing, source: cfg.source };
  },
});

async function upsert(ctx: DbCtx, key: string, value: string): Promise<void> {
  const existing = await ctx.db
    .query("settings")
    .withIndex("by_key", (q: any) => q.eq("key", key))
    .first();
  if (existing) await ctx.db.patch(existing._id, { value });
  else await ctx.db.insert("settings", { key, value });
}

// ── هوية البوت عبر Bot API (بدون BotFather) ──────────────────────────

/**
 * حدود Bot API الرسمية لهوية البوت — نتحقق منها قبل الإرسال حتى لا يرفض
 * تيليجرام الطلب، ونعرض السبب بالعربية بدل رقم خطأ غامض.
 */
export const BOT_PROFILE_LIMITS = {
  name: 64, // setMyName
  description: 512, // setMyDescription
  shortDescription: 120, // setMyShortDescription
} as const;

/** استدعاء آمن لطريقة من طرق Bot API مع رسالة خطأ عربية. */
async function callBotApi(
  token: string,
  method: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; detail: string }> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (data?.ok) return { ok: true, detail: "تم ✅" };
    return { ok: false, detail: `تعذّر التطبيق: ${data?.description ?? `HTTP ${res.status}`}` };
  } catch (err: any) {
    return { ok: false, detail: `تعذّر الاتصال بواجهة تلجرام: ${err?.message ?? String(err)}` };
  }
}

/**
 * 📄 قراءة هوية البوت الحالية من تيليجرام (الاسم + الوصفان) — بلا أي
 * تغيير، فيتبين للإدارة ما هو مضبوط فعلاً قبل التعديل.
 */
export const getBotProfile = action({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await ctx.runQuery(api.settings.getAll, { token });
    const tg = await telegramConfigForAction(ctx);
    if (!tg.token) {
      return { ok: false as const, detail: "لا يوجد توكن بوت — أضفه أولاً" };
    }
    try {
      const get = async (method: string) => {
        const res = await fetch(`https://api.telegram.org/bot${tg.token}/${method}`);
        const data = (await res.json().catch(() => ({}))) as any;
        return data?.ok ? data.result : null;
      };
      const [me, desc, shortDesc] = await Promise.all([
        get("getMe"),
        get("getMyDescription"),
        get("getMyShortDescription"),
      ]);
      return {
        ok: true as const,
        username: me?.username ?? "",
        name: me?.first_name ?? "",
        description: desc?.description ?? "",
        shortDescription: shortDesc?.short_description ?? "",
      };
    } catch (err: any) {
      return { ok: false as const, detail: `تعذّر الاتصال: ${err?.message ?? String(err)}` };
    }
  },
});

/**
 * ✏️ تطبيق هوية البوت عبر Bot API مباشرةً — بلا المرور على BotFather إطلاقاً.
 *
 * ✅ **لا يلمس التوكن إطلاقاً**: توثيق تيليجرام الرسمي ينصّ على أن التوكن
 *    لا يُبطَل إلا بأمر `revokeWebhookToken` (أو `/revoke` في BotFather).
 *    `setMyName` / `setMyDescription` / `setMyShortDescription` تغيّر نصّ العرض
 *    فقط، ولا علاقة لها بالتوكن ولا بصلاحيات البوت في القناة.
 *
 * **الحقل الفارغ أو الغائب = لا نغيّره إطلاقاً** (عكس الإرسال الفارغ الذي
 *  كان سيمسح النصّ من تيليجرام). زر «قراءة الهوية الحالية» يملأ الحقول،
 *  فمن أراد التعديل يكتب فوق ما يريد فقط ويترك الباقي.
 */
export const setBotProfile = action({
  args: {
    token: v.string(),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    shortDescription: v.optional(v.string()),
  },
  handler: async (ctx, { token, name, description, shortDescription }) => {
    await ctx.runQuery(api.settings.getAll, { token });
    const tg = await telegramConfigForAction(ctx);
    if (!tg.token) {
      return { ok: false as const, detail: "لا يوجد توكن بوت — أضفه أولاً" };
    }

    // نتجاهل الفارغ مسبقاً حتى لا يُرسَل نصٌّ فارغ يمسح ما هو موجود.
    const wanted: [string, string | undefined, number][] = [
      ["الاسم", name?.trim() || undefined, BOT_PROFILE_LIMITS.name],
      ["الوصف", description?.trim() || undefined, BOT_PROFILE_LIMITS.description],
      ["الوصف القصير", shortDescription?.trim() || undefined, BOT_PROFILE_LIMITS.shortDescription],
    ];
    for (const [label, value, max] of wanted) {
      if (value !== undefined && value.length > max) {
        return {
          ok: false as const,
          detail: `${label} يتجاوز الحد (${value.length}/${max} حرف) — اختصره ثم أعد المحاولة`,
        };
      }
    }

    const results: { field: string; ok: boolean; detail: string }[] = [];
    const [nameV, descV, shortV] = wanted.map((w) => w[1]);
    if (nameV !== undefined) {
      const r = await callBotApi(tg.token, "setMyName", { name: nameV });
      results.push({ field: "الاسم", ...r });
    }
    if (descV !== undefined) {
      const r = await callBotApi(tg.token, "setMyDescription", { description: descV });
      results.push({ field: "الوصف", ...r });
    }
    if (shortV !== undefined) {
      const r = await callBotApi(tg.token, "setMyShortDescription", {
        short_description: shortV,
      });
      results.push({ field: "الوصف القصير", ...r });
    }
    if (results.length === 0) {
      return {
        ok: false as const,
        detail: "كل الحقول فارغة — اضغط «قراءة الهوية الحالية» أولاً ثم عدّل ما تريد فقط.",
      };
    }
    const allOk = results.every((r) => r.ok);
    if (allOk) {
      // 🛡️ حفظ النص المعتمد كمرجع لدرع الهوية: أي تغيير خارجي لاحق يُكتشف
      // ويُستعاد تلقائياً من قِبل `guardBotProfile` (دورة كل 3 ساعات).
      await ctx.runMutation(internal.channelKeys.saveProfileGuardPartial, {
        name: nameV ?? null,
        description: descV ?? null,
        shortDescription: shortV ?? null,
      });
    }
    return { ok: allOk, results };
  },
});

/**
 * 🩪 اختبار حي للمفاتيح بعد حفظها — يتحقق فعلاً من إمكانية النشر:
 *  • تيليجرام: getMe للبوت + getChat للقناة (وهل البوت مشرف فيها؟)
 *  • يوتيوب:   جلب توكن وصول حقيقي من refresh token (بلا رفع أي فيديو)
 * ولا تُعرض أي قيمة سرّية في النتيجة — فقط الحالة والسبب بالعربية.
 */
export const test = action({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    // 🔐 الأفعال لا تصل لقاعدة البيانات، فنتحقق من الجلسة عبر استعلام
    // محمي (requireAdmin في settings.getAll) قبل أي طلب خارجي.
    await ctx.runQuery(api.settings.getAll, { token });

    // ── تيليجرام ───────────────────────────────────────────────
    const tg = await telegramConfigForAction(ctx);
    if (!tg.token) {
      return {
        ok: false,
        telegram: { ok: false, detail: "لا يوجد توكن بوت — أضفه هنا أو في TELEGRAM_BOT_TOKEN" },
        youtube: { ok: false, detail: "لم يُختبر" },
      };
    }
    let tgResult: { ok: boolean; detail: string };
    try {
      const meRes = await fetch(`https://api.telegram.org/bot${tg.token}/getMe`);
      const me = (await meRes.json().catch(() => ({}))) as any;
      if (!me?.ok) {
        tgResult = { ok: false, detail: `البوت رفض التوكن: ${me?.description ?? "توكن غير صالح"}` };
      } else {
        const chat = tg.chatIds[0];
        const chatRes = await fetch(
          `https://api.telegram.org/bot${tg.token}/getChat?chat_id=${encodeURIComponent(chat)}`
        );
        const chatData = (await chatRes.json().catch(() => ({}))) as any;
        if (chatData?.ok) {
          tgResult = {
            ok: true,
            detail: `البوت @${me.result.username} مشرف في القناة «${chatData.result.title ?? chat}» — النشر يعمل${tg.tokenSource === "env" ? " (التوكن من متغير البيئة)" : " (التوكن من اللوحة)"}`,
          };
        } else {
          tgResult = {
            ok: false,
            detail: `البوت @${me.result.username} يعمل، لكنه ليس مشرفاً في ${chat}: ${chatData?.description ?? "راجع الصلاحيات"}`,
          };
        }
      }
    } catch (err: any) {
      tgResult = { ok: false, detail: `تعذر الاتصال بواجهة تلجرام: ${err?.message ?? String(err)}` };
    }

    // ── يوتيوب ─────────────────────────────────────────────────
    const yt = await youTubeConfigForAction(ctx);
    let ytResult: { ok: boolean; detail: string };
    if (!yt.ready) {
      ytResult = { ok: false, detail: `مفاتيح ناقصة: ${yt.missing.join(" · ")}` };
    } else {
      try {
        const res = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: yt.clientId,
            client_secret: yt.clientSecret,
            refresh_token: yt.refreshToken,
            grant_type: "refresh_token",
          }),
        });
        const data = (await res.json().catch(() => ({}))) as any;
        ytResult = res.ok && data?.access_token
          ? { ok: true, detail: "رمز التحديث صالح — رفع الفيديوهات إلى يوتيوب يعمل" }
          : {
              ok: false,
              detail: `رمز التحديث مرفوض: ${data?.error_description ?? data?.error ?? "تحقق من المفاتيح"}`,
            };
      } catch (err: any) {
        ytResult = { ok: false, detail: `تعذر الاتصال بجوجل: ${err?.message ?? String(err)}` };
      }
    }

    return { ok: tgResult.ok || ytResult.ok, telegram: tgResult, youtube: ytResult };
  },
});

// ── 🛡️ درع هوية البوت — كشف أي تعديل خارجي وإعادة النص المعتمد ───────────────
//
// المشكلة التي يحلّها: وصف البوت (الاسم/الوصف/الوصف القصير) تغيّر مراراً
// بلا علم الإدارة إلى محتوى مخلّ/روابط إباحية — أي أن توكن البوت مستخدَم من
// طرف آخر. الدرع يعمل بثلاث طبقات:
//   1) كل تغيير ناجح من اللوحة يُحفظ كـ«نص معتمد» (مرجع).
//   2) دورة كل 3 ساعات تقارن النص الحي في تيليجرام بالمرجع.
//   3) أي انحراف يُعاد تلقائياً إلى النص المعتمد، وتُسجَّل الحالة للوحة.

const PROFILE_GUARD_KEY = "telegramProfileGuard";
const PROFILE_GUARD_STATUS_KEY = "telegramProfileGuardStatus";

type ProfileGuardExpectation = {
  name: string;
  description: string;
  shortDescription: string;
  savedAt: number;
};

/**
 * النص المعتمد الافتراضي لهوية البوت — يُستعمل لتنقية الوصف فوراً إذا انحرف
 * ولم يكن هناك مرجع محفوظ (أول تشغيل بعد تخريب). قيمه مطابقة حرفياً لـ
 * config/bot-profile.approved.json الذي يستخدمه درع CI — عدّلهما معاً.
 */
export const SAFE_BOT_PROFILE = {
  name: "ViP Yemen",
  description:
    "منصة ViP Yemen للتوظيف والعقارات والتسويق الإلكتروني والبرمجيات — انشر طلباتك، اعرض خدماتك، وتابع العروض والتحديثات اليومية. الموقع الرسمي: vi-p-yemen.vercel.app",
  shortDescription: "توظيف · عقارات · تسويق · برمجيات",
};

/** أنماط تدل على تخريب الهوية: محتوى إباحي أو روابط تقصير/توجيه مشبوهة. */
const TAMPER_PATTERNS: RegExp[] = [
  /\b(porn|porno|xxx|nsfw|adult[_ -]?content|camgirl|onlyfans|escort)\b/i,
  /(إباح|اباح|سكس|عاري|عارية|взросл|成人)/,
  /\b(bit\.ly|tinyurl|t\.co\/|goo\.gl|cutt\.ly|rb\.gy|is\.gd|shorturl|shorten\.az)\b/i,
];

/** يعيد وصف الانحراف إن كان النص يحمل علامة تخريب، وإلا null. */
function detectTamper(text: string): string | null {
  for (const re of TAMPER_PATTERNS) {
    if (re.test(text)) return `محتوى يطابق نمط تخريب (${re.source.slice(0, 40)})`;
  }
  return null;
}

/** قراءة النص المعتمد المحفوظ (داخلي — بلا تحقق جلسة، للدورة الدورية). */
export const getProfileGuard = internalQuery({
  args: {},
  handler: async (ctx) => {
    const raw = await readSetting(ctx, PROFILE_GUARD_KEY);
    if (!raw) return { expectation: null as ProfileGuardExpectation | null };
    try {
      const parsed = JSON.parse(raw) as ProfileGuardExpectation;
      return { expectation: parsed };
    } catch {
      return { expectation: null };
    }
  },
});

/** دمج حقول مطبَّقة من اللوحة داخل النص المعتمد (يُستدعى من setBotProfile). */
export const saveProfileGuardPartial = internalMutation({
  args: {
    name: v.union(v.string(), v.null()),
    description: v.union(v.string(), v.null()),
    shortDescription: v.union(v.string(), v.null()),
  },
  handler: async (ctx, { name, description, shortDescription }) => {
    const raw = await readSetting(ctx, PROFILE_GUARD_KEY);
    let base: ProfileGuardExpectation = { name: "", description: "", shortDescription: "", savedAt: 0 };
    try {
      if (raw) base = { ...base, ...(JSON.parse(raw) as ProfileGuardExpectation) };
    } catch {
      /* ملف تالف — نبدأ من فارغ */
    }
    const next: ProfileGuardExpectation = {
      name: name ?? base.name,
      description: description ?? base.description,
      shortDescription: shortDescription ?? base.shortDescription,
      savedAt: Date.now(),
    };
    const existing = await ctx.db
      .query("settings")
      .withIndex("by_key", (q: any) => q.eq("key", PROFILE_GUARD_KEY))
      .first();
    const value = JSON.stringify(next);
    if (existing) await ctx.db.patch(existing._id, { value });
    else await ctx.db.insert("settings", { key: PROFILE_GUARD_KEY, value });
    await saveGuardStatus(ctx, {
      state: "baselined",
      detail: "حُفظ النص المعتمد بعد تعديل من لوحة التحكم",
      checkedAt: Date.now(),
    });
    return { ok: true };
  },
});

async function saveGuardStatus(
  ctx: DbCtx,
  status: {
    state: string;
    detail: string;
    checkedAt: number;
    restoredFields?: string[];
  }
): Promise<void> {
  const value = JSON.stringify(status);
  const existing = await ctx.db
    .query("settings")
    .withIndex("by_key", (q: any) => q.eq("key", PROFILE_GUARD_STATUS_KEY))
    .first();
  if (existing) await ctx.db.patch(existing._id, { value });
  else await ctx.db.insert("settings", { key: PROFILE_GUARD_STATUS_KEY, value });
}

export const saveProfileGuardStatus = internalMutation({
  args: {
    state: v.string(),
    detail: v.string(),
    checkedAt: v.number(),
    restoredFields: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    await saveGuardStatus(ctx, args);
    return { ok: true };
  },
});

/**
 * 🔍 دورة درع الهوية (كل 3 ساعات من crons.ts):
 * تقارن نص البوت الحي بالنص المعتمد، فإن انحرف (تعديله من طرف ثالث أو
 * تغيّره تيليجرام) تُعيد النص المعتمد فوراً وتُسجّل الحالة للوحة التحكم.
 * إن لم يوجد نص معتمد بعد، تُعتمد النص الحالي فقط إذا كان نظيفاً.
 */
export const guardBotProfile = internalAction({
  args: {},
  handler: async (ctx): Promise<{ ok: boolean; state: string; detail: string }> => {
    const tg = await telegramConfigForAction(ctx);
    if (!tg.token) {
      return { ok: true, state: "skipped", detail: "لا يوجد توكن بوت — لم يُفحص شيء" };
    }

    const { expectation } = await ctx.runQuery(internal.channelKeys.getProfileGuard, {});

    const get = async (method: string) => {
      const res = await fetch(`https://api.telegram.org/bot${tg.token}/${method}`);
      const data = (await res.json().catch(() => ({}))) as any;
      return data?.ok ? data.result : null;
    };
    let live: { name: string; description: string; shortDescription: string };
    try {
      const [me, desc, shortDesc] = await Promise.all([
        get("getMe"),
        get("getMyDescription"),
        get("getMyShortDescription"),
      ]);
      live = {
        name: me?.first_name ?? "",
        description: desc?.description ?? "",
        shortDescription: shortDesc?.short_description ?? "",
      };
    } catch (err: any) {
      return {
        ok: false,
        state: "error",
        detail: `تعذّر الاتصال بتيليجرام: ${err?.message ?? String(err)}`,
      };
    }

    const suspicious =
      detectTamper(live.name) ?? detectTamper(live.description) ?? detectTamper(live.shortDescription);

    if (!expectation) {
      // لا مرجع بعد: نعتمد النص الحالي فقط إن كان نظيفاً.
      if (suspicious) {
        // 🔴 تنقية فورية: وصف منحرف بلا مرجع محفوظ → نُعيد النص المعتمد
        // الافتراضي بدل ترك المحتوى المخلّ ظاهراً لمن يفتح البوت.
        const restored: string[] = [];
        if (live.name !== SAFE_BOT_PROFILE.name) {
          const r = await callBotApi(tg.token, "setMyName", { name: SAFE_BOT_PROFILE.name });
          if (r.ok) restored.push("الاسم");
        }
        if (live.description !== SAFE_BOT_PROFILE.description) {
          const r = await callBotApi(tg.token, "setMyDescription", {
            description: SAFE_BOT_PROFILE.description,
          });
          if (r.ok) restored.push("الوصف");
        }
        if (live.shortDescription !== SAFE_BOT_PROFILE.shortDescription) {
          const r = await callBotApi(tg.token, "setMyShortDescription", {
            short_description: SAFE_BOT_PROFILE.shortDescription,
          });
          if (r.ok) restored.push("الوصف القصير");
        }
        if (restored.length > 0) {
          await ctx.runMutation(internal.channelKeys.saveProfileGuardPartial, {
            name: SAFE_BOT_PROFILE.name,
            description: SAFE_BOT_PROFILE.description,
            shortDescription: SAFE_BOT_PROFILE.shortDescription,
          });
        }
        const detail =
          `🔴 كُشف وصف منحرف (${suspicious}) — أُعيد النص المعتمد (${restored.join(" و ") || "تعذّرت الإعادة"})` +
          " — إن تكرر فعِّل إبطال توكن البوت من @BotFather ثم حدّث TELEGRAM_BOT_TOKEN";
        await ctx.runMutation(internal.channelKeys.saveProfileGuardStatus, {
          state: restored.length ? "sanitized" : "sanitize_failed",
          detail,
          checkedAt: Date.now(),
          restoredFields: restored,
        });
        return { ok: restored.length > 0, state: restored.length ? "sanitized" : "sanitize_failed", detail };
      }
      await ctx.runMutation(internal.channelKeys.saveProfileGuardPartial, {
        name: live.name,
        description: live.description,
        shortDescription: live.shortDescription,
      });
      return { ok: true, state: "baselined", detail: "اعتُمد النص الحالي كمرجع للدرع" };
    }

    const drifted: string[] = [];
    if (expectation.name && live.name !== expectation.name) drifted.push("الاسم");
    if (expectation.description && live.description !== expectation.description)
      drifted.push("الوصف");
    if (expectation.shortDescription && live.shortDescription !== expectation.shortDescription)
      drifted.push("الوصف القصير");

    if (drifted.length === 0) {
      const detail = "مطابق ✅ — الوصف مطابق للنص المعتمد";
      await ctx.runMutation(internal.channelKeys.saveProfileGuardStatus, {
        state: "ok",
        detail,
        checkedAt: Date.now(),
      });
      return { ok: true, state: "ok", detail };
    }

    // انحراف → إعادة النص المعتمد فوراً.
    const restored: string[] = [];
    if (expectation.name && live.name !== expectation.name) {
      const r = await callBotApi(tg.token, "setMyName", { name: expectation.name });
      if (r.ok) restored.push("الاسم");
    }
    if (expectation.description && live.description !== expectation.description) {
      const r = await callBotApi(tg.token, "setMyDescription", { description: expectation.description });
      if (r.ok) restored.push("الوصف");
    }
    if (expectation.shortDescription && live.shortDescription !== expectation.shortDescription) {
      const r = await callBotApi(tg.token, "setMyShortDescription", {
        short_description: expectation.shortDescription,
      });
      if (r.ok) restored.push("الوصف القصير");
    }

    const detail =
      `تم كشف تعديل غير مصرّح به في ${drifted.join(" و ")} — أُعيد النص المعتمد` +
      (restored.length ? ` (${restored.join(" و ")})` : "") +
      (restored.length === 0 ? " — تعذّرت الإعادة، راجع توكن البوت في @BotFather وألغِ ربطه" : "");
    await ctx.runMutation(internal.channelKeys.saveProfileGuardStatus, {
      state: restored.length ? "restored" : "restore_failed",
      detail,
      checkedAt: Date.now(),
      restoredFields: restored,
    });
    return { ok: restored.length > 0, state: restored.length ? "restored" : "restore_failed", detail };
  },
});

/** حالة الدرع للوحة التحكم (للمدير فقط). */
export const getGuardStatus = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const raw = await readSetting(ctx, PROFILE_GUARD_STATUS_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as {
        state: string;
        detail: string;
        checkedAt: number;
        restoredFields?: string[];
      };
    } catch {
      return null;
    }
  },
});