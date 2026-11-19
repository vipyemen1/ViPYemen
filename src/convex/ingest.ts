/**
 * 🌐 محرك النسخ الآلي من المصادر الخارجية (External Ingestion Engine)
 *
 * ⚖️ سياسة المصادر (لا تخمين، ولا تجريب على مصدر لا يسمح):
 *   • لا نُشغّل أي مصدر إلا إذا كان:
 *       1) مسموحاً في `robots.txt` للصفحات التي نقرأها،
 *       2) ويقدّم بيانات منظّمة قابلة للقراءة (JSON-LD أو HTML مُخدَّم من السيرفر).
 *   • ⛔ مستثنى نهائياً (خطر حظر أو بيانات غير متاحة نظاماً):
 *       - فيسبوك / واتساب / إنستغرام: لا نسخ آلي بلا Graph API رسمي وموافقة
 *         صاحب الصفحة — أي محاولة تعرّض حساب المنصة للحظر (القسم ٥.٥).
 *       - متاجر Google Play / App Store: لا صفحة ويب قابلة للقراءة.
 *       - OpenSooq: robots.txt يحجب المسارات المطلوبة ويشترط اتفاقية استخدام.
 *       - حراج اليمن (hrajye) والحراج اليمني (alharajyemen): المحتوى يُبنى في
 *         المتصفح عبر `/api/` المحجوب في robots → لا قراءة مشروعة.
 *     هذه المصادر تبقى مُسجّلة في «المصادر» بحالة «لا يدعم السحب الآلي»،
 *     ويُغطّى محتواها بمسار «أضف عرضك» اليدوي من أصحابها (والقسم ١١ يحمي الهوية).
 *
 * 🧩 المعمارية:
 *   Adapter لكل مصدر → عناصر مُوحَّدة (`ingestParsers.ts` الخالص) → `upsertItems`
 *   (منع تكرار ببصمة `externalKey`) → منشور عام في `submissions` → أرشفة في
 *   قناة تيليجرام (وسائط + بيانات) → دورة `platformExpiry` تتولى الإخفاء
 *   الآلي بعد انتهاء المدة (٧ أيام بعد «تم البيع/انتهى»).
 *
 * 🔐 إخفاء الهوية (القسم ١١): اسم المصدر ورابطه يُخزَّنان في الحقول الداخلية
 * فقط (`internalSourceRef` / `sourceUrl` / `sourceId`) وهذه ليست ضمن
 * `PUBLIC_FIELDS`؛ ولا تُكتب أي إشارة للمصدر داخل `fields` العام.
 *
 * 💰 حماية الخطة المجانية:
 *   • Cron كل ٣ ساعات كحد أقصى (٨ دورات/يوم) و٣ مصادر كحد أقصى في الدورة.
 *   • ٨ عناصر لكل مصدر لكل دورة، وفحص بقاء عنصرين فقط لكل دورة.
 *   • الشبكة تحدث داخل الـ action نفسه (لا تُحتسب استدعاءات Convex لكل طلب).
 *   • لا full scans: كل الاستعلامات عبر فهارس (`by_externalKey`, `by_source`).
 */
import { action, internalAction, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { internal } from "./_generated/api";
import { requireAdmin } from "./auth";
import { telegramConfigForAction } from "./channelKeys";
import { computeExpiry } from "./platformExpiry";
import {
  cleanText,
  parseAlaqaryaOffer,
  parseJobLinks,
  parseJobPosting,
  parseOfferLinks,
  parsePropertyListing,
  parseSitemapLocs,
  parseYemenHr,
  extractPublisherContact,
  type IngestedItem,
} from "./ingestParsers";
import {
  CATALOG,
  CATALOG_SIZE,
  FACEBOOK_FALLBACK_ENV,
  FACEBOOK_TOKENS_ENV,
  catalogKeyFor,
} from "./ingestCatalog";
import { registerContactRequest } from "./requests";

// ────────────────────────────────────────────────────────────────────────
// ضوابط التشغيل (كلها في مكان واحد — بلا أرقام سحرية)
// ────────────────────────────────────────────────────────────────────────

/** هوية الزاحف المعلنة (شفافية كاملة + بريد تواصل للاستفسار/الإيقاف). */
const BOT_UA =
  "ViPYemenBot/1.0 (+https://vipyemen.onrender.com; +mailto:ViPYemen1@outlook.com)";

/** أقصى عدد عناصر نأخذها من مصدر واحد في الدورة الواحدة. */
export const PER_SOURCE_CAP = 8;
/** أقصى عدد مصادر تُزامَن في دورة واحدة (منع الانفجارات). */
export const PER_RUN_SOURCES = 3;
/** أقصى عدد إعلانات نفحص بقاءها (404/410) في الدورة. */
const ALIVE_CHECK_CAP = 2;
/** أقصى عدد رسائل أرشفة تُرسل إلى تيليجرام في الدورة. */
const ARCHIVE_CAP = 3;
/** مهلة أي طلب شبكة. */
const FETCH_TIMEOUT_MS = 15_000;
/** فاصل مهذّب بين الطلبات المتتالية لنفس المضيف. */
const HOST_DELAY_MS = 400;
/** مدة بقاء الإعلان المنسوخ على واجهة المنصة ما دام قائماً في مصدره. */
export const VISIBLE_DAYS_WHILE_LISTED = 30;
/** مدة الإخفاء بعد اكتشاف انتهاء/بيع الإعلان في مصدره (القسم ٤.هـ). */
export const VISIBLE_DAYS_AFTER_GONE = 7;

// 🌐 نطاق حيّ ومُتحقَّق (vi-p-yemen.vercel.app غير مُسجّل حالياً — الروابط الميتة
// تُرفض في Google Play وتُفشل تجربة المستخدم).
const PLATFORM_BASE = "https://vipyemen.onrender.com";

// ────────────────────────────────────────────────────────────────────────
// شبكة (مهلة + احترام 429/503 بمحاولة واحدة) — بلا مكتبات خارجية
// ────────────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchText(url: string, attempt = 0): Promise<{ status: number; body: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      headers: {
        "User-Agent": BOT_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ar,en;q=0.7",
      },
      signal: controller.signal,
    });
    const body = res.ok ? await res.text() : "";
    if ((res.status === 429 || res.status === 503) && attempt < 1) {
      clearTimeout(timer);
      await sleep(2000);
      return fetchText(url, attempt + 1);
    }
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}

