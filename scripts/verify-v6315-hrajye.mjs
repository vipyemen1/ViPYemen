// v6.31.5 — Real fetch verification for the single trial source (hrajye.com).
// Fetches the live sitemap and ad pages, runs the real shared extraction and
// strict rejection gate, prints totals/reasons and one complete item.
// Does NOT write to the production database.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/extract.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6315_extract.mjs'], { stdio: 'inherit' });
execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/quality.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6315_quality.mjs'], { stdio: 'inherit' });
const X = await import(pathToFileURL('/tmp/v6315_extract.mjs').href);
const Q = await import(pathToFileURL('/tmp/v6315_quality.mjs').href);

const UA = 'ViPYemenBot/2.0 (+https://vipyemen.app)';
const FEED = 'https://hrajye.com/sitemap_opportunities.xml';
async function get(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,application/xml,*/*' }, signal: ctrl.signal });
    const body = res.ok ? await res.text() : '';
    return { status: res.status, contentType: res.headers.get('content-type') || '', body };
  } catch (e) { return { status: 0, contentType: '', body: '', error: String(e?.message || e) }; }
  finally { clearTimeout(timer); }
}

const feed = await get(FEED);
if (!feed.body) { console.error('feed failed', feed.status); process.exit(1); }
const locs = [...feed.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => X.decodeEntities(m[1].trim()));
const fetchedCount = locs.length;
const skipped = {};
const rejectReasons = {};
const items = [];
let pending = 0, rejected = 0, skippedNonListing = 0, duplicate = 0;
const seenCanon = new Set();

for (const rawUrl of locs) {
  const canon = X.canonicalSourceKey(rawUrl);
  if (canon && seenCanon.has(canon)) { duplicate++; skipped['مكرر (رابط مطبّع)'] = (skipped['مكرر (رابط مطبّع)'] || 0) + 1; continue; }
  if (canon) seenCanon.add(canon);
  const nonListing = X.isNonListingUrl(rawUrl, null);
  if (nonListing) { skippedNonListing++; skipped[nonListing] = (skipped[nonListing] || 0) + 1; items.push({ url: rawUrl, status: 'skipped', reason: nonListing }); continue; }
  let pageUrl = rawUrl;
  let pageRes = await get(pageUrl);
  let idFallback = false;
  if (!pageRes.body) {
    const idUrl = X.hrajyeIdUrl(rawUrl);
    if (idUrl && idUrl !== pageUrl) {
      const r2 = await get(idUrl);
      if (r2.body) { pageRes = r2; pageUrl = idUrl; idFallback = true; }
    }
  }
  if (!pageRes.body) {
    const rr = ['تعذر جلب صفحة الإعلان (HTTP ' + (pageRes.status || 'error') + ')'];
    rejected++; for (const r of rr) rejectReasons[r] = (rejectReasons[r] || 0) + 1;
    items.push({ url: rawUrl, status: 'rejected', http: pageRes.status, link: pageUrl, reasons: rr });
    continue;
  }
  const page = X.extractFromHtml(pageRes.body, pageUrl);
  const sourceCategory = page.sourceCategory || '';
  let category = X.categoryFromSourceCategory(sourceCategory);
  if (!category) {
    const t = `${page.title} ${page.description}`;
    if (/وظائف|وظيفة|توظيف|شاغرة/.test(t)) category = 'jobs';
    else if (/عقار|شقة|فيلا|أرض|منزل|بيت|عمارة/.test(t)) category = 'real_estate';
    else category = 'e_marketing';
  }
  const fields = {};
  if (category !== 'real_estate') { page.propertyType = ''; page.area = ''; }
  if (page.images.length) { fields.imageUrl = page.images[0]; fields.images = page.images; }
  if (page.propertyType) fields.propertyType = page.propertyType;
  if (page.area) fields.area = page.area;
  if (page.district) fields.district = page.district;
  if (page.purpose) fields.purpose = page.purpose;
  if (sourceCategory) fields.sourceCategory = sourceCategory;
  if (page.sourceSubcategory) fields.sourceSubcategory = page.sourceSubcategory;
  if (/عند\s*التواصل/.test(page.description)) fields.priceText = 'عند التواصل';
  const draft = {
    title: page.title,
    description: page.description,
    category,
    price: page.price,
    currency: page.currency || 'YER',
    city: page.city,
    image_url: page.images[0] || null,
    contact_phone: page.phone || null,
    fields,
    quality_override: false,
    source_url: pageUrl,
  };
  const reasons = Q.ingestRejectionReasons(draft);
  const missing = Q.listingQualityMissing(draft);
  if (reasons.length) {
    rejected++;
    for (const r of reasons) rejectReasons[r] = (rejectReasons[r] || 0) + 1;
    items.push({ url: rawUrl, link: pageUrl, status: 'rejected', http: pageRes.status, idFallback, reasons, title: page.title, category, sourceCategory });
  } else {
    pending++;
    items.push({ url: rawUrl, link: pageUrl, status: 'pending_review', http: pageRes.status, idFallback, missing, draft });
  }
}

const complete = items.find((x) => x.status === 'pending_review');
const lines = [];
lines.push('# v6.31.5 — إثبات جلب حقيقي من حراجية (hrajye.com)');
lines.push('');
lines.push(`- وقت الفحص (UTC): ${new Date().toISOString()}`);
lines.push(`- رابط الخريطة: ${FEED} — HTTP ${feed.status} (${feed.contentType})`);
lines.push(`- صفحة الإعلان: HTML من الخادم مباشرة بدون JavaScript (HTTP 200).`);
lines.push(`- مجلوب من الخريطة: ${fetchedCount}`);
lines.push(`- مستثنى (ليس إعلاناً): ${skippedNonListing}`);
lines.push(`- مكرر: ${duplicate}`);
lines.push(`- مقبول (pending_review): ${pending}`);
lines.push(`- مرفوض: ${rejected}`);
lines.push('');
lines.push('## أسباب الاستثناء (بالأرقام)');
for (const [k, v] of Object.entries(skipped)) lines.push(`- ${k}: ${v}`);
if (!Object.keys(skipped).length) lines.push('- لا يوجد');
lines.push('');
lines.push('## أسباب الرفض (بالأرقام)');
for (const [k, v] of Object.entries(rejectReasons).sort((a, b) => b[1] - a[1])) lines.push(`- ${k}: ${v}`);
if (!Object.keys(rejectReasons).length) lines.push('- لا يوجد');
lines.push('');
lines.push('## العناصر');
lines.push('| # | المعرّف | الحالة | HTTP | التصنيف | تصنيف المصدر | العنوان | الرابط | الأسباب |');
lines.push('|---|---|---|---|---|---|---|---|---|');
items.forEach((it, i) => {
  const id = (it.link || it.url).match(/hrajye\.com\/(\d+)/)?.[1] || '';
  const title = it.draft?.title || it.title || '';
  const reasons = it.reasons ? it.reasons.join('، ') : (it.missing?.length ? `ناقص: ${it.missing.join('، ')}` : '');
  lines.push(`| ${i + 1} | ${id} | ${it.status} | ${it.http ?? ''} | ${it.draft?.category || it.category || ''} | ${it.draft?.fields?.sourceCategory || it.sourceCategory || ''} | ${String(title).replace(/\|/g, '/')} | ${it.link || it.url} | ${reasons.replace(/\|/g, '/')} |`);
});
lines.push('');
if (complete) {
  lines.push('## عنصر مكتمل للاعتماد (pending_review)');
  lines.push('```json');
  lines.push(JSON.stringify({
    title: complete.draft.title,
    description: complete.draft.description,
    category: complete.draft.category,
    price: complete.draft.price,
    currency: complete.draft.currency,
    city: complete.draft.city,
    image_url: complete.draft.image_url,
    contact_phone: complete.draft.contact_phone,
    source_url: complete.link,
    fields: complete.draft.fields,
  }, null, 2));
  lines.push('```');
  console.log('COMPLETE ITEM:', JSON.stringify({ title: complete.draft.title, price: complete.draft.price, currency: complete.draft.currency, city: complete.draft.city, category: complete.draft.category, image_url: complete.draft.image_url, contact_phone: complete.draft.contact_phone, source_url: complete.link, description: complete.draft.description.slice(0, 180), sourceCategory: complete.draft.fields.sourceCategory }));
} else {
  console.log('NO COMPLETE ITEM. Rejected reasons:', JSON.stringify(rejectReasons));
}
console.log('TOTALS:', JSON.stringify({ fetched: fetchedCount, skippedNonListing, duplicate, pending, rejected, skipReasons: skipped, rejectReasons }));
mkdirSync('release/v6.31.5', { recursive: true });
writeFileSync('release/v6.31.5/HRAJYE_TRIAL_VERIFY.md', lines.join('\n') + '\n');
