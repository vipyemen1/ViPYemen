/**
 * 🧪 محلّلات المصادر الخارجية (Pure Parsers)
 *
 * دوال خالصة بلا أي اعتماد على Convex أو الشبكة: تأخذ نص الصفحة وتُعيد
 * عناصر مُوحَّدة. الفصل هنا مقصود لسببين:
 *   1) قابليتها للاختبار الفعلي على HTML حقيقي (node/bun) قبل النشر — لا تخمين.
 *   2) صحّة الاستخراج تُثبَت مرة واحدة، ويبقى ملف ingest.ts للتشغيل والحوكمة فقط.
 *
 * ⛔ لا تُضاف هنا أي إشارة إلى اسم المصدر داخل الحقول العامة: اسم المصدر
 * ورابطه يُحفظان في الطبقة الداخلية (ingest.ts) فقط (القسم ١١).
 */

export type IngestedItem = {
  externalId: string;
  title: string;
  description?: string;
  price?: number;
  currency?: string;
  address?: string;
  company?: string;
  imageUrl?: string;
  sourceUrl: string;
  postedAt?: number;
};

/** حد وصف الإعلان المنشور — لا ننسخ النص الكامل كاملاً (احترام حقوق المصدر). */
export const MAX_DESCRIPTION = 900;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
  "#8217": "’",
  "#8211": "–",
  "#8230": "…",
};

/** تنظيف HTML: وسوم + كيانات + مسافات + حد أقصى. */
export function cleanText(input: string, max = MAX_DESCRIPTION): string {
  const decoded = input
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(
      /&([a-zA-Z#0-9]+);/g,
      (m, code: string) => ENTITIES[code] ?? ENTITIES[code.toLowerCase()] ?? m
    )
    .replace(/\r/g, "")
    // إزالة محارف التحكّم بالاتجاه (تظهر في بعض العناوين وتُشوّه العرض)
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return decoded.slice(0, max);
}

/** تحويل سعر نصي («420,000» / «12.000» / «$120») إلى رقم + عملة. */
export function parsePrice(raw: string | undefined): { price?: number; currency?: string } {
  if (!raw) return {};
  const text = cleanText(raw, 60);
  const currency = /\$|usd/i.test(text) ? "usd" : undefined;
  const digits = text.replace(/[^\d.,]/g, "").replace(/,/g, "");
  if (!digits || /^[.,]+$/.test(digits)) return { currency };
  const value = Number(digits);
  if (!Number.isFinite(value) || value <= 0) return { currency };
  return { price: Math.round(value), currency };
}

/** تاريخ ISO/نصي → ميلي ثانية (بلا مكتبات). */
export function parseDate(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : undefined;
}

/** استخراج أول كائن JSON-LD من نوع معيّن داخل صفحة. */
export function jsonLdOfType(html: string, type: string): Record<string, unknown> | null {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const raw = m[1].trim();
    if (!raw) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const list = Array.isArray(parsed) ? parsed : [parsed];
    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const obj = entry as Record<string, unknown>;
      if (obj["@type"] === type) return obj;
      const graph = obj["@graph"];
      if (Array.isArray(graph)) {
        for (const node of graph) {
          if (node && typeof node === "object" && (node as Record<string, unknown>)["@type"] === type) {
            return node as Record<string, unknown>;
          }
        }
      }
    }
  }
  return null;
}

function str(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return undefined;
}

function nestedAddress(value: unknown): { address?: string } {
  if (!value || typeof value !== "object") return {};
  const obj = value as Record<string, unknown>;
  const addr = obj.address as Record<string, unknown> | undefined;
  const parts = [str(addr?.addressLocality), str(addr?.addressRegion), str(addr?.streetAddress)].filter(
    Boolean
  ) as string[];
  return { address: parts.length ? parts.join(" · ") : undefined };
}

// ── Yemen HR ────────────────────────────────────────────────────────────

const YHR_MONTHS: Record<string, number> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};

/** «05 Nov, 26» → طابع زمني (سنة من رقمين). */
export function parseYemenHrDate(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const m = /(\d{1,2})\s+([A-Za-z]{3}),?\s*(\d{2,4})/.exec(raw);
  if (!m) return undefined;
  const month = YHR_MONTHS[m[2][0].toUpperCase() + m[2].slice(1).toLowerCase()];
  if (month === undefined) return undefined;
  const yearNum = Number(m[3]);
  const year = yearNum < 100 ? 2000 + yearNum : yearNum;
  return Date.UTC(year, month, Number(m[1]));
}

