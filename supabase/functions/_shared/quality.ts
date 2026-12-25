// ViP Yemen — Publishing quality gate (shared edge copy, v6.31.1).
// Mirrors src/lib/listingQuality.ts and apps/admin-app/lib/listingQuality.js.
// A listing is publishable only when listingQualityMissing() returns [].

export type QualityListing = {
  title?: string | null;
  description?: string | null;
  category?: string | null;
  price?: number | string | null;
  city?: string | null;
  image_url?: string | null;
  fields?: Record<string, any> | null;
  quality_override?: boolean | null;
};

const AR = /[\u0600-\u06FF]/;
const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/;
const DEMO_WORDS = /(demo|dummy|sample|lorem|placeholder|تجريبي|تجريبية|تجريب|اختبار|تجربة|وهمي)/i;
const DEMO_TEST_WORD = /(^|[^a-z])(test|tests|testing)([^a-z]|$)/i;
const GENERIC_TITLES = new Set([
  "yemen real estate", "real estate", "properties", "property", "jobs", "job",
  "عقارات", "عقار", "وظائف", "وظيفة", "إعلان", "اعلان", "عروض", "عرض",
  "منتجات", "منتج", "سيارات", "سيارة", "حراج", "للبيع",
]);
const GENERIC_CITIES = new Set(["", "اليمن", "yemen", "الجمهورية اليمنية"]);
const CONTACT_PRICE = /(عند\s*التواصل|بالتواصل|على\s*التواصل|السعر\s*عند|حسب\s*التواصل|التفاوض|contact\s*for\s*price|price\s*on\s*request)/i;
const PROPERTY_TYPE_WORDS = /(أرض|ارض|شقة|فيلا|منزل|بيت|عمارة|محل|مزرعة|مكتب|عقار|سكن|شقق|أراضي|اراضي)/;

export function str(v: any): string {
  return v === null || v === undefined ? "" : String(v);
}

export function hasImage(l: QualityListing): boolean {
  const f = l.fields || {};
  const ok = (u: any) => typeof u === "string" && /^https?:\/\//i.test(u);
  if (ok(l.image_url) || ok((f as any).imageUrl)) return true;
  const imgs = Array.isArray((f as any).images) ? (f as any).images : [];
  if (imgs.some(ok)) return true;
  const atts = Array.isArray((f as any).attachments) ? (f as any).attachments : [];
  return atts.some((a: any) => ok(a?.url) && String(a?.kind || "image") === "image");
}