// ────────────────────────────────────────────────────────────────────────
// Adapters (المصادر المُتحقَّق منها فعلياً — انظر ingestParsers.ts)
// ────────────────────────────────────────────────────────────────────────

type Adapter = {
  key: string;
  /** أسماء المضيفين الذين يخدمهم هذا الـ Adapter. */
  hosts: string[];
  category: "jobs" | "real_estate" | "emarket";
  type: string;
  label: string;
  /** إن كان يحتاج مفتاح API: اسم متغيّر البيئة (البوابة التلقائية). */
  secretEnvVar?: string;
  run: (limit: number, source?: { url?: string; mode?: string }) => Promise<IngestedItem[]>;
};

const yemenHrAdapter: Adapter = {
  key: "yemenhr",
  hosts: ["yemenhr.com"],
  category: "jobs",
  type: "employer",
  label: "Yemen HR — إعلانات وظائف",
  async run(limit) {
    const { status, body } = await fetchText("https://yemenhr.com/jobs");
    if (status !== 200) throw new ConvexError(`المصدر ردّ بحالة ${status}`);
    return parseYemenHr(body, limit);
  },
};

const alYemenAdapter: Adapter = {
  key: "alyemen",
  hosts: ["al-yemen.com"],
  category: "jobs",
  type: "employer",
  label: "باب اليمن — إعلانات وظائف",
  async run(limit) {
    const { status, body } = await fetchText("https://al-yemen.com/jobs/");
    if (status !== 200) throw new ConvexError(`المصدر ردّ بحالة ${status}`);
    const paths = parseJobLinks(body, limit);
    const items: IngestedItem[] = [];
    for (const path of paths) {
      await sleep(HOST_DELAY_MS);
      try {
        const detail = await fetchText(`https://al-yemen.com${path}`);
        if (detail.status !== 200) continue;
        const item = parseJobPosting(detail.body, `https://al-yemen.com${path}`);
        if (item) items.push(item);
      } catch {
        // فشل جزئي في عنصر واحد لا يُسقط بقية الدفعة (Resilience).
      }
    }
    return items;
  },
};

const sakankAdapter: Adapter = {
  key: "sakank",
  hosts: ["sakank.com"],
  category: "real_estate",
  type: "owner",
  label: "سكنك — عروض عقارية",
  async run(limit) {
    const { status, body } = await fetchText("https://sakank.com/sitemap-properties.xml");
    if (status !== 200) throw new ConvexError(`خريطة الموقع ردّت بحالة ${status}`);
    // النُسخ العربية فقط (النسخة الإنجليزية صفحة مكرّرة لنفس العقار).
    const urls = parseSitemapLocs(body)
      .filter((u) => /\/ar\/property\//.test(u.loc))
      .sort((a, b) => String(b.lastmod ?? "").localeCompare(String(a.lastmod ?? "")))
      .slice(0, limit);
    const items: IngestedItem[] = [];
    for (const entry of urls) {
      await sleep(HOST_DELAY_MS);
      try {
        const detail = await fetchText(entry.loc);
        if (detail.status !== 200) continue;
        const item = parsePropertyListing(detail.body, entry.loc, entry.lastmod);
        if (item) items.push(item);
      } catch {
        // فشل جزئي مقبول.
      }
    }
    return items;
  },
};

const alaqaryaAdapter: Adapter = {
  key: "alaqarya",
  hosts: ["ye.alaqarya.com"],
  category: "real_estate",
  type: "owner",
  label: "العقارية.كوم — عروض عقارية",
  async run(limit) {
    const base = "https://ye.alaqarya.com";
    const { status, body } = await fetchText(`${base}/ar/offers`);
    if (status !== 200) throw new ConvexError(`المصدر ردّ بحالة ${status}`);
    const paths = parseOfferLinks(body, limit);
    const items: IngestedItem[] = [];
    for (const path of paths) {
      await sleep(HOST_DELAY_MS);
      try {
        const detail = await fetchText(`${base}${path}`);
        if (detail.status !== 200) continue;
        const item = parseAlaqaryaOffer(detail.body, `${base}${path}`);
        if (item) items.push(item);
      } catch {
        // فشل جزئي مقبول.
      }
    }
    return items;
  },
};

// ── فيسبوك: رسمي فقط (Graph API) وبمفتاح صريح ─────────────────────────

/** معرّف الصفحة من رابطها (username أو profile.php?id=… أو منشور). */
export function facebookPageId(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const byId = /[?&]id=(\d{6,})/.exec(url)?.[1];
  if (byId) return byId;
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    const first = parts[0];
    if (!first || ["profile.php", "share", "posts", "groups"].includes(first)) return undefined;
    return first;
  } catch {
    return undefined;
  }
}

/** توكن الصفحة: خريطة JSON في الأسرار، ثم توكن احتياطي عام. */
export function pageTokenFor(pageId: string | undefined): string | undefined {
  const map = process.env[FACEBOOK_TOKENS_ENV]?.trim();
  if (map) {
    try {
      const parsed = JSON.parse(map) as Record<string, string>;
      const token =
        (pageId ? parsed[pageId] : undefined) ??
        parsed["*"] ??
        Object.values(parsed).find((t) => typeof t === "string" && t.length > 20);
      if (typeof token === "string" && token.trim()) return token.trim();
    } catch {
      // خريطة غير صالحة → نجرّب التوكن الاحتياطي أدناه.
    }
  }
  const fallback = process.env[FACEBOOK_FALLBACK_ENV]?.trim();
  return fallback || undefined;
}

/** هل مفتاح هذا المصدر مضبوط فعلاً؟ (بوابة التشغيل التلقائي) */
function secretPresent(adapter: Adapter, source: { url?: string }): boolean {
  if (adapter.key === "facebook_page") return Boolean(pageTokenFor(facebookPageId(source.url)));
  const name = adapter.secretEnvVar;
  if (!name) return true;
  return Boolean(process.env[name]?.trim());
}