const DATE_TEXT = /\d{1,2}\s+[A-Za-z]{3},?\s*\d{2,4}/g;

export function parseYemenHr(html: string, limit: number): IngestedItem[] {
  const rows = html.split(/<tr[^>]*wire:key="(\d+)"/i).slice(1);
  const items: IngestedItem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i + 1 < rows.length; i += 2) {
    const id = rows[i];
    const seg = rows[i + 1];
    if (seen.has(id)) continue;

    const anchor =
      /<a[^>]+href="(https:\/\/yemenhr\.com\/jobs\/[^"#?]+)"[^>]*>([\s\S]{2,400}?)<\/a>/i.exec(seg);
    if (!anchor) continue;
    const url = anchor[1];
    const title = cleanText(anchor[2], 160);
    if (!title) continue;

    const companyMatch = /filterByCompany\(\d+\)[\s\S]{0,200}?>\s*([^<]{1,90}?)\s*<\/a>/i.exec(seg);
    const company = companyMatch ? cleanText(companyMatch[1], 90) : undefined;

    // الموقع في رابط تصفية صريح: wire:click.prevent="filterByLocation(3)" → Sana'a
    const locMatch = /filterByLocation\(\d+\)[\s\S]{0,200}?>\s*([^<]{1,80}?)\s*<\/a>/i.exec(seg);
    // احتياط: بعد العنوان يأتي الموقع ثم آخر موعد: «Aden 14 Nov, 26»
    const tail = cleanText(seg.slice(anchor.index + anchor[0].length), 160);
    const location =
      (locMatch ? cleanText(locMatch[1], 60) : cleanText(tail.replace(DATE_TEXT, " "), 60)) ||
      undefined;
    const head = cleanText(seg.slice(0, 600), 200);
    const postedRaw = new RegExp(DATE_TEXT.source).exec(head)?.[0];

    seen.add(id);
    items.push({
      externalId: `job-${id}`,
      title,
      description: company ? `جهة العمل: ${company}` : undefined,
      address: location && location.length > 1 ? location : undefined,
      company: company ?? "جهة عمل معلنة",
      sourceUrl: url,
      postedAt: parseYemenHrDate(postedRaw),
    });
    if (items.length >= limit) break;
  }
  return items;
}

// ── باب اليمن ───────────────────────────────────────────────────────────

export function parseJobLinks(html: string, limit: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /href="(\/jobs\/[^"#?]+\/)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const path = m[1];
    if (seen.has(path)) continue;
    seen.add(path);
    out.push(path);
    if (out.length >= limit) break;
  }
  return out;
}

export function parseJobPosting(html: string, url: string): IngestedItem | null {
  const ld = jsonLdOfType(html, "JobPosting");
  if (!ld) return null;
  const title = cleanText(str(ld.title) ?? str(ld.name) ?? "", 160);
  if (!title) return null;
  const org = (ld.hiringOrganization ?? {}) as Record<string, unknown>;
  const company = cleanText(str(org.name) ?? "", 90) || undefined;
  const description = cleanText(str(ld.description) ?? "", MAX_DESCRIPTION) || undefined;
  const { address } = nestedAddress(ld.jobLocation);
  const slug = url.replace(/\/+$/, "").split("/").pop() ?? url;
  // بصمة قصيرة ثابتة: آخر ٦–١٠ محارف سداسية من المسار (أو المسار كاملاً كاحتياط).
  const code = /-([a-f0-9]{6,10})$/i.exec(decodeURIComponent(slug))?.[1];
  const salary = (ld.baseSalary ?? {}) as Record<string, unknown>;
  const value = (salary.value ?? {}) as Record<string, unknown>;
  const priceInfo = parsePrice(str(value.value ?? salary.value));
  return {
    externalId: `job-${code ?? decodeURIComponent(slug)}`,
    title,
    description,
    company,
    address,
    sourceUrl: url,
    postedAt: parseDate(str(ld.datePosted)),
    ...priceInfo,
  };
}

// ── سكنك ────────────────────────────────────────────────────────────────

export function parseSitemapLocs(xml: string): { loc: string; lastmod?: string }[] {
  const out: { loc: string; lastmod?: string }[] = [];
  const re = /<url>([\s\S]*?)<\/url>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const block = m[1];
    const loc = /<loc>\s*([^<\s]+)\s*<\/loc>/i.exec(block)?.[1];
    if (!loc) continue;
    out.push({ loc, lastmod: /<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i.exec(block)?.[1] });
  }
  return out;
}

