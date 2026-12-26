// ViP Yemen — extraction helpers shared by auto-ingest (v6.31.1).
// Fixes: images (all post images, largest available), price, city/district,
// property type, area, phone stripping from titles, and Supabase Storage rehost.

export const UA = "ViPYemenBot/2.0 (+https://vipyemen.app)";
export const CITIES = ["صنعاء", "عدن", "تعز", "إب", "الحديدة", "حضرموت", "مأرب", "ذمار", "لحج", "أبين", "شبوة", "البيضاء", "صعدة", "حجة", "عمران", "المحويت", "ريمة", "الجوف", "المهرة", "سقطرى"];

export function arToLatinDigits(s: string): string {
  return String(s || "").replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
}

export function decodeEntities(s: string): string {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x([0-9a-f]+);/gi, (_m, h) => {
      try { return String.fromCharCode(parseInt(h, 16)); } catch { return " "; }
    })
    .replace(/&#(\d+);/g, (_m, n) => { try { return String.fromCharCode(Number(n)); } catch { return " "; } });
}

export function stripHtml(s: string): string {
  return decodeEntities(String(s || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]*>/g, " "))
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

// Numbers that belong to the source website template, not the advertiser.
export const SITE_PHONE_BLOCKLIST = new Set([
  "967785666601", "967778566660", "967770066355", "967711780999", "967773597404",
  "785666601", "778566660", "770066355", "711780999", "773597404",
]);

/** Extract Yemeni mobile numbers (7xxxxxxxx) with optional +967/00967/0 prefix. */
export function extractPhones(text: string): string[] {
  const t = arToLatinDigits(text || "");
  const out: string[] = [];
  const add = (digitsRaw: string) => {
    let digits = digitsRaw.replace(/\D/g, "");
    if (digits.startsWith("00967")) digits = digits.slice(5);
    else if (digits.startsWith("967")) digits = digits.slice(3);
    else if (digits.startsWith("0")) digits = digits.slice(1);
    if (!/^7\d{8}$/.test(digits)) return;
    if (SITE_PHONE_BLOCKLIST.has(digits) || SITE_PHONE_BLOCKLIST.has(`967${digits}`)) return;
    if (!out.includes(digits)) out.push(digits);
  };
  // Yemeni mobile: 7xxxxxxxx, optional country code, not inside a longer number.
  for (const m of t.matchAll(/(?<!\d)(?:\+?967|00967|0)?[\s\-]?(7\d{2})[\s\-]?(\d{3})[\s\-]?(\d{3})(?!\d)/g)) {
    add(`${m[1]}${m[2]}${m[3]}`);
  }
  if (out.length) return out;
  // Fallback: other international numbers (9-15 digits), excluding site template numbers.
  const raw = t.match(/\+?\d{9,15}/g) || [];
  for (const m of raw) {
    const digits = m.replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 15) continue;
    if (SITE_PHONE_BLOCKLIST.has(digits)) continue;
    if (!out.includes(digits)) out.push(digits);
  }
  return out;
}

export function phoneToE164(national: string): string {
  const p = String(national || "").replace(/\D/g, "");
  if (!p) return "";
  return /^7\d{8}$/.test(p) ? `+967${p}` : `+${p}`;
}

/** First clean Yemeni mobile from text as +9677xxxxxxxx, or "". */
export function extractYemeniPhone(text: string): string {
  return phoneToE164(extractPhones(text)[0] || "");
}

export function stripPhones(s: string): string {
  return arToLatinDigits(s || "")
    .replace(/\+?\d[\d\s\-]{7,}\d/g, " ")
    .replace(/واتساب|واتس\s*اب|للتواصل\s*على\s*رقم|للتواصل|جوال|موبايل/gi, " ")
    .replace(/\s+/g, " ").trim();
}

export function cleanTitle(s: string): string {
  return stripPhones(stripHtml(s)).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/^[\s\-–—:،,]+|[\s\-–—:،,]+$/g, "").trim().slice(0, 120);
}

/** v6.31.9: sakank sometimes stores "نوع للبيع مدينة - العنوان الكامل". Keep the full part. */
export function stripDuplicateTitlePrefix(title: string): string {
  const t = String(title || "").trim();
  const m = t.match(/^(.{4,70}?)\s+[-–—]\s+(.+)$/);
  if (!m) return t;
  const prefix = m[1];
  const rest = m[2].trim();
  const hasType = /(?:شقة|شقق|بيت|منزل|فيلا|فلة|عمارة|قصر|أرض|ارض|محل|مكتب|مزرعة|عقار|أراضي|اراضي|مستودع|عماره|فله)/.test(prefix);
  const hasDeal = /(?:للبيع|للإيجار|للايجار|للتمليك|للإستئجار)/.test(prefix);
  const hasCity = /(?:صنعاء|عدن|تعز|ذمار|إب|الحديدة|حضرموت|مأرب|الأمانة|الامانة)/.test(prefix);
  if (hasType && hasDeal && hasCity && rest.length >= 4) return rest;
  return t;
}

export function stripTitleFromDescription(description: string, title: string): string {
  let d = stripHtml(description || "");
  const t = cleanTitle(title || "").trim();
  if (!t || t.length < 4) return d;
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  d = d.replace(new RegExp(esc, "gi"), " ").replace(/\s+/g, " ").trim();
  return d;
}

const AR_LETTER = "\\u0621-\\u064A";
const CITY_ALIASES: Array<[RegExp, string]> = [
  [/أمانة\s*العاصمة|امانة\s*العاصمة|صنعاء\s*\(?الأمانة\)?|محافظة\s*صنعاء/, "صنعاء"],
];

/** City name attached to a known district (fixes "بيت بوس/الأصبحي" being mapped to لحج). */
export const DISTRICT_CITY_MAP: Array<[RegExp, string]> = [
  [/الأصبحي|الاصبحي/, "صنعاء"],
  [/بيت\s*بوس/, "صنعاء"],
  [/(?:^|[^\u0621-\u064A])حدة(?:\s*المدينة)?(?=$|[^\u0621-\u064A])/, "صنعاء"],
  [/الخمسين|حي\s*المهندسين|المثلث\s*الذهبي|شملان|الجامعة\s*اللبنانية|حي\s*الوزير/, "صنعاء"],
  [/(?:^|[^\u0621-\u064A])(?:معين|هايل|الرباط|سعوان|شعوب|التحرير|الصافية|السبعين|الحصبة|الجراف|مذبح)(?=$|[^\u0621-\u064A])/, "صنعاء"],
];

