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
  if (!AR.test(t)) return false;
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
