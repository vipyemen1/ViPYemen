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

export function extractPhones(text: string): string[] {
  const t = arToLatinDigits(text || "");
  const raw = t.match(/(?:\+?967|00967)?[\s\-]?7\d{2}[\s\-]?\d{3}[\s\-]?\d{3}|\+?\d{9,15}/g) || [];
  const out: string[] = [];
  for (const m of raw) {
    const digits = m.replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 15) continue;
    if (!out.includes(digits)) out.push(digits);
  }
  return out;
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

export function stripTitleFromDescription(description: string, title: string): string {
  let d = stripHtml(description || "");
  const t = cleanTitle(title || "").trim();
  if (!t || t.length < 4) return d;
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  d = d.replace(new RegExp(esc, "gi"), " ").replace(/\s+/g, " ").trim();
  return d;
}

export function detectCity(text: string): string {
  const t = arToLatinDigits(text || "");
  for (const c of CITIES) if (t.includes(c)) return c;
  return "";
}

export function detectDistrict(text: string): string {
  const t = text || "";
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

export function detectPrice(text: string): { price: number | null; currency: string } {
  const t = arToLatinDigits(text || "").replace(/,/g, "");
  // صيغ المضاعف: 50 ألف ريال / 2 مليون ريال / 30 thousand YER
  const mult = t.match(/(\d{2,9})\s*(ألف|الف|thousand|مليون|million)\s*(?:ريال|YER|ر\.ي|دولار|USD|\$|SAR|سعودي)?/i);
  if (mult) {
    const factor = /مليون|million/i.test(mult[2]) ? 1_000_000 : 1000;
    const n = Number(mult[1]) * factor;
    const cur = /دولار|USD|\$/i.test(mult[0]) ? "USD" : "YER";
    if (Number.isFinite(n) && n > 0) return { price: n, currency: cur };
  }
  const patterns: Array<{ re: RegExp; cur: string }> = [
    { re: /(?:\$|USD|دولار)\s*(\d{2,9})/i, cur: "USD" },
    { re: /(\d{2,9})\s*(?:\$|USD|دولار)/i, cur: "USD" },
    { re: /(\d{2,9})\s*(?:ريال\s*سعودي|ر\.?\s*س|SAR)/i, cur: "SAR" },
    { re: /(\d{2,9})\s*(?:ريال|YER|ر\.ي|سعودي)/i, cur: "YER" },
  ];
  for (const p of patterns) {
    const m = t.match(p.re);
    if (m) {
      let n = Number(m[1]);
      const before = t.slice(Math.max(0, (m.index || 0) - 12), m.index || 0);
      if (/ألف|الف|thousand/i.test(before)) n *= 1000;
      if (/مليون|million/i.test(before)) n *= 1_000_000;
      if (Number.isFinite(n) && n > 0) return { price: n, currency: p.cur };
    }
  }
  return { price: null, currency: "YER" };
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
  city: string;
  district: string;
  propertyType: string;
  area: string;
  purpose: string;
  phone: string;
  rawText: string;
  sourceCategory?: string;
  sourceSubcategory?: string;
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
  let priceInfo = { price: null as number | null, currency: "YER" };
  if (priceLine && !/عند\s*التواصل/.test(priceLine)) priceInfo = detectPrice(priceLine);
  if (priceInfo.price === null) priceInfo = detectPrice(adText);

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
  desc = desc.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim().slice(0, 1200);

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
  const phones = extractPhones(tel || wa || adText);
  const bodyText = stripHtml(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " "));

  return {
    title,
    description: desc,
    images: images.slice(0, 10),
    price: priceInfo.price,
    currency: priceInfo.currency || "YER",
    city,
    district,
    propertyType: detectPropertyType(`${title} ${desc} ${adText}`),
    area: detectArea(adText),
    purpose: detectPurpose(`${title} ${desc}`),
    phone: phones[0] ? `+${phones[0]}` : "",
    rawText: bodyText.slice(0, 12000),
    sourceCategory: sourceCategory || undefined,
    sourceSubcategory: sourceSubcategory || undefined,
  };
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
  let ldTitle = ""; let ldDesc = ""; let ldPrice: number | null = null; let ldCurrency = ""; let ldCity = ""; let ldArea = ""; let ldType = "";
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(decodeEntities(m[1]).trim());
      const nodes = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.["@graph"]) ? parsed["@graph"] : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const typeName = String(node["@type"] || "").toLowerCase();
        if (typeName.includes("product") || typeName.includes("realestate") || typeName.includes("offer") || typeName.includes("apartment") || typeName.includes("house") || typeName.includes("jobposting") || typeName.includes("residence") || typeName.includes("place")) {
          if (!ldTitle && node.name) ldTitle = String(node.name);
          if (!ldDesc && node.description) ldDesc = stripHtml(String(node.description));
          if (!ldType && node["@type"]) ldType = String(node["@type"]);
          const imgs = Array.isArray(node.image) ? node.image : node.image ? [node.image] : [];
          for (const im of imgs) addImg(typeof im === "string" ? im : im?.url || im?.contentUrl);
          const offers = Array.isArray(node.offers) ? node.offers[0] : node.offers;
          if (offers) {
            const p = Number(offers.price ?? offers.lowPrice);
            if (Number.isFinite(p) && p > 0) ldPrice = p;
            if (offers.priceCurrency) ldCurrency = String(offers.priceCurrency).toUpperCase();
          }
          const addr = node.address;
          if (addr && typeof addr === "object") { if (addr.addressLocality) ldCity = String(addr.addressLocality); }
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

  // Description: og:description then JSON-LD then largest text block
  const bodyText = stripHtml(html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " "));
  const ogDesc = metaContent(html, ["og:description", "twitter:description", "description"]) || ldDesc;
  const ogTitle = metaContent(html, ["og:title", "twitter:title"]) || ldTitle || decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
  const textForExtraction = `${cleanTitle(ogTitle)} ${ogDesc} ${bodyText}`;
  const priceInfo = detectPrice(bodyText) .price ? detectPrice(bodyText) : (ldPrice ? { price: ldPrice, currency: ldCurrency || "YER" } : detectPrice(textForExtraction));
  const phones = extractPhones(bodyText) || extractPhones(ogDesc);
  return {
    title: cleanTitle(ogTitle),
    description: stripHtml(ogDesc).slice(0, 1200),
    images: images.slice(0, 10),
    price: priceInfo.price,
    currency: priceInfo.currency || ldCurrency || "YER",
    city: detectCity(textForExtraction) || (ldCity && detectCity(ldCity)) || "",
    district: detectDistrict(bodyText),
    propertyType: detectPropertyType(`${ogTitle} ${bodyText}`) || detectPropertyType(ldType),
    area: detectArea(bodyText) || ldArea,
    purpose: detectPurpose(`${ogTitle} ${bodyText}`),
    phone: phones[0] ? `+${phones[0]}` : "",
    rawText: bodyText.slice(0, 12000),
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
  "/privacy", "/terms", "/faq", "/blog", "/news", "/articles", "/category",
  "/categories", "/search", "/city", "/find-properties", "/find-jobs", "/grants",
  "/scholarships", "/tenders",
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