export function cityAlias(raw: string): string {
  const c = String(raw || "").trim();
  if (!c) return "";
  for (const [re, city] of CITY_ALIASES) if (re.test(c)) return city;
  return c;
}

export function detectCity(text: string): string {
  const t = arToLatinDigits(text || "");
  for (const [re, city] of CITY_ALIASES) if (re.test(t)) return city;
  for (const c of CITIES) {
    // Require non-Arabic-letter boundaries so "لحج" does not match "للحجز".
    const re = new RegExp(`(^|[^${AR_LETTER}])${c}(?=$|[^${AR_LETTER}])`);
    if (re.test(t)) return c;
  }
  return "";
}

export function cityFromDistrict(text: string): string {
  const t = arToLatinDigits(text || "");
  for (const [re, city] of DISTRICT_CITY_MAP) if (re.test(t)) return city;
  return "";
}

/** Resolve city from ad text first (district map beats noisy page chrome). */
export function resolveCity(adText: string, explicitCity?: string): string {
  return cityFromDistrict(adText) || detectCity(adText) || (explicitCity ? cityAlias(explicitCity) : "");
}

export function detectDistrict(text: string): string {
  const t = text || "";
  const known = t.match(/الأصبحي|الاصبحي|بيت\s*بوس|حدة(?:\s*المدينة)?|الخمسين|حي\s*المهندسين|المثلث\s*الذهبي|شملان|الجامعة\s*اللبنانية|حي\s*الوزير|معين|هايل|الرباط|سعوان|شعوب/);
  if (known) return known[0].replace(/\s+/g, " ").trim();
  const m = t.match(/(مديرية|حي|شارع|منطقة)\s+[\u0600-\u06FFA-Za-z0-9]{2,30}/);
  return m ? m[0].trim() : "";
}

export function detectPropertyType(text: string): string {
  const map: Array<[RegExp, string]> = [
    [/شقة|شقق/, "شقة"], [/فيلا/, "فيلا"], [/عمارة/, "عمارة"], [/منزل|بيت/, "منزل"],
    [/أرض|ارض|أراضي|اراضي/, "أرض"], [/محل/, "محل تجاري"], [/مزرعة/, "مزرعة"], [/مكتب/, "مكتب"], [/عقار/, "عقار"],
  ];
  for (const [re, label] of map) if (re.test(text)) return label;
  return "";
}

export function detectPurpose(text: string): string {
  if (/للإيجار|للايجار|إيجار|ايجار/.test(text)) return "rent";
  if (/للبيع|تمليك/.test(text)) return "sale";
  return "";
}

/** Documented per-source currency rules, used only when the ad text has no currency word. */
export const SOURCE_CURRENCY_DEFAULTS: Record<string, { currency: string; label: string }> = {
  "sanaaonline.net": { currency: "USD", label: "قاعدة موثقة: أسعار sanaaonline.net بالدولار الأمريكي" },
  "sakank.com": { currency: "YER", label: "قاعدة موثقة: أسعار sakank.com بالريال اليمني" },
};