const facebookPageAdapter: Adapter = {
  key: "facebook_page",
  hosts: ["facebook.com"],
  category: "emarket",
  type: "seller",
  label: "صفحة فيسبوك — Graph API",
  secretEnvVar: FACEBOOK_TOKENS_ENV,
  async run(limit, source) {
    const pageId = facebookPageId(source?.url);
    const token = pageTokenFor(pageId);
    if (!token) throw new ConvexError(`بانتظار مفتاح ${FACEBOOK_TOKENS_ENV}`);
    const target = encodeURIComponent(pageId ?? "me");
    const url =
      `https://graph.facebook.com/v21.0/${target}/posts?limit=${limit}` +
      `&fields=id,message,created_time,permalink_url,full_picture` +
      `&access_token=${encodeURIComponent(token)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let payload: {
      data?: { id: string; message?: string; created_time?: string; permalink_url?: string; full_picture?: string }[];
      error?: { message?: string };
    };
    try {
      const res = await fetch(url, { signal: controller.signal });
      payload = (await res.json()) as typeof payload;
      if (!res.ok || payload.error) {
        throw new ConvexError(payload.error?.message ?? `Graph API ردّ بحالة ${res.status}`);
      }
    } finally {
      clearTimeout(timer);
    }
    const items: IngestedItem[] = [];
    for (const post of payload.data ?? []) {
      const message = cleanText(post.message ?? "", 900);
      if (!message) continue;
      const title = message.split("\n")[0].slice(0, 140);
      const rest = message.slice(title.length).trim();
      items.push({
        externalId: post.id,
        title,
        description: rest || undefined,
        imageUrl: post.full_picture,
        sourceUrl: post.permalink_url ?? source?.url ?? `https://www.facebook.com/${post.id}`,
        postedAt: post.created_time ? Date.parse(post.created_time) : undefined,
      });
    }
    return items;
  },
};

// ────────────────────────────────────────────────────────────────────────
// سجل المصادر المدعومة والمستثناة (يُقرأ في اللوحة والتشغيل)
// ────────────────────────────────────────────────────────────────────────

export const ADAPTERS: Adapter[] = [
  yemenHrAdapter,
  alYemenAdapter,
  sakankAdapter,
  alaqaryaAdapter,
  facebookPageAdapter,
];

/** المصادر المستثناة صراحةً مع سبب الإستثناء (شفافية كاملة للإدارة). */
export const EXCLUDED_HOSTS: { host: string; reason: string }[] = [
  { host: "facebook.com", reason: "لا نسخ آلي — يتطلب Graph API رسمياً وموافقة صاحب الصفحة (خطر حظر)." },
  { host: "instagram.com", reason: "لا نسخ آلي — Graph API رسمي فقط." },
  { host: "wa.me", reason: "كتالوج واتساب خاص — لا يُقرأ آلياً؛ يُغطّى بمسار «أضف عرضك»." },
  { host: "whatsapp.com", reason: "قنوات ومجموعات واتساب لا تُقرأ آلياً." },
  { host: "play.google.com", reason: "متجر تطبيقات — لا محتوى إعلانات قابل للقراءة." },
  { host: "apps.apple.com", reason: "متجر تطبيقات — لا محتوى إعلانات قابل للقراءة." },
  { host: "hrajye.com", reason: "المحتوى يُبنى في المتصفح عبر /api/ المحجوب في robots.txt." },
  { host: "alharajyemen.com", reason: "المحتوى يُبنى في المتصفح؛ robots يشترط إشارات محتوى تمنع الاستخراج الآلي." },
  { host: "ye.opensooq.com", reason: "robots.txt يحجب المسارات المطلوبة ويشترط اتفاقية استخدام." },
  { host: "ye.alaqarya.com", reason: "بيانات Nuxt تُجلب من واجهة خاصة — لا صفحة منظّمة قابلة للقراءة." },
  { host: "cpfyemen.com", reason: "المحتوى يُبنى في المتصفح (Angular) — لا بيانات منظّمة متاحة." },
  { host: "aqaralyemen.com", reason: "لا بيانات منظّمة (JSON-LD) في صفحات الإعلانات." },
  { host: "yemenhrportal.com", reason: "آخر محتوى منشور 2022 — مصدر متوقف." },
  { host: "mazyemen.com", reason: "موقع تعريفي بلا قائمة إعلانات قابلة للسحب." },
];

function hostOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return undefined;
  }
}

/** اختيار الـ Adapter لمصدر: أولاً الحقل الصريح، ثم مطابقة المضيف. */
export function adapterFor(source: { adapter?: string; url?: string }): Adapter | undefined {
  if (source.adapter) {
    const byKey = ADAPTERS.find((a) => a.key === source.adapter);
    if (byKey) return byKey;
  }
  const host = hostOf(source.url);
  if (!host) return undefined;
  return ADAPTERS.find((a) => a.hosts.includes(host));
}

/** سبب استثناء المضيف إن كان ضمن القائمة المستثناة — رسالة واضحة للوحة. */
export function exclusionReason(url: string | undefined): string | undefined {
  const host = hostOf(url);
  if (!host) return undefined;
  return EXCLUDED_HOSTS.find((e) => host === e.host || host.endsWith(`.${e.host}`))?.reason;
}

// ────────────────────────────────────────────────────────────────────────
// استعلامات داخلية: المصادر المستحقة + عناصر المصدر
// ────────────────────────────────────────────────────────────────────────

