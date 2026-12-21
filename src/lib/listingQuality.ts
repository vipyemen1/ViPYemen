// ViP Yemen — Publishing quality gate (web copy, v6.31.1).
// Mirrors supabase/functions/_shared/quality.ts and apps/admin-app/lib/listingQuality.js.

export type QualityListing = {
  title?: string | null;
  description?: string | null;
  category?: string | null;
  price?: number | string | null;
  city?: string | null;
  imageUrl?: string | null;
  image_url?: string | null;
  fields?: Record<string, any> | null;
  quality_override?: boolean | null;
  qualityOverride?: boolean | null;
};

const AR = /[\u0600-\u06FF]/;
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

const str = (v: any): string => (v === null || v === undefined ? "" : String(v));

export function hasListingImage(l: QualityListing): boolean {
  const f = l.fields || {};
  const ok = (u: any) => typeof u === "string" && /^https?:\/\//i.test(u);
  if (ok(l.imageUrl) || ok(l.image_url) || ok((f as any).imageUrl)) return true;
  if (Array.isArray((f as any).images) && (f as any).images.some(ok)) return true;
  if (Array.isArray((f as any).attachments)) {
    return (f as any).attachments.some((a: any) => ok(a?.url) && String(a?.kind || "image") === "image");
  }
  return false;
}

export function listingHasExplicitContactPrice(l: QualityListing): boolean {
  return CONTACT_PRICE.test(`${str(l.description)} ${JSON.stringify(l.fields || {})}`);
}

export function listingHasPrice(l: QualityListing): boolean {
  const p = Number(l.price);
  return Number.isFinite(p) && p > 0;
}

export function listingTitleIsArabicDescriptive(title: any): boolean {
  const t = str(title).trim();
  if (!AR.test(t) || t.length < 5) return false;
  if (GENERIC_TITLES.has(t.toLowerCase())) return false;
  return !(DEMO_WORDS.test(t) || DEMO_TEST_WORD.test(t));
}

export function listingHasCity(l: QualityListing): boolean {
  const city = str(l.city).trim().toLowerCase();
  const f = l.fields || {};
  const district = str((f as any).district || (f as any).neighborhood).trim();
  return !GENERIC_CITIES.has(city) || district.length > 0;
}

function descQuality(title: any, desc: any, minLen: number): "ok" | "missing" | "demo" | "duplicate" | "short" | "english" {
  const d = str(desc).trim();
  const t = str(title).trim().toLowerCase();
  if (!d) return "missing";
  if (DEMO_WORDS.test(d) || DEMO_TEST_WORD.test(d)) return "demo";
  if (t.length >= 4 && d.toLowerCase().includes(t)) return "duplicate";
  if (d.length < minLen) return "short";
  if (!AR.test(d) && /[A-Za-z]{4,}/.test(d)) return "english";
  return "ok";
}

export function listingQualityMissing(l: QualityListing): string[] {
  const missing: string[] = [];
  const title = str(l.title).trim();
  if (!AR.test(title)) missing.push("عنوان عربي وصفي");
  else if (!listingTitleIsArabicDescriptive(title)) missing.push("عنوان عربي وصفي غير تجريبي");
  const dq = descQuality(title, l.description, 10);
  const descLabels: Record<string, string> = {
    missing: "وصف الإعلان",
    demo: "وصف غير تجريبي",
    duplicate: "وصف غير مكرر لعنوان الإعلان",
    short: "وصف كافٍ (10 أحرف على الأقل)",
    english: "وصف بالعربية",
  };
  if (dq !== "ok") missing.push(descLabels[dq]);
  const cat = str(l.category);
  const f = l.fields || {};
  if (cat === "real_estate" || cat === "realestate") {
    if (!hasListingImage(l)) missing.push("صورة واحدة على الأقل");
    if (!listingHasPrice(l) && !listingHasExplicitContactPrice(l)) missing.push("السعر أو عبارة «عند التواصل» صراحة");
    if (!listingHasCity(l)) missing.push("المدينة (وليس اليمن فقط)");
    if (!str((f as any).propertyType).trim() && !PROPERTY_TYPE_WORDS.test(title)) missing.push("نوع العقار");
    if (!/\d/.test(str((f as any).area))) missing.push("المساحة");
  } else if (cat === "jobs") {
    if (!listingHasCity(l)) missing.push("المدينة");
    if (descQuality(title, l.description, 20) !== "ok") missing.push("وصف وظيفي كافٍ (20 حرفاً على الأقل)");
    if (!str((f as any).profession || (f as any).company || (f as any).jobTitle).trim() && !AR.test(title)) missing.push("المسمى الوظيفي");
  } else if (cat === "e_marketing" || cat === "emarket") {
    if (!hasListingImage(l)) missing.push("صورة واحدة على الأقل");
    if (!listingHasPrice(l) && !listingHasExplicitContactPrice(l)) missing.push("السعر أو عبارة «عند التواصل» صراحة");
    if (!listingHasCity(l)) missing.push("المدينة");
  } else if (cat === "software") {
    if (!hasListingImage(l)) missing.push("صورة واحدة على الأقل");
  }
  return missing;
}

export function isListingQualityComplete(l: QualityListing): boolean {
  if (l.quality_override === true || l.qualityOverride === true) return true;
  return listingQualityMissing(l).length === 0;
}

/** Text helpers for the detail pages: hide duplicate title and empty sections. */
export function stripDuplicateTitle(description: string | null | undefined, title: string | null | undefined): string {
  let d = str(description).trim();
  const t = str(title).trim();
  if (!d || !t || t.length < 4) return d;
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  d = d.replace(new RegExp(esc, "gi"), " ").replace(/\s+/g, " ").trim();
  return d;
}