export function sourceHost(rawUrl: string): string {
  try { return new URL(String(rawUrl || "")).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

export function sourceCurrencyDefault(rawUrl: string): { currency: string; label: string } | null {
  const host = sourceHost(rawUrl);
  for (const [h, rule] of Object.entries(SOURCE_CURRENCY_DEFAULTS)) {
    if (host === h || host.endsWith(`.${h}`)) return rule;
  }
  return null;
}

export function normalizeCurrency(raw: unknown): string {
  const s = String(raw || "").trim().toUpperCase();
  if (!s) return "";
  if (/USD|\$|دولار/.test(s)) return "USD";
  if (/SAR|سعودي|ر\.?\s*س/.test(s)) return "SAR";
  if (/YER\s*OLD|YER|ريال|ر\.?\s*ي/.test(s)) return "YER";
  return "";
}

export type PriceSource = "text" | "json_ld" | "none";
export type PriceConflict = {
  textPrice: number;
  textCurrency: string;
  ldPrice: number;
  ldCurrency: string;
  chosen: "text";
  note: string;
};
export type PriceInfo = {
  price: number | null;
  currency: string;
  currencySource: string;
  explicit: boolean;
  priceSource: PriceSource;
  priceConflict: PriceConflict | null;
};

// v6.31.8: Arabic price parser.
// Understands: "1 مليون و400 الف", "مليون و700 الف", "مليون" (1,000,000),
// "نصف مليون" (500,000), "ربع مليون" (250,000), Arabic-Indic digits (١٢٣),
// and the spellings الف / ألف / الاف / آلاف.
const ALF_WORD = "(?:ألف|الف|آلف|إلف|الاف|آلاف|الآف|ألاف|إلاف|thousand)";
const MILLION_WORD = "(?:مليون|ملايين|million)";
const PRICE_CURRENCIES: Array<{ re: RegExp; cur: string }> = [
  { re: /\$|دولار|USD/i, cur: "USD" },
  { re: /ريال\s*سعودي|سعودي|SAR|ر\s*\.?\s*س/i, cur: "SAR" },
  { re: /ريال\s*يمني|ريال|YER|ر\s*\.?\s*ي/i, cur: "YER" },
];

function normalizePriceText(s: string): string {
  return arToLatinDigits(s || "")
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/(\d)[,\u066C](?=\d)/g, "$1")
    .replace(/[,\u066C]/g, " ")
    .replace(/\s+/g, " ");
}

function currencyFromFragment(frag: string): string {
  const s = String(frag || "");
  for (const c of PRICE_CURRENCIES) if (c.re.test(s)) return c.cur;
  return "";
}

function currencyNear(t: string, start: number, end: number): string {
  const after = t.slice(end, Math.min(t.length, end + 32));
  const before = t.slice(Math.max(0, start - 20), start);
  return currencyFromFragment(after) || currencyFromFragment(before);
}

type TextPrice = { price: number; currency: string; index: number };

function parseArabicPrice(rawText: string): TextPrice | null {
  const t = normalizePriceText(rawText);
  const cands: Array<TextPrice & { score: number }> = [];
  const add = (price: number, start: number, end: number, bonus = 0) => {
    if (!Number.isFinite(price) || price <= 0) return;
    const cur = currencyNear(t, start, end);
    cands.push({ price, currency: cur, index: start, score: (cur ? 100 : 0) + bonus - start * 0.00001 });
  };
  // نصف مليون / ربع مليون
  {
    const re = new RegExp(`(نصف|نص|ربع)\\s*${MILLION_WORD}`, "i");
    const m = re.exec(t);
    if (m) add((/ربع/.test(m[1]) ? 0.25 : 0.5) * 1_000_000, m.index, m.index + m[0].length, 10);
  }
  // مليون ونصف / مليون وربع
  {
    const re = new RegExp(`(\\d+(?:\\.\\d+)?)?\\s*${MILLION_WORD}\\s*و\\s*(نصف|نص|ربع)`, "i");
    const m = re.exec(t);
    if (m) {
      const base = m[1] ? Number(m[1]) : 1;
      const frac = /ربع/.test(m[2]) ? 0.25 : 0.5;
      add((base + frac) * 1_000_000, m.index, m.index + m[0].length, 10);
    }
  }
  // [رقم] مليون و[رقم] ألف | مليون و[رقم] ألف | [رقم] مليون
  {
    const re = new RegExp(`(\\d+(?:\\.\\d+)?)?\\s*${MILLION_WORD}\\s*(?:و\\s*(\\d+(?:\\.\\d+)?)\\s*(?:${ALF_WORD})?|(\\d+(?:\\.\\d+)?)\\s*${ALF_WORD})?`, "gi");
    for (const m of t.matchAll(re)) {
      const base = m[1] ? Number(m[1]) : 1;
      const thousandPart = Number(m[2] || m[3] || 0) * 1000;
      add(base * 1_000_000 + thousandPart, m.index || 0, (m.index || 0) + m[0].length, 5);
    }
  }
  // v6.31.9: colloquial "ب270 ال دولار" = 270 ألف دولار (standalone "ال" before a currency word).
  {
    const re = /(\d+(?:\.\d+)?)\s+ال(?=\s*(?:دولار|ريال|\$|USD|SAR|YER|ر\s*\.?\s*[يس]))/gi;
    for (const m of t.matchAll(re)) {
      add(Number(m[1]) * 1000, m.index || 0, (m.index || 0) + m[0].length, 0);
    }
  }
  // [رقم] ألف / الف / الاف
  {
    const re = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${ALF_WORD}`, "gi");
    for (const m of t.matchAll(re)) {
      add(Number(m[1]) * 1000, m.index || 0, (m.index || 0) + m[0].length, 0);
    }
  }
  // Plain currency forms: 80000 ريال يمني / $50000 / 50000 دولار
  {
    const patterns: Array<{ re: RegExp; cur: string }> = [
      { re: /(?:\$|USD|دولار)\s*(\d+(?:\.\d+)?)/i, cur: "USD" },
      { re: /(\d+(?:\.\d+)?)\s*(?:\$|USD|دولار)/i, cur: "USD" },
      { re: /(\d+(?:\.\d+)?)\s*(?:ريال\s*سعودي|ر\.?\s*س|SAR)/i, cur: "SAR" },
      { re: /(\d+(?:\.\d+)?)\s*(?:ريال\s*يمني|ريال|YER|ر\.?\s*ي)/i, cur: "YER" },
    ];
    for (const p of patterns) {
      const m = p.re.exec(t);
      if (m && m[1]) {
        const n = Number(m[1]);
        const start = m.index || 0;
        if (Number.isFinite(n) && n > 0) {
          cands.push({ price: n, currency: p.cur, index: start, score: 100 - start * 0.00001 });
        }
      }
    }
  }
  if (!cands.length) return null;
  cands.sort((a, b) => b.score - a.score);
  const best = cands[0];
  return { price: best.price, currency: best.currency, index: best.index };
}

/** Detect price and its currency. Ad text ALWAYS beats JSON-LD; a conflict is reported, never hidden. */
export function detectPriceInfo(text: string, sourceUrl?: string, ld?: { price?: number | null; currency?: string }): PriceInfo {
  const fromLd = ld && Number(ld.price) > 0 ? { price: Number(ld.price), currency: normalizeCurrency(ld.currency) || "" } : null;
  const fromText = parseArabicPrice(text || "");
  let price: number | null = null;
  let explicitCur = "";
  let priceSource: PriceSource = "none";
  let priceConflict: PriceConflict | null = null;
  if (fromText) {
    price = fromText.price;
    explicitCur = fromText.currency;
    priceSource = "text";
    if (fromLd) {
      const curMismatch = Boolean(explicitCur && fromLd.currency && explicitCur !== fromLd.currency);
      if (fromLd.price !== price || curMismatch) {
        priceConflict = {
          textPrice: price,
          textCurrency: explicitCur,
          ldPrice: fromLd.price,
          ldCurrency: fromLd.currency,
          chosen: "text",
          note: `نص الإعلان (${price}) يسبق JSON-LD (${fromLd.price})`,
        };
      }
    }
  } else if (fromLd) {
    price = fromLd.price;
    explicitCur = fromLd.currency || "";
    priceSource = "json_ld";
  }
  const fallback = sourceCurrencyDefault(sourceUrl || "");
  if (price === null) {
    // v6.31.9: no price => no currency. A currency without a price is never stored.
    return {
      price: null, currency: "",
      currencySource: "غير محدد — لا سعر في نص الإعلان", explicit: false,
      priceSource: "none", priceConflict: null,
    };
  }
  if (explicitCur) {
    return {
      price, currency: explicitCur,
      currencySource: priceSource === "json_ld" ? "بيانات المصدر المنظمة (JSON-LD)" : "نص الإعلان",
      explicit: true, priceSource, priceConflict,
    };
  }
  if (fallback) {
    return { price, currency: fallback.currency, currencySource: fallback.label, explicit: false, priceSource, priceConflict };
  }
  return {
    price, currency: "", currencySource: "غير محدد — لا عملة في النص ولا قاعدة للمصدر",
    explicit: false, priceSource, priceConflict,
  };
}

export function detectPrice(text: string, sourceUrl?: string): { price: number | null; currency: string } {
  const info = detectPriceInfo(text, sourceUrl);
  return { price: info.price, currency: info.price === null ? "" : (info.currency || "") };
}

export function detectArea(text: string): string {
  const t = arToLatinDigits(text || "");
  const labna = t.match(/(\d[\d,\.]*)\s*(?:لبنة|لبنه)/);
  if (labna) {
    const n = Number(labna[1].replace(/,/g, ""));
    if (Number.isFinite(n) && n > 0) return `${n} لبنة`;
  }
  const m = t.match(/(\d[\d,\.]*)\s*(?:م²|م2|متر\s*مربع|متر مربع|متر|sqm|m2|m²)/i);
  if (!m) return "";
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? String(n) : "";
}

/** Map a source's own category label to a ViP Yemen category. */
export function categoryFromSourceCategory(raw: string): string {
  const t = stripHtml(String(raw || "")).trim();
  if (!t) return "";
  if (/وظائف|وظيفة|توظيف|شاغرة|شواغر|careers?|jobs?/i.test(t)) return "jobs";
  // Strong market words first: "أجهزة كمبيوتر" contains "بيوت" and "أجهزة منزلية" contains "منزل".
  if (/أجهزة|اجهزة|إلكترون|الكترون|سيارات|سيارة|حراج|سلع|منتجات|خدمات|تسويق|برمجة|أثاث|اثاث|ملابس|مطبخ|هواتف|جوالات|كمبيوتر|لابتوب|electron|market/i.test(t)) return "e_marketing";
  if (/عقار|عقارات|أراضي|اراضي|شقق|شقة|فيلا|فلل|منازل سكنية|منزل|بيوت|عمارة|إيجار|ايجار|real.?estate|propert/i.test(t)) return "real_estate";
  return "";
}

/** Pick the largest variant from a srcset attribute. */
export function largestFromSrcset(srcset: string): string | null {
  if (!srcset) return null;
  let best: { url: string; w: number } | null = null;
  for (const part of srcset.split(",")) {
    const bits = part.trim().split(/\s+/);
    const url = bits[0];
    if (!url) continue;
    const w = Number((bits[1] || "").replace(/[^\d]/g, "")) || 0;
    if (!best || w > best.w) best = { url, w };
  }
  return best?.url || null;
}

/** WordPress-style -300x200.jpg -> original largest. */
export function largerImageVariant(url: string): string {
  return String(url || "").replace(/(-\d{2,4}x\d{2,4})(\.(?:jpe?g|png|webp|gif|avif))(\?.*)?$/i, "$2$3");
}

export function normalizeUrl(raw: string, base?: string): string | null {
  try {
    const u = new URL(decodeEntities(String(raw || "").trim()), base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.protocol = "https:";
    const out = u.toString();
    if (/\.(svg|ico)(\?|$)/i.test(out)) return null;
    if (/doubleclick|googlesyndication|pixel|tracker|logo|icon|avatar|sprite/i.test(out)) return null;
    return out;
  } catch { return null; }
}

function metaContent(html: string, names: string[]): string {
  for (const name of names) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${name}["'][^>]*content=["']([^"']+)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["']${name}["']`, "i");
    const m = html.match(re1) || html.match(re2);
    if (m?.[1]) return decodeEntities(m[1]);
  }
  return "";
}