export function parsePropertyListing(
  html: string,
  url: string,
  lastmod?: string
): IngestedItem | null {
  const ld = jsonLdOfType(html, "RealEstateListing");
  if (!ld) return null;
  const title = cleanText(str(ld.name) ?? str(ld.headline) ?? "", 160);
  if (!title) return null;
  const description = cleanText(str(ld.description) ?? "", MAX_DESCRIPTION) || undefined;
  const offers = (ld.offers ?? {}) as Record<string, unknown>;
  const { price } = parsePrice(str(offers.price) ?? str(offers.lowPrice));
  const currency = /\$|usd/i.test(str(offers.priceCurrency) ?? "") ? "usd" : undefined;
  const main = (ld.mainEntity ?? {}) as Record<string, unknown>;
  const { address } = nestedAddress(main.address ? { address: main.address } : ld.address);
  const image = Array.isArray(ld.image) ? str(ld.image[0]) : str(ld.image);
  const code = url.replace(/\/+$/, "").split("/").pop() ?? url;
  return {
    externalId: `property-${code}`,
    title,
    description,
    address,
    imageUrl: image,
    price,
    currency,
    sourceUrl: url,
    postedAt: parseDate(str(ld.datePosted)) ?? parseDate(lastmod),
  };
}

// ── العقارية.كوم (صفحات مُخدَّمة من السيرفر بلا JSON-LD) ──────────────

/** روابط عروض العقارية (`/ar/offers/<id>`) — مرتّبة كما وردت في الصفحة. */
export function parseOfferLinks(html: string, limit: number): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/\/ar\/offers\/(\d{3,})/g)) {
    const path = `/ar/offers/${m[1]}`;
    if (!out.includes(path)) out.push(path);
    if (out.length >= limit) break;
  }
  return out;
}

