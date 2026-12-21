// ViP Yemen — Publishing quality gate (admin app copy, v6.31.1).
// Mirrors src/lib/listingQuality.ts and supabase/functions/_shared/quality.ts.
// Usage: const missing = listingQualityMissing(row); if (missing.length && !row.quality_override) block publish.

const AR = /[\u0600-\u06FF]/;
const DEMO_WORDS = /(demo|dummy|sample|lorem|placeholder|تجريبي|تجريبية|تجريب|اختبار|تجربة|وهمي)/i;
const DEMO_TEST_WORD = /(^|[^a-z])(test|tests|testing)([^a-z]|$)/i;
const GENERIC_TITLES = new Set([
  'yemen real estate', 'real estate', 'properties', 'property', 'jobs', 'job',
  'عقارات', 'عقار', 'وظائف', 'وظيفة', 'إعلان', 'اعلان', 'عروض', 'عرض',
  'منتجات', 'منتج', 'سيارات', 'سيارة', 'حراج', 'للبيع',
]);
const GENERIC_CITIES = new Set(['', 'اليمن', 'yemen', 'الجمهورية اليمنية']);
const CONTACT_PRICE = /(عند\s*التواصل|بالتواصل|على\s*التواصل|السعر\s*عند|حسب\s*التواصل|التفاوض|contact\s*for\s*price|price\s*on\s*request)/i;
const PROPERTY_TYPE_WORDS = /(أرض|ارض|شقة|فيلا|منزل|بيت|عمارة|محل|مزرعة|مكتب|عقار|سكن|شقق|أراضي|اراضي)/;

const str = (v) => (v === null || v === undefined ? '' : String(v));

export function hasListingImage(l) {
  const f = l.fields || {};
  const ok = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);
  if (ok(l.imageUrl) || ok(l.image_url) || ok(f.imageUrl)) return true;
  if (Array.isArray(f.images) && f.images.some(ok)) return true;
  if (Array.isArray(f.attachments)) {
    return f.attachments.some((a) => ok(a?.url) && String(a?.kind || 'image') === 'image');
  }
  return false;
}

export function listingHasExplicitContactPrice(l) {
  return CONTACT_PRICE.test(`${str(l.description)} ${JSON.stringify(l.fields || {})}`);
}

export function listingHasPrice(l) {
  const p = Number(l.price);
  return Number.isFinite(p) && p > 0;
}

function descQuality(title, desc, minLen) {
  const d = str(desc).trim();
  const t = str(title).trim().toLowerCase();
  if (!d) return 'missing';
  if (DEMO_WORDS.test(d) || DEMO_TEST_WORD.test(d)) return 'demo';
  if (t.length >= 4 && d.toLowerCase().includes(t)) return 'duplicate';
  if (d.length < minLen) return 'short';
  if (!AR.test(d) && /[A-Za-z]{4,}/.test(d)) return 'english';
  return 'ok';
}

export function listingQualityMissing(l) {
  const missing = [];
  const title = str(l.title).trim();
  if (!AR.test(title)) missing.push('عنوان عربي وصفي');
  else if (title.length < 5 || GENERIC_TITLES.has(title.toLowerCase()) || DEMO_WORDS.test(title) || DEMO_TEST_WORD.test(title)) {
    missing.push('عنوان عربي وصفي غير تجريبي');
  }
  const dq = descQuality(title, l.description, 10);
  const descLabels = {
    missing: 'وصف الإعلان',
    demo: 'وصف غير تجريبي',
    duplicate: 'وصف غير مكرر لعنوان الإعلان',
    short: 'وصف كافٍ (10 أحرف على الأقل)',
    english: 'وصف بالعربية',
  };
  if (dq !== 'ok') missing.push(descLabels[dq]);
  const cat = str(l.category);
  const f = l.fields || {};
  const hasCity = !GENERIC_CITIES.has(str(l.city).trim().toLowerCase()) || Boolean(str(f.district || f.neighborhood).trim());
  if (cat === 'real_estate' || cat === 'realestate') {
    if (!hasListingImage(l)) missing.push('صورة واحدة على الأقل');
    if (!listingHasPrice(l) && !listingHasExplicitContactPrice(l)) missing.push('السعر أو عبارة «عند التواصل» صراحة');
    if (!hasCity) missing.push('المدينة (وليس اليمن فقط)');
    if (!str(f.propertyType).trim() && !PROPERTY_TYPE_WORDS.test(title)) missing.push('نوع العقار');
    if (!/\d/.test(str(f.area))) missing.push('المساحة');
  } else if (cat === 'jobs') {
    if (!hasCity) missing.push('المدينة');
    if (descQuality(title, l.description, 20) !== 'ok') missing.push('وصف وظيفي كافٍ (20 حرفاً على الأقل)');
    if (!str(f.profession || f.company || f.jobTitle).trim() && !AR.test(title)) missing.push('المسمى الوظيفي');
  } else if (cat === 'e_marketing' || cat === 'emarket') {
    if (!hasListingImage(l)) missing.push('صورة واحدة على الأقل');
    if (!listingHasPrice(l) && !listingHasExplicitContactPrice(l)) missing.push('السعر أو عبارة «عند التواصل» صراحة');
    if (!hasCity) missing.push('المدينة');
  } else if (cat === 'software') {
    if (!hasListingImage(l)) missing.push('صورة واحدة على الأقل');
  }
  return missing;
}

export function isQualityOverridden(row) {
  return Boolean(row?.quality_override || row?.qualityOverride);
}

export function validateForPublish(row) {
  if (isQualityOverridden(row)) return { ok: true, missing: [], override: true };
  const missing = listingQualityMissing(row);
  return { ok: missing.length === 0, missing, override: false };
}