export type ExtractedPage = {
  title: string;
  description: string;
  images: string[];
  price: number | null;
  currency: string;
  currencySource?: string;
  priceConflict?: PriceConflict | null;
  ldPrice?: number | null;
  ldCurrency?: string;
  city: string;
  district: string;
  propertyType: string;
  area: string;
  purpose: string;
  phone: string;
  rawText: string;
  adText?: string;
  sourceCategory?: string;
  sourceSubcategory?: string;
  postedAt?: string;
};

type HrajyeMeta = { title: string; description: string; priceLine: string; cityRaw: string; districtRaw: string; sourceCategory: string; sourceSubcategory: string };

function stripSiteSuffix(raw: string): string {
  return decodeEntities(String(raw || "")).replace(/\s*[|\-–]\s*حراج اليمن\s*$/i, "").trim();
}

/** Parse one hrajye.com ad page (server-rendered HTML, no JavaScript needed). */
function extractHrajyePage(html: string, baseUrl: string): ExtractedPage {
  const adInner = html.match(/<div class="ad-desc[^\"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] || "";
  const adText = adInner ? stripHtml(adInner) : "";
  const ogTitle = metaContent(html, ["og:title", "twitter:title"]) || decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  const rawTitle = stripSiteSuffix(ogTitle);
  const title = cleanTitle(rawTitle);

  const explicitMain = adInner.match(/ضمن الفئة الرئيسية\s*\[([^\]]+)\]/i)?.[1] || adInner.match(/قسم\s*\[([^\]]+)\]/i)?.[1] || "";
  const explicitSub = adInner.match(/-\s*\[([^\]]+)\]\s*ضمن الفئة الرئيسية/i)?.[1] || "";
  let sourceCategory = stripHtml(decodeEntities(explicitMain)).trim();
  let sourceSubcategory = stripHtml(decodeEntities(explicitSub)).trim();
  if (!sourceCategory) {
    const tagTexts = [...html.matchAll(/hrajye\.com\/tags\/\d+\/[^"']*["'][^>]*>([^<]+)</gi)].map((m) => stripHtml(decodeEntities(m[1])).trim());
    for (const tag of tagTexts) {
      const mapped = categoryFromSourceCategory(tag);
      if (!mapped) continue;
      if (mapped === "e_marketing" && /ساعات|حمام|خدمات/i.test(tag)) continue;
      sourceCategory = tag;
      break;
    }
  }

  const cityRaw = adInner.match(/موقع السلعة في\s*\(([\s\S]*?)\)/i)?.[1]
    || html.match(/class="meta-row[\s\S]{0,800}?hrajye\.com\/city\/[^"']+"[^>]*>([^<]+)</i)?.[1] || "";
  const districtRaw = adInner.match(/مديرية\s*\(([\s\S]*?)\)/i)?.[1]
    || html.match(/class="meta-row[\s\S]{0,900}?hrajye\.com\/city\/[^"']+"[^>]*>[^<]+<\/a>\s*-\s*<a[^>]*>([^<]+)</i)?.[1] || "";
  let city = stripHtml(decodeEntities(cityRaw)).trim();
  if (/أمانة العاصمة|امانة العاصمة/.test(city)) city = "صنعاء";
  city = detectCity(city) || city;
  const district = stripHtml(decodeEntities(districtRaw)).trim();

  const priceLine = (adText.match(/السعر(?:\s*المطلوب)?\s*:\s*([^\n]+)/) || [])[1]?.trim() || "";
  let priceInfo = detectPriceInfo(priceLine && !/عند\s*التواصل/.test(priceLine) ? priceLine : adText, baseUrl);
  if (priceInfo.price === null && priceLine) priceInfo = detectPriceInfo(adText, baseUrl);

  let desc = adText;
  if (desc && rawTitle) {
    const esc = rawTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    desc = desc.replace(new RegExp("^\\s*" + esc + "(?:\\s*[|\\-–]\\s*حراج اليمن)?\\s*", "i"), "");
  }
  if (desc && title) desc = stripTitleFromDescription(desc, title);
  desc = desc.replace(/^[\s\-–—|:،]+/, "");
  desc = desc.replace(/^\s*\[[^\]]*\]\s*ضمن الفئة الرئيسية\s*\[[^\]]*\][^.]*\.\s*/m, "");
  desc = desc.replace(/^\s*قسم\s*\[[^\]]*\][^.]*\.\s*/m, "");
  desc = desc.replace(/✍️?\s*ملاحظات وتفاصيل إضافية من المعلن:\s*/g, "");
  desc = desc.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim().slice(0, 4000);

  const images: string[] = [];
  const addImg = (raw: string | null | undefined) => {
    if (!raw || /^data:/i.test(raw)) return;
    const u = normalizeUrl(largerImageVariant(decodeEntities(raw)), baseUrl);
    if (u && !images.includes(u)) images.push(u);
  };
  for (const m of html.matchAll(/<div class="image-stack[^\"]*"[^>]*>([\s\S]*?)<\/div>/gi)) {
    for (const im of m[1].matchAll(/<img\b[^>]*>/gi)) {
      const tag = im[0];
      const ss = tag.match(/srcset=["']([^"']+)["']/i)?.[1];
      addImg((ss && largestFromSrcset(ss)) || tag.match(/data-src=["']([^"']+)["']/i)?.[1] || tag.match(/src=["']([^"']+)["']/i)?.[1]);
    }
  }
  if (!images.length) {
    const ogImg = metaContent(html, ["og:image", "twitter:image"]);
    if (ogImg && !/logo|avatar|gravatar|flagcdn|icon/i.test(ogImg)) addImg(ogImg);
  }

  const tel = html.match(/href=["']tel:([^"']+)["']/i)?.[1] || "";
  const wa = html.match(/wa\.me\/(\d{6,15})/i)?.[1] || "";
  const phones = extractPhones(`${rawTitle} ${adText} ${tel} ${wa}`);
  const bodyText = stripHtml(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " "));

  return {
    title,
    description: desc,
    images: images.slice(0, 10),
    price: priceInfo.price,
    currency: priceInfo.price === null ? "" : (priceInfo.currency || ""),
    currencySource: priceInfo.currencySource,
    priceConflict: priceInfo.priceConflict,
    ldPrice: null,
    ldCurrency: "",
    city,
    district,
    propertyType: detectPropertyType(`${title} ${desc} ${adText}`),
    area: detectArea(adText),
    purpose: detectPurpose(`${title} ${desc}`),
    phone: phoneToE164(phones[0] || ""),
    rawText: bodyText.slice(0, 12000),
    adText,
    sourceCategory: sourceCategory || undefined,
    sourceSubcategory: sourceSubcategory || undefined,
  };
}