function metaContent(html: string, key: string): string | undefined {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']+)["']`,
    "i"
  );
  return re.exec(html)?.[1];
}

/** عرض عقاري من صفحة تفاصيل مُخدَّمة (og:title + og:image + السعر العربي). */
export function parseAlaqaryaOffer(html: string, url: string): IngestedItem | null {
  const id = /\/ar\/offers\/(\d+)/.exec(url)?.[1];
  if (!id) return null;
  const rawTitle = metaContent(html, "og:title") ?? /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? "";
  const title = cleanText(rawTitle, 160)
    .replace(/^#\s*/, "")
    .replace(/\s*\|\s*العقارية\s*$/, "")
    .trim();
  if (title.length < 4) return null;
  const priceMatch = /([\d,]{4,})\s*(?:ريال|ر\.ي|YER)/.exec(html)?.[0];
  const { price } = parsePrice(priceMatch);
  // وصف الموقع العام ليس وصفاً للإعلان — لا ننشره.
  const rawDescription = cleanText(metaContent(html, "og:description") ?? "", MAX_DESCRIPTION);
  const description = /محرك بحث العقارية|منصة ومحرك بحث/.test(rawDescription)
    ? undefined
    : rawDescription || undefined;
  const imageUrl = metaContent(html, "og:image");
  return {
    externalId: `offer-${id}`,
    title,
    description,
    imageUrl: imageUrl && /^https?:/.test(imageUrl) ? imageUrl : undefined,
    price,
    sourceUrl: url,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 📇 استخراج بيانات جهة النشر من الإعلان الأصلي
// ────────────────────────────────────────────────────────────────────────

/** بيانات جهة النشر كما تُستخرج من نص الإعلان الأصلي. */
export type PublisherContact = {
  name?: string;
  address?: string;
  /** أرقام بصيغة دولية رقمية (9677XXXXXXXX) — جاهزة لواتساب و`tel:` */
  phones: string[];
  whatsapp?: string;
  email?: string;
};

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** يحوّل الأرقام العربية/الفارسية إلى لاتينية قبل أي مطابقة. */
export function latinDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const i = ARABIC_DIGITS.indexOf(ch);
    out += i >= 0 ? String(i) : ch;
  }
  return out;
}

/**
 * يوحّد رقم الهاتف إلى صيغة دولية رقمية بلا رموز (9677XXXXXXXX).
 * يقبل: 7XXXXXXXX · 07XXXXXXXX · 9677XXXXXXXX · 00967 7XXXXXXXX.
 */
export function normalizeYemenPhone(raw: string): string | undefined {
  const d = latinDigits(String(raw ?? "")).replace(/\D/g, "");
  if (d.length === 9 && /^7[013789]/.test(d)) return `967${d}`;
  if (d.length === 10 && /^07[013789]/.test(d)) return `967${d.slice(1)}`;
  if (d.length === 12 && d.startsWith("967")) return d;
  if (d.length === 14 && d.startsWith("00967")) return d.slice(2);
  if (d.length === 13 && d.startsWith("00967")) return d.slice(2);
  return undefined;
}

/**
 * يستخرج من نص الإعلان الأصلي: اسم الجهة/المتجر، العنوان، كل أرقام
 * الهاتف، رقم الواتساب (من رابط wa.me أو من ذكر «واتساب»)، والبريد.
 * كل الأنماط محدودة الطول (لا رجوع خلفي) كي لا تستهلك المعالج.
 */
export function extractPublisherContact(
  text: string,
  hints?: { company?: string; address?: string }
): PublisherContact {
  const src = latinDigits(String(text ?? "")).slice(0, 12_000);
  const phones: string[] = [];
  const add = (value?: string) => {
    if (value && !phones.includes(value) && phones.length < 4) phones.push(value);
  };

  // 1) روابط واتساب المباشرة — أعلى ثقة، وتحدد رقم الواتساب صراحةً.
  let whatsapp: string | undefined;
  for (const m of src.matchAll(/(?:wa\.me\/|whatsapp\.com\/send\?phone=)(\+?\d{7,15})/gi)) {
    const n = normalizeYemenPhone(m[1]);
    if (n) {
      add(n);
      whatsapp = whatsapp ?? n;
    }
  }

  // 2) أرقام يمنية مكتوبة في نص الإعلان (بفواصل أو مسافات).
  for (const m of src.matchAll(/(?:\+?967[\s-]?|00967[\s-]?|0)?7[013789][\s-]?\d{3}[\s-]?\d{4}/g)) {
    add(normalizeYemenPhone(m[0]));
  }

  // 3) صيغ دولية صريحة (+967… أو +20… أو +966…) مع مسافات داخلية.
  for (const m of src.matchAll(/\+\d[\d\s-]{8,18}\d/g)) {
    const digits = m[0].replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 15) add(digits);
  }

  const email = /[A-Za-z0-9._%+-]{2,64}@[A-Za-z0-9-]{2,32}(?:\.[A-Za-z0-9-]{2,16}){1,3}/.exec(src)?.[0];
  // الاسم الصريح المسبوق بوسم (الجهة/المتجر/الشركة…) موثوق دائماً.
  const labelledName = /(?:الجهة|المتجر|الشركة|المؤسسة|المكتب|المعلن|صاحب الإعلان)\s*[:：\-–]\s*([^\n|،,]{3,50})/.exec(src)?.[1]?.trim();
  // اسم متجر/شركة مكتوب بلا نقطتين: يُقبل فقط إذا وُجد رقم أو بريد فعلي
  // (وإلا لالتقطنا عبارات عشوائية مثل «شركة براتب مجزٍ» في إعلان وظيفة).
  const hasContact = phones.length > 0 || Boolean(email);
  const looseName = hasContact
    ? /(?:^|\n)\s*(?:[^\n]{0,30}?)(?:متجر|معرض|مؤسسة|شركة|مكتب)\s+([^\n|،,]{3,40})/.exec(src)?.[1]?.trim()
    : undefined;
  const name = (hints?.company ?? "").trim() || labelledName || looseName;
  const address =
    (hints?.address ?? "").trim() ||
    /(?:العنوان|الموقع|المنطقة)\s*[:：\-–]\s*([^\n|]{3,70})/.exec(src)?.[1]?.trim();

  // رقم مذكور مباشرةً بعد كلمة «واتساب» هو رقم الواتساب المعتمد.
  if (!whatsapp) {
    const near = /(?:واتساب|واتس|whatsapp)[^\d\n]{0,15}(\+?\d[\d\s-]{7,18})/i.exec(src)?.[1];
    whatsapp = normalizeYemenPhone(near ?? "");
  }
  // إن ذُكر الواتساب بلا رقم محدد فكل أرقامه تُعدّ واتساب.
  if (!whatsapp && phones[0] && /واتساب|واتس|whatsapp/i.test(src)) whatsapp = phones[0];

  return { name, address, phones, whatsapp, email };
}

/** هل استُخرجت أي بيانات تواصل فعلية؟ (لتحديد إن كانت جهة النشر معروفة) */
export function hasPublisherContact(contact: PublisherContact): boolean {
  return Boolean(contact.name || contact.address || contact.phones.length || contact.email);
}