export function imageList(l: QualityListing): string[] {
  const f = l.fields || {};
  const out: string[] = [];
  const add = (u: any) => {
    if (typeof u === "string" && /^https?:\/\//i.test(u) && !out.includes(u)) out.push(u);
  };
  add(l.image_url);
  add((f as any).imageUrl);
  if (Array.isArray((f as any).images)) (f as any).images.forEach(add);
  if (Array.isArray((f as any).attachments)) {
    (f as any).attachments.forEach((a: any) => {
      if (String(a?.kind || "image") === "image") add(a?.url);
    });
  }
  return out;
}

export function hasExplicitContactPrice(l: QualityListing): boolean {
  const text = `${str(l.description)} ${JSON.stringify(l.fields || {})}`;
  return CONTACT_PRICE.test(text);
}

export function hasPrice(l: QualityListing): boolean {
  const p = Number(l.price);
  return Number.isFinite(p) && p > 0;
}

export function titleIsArabicDescriptive(titleRaw: any): boolean {
  const t = str(titleRaw).trim();
  // v6.34.1: a title must contain at least one real Arabic word (2+ Arabic letters).
  // Latin model names and numbers are allowed inside an Arabic title, but a
  // Latin-only title (e.g. "MINI Cooper 2013") is never accepted.
  if (!AR.test(t)) return false;
  if (!/[\u0600-\u06FF]{2,}/.test(t)) return false;
  if (t.length < 5) return false;
  const low = t.toLowerCase();
  if (GENERIC_TITLES.has(low)) return false;
  if (DEMO_WORDS.test(t) || DEMO_TEST_WORD.test(t)) return false;
  return true;
}

export function descriptionQuality(titleRaw: any, descRaw: any, minLen = 10): { ok: boolean; reason?: "missing" | "demo" | "duplicate" | "short" | "english" } {
  const d = str(descRaw).trim();
  const t = str(titleRaw).trim().toLowerCase();
  if (!d) return { ok: false, reason: "missing" };
  if (DEMO_WORDS.test(d) || DEMO_TEST_WORD.test(d)) return { ok: false, reason: "demo" };
  if (t.length >= 4 && d.toLowerCase().includes(t)) return { ok: false, reason: "duplicate" };
  if (d.length < minLen) return { ok: false, reason: "short" };
  if (!AR.test(d) && /[A-Za-z]{4,}/.test(d)) return { ok: false, reason: "english" };
  return { ok: true };
}

export function hasCity(l: QualityListing): boolean {
  const city = str(l.city).trim();
  const f = l.fields || {};
  const district = str((f as any).district || (f as any).neighborhood || "").trim();
  if (!GENERIC_CITIES.has(city.toLowerCase())) return true;
  return district.length > 0;
}

export function listingQualityMissing(l: QualityListing): string[] {
  const missing: string[] = [];
  const title = str(l.title).trim();
  if (!AR.test(title)) missing.push("عنوان عربي وصفي");
  else if (!titleIsArabicDescriptive(title)) missing.push("عنوان عربي وصفي غير تجريبي");
  const descCheck = descriptionQuality(title, l.description, 10);
  if (!descCheck.ok) {
    const label: Record<string, string> = {
      missing: "وصف الإعلان",
      demo: "وصف غير تجريبي",
      duplicate: "وصف غير مكرر لعنوان الإعلان",
      short: "وصف كافٍ (10 أحرف على الأقل)",
      english: "وصف بالعربية",
    };
    missing.push(label[descCheck.reason || "missing"]);
  }
  if (hasExplicitContactPrice(l) === false && !hasPrice(l)) {
    // Generic check for all categories that need a price below; added per category.
  }
  const cat = str(l.category);
  const f = l.fields || {};
  if (cat === "real_estate" || cat === "realestate") {
    if (!hasImage(l)) missing.push("صورة واحدة على الأقل");
    if (!hasPrice(l) && !hasExplicitContactPrice(l)) missing.push("السعر أو عبارة «عند التواصل» صراحة");
    if (!hasCity(l)) missing.push("المدينة (وليس اليمن فقط)");
    const ptype = str((f as any).propertyType).trim();
    if (!ptype && !PROPERTY_TYPE_WORDS.test(title)) missing.push("نوع العقار");
    const area = str((f as any).area).trim();
    if (!/\d/.test(area)) missing.push("المساحة");
  } else if (cat === "jobs") {
    if (!hasCity(l)) missing.push("المدينة");
    if (descriptionQuality(title, l.description, 20).ok === false) {
      const label = "وصف وظيفي كافٍ (20 حرفاً على الأقل)";
      if (!missing.includes(label)) missing.push(label);
    }
    const hasRole = Boolean(str((f as any).profession || (f as any).company || (f as any).jobTitle).trim());
    if (!hasRole && !AR.test(title)) missing.push("المسمى الوظيفي");
  } else if (cat === "e_marketing" || cat === "emarket") {
    if (!hasImage(l)) missing.push("صورة واحدة على الأقل");
    if (!hasPrice(l) && !hasExplicitContactPrice(l)) missing.push("السعر أو عبارة «عند التواصل» صراحة");
    if (!hasCity(l)) missing.push("المدينة");
  } else {
    // software and any other category
    if (!hasImage(l) && cat === "software") missing.push("صورة واحدة على الأقل");
  }
  return missing;
}

/** True when a title looks like an ID/code (e.g. "SA BFA56A") and not a real title. */
export function looksLikeCodeTitle(titleRaw: any): boolean {
  const t = str(titleRaw).trim();
  if (!t) return false;
  if (AR.test(t)) return false;
  const compact = t.replace(/[\s\-_./#]+/g, "");
  if (!compact) return false;
  if (/^[A-Z0-9]{3,16}$/i.test(compact)) return true;
  return /^[A-Z0-9\s\-_./#]{3,24}$/i.test(t) && !/[aeiou]{2,}/i.test(t);
}

/** Strict pre-publish gate for auto-ingested items (v6.31.4).
 * Returns clear Arabic rejection reasons. Empty array = passes this gate.
 * Any rejected item is stored with status='rejected' and these reasons; never published. */
export const MIN_INGEST_DESCRIPTION = 40;
export const DUPLICATE_DESCRIPTION_REASON = "الوصف مكرر حرفياً لإعلان آخر";
export function normalizeDescForDedupe(descRaw: any): string {
  return str(descRaw).toLowerCase().replace(/\s+/g, " ").trim();
}

export function ingestRejectionReasons(l: QualityListing & { source_url?: string | null; duplicateDescription?: boolean }): string[] {
  const reasons: string[] = [];
  const title = str(l.title).trim();
  const desc = str(l.description).trim();
  const cat = str(l.category);
  const isJob = cat === "jobs";
  if (!title) reasons.push("العنوان فارغ");
  else {
    if (looksLikeCodeTitle(title)) reasons.push("العنوان كود/معرّف وليس عنواناً");
    else if (title.length < 5) reasons.push("العنوان أقصر من الحد الأدنى");
    if (!AR.test(title)) reasons.push("العنوان ليس عربياً وصفياً");
  }
  if (!desc) reasons.push("الوصف فارغ");
  else {
    if (title && desc.toLowerCase() === title.toLowerCase()) reasons.push("الوصف مطابق للعنوان");
    else if (title.length >= 4 && desc.toLowerCase().includes(title.toLowerCase())) reasons.push("الوصف مكرر للعنوان");
    if (desc.length < MIN_INGEST_DESCRIPTION) reasons.push("الوصف أقصر من 40 حرفاً");
  }
  if (l.duplicateDescription) reasons.push(DUPLICATE_DESCRIPTION_REASON);
  if (l.source_url !== undefined && !/^https?:\/\//i.test(str(l.source_url))) reasons.push("رابط المصدر مفقود");
  if (!isJob && !hasImage(l)) reasons.push("لا توجد صورة صالحة");
  if (!isJob && !hasPrice(l) && !hasExplicitContactPrice(l)) reasons.push("لا يوجد سعر ولا وصف حقيقي");
  if ((cat === "real_estate" || cat === "realestate") && !hasCity(l)) reasons.push("الموقع عام (الدولة دون مدينة)");
  return reasons;
}

export function isQualityComplete(l: QualityListing): boolean {
  if (l.quality_override === true) return true;
  return listingQualityMissing(l).length === 0;
}

export function validateForPublish(l: QualityListing): { ok: boolean; missing: string[]; override: boolean } {
  if (l.quality_override === true) return { ok: true, missing: [], override: true };
  const missing = listingQualityMissing(l);
  return { ok: missing.length === 0, missing, override: false };
}

// ── v6.33.0: mandatory publish quality gate ────────────────────────────────
// An auto-ingested listing is published automatically ONLY when every check
// passes: valid image, real description >= 40 chars, Arabic descriptive title,
// price inside a reasonable range for its section/currency (or price=null with
// currency=null and a strong description for jobs/services), and no duplicate
// of an already published listing. Anything else stays pending_review with the
// exact hold reasons recorded.

export const GATE_MIN_DESCRIPTION = 40;
export const GATE_STRONG_DESCRIPTION = 80;
export type PriceClass = "vehicle" | "furniture" | "electronics" | "service" | "general";
export type PriceRange = [number, number];

const VEHICLE_RE = /(سيار|سياره|سيارة|تويوتا|انفنيتي|كوبر|mini\s*cooper|هايلوكس|كامري|لكزس|مرسيدس|هيونداي|كيا|نيسان|شيفروليه|فورد|جيب|دراجة|دراجه|موتر)/i;
const FURNITURE_RE = /(أثاث|اثاث|ديكور|تحف|مجلس|مجالس|مفروشات|مطبخ|ستائر|سجاد)/;
const ELECTRONICS_RE = /(أجهزة|اجهزة|إلكترون|الكترون|كمبيوتر|جوالات|هواتف|تلفزيونات|لابتوب|حاسوب|صوتيات)/;
const SERVICE_RE = /(خدمة|خدمات|معلم|مقاولات|صيانة|تركيب|تصميم|برمجة|تطوير|تسويق|وظيفة|وظائف|توظيف|مطلوب|تصنيع|مصنع|ورشة|طباعة|نقل|توصيل|دروس|تعليم|استشارات|مقاول)/;

// Reasonable price range per section and currency (inclusive).
const CATEGORY_RANGES: Record<string, Record<string, PriceRange>> = {
  jobs: { YER: [30_000, 50_000_000], SAR: [300, 100_000], USD: [100, 100_000] },
  // v6.36.0: real estate uses two ranges by purpose (rent / sale), see priceRangeFor.
  real_estate: { YER: [5_000_000, 50_000_000_000], SAR: [35_000, 350_000_000], USD: [10_000, 100_000_000] },
  e_marketing: { YER: [3_000, 5_000_000_000], SAR: [50, 500_000_000], USD: [10, 20_000_000] },
  software: { YER: [10_000, 1_000_000_000], SAR: [100, 1_000_000], USD: [50, 1_000_000] },
};
export const CLASS_RANGES: Record<PriceClass, Record<string, PriceRange>> = {
  general: { YER: [3_000, 5_000_000_000], SAR: [50, 500_000_000], USD: [10, 20_000_000] },
  // v6.36.0 owner-calibrated realistic upper bounds.
  vehicle: { YER: [500_000, 300_000_000], SAR: [5_000, 2_000_000], USD: [1_500, 600_000] },
  furniture: { YER: [10_000, 30_000_000], SAR: [100, 150_000], USD: [20, 100_000] },
  electronics: { YER: [3_000, 50_000_000], SAR: [50, 250_000], USD: [10, 200_000] },
  // v6.34.1: services and manufacturing have their own range (not the product range).
  service: { YER: [5_000, 5_000_000], SAR: [50, 500_000], USD: [10, 500_000] },
};

export function priceClassOf(l: QualityListing): PriceClass {
  const cat = str(l.category).toLowerCase();
  if (cat === "real_estate" || cat === "realestate" || cat === "jobs") return "general";
  const src = `${str((l.fields as any)?.sourceCategory)} ${str((l.fields as any)?.sourceSubcategory)} ${str(l.title)}`;
  // Subcategory/title signals, most specific first. Services/manufacturing
  // (e.g. تصنيع أفران) are not priced like goods.
  if (SERVICE_RE.test(str((l.fields as any)?.sourceSubcategory)) || SERVICE_RE.test(str((l.fields as any)?.sourceCategory)) || SERVICE_RE.test(str(l.title))) return "service";
  if (VEHICLE_RE.test(src)) return "vehicle";
  if (FURNITURE_RE.test(src)) return "furniture";
  if (ELECTRONICS_RE.test(src)) return "electronics";
  return "general";
}

// v6.36.0: real-estate has two ranges: monthly rent from 20,000 YER, sale from 5,000,000 YER.
const RENT_RE = /(إيجار|ايجار|للإيجار|للايجار|rent)/i;
const REAL_ESTATE_RANGES = {
  rent: { YER: [20_000, 5_000_000_000], SAR: [150, 35_000_000], USD: [40, 10_000_000] } as Record<string, PriceRange>,
  sale: { YER: [5_000_000, 50_000_000_000], SAR: [35_000, 350_000_000], USD: [10_000, 100_000_000] } as Record<string, PriceRange>,
};

export function priceRangeFor(l: QualityListing, currencyRaw: string): { cls: PriceClass; min: number; max: number } | null {
  const cur = normalizeGateCurrency(currencyRaw);
  if (!cur) return null;
  const cls = priceClassOf(l);
  const cat = str(l.category).toLowerCase();
  const catBase = cat === "emarket" ? "e_marketing" : cat === "realestate" ? "real_estate" : cat;
  if (catBase === "real_estate") {
    const isRent = RENT_RE.test(`${str((l.fields as any)?.purpose)} ${str(l.title)} ${str(l.description)}`);
    const rr = (isRent ? REAL_ESTATE_RANGES.rent : REAL_ESTATE_RANGES.sale)[cur];
    return rr ? { cls, min: rr[0], max: rr[1] } : null;
  }
  const base = CLASS_RANGES[cls]?.[cur] || null;
  const catRange = CATEGORY_RANGES[catBase]?.[cur] || null;
  // A class override (vehicle/furniture/electronics) is stricter than the
  // section default; otherwise use the section default.
  const r = cls !== "general" ? base : (catRange || base);
  if (!r) return null;
  return { cls, min: r[0], max: r[1] };
}

export function normalizeGateCurrency(raw: unknown): string {
  const s = str(raw).trim().toUpperCase();
  if (!s) return "";
  if (/^(YER|SAR|USD)$/.test(s)) return s;
  if (/USD|\$|دولار/.test(s)) return "USD";
  if (/SAR|سعودي|ر\.?\s*س/.test(s)) return "SAR";
  if (/YER|ريال|ر\.?\s*ي/.test(s)) return "YER";
  return s;
}

export function isServiceListing(l: QualityListing): boolean {
  const cat = str(l.category).toLowerCase();
  if (cat === "jobs" || cat === "software") return true;
  const text = `${str(l.title)} ${str((l.fields as any)?.sourceCategory)} ${str(l.description)}`;
  return SERVICE_RE.test(text);
}


// ── v6.37.0: near-duplicate detection (same phone + close price + similar text) ──
export function phoneKey(raw: any): string {
  const d = str(raw).replace(/\D/g, "");
  // Compare the last 9 digits so +967/0 prefixes and spacing do not matter.
  return d.length >= 9 ? d.slice(-9) : "";
}
function bigrams(s: string): Set<string> {
  const t = s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}
export function textSimilarity(aRaw: any, bRaw: any): number {
  const a = bigrams(str(aRaw)), b = bigrams(str(bRaw));
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return (2 * inter) / (a.size + b.size);
}
export function isNearDuplicatePublished(l: QualityListing & { currency?: string | null; contact_phone?: string | null; source_url?: string | null; source_key?: string }, a: any): boolean {
  const keyA = str(a.source_key || a.source_url || "");
  const keyL = str(l.source_key || l.source_url || "");
  if (keyA && keyL && keyA === keyL) return false;
  const pL = phoneKey((l as any).contact_phone || (l.fields as any)?.phone);
  const pA = phoneKey(a.contact_phone || a.phone || a.fields?.phone);
  if (!pL || !pA || pL !== pA) return false;
  const priceL = Number(l.price), priceA = Number(a.price);
  if (!(Number.isFinite(priceL) && priceL > 0 && Number.isFinite(priceA) && priceA > 0)) return false;
  const curL = normalizeGateCurrency((l as any).currency), curA = normalizeGateCurrency(a.currency);
  if (curL && curA && curL !== curA) return false;
  const diff = Math.abs(priceL - priceA) / Math.max(priceL, priceA);
  if (diff > 0.05) return false;
  const tSim = textSimilarity(l.title, a.title);
  const dSim = textSimilarity(l.description, a.description);
  const tNorm = str(l.title).trim();
  const aNorm = str(a.title).trim();
  const contains = Boolean(tNorm && aNorm && (tNorm.includes(aNorm) || aNorm.includes(tNorm)) && Math.min(tNorm.length, aNorm.length) >= 8);
  // Require similar title AND similar description so one broker's different
  // properties (same phone/price) are not all treated as duplicates.
  return (tSim >= 0.65 || contains) && dSim >= 0.7;
}

export type PublishGateCheck = { key: "image" | "description" | "title" | "price" | "duplicate"; label: string; ok: boolean; detail?: string };
export type PublishGateResult = { ok: boolean; checks: PublishGateCheck[]; reasons: string[] };

export function publishGate(
  l: QualityListing & { currency?: string | null; duplicatePublished?: boolean },
  opts?: { duplicatePublished?: boolean; strictRealEstate?: boolean },
): PublishGateResult {
  const title = str(l.title).trim();
  const desc = str(l.description).trim();
  const checks: PublishGateCheck[] = [];

  const imageOk = hasImage(l);
  checks.push({ key: "image", label: "صورة صالحة واحدة على الأقل", ok: imageOk, detail: imageOk ? "صورة موجودة" : "لا توجد صورة صالحة" });

  const descCheck = descriptionQuality(title, desc, GATE_MIN_DESCRIPTION);
  const descLabels: Record<string, string> = {
    missing: "الوصف فارغ", demo: "الوصف تجريبي/غير حقيقي", duplicate: "الوصف مكرر للعنوان",
    short: `الوصف أقصر من ${GATE_MIN_DESCRIPTION} حرفاً`, english: "الوصف ليس عربياً",
  };
  const descOk = descCheck.ok;
  checks.push({
    key: "description", label: `وصف حقيقي لا يقل عن ${GATE_MIN_DESCRIPTION} حرفاً`, ok: descOk,
    detail: descOk ? `${desc.length} حرفاً` : descLabels[descCheck.reason || "missing"],
  });

  const titleOk = titleIsArabicDescriptive(title);
  checks.push({ key: "title", label: "عنوان عربي وصفي", ok: titleOk, detail: titleOk ? title.slice(0, 80) : "العنوان غير عربي وصفي" });

  // Price rule
  const rawPrice = l.price === null || l.price === undefined || String(l.price).trim() === "" ? null : Number(l.price);
  const rawCurrency = str(l.currency).trim();
  let priceOk = false;
  let priceDetail = "";
  if (rawPrice === null) {
    // v6.36.0: missing price is normalized to currency=null automatically.
    if (!isServiceListing(l)) {
      priceOk = false;
      priceDetail = "السعر مفقود وليس إعلان وظيفة/خدمة";
    } else if (!descCheck.ok || desc.length < GATE_STRONG_DESCRIPTION) {
      priceOk = false;
      priceDetail = `السعر مفقود والوصف غير قوي (أقل من ${GATE_STRONG_DESCRIPTION} حرفاً)`;
    } else {
      priceOk = true;
      priceDetail = "بدون سعر (price=null وcurrency=null) — وظيفة/خدمة بوصف قوي";
    }
  } else if (!Number.isFinite(rawPrice) || rawPrice <= 0) {
    priceOk = false;
    priceDetail = "السعر غير صالح";
  } else {
    const cur = normalizeGateCurrency(rawCurrency);
    if (!/^(YER|SAR|USD)$/.test(cur)) {
      priceOk = false;
      priceDetail = "العملة غير معروفة أو فارغة";
    } else {
      const range = priceRangeFor(l, cur);
      if (!range) {
        priceOk = false;
        priceDetail = `لا نطاق معروف لقسم ${str(l.category)} بعملة ${cur}`;
      } else if (rawPrice < range.min || rawPrice > range.max) {
        priceOk = false;
        priceDetail = `السعر ${rawPrice.toLocaleString("en-US")} ${cur} خارج النطاق المعقول (${range.min.toLocaleString("en-US")}–${range.max.toLocaleString("en-US")} ${cur}) — فئة ${range.cls}`;
      } else {
        priceOk = true;
        priceDetail = `${rawPrice.toLocaleString("en-US")} ${cur} ضمن النطاق (${range.cls})`;
      }
    }
  }
  checks.push({ key: "price", label: "سعر موجود وضمن نطاق معقول لقسمه وعملته", ok: priceOk, detail: priceDetail });

  const dup = Boolean(opts?.duplicatePublished ?? l.duplicatePublished);
  checks.push({ key: "duplicate", label: "لا تكرار مع منشور قائم", ok: !dup, detail: dup ? "مكرر لمنشور قائم (نفس العنوان/الوصف/المصدر)" : "لا تكرار" });

  // v6.34.1: optional stricter profile for real-estate listings (sakank etc.).
  // Every extra check must pass; missing data stays pending_review with reason.
  if (opts?.strictRealEstate && (str(l.category) === "real_estate" || str(l.category) === "realestate")) {
    const f = l.fields || {};
    const imgs = imageList(l);
    const imgOk2 = imgs.length >= 3;
    checks.push({ key: "images3" as any, label: "3 صور حقيقية على الأقل", ok: imgOk2, detail: imgOk2 ? `${imgs.length} صور` : `صور ${imgs.length} فقط (المطلوب 3)` });
    const district = str((f as any).district || (f as any).neighborhood || (f as any).areaName || "").trim();
    const districtOk = district.length >= 2;
    checks.push({ key: "district" as any, label: "المدينة والحي محددان", ok: districtOk, detail: districtOk ? `الحي: ${district.slice(0, 40)}` : "الحي مفقود" });
    const ptype = str((f as any).propertyType || "").trim();
    const ptypeOk = Boolean(ptype) || PROPERTY_TYPE_WORDS.test(str(l.title));
    checks.push({ key: "propertyType" as any, label: "نوع العقار محدد", ok: ptypeOk, detail: ptypeOk ? (ptype || "من العنوان") : "نوع العقار مفقود" });
    const purpose = str((f as any).purpose || "").trim();
    const purposeOk = /(بيع|إيجار|ايجار|للبيع|للإيجار|sale|rent)/i.test(`${purpose} ${str(l.title)}`);
    checks.push({ key: "purpose" as any, label: "الغرض بيع أو إيجار", ok: purposeOk, detail: purposeOk ? "محدد" : "الغرض غير محدد" });
    const areaRaw = `${str((f as any).area)} ${str(l.title)}`;
    const areaOk = /(\d+\s*(متر|م2|م²|لبن|لبنة|لبنه)|(?:متر|م2|لبن|لبنة|لبنه)\s*\d+)/i.test(areaRaw);
    checks.push({ key: "area" as any, label: "المساحة بالمتر أو اللبنة", ok: areaOk, detail: areaOk ? "مذكورة" : "المساحة مفقودة" });
    const phone = str((f as any).phone || "").replace(/[^0-9+]/g, "");
    const phoneOk = /^((\+?967)|0)?7[0-9]{8}$/.test(phone.replace(/^\+?9670?/, "")) || /^7[0-9]{8}$/.test(phone.replace(/^(\+?967|0)/, "")) || /^https?:\/\//i.test(str(l.source_url || (f as any).sourceUrl || ""));
    checks.push({ key: "contact" as any, label: "رقم يمني صحيح أو رابط تواصل المصدر", ok: phoneOk, detail: phoneOk ? "متوفر" : "التواصل مفقود أو غير صحيح" });
    const desc60 = descriptionQuality(title, desc, 60);
    const descOk2 = desc60.ok;
    checks.push({ key: "description60" as any, label: "وصف حقيقي ≥60 حرفاً", ok: descOk2, detail: descOk2 ? `${desc.length} حرفاً` : `وصف ${desc.length} حرفاً فقط (المطلوب 60)` });
    const postedRaw = str((f as any).postedAt || (f as any).sourcePostedAt || (l as any).created_at || "").slice(0, 10);
    const postedMs = Date.parse(postedRaw);
    const freshOk = Number.isFinite(postedMs) && (Date.now() - postedMs) <= 30 * 86400000;
    checks.push({ key: "fresh30" as any, label: "تاريخ نشر حديث ≤30 يوماً", ok: freshOk, detail: freshOk ? `منشور ${postedRaw}` : (postedRaw ? `أقدم من 30 يوماً (${postedRaw})` : "تاريخ النشر مفقود") });
  }

  const reasons = checks.filter((c) => !c.ok).map((c) => c.detail || c.label);
  return { ok: reasons.length === 0, checks, reasons };
}