/** المصادر النشطة المستحقة للمزامنة الآن (بفهرس `by_active` — بلا full scan). */
export const dueSources = internalQuery({
  args: { now: v.number(), limit: v.number() },
  handler: async (ctx, { now, limit }) => {
    const rows = await ctx.db
      .query("sources")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(50);
    const due = rows.filter((row) => {
      const adapter = adapterFor(row);
      if (!adapter) return false;
      const configured = row.syncFrequencyMinutes ?? 180;
      if (configured < 15) return false;
      // المصادر التي تحتاج مفتاحاً تُفحص مرة كل ساعة فقط (استهلاك أقل)،
      // وبقية المصادر بفترتها المضبوطة. لا تُحجز مقاعد الدورة بلا فائدة.
      const freq = adapter.secretEnvVar ? Math.min(configured, 60) : configured;
      return !row.lastSyncAt || now - row.lastSyncAt >= freq * 60_000;
    });
    // الأولوية للمصادر العاملة فعلياً (بلا مفاتيح) كي لا تتأخر عن دورتها.
    due.sort((a, b) => {
      const ga = adapterFor(a)?.secretEnvVar ? 1 : 0;
      const gb = adapterFor(b)?.secretEnvVar ? 1 : 0;
      if (ga !== gb) return ga - gb;
      return (a.lastSyncAt ?? 0) - (b.lastSyncAt ?? 0);
    });
    return due.slice(0, limit).map((row) => ({
      _id: row._id,
      name: row.name,
      url: row.url,
      adapter: row.adapter,
      category: row.category,
      mode: row.mode,
      lastSyncAt: row.lastSyncAt,
    }));
  },
});

/** عناصر مصدر واحد — للتحقق من بقائها في مصدرها (بفهرس by_source). */
export const sourceItems = internalQuery({
  args: { sourceId: v.id("sources"), limit: v.number() },
  handler: async (ctx, { sourceId, limit }) => {
    const rows = await ctx.db
      .query("submissions")
      .withIndex("by_source", (q) => q.eq("sourceId", sourceId))
      .take(limit);
    return rows
      .filter((r) => r.externalKey && r.sourceUrl)
      .map((r) => ({
        _id: r._id,
        title: r.title,
        externalKey: r.externalKey as string,
        sourceUrl: r.sourceUrl as string,
        status: r.status,
      }));
  },
});

/** مصدر واحد بالمعرّف (للمزامنة اليدوية). */
export const sourceById = internalQuery({
  args: { sourceId: v.id("sources") },
  handler: async (ctx, { sourceId }) => {
    const row = await ctx.db.get(sourceId);
    if (!row) return null;
    return {
      _id: row._id,
      name: row.name,
      url: row.url,
      adapter: row.adapter,
      category: row.category,
      mode: row.mode,
      lastSyncAt: row.lastSyncAt,
    };
  },
});

/** محادثة الإشعار المرتبطة بالمصدر (لإبلاغه بالبيع) — داخلية. */
export const sourceNotify = internalQuery({
  args: { sourceId: v.id("sources") },
  handler: async (ctx, { sourceId }) => {
    const row = await ctx.db.get(sourceId);
    if (!row) return null;
    return { name: row.name, notifyChatId: row.notifyChatId, url: row.url };
  },
});

// ────────────────────────────────────────────────────────────────────────
// كتابة العناصر (منع تكرار ببصمة + تمديد المدة + إحياء ما عاد للمصدر)
// ────────────────────────────────────────────────────────────────────────

/** بصمة ثابتة: معرّف الـ adapter + معرّف العنصر لدى المصدر. */
function externalKeyOf(adapterKey: string, externalId: string): string {
  return `${adapterKey}:${externalId}`;
}

/**
 * 🧬 بصمة محتوى عابرة للمصادر — تمنع نشر نفس الإعلان مرّتين حين يُ syndicate
 * من أكثر من مصدر (مثال: باب اليمن ينشر وظائف Yemen HR نفسها).
 * التطبيع: حروف صغيرة، إزالة التشكيل والترقيم، مسافات موحّدة.
 */
export function contentKeyOf(title: string, address?: string): string {
  const norm = (input: string) =>
    input
      .toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
  const t = norm(title);
  // العنوان المميّز يكفي: نفس الوظيفة قد تُكتب مدينة جهة العمل بالعربية في
  // مصدر وبالإنجليزية في آخر («صنعاء» / «Sana'a») فلا يصح ربط البصمة بالموقع.
  // العناوين القصيرة العامة («محاسب») تُربط بالموقع لتقليل الخلط الخاطئ.
  return t.length >= 12 ? `ck:${t}` : `ck:${t}|${norm(address ?? "")}`;
}