/** v6.38.0: read area from the ad description, including Arabic "لبنتين"/"لبنة". */
export function extractAreaFromText(raw: any): string {
  const text = String(raw || "");
  const m = text.match(/المساحة\s*:?\s*([^\n\r]{1,60})/);
  const seg = m ? m[1] : "";
  if (seg) {
    if (/لبنتين/.test(seg)) return "2 لبنة";
    if (/لبنة|لبنه|لبن\b/.test(seg) && !/\d/.test(seg)) return "1 لبنة";
    const d = detectArea(seg);
    if (d) return d;
  }
  return detectArea(text);
}

export function extractFromHtml(htmlRaw: string, baseUrl?: string): ExtractedPage {
  const html = String(htmlRaw || "");
  let host = "";
  try { host = new URL(String(baseUrl || "")).hostname.toLowerCase(); } catch { host = ""; }
  if (host === "hrajye.com" || host === "www.hrajye.com") return extractHrajyePage(html, String(baseUrl || "https://hrajye.com/"));
  const images: string[] = [];
  const addImg = (raw: string | null | undefined) => {
    if (!raw) return;
    const u = normalizeUrl(largerImageVariant(decodeEntities(raw)), baseUrl);
    if (u && !images.includes(u)) images.push(u);
  };

  // og:image / twitter:image (all of them) + srcset largest
  for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url|:url)?|twitter:image)["'][^>]*content=["']([^"']+)["']/gi)) addImg(m[1]);
  for (const m of html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image(?::secure_url|:url)?|twitter:image)["']/gi)) addImg(m[1]);

  // JSON-LD
  let ldTitle = ""; let ldDesc = ""; let ldPrice: number | null = null; let ldCurrency = ""; let ldCity = ""; let ldDistrict = ""; let ldArea = ""; let ldType = ""; let ldPhone = ""; let ldPostedAt = "";
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(decodeEntities(m[1]).trim());
      const nodes = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.["@graph"]) ? parsed["@graph"] : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const typeName = String(node["@type"] || "").toLowerCase();
        if (typeName.includes("product") || typeName.includes("realestate") || typeName.includes("offer") || typeName.includes("apartment") || typeName.includes("house") || typeName.includes("jobposting") || typeName.includes("residence") || typeName.includes("place")) {
          if (!ldTitle && node.name) ldTitle = String(node.name);
          if (node.description) {
            const nd = stripHtml(String(node.description));
            if (nd.length > ldDesc.length) ldDesc = nd;
          }
          if (!ldType && node["@type"]) ldType = String(node["@type"]);
          if (!ldPostedAt && (node.datePosted || node.datePublished)) ldPostedAt = String(node.datePosted || node.datePublished);
          const imgs = Array.isArray(node.image) ? node.image : node.image ? [node.image] : [];
          for (const im of imgs) addImg(typeof im === "string" ? im : im?.url || im?.contentUrl);
          const offers = Array.isArray(node.offers) ? node.offers[0] : node.offers;
          if (offers) {
            const p = Number(offers.price ?? offers.lowPrice);
            if (Number.isFinite(p) && p > 0) ldPrice = p;
            if (offers.priceCurrency) ldCurrency = String(offers.priceCurrency).toUpperCase();
          }
          const addr = node.address;
          if (addr && typeof addr === "object") {
            if (addr.addressRegion) ldCity = String(addr.addressRegion);
            else if (addr.addressLocality) ldCity = String(addr.addressLocality);
            if (addr.addressLocality) ldDistrict = String(addr.addressLocality);
            else if (addr.streetAddress) ldDistrict = String(addr.streetAddress);
          }
          if (node.mainEntity && typeof node.mainEntity === "object") {
            const ma = node.mainEntity.address;
            if (ma && typeof ma === "object") {
              if (ma.addressRegion) ldCity = String(ma.addressRegion);
              else if (ma.addressLocality) ldCity = String(ma.addressLocality);
              if (ma.addressLocality) ldDistrict = String(ma.addressLocality);
              else if (ma.streetAddress) ldDistrict = String(ma.streetAddress);
            }
            if (node.mainEntity.telephone) ldPhone = String(node.mainEntity.telephone);
          }
          if (node.telephone) ldPhone = String(node.telephone);
          const fs = node.floorSize || node.size || (node.additionalProperty && node.additionalProperty.find?.((x: any) => /area|مساحة/i.test(String(x?.name || ""))));
          if (fs) { const v = String(fs.value ?? fs).replace(/[^\d.]/g, ""); if (v) ldArea = v; }
        }
      }
    } catch { /* malformed JSON-LD is ignored */ }
  }

  // srcset images inside content / gallery
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const ss = tag.match(/srcset=["']([^"']+)["']/i)?.[1] || tag.match(/data-srcset=["']([^"']+)["']/i)?.[1];
    const best = ss ? largestFromSrcset(ss) : null;
    const src = best || tag.match(/data-src=["']([^"']+)["']/i)?.[1] || tag.match(/data-lazy-src=["']([^"']+)["']/i)?.[1] || tag.match(/src=["']([^"']+)["']/i)?.[1];
    addImg(src);
  }

  // Main article content (Blogger post-body / article content).
  // Sanaaonline pages put site boilerplate in meta description, so the real ad
  // text must come from the post body.
  const bodyText = stripHtml(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " "));
  const hostName = sourceHost(baseUrl || "");
  let mainText = "";
  const mainStart = html.match(/<div[^>]+(?:id|class)=["'][^"']*(?:post-body|entry-content|article-content|property-description|ad-description)[^"']*["'][^>]*>/i);
  if (mainStart && mainStart.index !== undefined) {
    const start = mainStart.index + mainStart[0].length;
    const rest = html.slice(start);
    const endRel = rest.search(/<div[^>]+class=["'][^"']*(?:entry-labels|post-footer|comments|share-buttons)/i);
    mainText = stripHtml(endRel > 0 ? rest.slice(0, endRel) : rest.slice(0, 40000));
  }
  const rawOgDesc = metaContent(html, ["og:description", "twitter:description", "description"]);
  const isSiteBoilerplate = (sRaw: string) => {
    const s = String(sRaw || "").trim();
    return !s || /أضخم دليل لـ?\s*عقارات صنعاء/.test(s) || (hostName === "sanaaonline.net" && /موقع صنعاء أونلاين للعقارات/.test(s));
  };
  const metaDesc = isSiteBoilerplate(rawOgDesc) ? "" : stripHtml(rawOgDesc);
  const ogDesc = hostName === "sanaaonline.net"
    ? (ldDesc || metaDesc)
    : (ldDesc.length > metaDesc.length ? ldDesc : metaDesc) || ldDesc || metaDesc;
  const ogTitle = metaContent(html, ["og:title", "twitter:title"]) || ldTitle || decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  const cleanOgTitle = cleanTitle(hostName === "sakank.com" ? stripDuplicateTitlePrefix(cleanTitle(ogTitle)) : ogTitle);
  const adContent = (hostName === "sanaaonline.net" ? (mainText || ogDesc) : (mainText || ogDesc || bodyText)).trim();
  const descText = (mainText || ogDesc || "").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim().slice(0, 4000);
  const ldObj = ldPrice ? { price: ldPrice, currency: ldCurrency } : undefined;
  // v6.31.8: price comes from the ad text only. Never scan whole-page bodyText
  // when ad content exists: sanaaonline related-post titles inject "400 الف"
  // and that fake value was stored as the ad price.
  let priceInfo = detectPriceInfo(`${cleanOgTitle} ${adContent}`, baseUrl, ldObj);
  if (priceInfo.price === null && !adContent && bodyText) priceInfo = detectPriceInfo(`${cleanOgTitle} ${bodyText}`, baseUrl, ldObj);
  const phones = extractPhones(`${cleanOgTitle} ${adContent} ${ldPhone}`);
  // v6.38.0: sakank phone is in HTML (wa.me / tel), not in JSON-LD.
  const waHtml = html.match(/wa\.me\/(\d{6,15})/i)?.[1] || "";
  const telHtml = html.match(/href=["']tel:([^"']+)["']/i)?.[1] || "";
  let waPhoneLocal = String(waHtml || telHtml || "").replace(/\D/g, "");
  if (waPhoneLocal.startsWith("00967")) waPhoneLocal = waPhoneLocal.slice(5);
  else if (waPhoneLocal.startsWith("967")) waPhoneLocal = waPhoneLocal.slice(3);
  else if (waPhoneLocal.startsWith("0")) waPhoneLocal = waPhoneLocal.slice(1);
  waPhoneLocal = /^7\d{8}$/.test(waPhoneLocal) ? waPhoneLocal : "";
  const phoneFallback = phones.length ? phones : (hostName === "sakank.com" && waPhoneLocal
    ? [waPhoneLocal]
    : (hostName === "sakank.com" || hostName === "sanaaonline.net" ? [] : extractPhones(bodyText)));
  const cityResolved = resolveCity(`${cleanOgTitle} ${adContent} ${ldCity}`, ldCity);
  return {
    title: cleanOgTitle,
    description: descText,
    images: images.slice(0, 10),
    price: priceInfo.price,
    currency: priceInfo.price === null ? "" : (priceInfo.currency || normalizeCurrency(ldCurrency) || ""),
    currencySource: priceInfo.currencySource,
    priceConflict: priceInfo.priceConflict,
    ldPrice: ldPrice ?? null,
    ldCurrency: ldCurrency || "",
    city: cityResolved,
    district: detectDistrict(`${cleanOgTitle} ${adContent}`) || ldDistrict,
    propertyType: detectPropertyType(`${cleanOgTitle} ${adContent} ${bodyText}`) || detectPropertyType(ldType),
    area: (hostName === "sakank.com" ? extractAreaFromText(`${ldDesc} ${descText} ${adContent}`) : "") || detectArea(`${adContent} ${bodyText}`) || ldArea,
    purpose: detectPurpose(`${cleanOgTitle} ${adContent}`),
    phone: phoneToE164(phoneFallback[0] || ""),
    postedAt: ldPostedAt || undefined,
    rawText: bodyText.slice(0, 12000),
    adText: adContent.slice(0, 12000),
  };
}

export async function fetchPageHtml(url: string, timeoutMs = 15000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,*/*" },
      signal: ctrl.signal, redirect: "follow",
    });
    if (!res.ok) return "";
    const ct = res.headers.get("content-type") || "";
    if (!/text\/html|application\/xhtml/i.test(ct)) return "";
    return await res.text();
  } catch { return ""; } finally { clearTimeout(timer); }
}

export type ImageCandidate = { url: string; width?: number; height?: number };

/** Extract image URLs from an RSS/Atom item block (enclosure, media:content, media:thumbnail, <img>). */
export function extractItemBlockImages(block: string, baseUrl?: string): string[] {
  const out: string[] = [];
  const add = (raw: string | null | undefined, w?: number) => {
    if (!raw) return;
    const u = normalizeUrl(largerImageVariant(decodeEntities(raw)), baseUrl);
    if (u && !out.includes(u)) out.push(u);
  };
  const media = [...block.matchAll(/<media:content\b[^>]*>/gi)].map((m) => m[0]).sort((a, b) => {
    const wa = Number(a.match(/width=["'](\d+)/i)?.[1] || 0);
    const wb = Number(b.match(/width=["'](\d+)/i)?.[1] || 0);
    return wb - wa;
  });
  for (const tag of media) add(tag.match(/url=["']([^"']+)/i)?.[1]);
  for (const m of block.matchAll(/<media:thumbnail\b[^>]*url=["']([^"']+)/gi)) add(m[1]);
  for (const m of block.matchAll(/<enclosure\b[^>]*>/gi)) {
    const tag = m[0];
    if (/type=["']image\//i.test(tag) || /\.(jpe?g|png|webp|gif)/i.test(tag)) add(tag.match(/url=["']([^"']+)/i)?.[1]);
  }
  for (const m of block.matchAll(/<itunes:image\b[^>]*href=["']([^"']+)/gi)) add(m[1]);
  for (const m of block.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const ss = tag.match(/srcset=["']([^"']+)["']/i)?.[1];
    add((ss && largestFromSrcset(ss)) || tag.match(/src=["']([^"']+)["']/i)?.[1]);
  }
  return out.slice(0, 10);
}

const STORAGE_BUCKET = "listing-images";

async function isReachableImage(url: string): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, "Accept": "image/*,*/*" }, signal: ctrl.signal });
    if (!res.ok) return false;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct && !ct.startsWith("image/") && !ct.includes("octet-stream")) return false;
    const len = Number(res.headers.get("content-length") || 0);
    if (len > 12 * 1024 * 1024) return false;
    const buf = await res.arrayBuffer();
    return buf.byteLength > 800;
  } catch { return false; } finally { clearTimeout(timer); }
}

/**
 * Download each image, verify it works, upload to Supabase Storage bucket
 * `listing-images`, and verify the stored public URL. Returns only working URLs.
 */
export async function rehostImages(
  sb: any,
  listingId: string,
  urls: string[],
  limit = 8,
): Promise<{ stored: string[]; failed: string[] }> {
  const stored: string[] = [];
  const failed: string[] = [];
  const seen = new Set<string>();
  for (const raw of urls) {
    if (stored.length >= limit) break;
    const url = largerImageVariant(String(raw || "").trim());
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(url, { headers: { "User-Agent": UA, "Accept": "image/*,*/*" }, signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) { failed.push(url); continue; }
      const ct = (res.headers.get("content-type") || "image/jpeg").split(";")[0].trim().toLowerCase();
      if (!ct.startsWith("image/")) { failed.push(url); continue; }
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength < 800 || buf.byteLength > 12 * 1024 * 1024) { failed.push(url); continue; }
      const ext = ct.includes("png") ? "png" : ct.includes("webp") ? "webp" : ct.includes("gif") ? "gif" : "jpg";
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url)))).slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
      const path = `${listingId}/${hash}.${ext}`;
      const up = await sb.storage.from(STORAGE_BUCKET).upload(path, buf, { contentType: ct, upsert: true });
      if (up?.error) { failed.push(url); continue; }
      const pub = sb.storage.from(STORAGE_BUCKET).getPublicUrl(path);
      const publicUrl = pub?.data?.publicUrl || "";
      if (!publicUrl || !(await isReachableImage(publicUrl))) { failed.push(url); continue; }
      stored.push(publicUrl);
    } catch { failed.push(url); }
  }
  return { stored, failed };
}

// ── Non-listing URL paths (v6.31.1) ────────────────────────────────────────
// Sitemaps and feeds often include site pages (tags, companies, about, blog,
// category/search indexes, grants pages). They are NOT ads and must never be
// ingested. Mirrors the SQL classification in scripts/urgent-cleanup-*.sql.
export const DEFAULT_REJECTED_PATHS: string[] = [
  "/tags", "/tag", "/companies", "/company", "/about", "/about-us", "/contact",
  "/privacy", "/privacy-policy", "/terms", "/terms-of-use", "/faq", "/blog", "/news", "/articles", "/category",
  "/categories", "/search", "/city", "/find-properties", "/find-jobs", "/grants",
  "/scholarships", "/tenders",
  // v6.31.6: account/system pages must never be fetched as ads.
  "/register", "/signup", "/sign-up", "/login", "/signin", "/sign-in", "/logout",
  "/auth", "/account", "/profile", "/dashboard", "/admin", "/password", "/reset-password",
];
// hrajye.com section/index page IDs (their titles describe the site, not an ad).
// Real ads (e.g. /115/... and /141/...) are NOT in this list.
export const HRAJYE_SECTION_IDS = new Set(["92", "88", "76", "91", "101", "102"]);
const LOCALE_PREFIX = /^\/(ar|en|fr|de|es|tr|ur|id)(-[a-z]{2})?(?=\/|$)/i;

export function normalizeSourcePath(rawUrl: string): string {
  let p = "";
  try { p = new URL(String(rawUrl || "")).pathname; }
  catch { p = String(rawUrl || "").replace(/^https?:\/\/[^/]+/i, "").replace(/[?#].*$/, ""); }
  p = p.toLowerCase().replace(LOCALE_PREFIX, "").replace(/\/+$/, "");
  return p || "/";
}

/** Built-in non-listing path rules. Returns an Arabic reason label or null. */
export function isNonListingPath(normalizedPath: string): string | null {
  const p = normalizedPath;
  if (!p || p === "/") return "الصفحة الرئيسية";
  if (/(^|\/)(feed|rss|sitemap[^/]*|wp-json|wp-admin|wp-login|wp-content)(\/|$)/.test(p) || /\.(xml|json|pdf|jpe?g|png|gif|webp)$/.test(p)) return "تغذية/ملف نظام";
  if (/(^|\/)tags?(\/|$)/.test(p)) return "صفحة وسوم";
  if (/(^|\/)(companies|company|business|businesses|brands|shops?|stores?|sellers?)(\/|$)/.test(p)) return "صفحة شركة/متجر";
  if (/(^|\/)(about|about-us|contact|contact-us|privacy|privacy-policy|terms|terms-of-use|terms-and-conditions|faq|help|disclaimer|who-we-are|pages?)(\/|$)/.test(p)) return "صفحة تعريفية";
  if (/(^|\/)(register|signup|sign-up|login|signin|sign-in|logout|auth|account|profile|dashboard|admin|password|reset-password|verify|activation|settings)(\/|$)/.test(p)) return "صفحة نظام/حساب";
  if (/(^|\/)search(\/|$)/.test(p) || /(^|\/)city(\/|$)/.test(p) || /^\/(categories?|category|classifi[^/]*|find-properties|find-jobs|directory|advanced-search)(\/|$)/.test(p)) return "صفحة بحث/تصنيفات";
  if (/(^|\/)(blog|news|article|articles|magazine|press|post|posts)(\/|$)/.test(p)) return "مقال/خبر";
  if (/(^|\/)page\/[0-9]+(\/|$)/.test(p) || /^\/(jobs?|properties|property|real-?estate|عقارات|وظائف|cars?|items?|ads?|offers?)\/?$/.test(p)) return "صفحة فهرس";
  if (/(^|\/)(grants?|scholarships?|منح|منحة|منح-عامة|tenders?|مناقصات)(\/|$)/.test(p)) return "صفحة منح/مناقصات";
  return null;
}

/** Returns an Arabic reason when the URL is not a listing, plus per-source rejected prefixes. */
export function isNonListingUrl(rawUrl: string, extraRejected?: string[] | null): string | null {
  const path = normalizeSourcePath(rawUrl);
  let host = "";
  try { host = new URL(String(rawUrl || "")).hostname.toLowerCase(); } catch { host = ""; }
  if (host === "hrajye.com" || host === "www.hrajye.com") {
    const sectionId = path.split("/").filter(Boolean)[0] || "";
    if (HRAJYE_SECTION_IDS.has(sectionId)) return "صفحة قسم";
  }
  const built = isNonListingPath(path);
  if (built) return built;
  for (const raw of extraRejected || []) {
    let p = String(raw || "").trim().toLowerCase();
    if (!p) continue;
    if (!p.startsWith("/")) p = "/" + p;
    p = p.replace(/\/+$/, "");
    if (path === p || path.startsWith(p + "/")) return "مسار مرفوض للمصدر";
  }
  return null;
}

/**
 * Sakank property code from /property/SA-xxxx. Language variants share the same
 * code (Arabic /ar/property/SA-123 and English /property/SA-123).
 */
export function extractListingCode(rawUrl: string): string | null {
  let host = "";
  try { host = new URL(String(rawUrl || "")).hostname.toLowerCase(); } catch { return null; }
  if (host !== "sakank.com" && host !== "www.sakank.com") return null;
  const m = normalizeSourcePath(rawUrl).match(/^\/property\/(sa-[a-z0-9]+)(?:\/|$)/);
  return m ? m[1].toLowerCase() : null;
}

/** Locale prefix of a URL path: "ar", "en", ... or "" when none. */
export function urlLocale(rawUrl: string): string {
  try {
    const m = new URL(String(rawUrl || "")).pathname.match(/^\/(ar|en|fr|de|es|tr|ur|id)(?:-[a-z]{2})?(?=\/|$)/i);
    return m ? m[1].toLowerCase() : "";
  } catch { return ""; }
}

/** Canonical key for dedupe: same host + path with locale prefix removed.
 * hrajye.com ads resolve by numeric ID, so the slug is ignored. */
export function canonicalSourceKey(rawUrl: string): string | null {
  let u: URL;
  try { u = new URL(String(rawUrl || "")); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const m = u.pathname.match(/^\/(\d+)(?:\/|$)/);
  if (host === "hrajye.com" && m) return `${host}/${m[1]}`;
  const path = u.pathname.replace(LOCALE_PREFIX, "").replace(/\/+$/, "").toLowerCase();
  return `${host}${path || "/"}`;
}

/** The working /<id>/ URL for hrajye ads (sitemap slugs with %2F can 404). */
export function hrajyeIdUrl(rawUrl: string): string | null {
  try {
    const u = new URL(String(rawUrl || ""));
    if (!/(^|\.)hrajye\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/(\d+)(?:\/|$)/);
    return m ? `https://hrajye.com/${m[1]}/` : null;
  } catch { return null; }
}