export const upsertItems = internalMutation({
  args: {
    sourceId: v.id("sources"),
    adapterKey: v.string(),
    category: v.string(),
    type: v.string(),
    now: v.number(),
    items: v.array(
      v.object({
        externalId: v.string(),
        title: v.string(),
        description: v.optional(v.string()),
        price: v.optional(v.number()),
        currency: v.optional(v.string()),
        address: v.optional(v.string()),
        company: v.optional(v.string()),
        imageUrl: v.optional(v.string()),
        sourceUrl: v.string(),
        postedAt: v.optional(v.number()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const added: {
      _id: string;
      title: string;
      price?: string;
      imageUrl?: string;
      address?: string;
    }[] = [];
    let seenOnly = 0;

    for (const item of args.items) {
      const key = externalKeyOf(args.adapterKey, item.externalId);
      const contentKey = contentKeyOf(item.title, item.address);
      const existing = await ctx.db
        .query("submissions")
        .withIndex("by_externalKey", (q) => q.eq("externalKey", key))
        .first();
      // نفس المحتوى من مصدر آخر → لا نُكرّره، نُمدّد ظهور النسخة القائمة.
      const twin = existing
        ? null
        : await ctx.db
            .query("submissions")
            .withIndex("by_contentKey", (q) => q.eq("contentKey", contentKey))
            .first();

      if (twin) {
        await ctx.db.patch(twin._id, {
          sourceSyncedAt: args.now,
          updatedAt: args.now,
          platformVisibleDays: VISIBLE_DAYS_WHILE_LISTED,
          platformExpiresAt: computeExpiry(VISIBLE_DAYS_WHILE_LISTED, args.now),
          ...(twin.status === "archived" || twin.status === "sold"
            ? {
                status: "published",
                soldAt: undefined,
                closedVia: undefined,
                publishedAt: args.now,
              }
            : {}),
        });
        seenOnly++;
        continue;
      }

      // 📇 بيانات جهة النشر تُستخرج من نص الإعلان الأصلي (العنوان/الوصف/
      // العنوان الجغرافي): اسم المتجر أو الشركة، العنوان، الأرقام، الواتساب،
      // البريد — وتُحفظ داخلية للإدارة لاستخدامها في التوثيق الفعلي.
      const contact = extractPublisherContact(
        [item.title, item.description, item.address, item.company].filter(Boolean).join("\n"),
        { company: item.company, address: item.address }
      );

      if (existing) {
        // ما زال قائماً في مصدره → تمديد الظهور وإرجاعه للواجهة إن كان أُخفي.
        await ctx.db.patch(existing._id, {
          sourceSyncedAt: args.now,
          updatedAt: args.now,
          // إكمال بيانات الناشر الناقصة فقط — لا نطمس ما صحّحته الإدارة.
          ...(existing.publisher
            ? {}
            : {
                publisher: {
                  name: contact.name,
                  address: contact.address,
                  phones: contact.phones.length ? contact.phones : undefined,
                  whatsapp: contact.whatsapp,
                  email: contact.email,
                  capturedFrom: "source_ad",
                  capturedAt: args.now,
                  evidenceUrl: item.sourceUrl,
                },
              }),
          ...(existing.verification
            ? {}
            : { verification: { state: "pending", attempts: 0 } }),
          platformVisibleDays: VISIBLE_DAYS_WHILE_LISTED,
          platformExpiresAt: computeExpiry(VISIBLE_DAYS_WHILE_LISTED, args.now),
          ...(existing.status === "archived" || existing.status === "sold"
            ? {
                status: "published",
                soldAt: undefined,
                closedVia: undefined,
                publishedAt: args.now,
              }
            : {}),
        });
        seenOnly++;
        continue;
      }

      const fields: Record<string, string> = {};
      if (item.address) fields.location = item.address;
      // 🛡️ صورة https فقط: يمنع تحذير «المحتوى المختلط» في المتصفحات وPlay
      // (ويمنع أي مخطط غير آمن مثل data: أو javascript: من التسريب للمصدر).
      const safeImage = item.imageUrl?.trim().replace(/^http:\/\//i, "https://");
      if (safeImage && /^https:\/\//i.test(safeImage)) fields.imageUrl = safeImage;

      const id = await ctx.db.insert("submissions", {
        category: args.category,
        type: args.type,
        status: "published",
        title: item.title,
        description: item.description,
        fullName: item.company ?? "إعلان منشور",
        phone: "",
        address: item.address,
        price: item.price,
        currency: item.currency,
        fields,
        phoneVerified: false,
        publisher: {
          name: contact.name,
          address: contact.address,
          phones: contact.phones.length ? contact.phones : undefined,
          whatsapp: contact.whatsapp,
          email: contact.email,
          capturedFrom: "source_ad",
          capturedAt: args.now,
          evidenceUrl: item.sourceUrl,
        },
        verification: {
          state: "pending",
          attempts: 0,
          history: [{ at: args.now, action: "ingested", by: "محرك النسخ الآلي" }],
        },
        publishedAt: args.now,
        platformVisibleDays: VISIBLE_DAYS_WHILE_LISTED,
        platformExpiresAt: computeExpiry(VISIBLE_DAYS_WHILE_LISTED, args.now),
        // 🔐 الطبقة الداخلية فقط — لا تخرج لأي واجهة عامة (القسم ١١).
        internalSourceRef: args.adapterKey,
        sourceId: args.sourceId,
        sourceUrl: item.sourceUrl,
        sourceSyncedAt: args.now,
        showSourceBadge: false,
        externalKey: key,
        contentKey,
        history: [{ at: args.now, action: "auto_ingest", by: "محرك النسخ الآلي" }],
        createdAt: args.now,
        updatedAt: args.now,
      });
      added.push({
        _id: id,
        title: item.title,
        price: item.price !== undefined ? String(item.price) : undefined,
        imageUrl: item.imageUrl,
        address: item.address,
      });
    }

    return { added, seenOnly };
  },
});

/** تسجيل نتيجة الدورة على المصدر (حالة + حصيلة) — للوحة التحكم. */
export const recordSourceRun = internalMutation({
  args: {
    sourceId: v.id("sources"),
    at: v.number(),
    status: v.string(),
    found: v.number(),
    added: v.number(),
    adapterKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.sourceId, {
      lastSyncAt: args.at,
      lastSyncStatus: args.status.slice(0, 300),
      lastFoundCount: args.found,
      lastAddedCount: args.added,
      ...(args.adapterKey ? { adapter: args.adapterKey } : {}),
      updatedAt: args.at,
    });
  },
});

/** إخفاء إعلان انتهى/بيع في مصدره وبدء عدّاد ٧ أيام قبل الأرشفة الآلية. */
export const markGone = internalMutation({
  args: { submissionId: v.id("submissions"), at: v.number(), reason: v.string() },
  handler: async (ctx, { submissionId, at, reason }) => {
    const row = await ctx.db.get(submissionId);
    if (!row || row.status === "sold") return false;
    await ctx.db.patch(submissionId, {
      status: "sold",
      soldAt: at,
      closedVia: "source",
      platformVisibleDays: VISIBLE_DAYS_AFTER_GONE,
      platformExpiresAt: computeExpiry(VISIBLE_DAYS_AFTER_GONE, at),
      updatedAt: at,
      history: [
        ...(row.history ?? []),
        { at, action: "auto_gone", by: "محرك النسخ الآلي", detail: reason.slice(0, 120) },
      ],
    });
    return true;
  },
});

// ────────────────────────────────────────────────────────────────────────
// أرشفة تيليجرام (الوسائط + البيانات) — القسم ٦.٣ و٦.٧
// ────────────────────────────────────────────────────────────────────────

type ArchivePayload = {
  title: string;
  price?: string;
  address?: string;
  imageUrl?: string;
  url: string;
  sourceName: string;
};

function archiveCaption(payload: ArchivePayload): string {
  return [
    `📌 ${payload.title}`,
    ...(payload.price ? ["", `💰 ${payload.price} ريال يمني`] : []),
    ...(payload.address ? [`📍 ${payload.address}`] : []),
    "",
    `🌐 ${PLATFORM_BASE}${payload.url}`,
    `📚 المصدر الداخلي (أرشيف): ${payload.sourceName}`,
    "",
    "#ViPYemen #أرشيف_العروض",
  ]
    .join("\n")
    .slice(0, 900);
}

async function archiveToTelegram(ctx: ActionCtx, payload: ArchivePayload): Promise<boolean> {
  const cfg = await telegramConfigForAction(ctx);
  const token = cfg.token;
  const chats = cfg.chatIds;
  if (!token || chats.length === 0) return false;
  const caption = archiveCaption(payload);
  let any = false;
  for (const chatId of chats) {
    // ١) صورة + بيانات (تيليجرام يخزّن الوسائط على خدماته → التطبيق يبقى خفيفاً).
    if (payload.imageUrl) {
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, photo: payload.imageUrl, caption }),
        });
        await res.text();
        if (res.ok) {
          any = true;
          continue;
        }
      } catch {
        // نتراجع إلى الرسالة النصية أدناه.
      }
    }
    // ٢) رسالة نصية (تعمل حتى لو رفض تيليجرام الصورة).
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: caption, disable_web_page_preview: false }),
      });
      await res.text();
      if (res.ok) any = true;
    } catch {
      // الأرشفة best-effort: فشلها لا يُفشل المزامنة.
    }
  }
  return any;
}

/**
 * 🔔 إبلاغ المصدر بأن إعلانه تم بيعه عبر ViP Yemen.
 * لا يُرسل إلا إذا ضبطت الإدارة `notifyChatId` للمصدر (خصوصية + بلا إزعاج).
 */
export const notifySourceSold = internalAction({
  args: { sourceId: v.id("sources"), title: v.string() },
  handler: async (ctx, { sourceId, title }) => {
    const meta = (await ctx.runQuery(internal.ingest.sourceNotify, { sourceId })) as {
      name: string;
      notifyChatId?: string;
    } | null;
    if (!meta?.notifyChatId) return { sent: false, reason: "لا محادثة إشعار مضبوطة" };
    const cfg = await telegramConfigForAction(ctx);
    if (!cfg.token) return { sent: false, reason: "توكن البوت غير مضبوط" };
    try {
      const res = await fetch(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: meta.notifyChatId,
          text:
            `✅ إشعار بيع عبر ViP Yemen\n` +
            `📌 ${title.slice(0, 160)}\n` +
            `تم إزالة الإعلان من واجهة المنصة لأنه لم يعد قائماً في مصدره.\n` +
            `شكراً لتعاونكم — ${PLATFORM_BASE}`,
          disable_web_page_preview: true,
        }),
      });
      await res.text();
      return { sent: res.ok, reason: res.ok ? null : `تيليجرام ردّ ${res.status}` };
    } catch (err) {
      return { sent: false, reason: String((err as Error)?.message ?? err).slice(0, 120) };
    }
  },
});

// ────────────────────────────────────────────────────────────────────────
// التشغيل
// ────────────────────────────────────────────────────────────────────────

type SourceLike = {
  _id: Id<"sources">;
  name: string;
  url?: string;
  adapter?: string;
  category?: string;
  mode?: string;
  lastSyncAt?: number;
};

type RunResult = {
  source: string;
  adapter?: string;
  found: number;
  added: number;
  gone: number;
  archived: number;
  status: string;
};

/**
 * 🧹 تنظيف تكرارات السحب السابقة (مرة واحدة، idempotent).
 * يمرّ على فهرس `by_contentKey` فقط (لا full scan) ويُبقي النسخة الأقدم.
 * الحذف يخص منشورات المحرك الآلي المكرّرة فقط — أرشيف تيليجرام لا يُمس.
 */
export const dedupeIngested = internalMutation({
  args: { limit: v.number() },
  handler: async (ctx, { limit }) => {
    // نمرّ على فهرس `by_externalKey` (منشورات المحرك فقط — لا full scan) ونُكمل
    // البصمة للمنشورات القديمة التي سُحبت قبل إضافة `contentKey`.
    const rows = await ctx.db
      .query("submissions")
      .withIndex("by_externalKey")
      .take(limit);
    const keep = new Map<string, Id<"submissions">>();
    let removed = 0;
    let backfilled = 0;
    for (const row of rows) {
      // نُعيد الحساب دائماً كي تُصحَّح أي بصمة قديمة بعد تغيّر خوارزميتها.
      const key = contentKeyOf(row.title, row.address);
      if (row.contentKey !== key) {
        await ctx.db.patch(row._id, { contentKey: key });
        backfilled++;
      }
      const first = keep.get(key);
      if (!first) {
        keep.set(key, row._id);
        continue;
      }
      await ctx.db.delete(row._id);
      removed++;
    }
    return { scanned: rows.length, removed, backfilled };
  },
});

/**
 * 🌱 تسجيل المصادر المدعومة تلقائياً — بلا أي إعداد يدوي.
 * idempotent: إن كان المصدر مسجّلاً (نشطاً أو معطّلاً) لا يُلمس إطلاقاً،
 * حتى لا تُلغى قرارات الإدارة (تعطيل/تكرار مزامنة/حذف).
 */
export const seedAutoSources = internalMutation({
  args: { at: v.number() },
  handler: async (ctx, { at }) => {
    const existing = await ctx.db.query("sources").take(300);
    // منع تكرار: مطابقة الكتالوج بالمضيف والمسار + مطابقة الاسم للعناصر المضافة يدوياً.
    const seen = new Set<string>();
    for (const row of existing) {
      const key = catalogKeyFor(row.url);
      if (key) seen.add(key);
      seen.add(`name:${row.name.trim()}`);
    }
    let created = 0;
    let activated = 0;
    for (const entry of CATALOG) {
      if (seen.has(entry.key) || seen.has(`name:${entry.name}`)) continue;
      await ctx.db.insert("sources", {
        name: entry.name,
        kind: entry.kind,
        category: entry.category,
        url: entry.url,
        notes: entry.notes ?? entry.reason,
        // المصادر اليدوية تُسجّل معطّلة (لا تستهلك دورة) وباقيها نشط.
        active: entry.mode !== "manual",
        syncFrequencyMinutes: entry.mode === "manual" ? undefined : 180,
        adapter: entry.adapter,
        mode: entry.mode,
        secretEnvVar: entry.secretEnvVar,
        blockedReason: entry.reason,
        createdBy: "كتالوج المصادر",
        createdAt: at,
        updatedAt: at,
      });
      created++;
    }
    // ترقية المصادر القائمة التي أُضيفت في الإصدار السابق لتأخذ نمط التشغيل.
    for (const row of existing) {
      const entry = CATALOG.find((c) => catalogKeyFor(c.url) === catalogKeyFor(row.url) && c.key);
      if (!entry) continue;
      if (row.mode === entry.mode && row.secretEnvVar === entry.secretEnvVar) continue;
      await ctx.db.patch(row._id, {
        mode: entry.mode,
        secretEnvVar: entry.secretEnvVar,
        blockedReason: entry.reason,
        adapter: row.adapter ?? entry.adapter,
      });
      activated++;
    }
    return { created, activated, catalog: CATALOG_SIZE };
  },
});

async function runOneSource(ctx: ActionCtx, source: SourceLike): Promise<RunResult> {
  const adapter = adapterFor(source);
  const now = Date.now();
  if (!adapter) {
    const reason =
      exclusionReason(source.url) ??
      "لا يوجد Adapter مطابق لهذا المصدر (المحتوى غير قابل للسحب الآلي).";
    await ctx.runMutation(internal.ingest.recordSourceRun, {
      sourceId: source._id,
      at: now,
      status: `⏸️ ${reason}`,
      found: 0,
      added: 0,
    });
    return { source: source.name, found: 0, added: 0, gone: 0, archived: 0, status: reason };
  }

  // 🔑 بوابة المفاتيح: مصدر يحتاج API لا يعمل ولا يفشل قبل وجود مفتاحه.
  if (adapter.secretEnvVar && !secretPresent(adapter, source)) {
    const reason = `🔑 بانتظار مفتاح ${adapter.secretEnvVar} في أسرار المستودع — سيعمل تلقائياً بعد إضافته.`;
    await ctx.runMutation(internal.ingest.recordSourceRun, {
      sourceId: source._id,
      at: now,
      status: reason,
      found: 0,
      added: 0,
      adapterKey: adapter.key,
    });
    return { source: source.name, adapter: adapter.key, found: 0, added: 0, gone: 0, archived: 0, status: reason };
  }

  let items: IngestedItem[] = [];
  try {
    items = await adapter.run(PER_SOURCE_CAP, { url: source.url, mode: source.mode });
  } catch (err) {
    const message = String((err as Error)?.message ?? err).slice(0, 200);
    await ctx.runMutation(internal.ingest.recordSourceRun, {
      sourceId: source._id,
      at: now,
      status: `⚠️ فشل السحب: ${message}`,
      found: 0,
      added: 0,
      adapterKey: adapter.key,
    });
    return {
      source: source.name,
      adapter: adapter.key,
      found: 0,
      added: 0,
      gone: 0,
      archived: 0,
      status: message,
    };
  }

  const res = (await ctx.runMutation(internal.ingest.upsertItems, {
    sourceId: source._id,
    adapterKey: adapter.key,
    category: adapter.category,
    type: adapter.type,
    now,
    items,
  })) as {
    added: { _id: string; title: string; price?: string; imageUrl?: string; address?: string }[];
    seenOnly: number;
  };

  // 🔍 التحقق من بقاء إعلانات سابقة: 404/410 = انتهى/بيع في مصدره.
  let gone = 0;
  const seenKeys = new Set(items.map((i) => externalKeyOf(adapter.key, i.externalId)));
  const stored = (await ctx.runQuery(internal.ingest.sourceItems, {
    sourceId: source._id,
    limit: 40,
  })) as {
    _id: Id<"submissions">;
    title: string;
    externalKey: string;
    sourceUrl: string;
    status: string;
  }[];
  const candidates = stored
    .filter((row) => row.status === "published" && !seenKeys.has(row.externalKey))
    .slice(0, ALIVE_CHECK_CAP);
  for (const row of candidates) {
    try {
      await sleep(HOST_DELAY_MS);
      const probe = await fetchText(row.sourceUrl);
      if (probe.status === 404 || probe.status === 410) {
        const ok = await ctx.runMutation(internal.ingest.markGone, {
          submissionId: row._id,
          at: now,
          reason: `المصدر ردّ ${probe.status} — الإعلان لم يعد قائماً`,
        });
        if (ok) {
          gone++;
          // 🔔 إبلاغ المصدر بأن الإعلان تم بيعه عبر ViP Yemen (best-effort).
          try {
            await ctx.runAction(internal.ingest.notifySourceSold, {
              sourceId: source._id,
              title: row.title,
            });
          } catch {
            // لا يُفشل المزامنة.
          }
        }
      }
    } catch {
      // تعذّر الفحص الآن — نُبقي الإعلان ولا نحذف بناءً على تخمين.
    }
  }

  // 🗄️ أرشفة الجديد في قناة تيليجرام (وسائط + بيانات) — بحد أقصى ٣/دورة.
  let archived = 0;
  for (const row of res.added.slice(0, ARCHIVE_CAP)) {
    try {
      const ok = await archiveToTelegram(ctx, {
        title: row.title,
        price: row.price,
        address: row.address,
        imageUrl: row.imageUrl,
        url: `/${adapter.category}`,
        sourceName: adapter.key,
      });
      if (ok) archived++;
    } catch {
      // best-effort
    }
  }

  const status =
    `${res.added.length} جديد · ${res.seenOnly} قائم` +
    (gone ? ` · ${gone} انتهى` : "") +
    (archived ? ` · ${archived} أُرشف` : "");
  await ctx.runMutation(internal.ingest.recordSourceRun, {
    sourceId: source._id,
    at: now,
    status,
    found: items.length,
    added: res.added.length,
    adapterKey: adapter.key,
  });

  return {
    source: source.name,
    adapter: adapter.key,
    found: items.length,
    added: res.added.length,
    gone,
    archived,
    status,
  };
}

/**
 * الدورة الآلية — تُستدعى من cron كل ٣ ساعات (٣ مصادر كحد أقصى لكل دورة).
 * لا ترمي استثناءً أبداً: أي فشل يُسجَّل على المصدر ويُكمَل الباقي.
 */
export const runAll = internalAction({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    await ctx.runMutation(internal.ingest.seedAutoSources, { at: now });
    // 🧹 تنظيف تكرارات السحب السابقة قبل كل دورة (٣٠٠ صفاً كحد أقصى).
    try {
      await ctx.runMutation(internal.ingest.dedupeIngested, { limit: 300 });
    } catch {
      // تنظيف best-effort — لا يُفشل المزامنة.
    }
    const sources = (await ctx.runQuery(internal.ingest.dueSources, {
      now,
      limit: 20,
    })) as SourceLike[];
    const results: RunResult[] = [];
    let ran = 0;
    for (const source of sources) {
      if (ran >= PER_RUN_SOURCES) break;
      const adapter = adapterFor(source);
      if (!adapter) continue;
      // المصادر المنتظرة لمفتاح تُسجّل حالتها ولا تستهلك مقاعد الدورة.
      if (adapter.secretEnvVar && !secretPresent(adapter, source)) {
        await runOneSource(ctx, source);
        continue;
      }
      ran++;
      try {
        results.push(await runOneSource(ctx, source));
      } catch (err) {
        results.push({
          source: source.name,
          found: 0,
          added: 0,
          gone: 0,
          archived: 0,
          status: `⚠️ ${String((err as Error)?.message ?? err).slice(0, 160)}`,
        });
      }
    }
    if (results.length > 0) {
      console.log(`[Ingest] دورة اكتملت: ${JSON.stringify(results)}`);
    }
    return { ran: results.length, results };
  },
});

/** مزامنة يدوية من لوحة التحكم: مصدر واحد أو المستحق فوراً. */
export const syncNow = action({
  args: { token: v.string(), sourceId: v.optional(v.id("sources")) },
  handler: async (ctx, { token, sourceId }) => {
    await ctx.runQuery(internal.users.requireAdminInternal, { token });
    if (sourceId) {
      const source = (await ctx.runQuery(internal.ingest.sourceById, { sourceId })) as SourceLike | null;
      if (!source) throw new ConvexError("المصدر غير موجود");
      const result = await runOneSource(ctx, source);
      return { ran: 1, results: [result], note: undefined as string | undefined };
    }
    const now = Date.now();
    await ctx.runMutation(internal.ingest.seedAutoSources, { at: now });
    const sources = (await ctx.runQuery(internal.ingest.dueSources, {
      now,
      limit: 20,
    })) as SourceLike[];
    if (sources.length === 0) {
      return {
        ran: 0,
        results: [] as RunResult[],
        note: "لا مصدر مستحق للمزامنة الآن (كل المصادر ضمن فترتها).",
      };
    }
    const results: RunResult[] = [];
    for (const source of sources) {
      results.push(await runOneSource(ctx, source));
    }
    return { ran: results.length, results, note: undefined as string | undefined };
  },
});

/**
 * 📩 طلب تواصل من زائر بخصوص إعلان منسوخ (بلا رقم هاتف عام).
 * يُسجَّل كإشعار إداري ليُنقل لصاحب الإعلان/المصدر — بلا كشف هوية المصدر.
 */
export const requestContact = mutation({
  args: {
    submissionId: v.id("submissions"),
    name: v.string(),
    phone: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // 💾 يُسجَّل الطلب في «طلبات العملاء» مع لقطة بيانات المعلن، ويبقى هذا
    // المسار كما هو ليعمل التطبيق المثبَّت على الإصدارات السابقة بلا تحديث.
    await registerContactRequest(ctx, args.submissionId, {
      name: args.name,
      phone: args.phone,
      note: args.note,
      channel: "legacy",
    });
    return { ok: true };
  },
});

/** حالة المحرك للوحة التحكم: المصادر المدعومة + المستثناة + حصيلة كل مصدر. */
export const status = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireAdmin(ctx, token);
    const sources = await ctx.db
      .query("sources")
      .withIndex("by_active", (q) => q.eq("active", true))
      .take(50);
    return {
      adapters: ADAPTERS.map((a) => ({
        key: a.key,
        label: a.label,
        hosts: a.hosts,
        category: a.category,
      })),
      excluded: EXCLUDED_HOSTS,
      catalog: {
        size: CATALOG_SIZE,
        auto: CATALOG.filter((c) => c.mode === "auto").length,
        api: CATALOG.filter((c) => c.mode === "api").length,
        manual: CATALOG.filter((c) => c.mode === "manual").length,
        facebookTokensEnv: FACEBOOK_TOKENS_ENV,
      },
      sources: sources.map((row) => ({
        _id: row._id,
        name: row.name,
        url: row.url,
        adapter: adapterFor(row)?.key ?? null,
        reason: adapterFor(row) ? null : (exclusionReason(row.url) ?? "لا يدعم السحب الآلي"),
        lastSyncAt: row.lastSyncAt,
        lastSyncStatus: row.lastSyncStatus,
        lastFoundCount: row.lastFoundCount ?? 0,
        lastAddedCount: row.lastAddedCount ?? 0,
        syncFrequencyMinutes: row.syncFrequencyMinutes ?? 180,
        mode: row.mode ?? (adapterFor(row) ? "auto" : "manual"),
        secretEnvVar: row.secretEnvVar ?? null,
        notifyChatId: row.notifyChatId ?? null,
        blockedReason: row.blockedReason ?? null,
      })),
      caps: {
        perSource: PER_SOURCE_CAP,
        perRun: PER_RUN_SOURCES,
        visibleDaysWhileListed: VISIBLE_DAYS_WHILE_LISTED,
        visibleDaysAfterGone: VISIBLE_DAYS_AFTER_GONE,
      },
    };
  },
});

/** وسائط/وصف مُهيّأ للعرض الإداري (يمنع أي إشارة للمصدر خارج اللوحة). */
export function publicSummary(item: IngestedItem): Record<string, string | number | undefined> {
  return {
    title: cleanText(item.title, 160),
    description: item.description,
    address: item.address,
    price: item.price,
  };
}
