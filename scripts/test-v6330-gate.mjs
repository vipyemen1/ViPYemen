// v6.33.0 tests:
// 1) Price parser matches the 3 hrajye source texts (no stored correction needed).
// 2) Publish quality gate: passer publishes, outlier price is held, no image is held,
//    price=null needs currency=null and strong description, duplicate published is held.
// 3) Replay of the 11 pending hrajye rows from release/v6.33.0/AUDIT_PENDING.json:
//    expected 8 published + 3 held (the 3 suspicious prices).
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

if (!existsSync('/tmp/v6330_extract.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/extract.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6330_extract.mjs'], { stdio: 'inherit' });
}
if (!existsSync('/tmp/v6330_quality.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/quality.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6330_quality.mjs'], { stdio: 'inherit' });
}
const X = await import(pathToFileURL('/tmp/v6330_extract.mjs').href + '?t=' + Date.now());
const Q = await import(pathToFileURL('/tmp/v6330_quality.mjs').href + '?t=' + Date.now());

let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); failed = 1; process.exitCode = 1; }
  else console.log('PASS:', name);
};
// Same decision as auto-ingest sync (gate is the only route to automatic publish).
const decide = (l, duplicatePublished = false, gateEnabled = true) => {
  const gate = Q.publishGate(l, { duplicatePublished });
  return { gate, decision: gate.ok && gateEnabled ? 'published' : 'held', status: gate.ok && gateEnabled ? 'active' : 'pending_review' };
};

// ── 1) Price parser on the exact source page price lines ────────────────────
let pi = X.detectPriceInfo('50000 ر.ي (قديم).');
ok('سياره للبيع بحالة ممتازة: 50000 ر.ي (قديم) = 50000 YER', pi.price === 50000 && pi.currency === 'YER', JSON.stringify(pi));
pi = X.detectPriceInfo('14000 ر.ي (جديد).');
ok('تصنيع افران البيتزا الحديثة: 14000 ر.ي (جديد) = 14000 YER', pi.price === 14000 && pi.currency === 'YER', JSON.stringify(pi));
pi = X.detectPriceInfo('15000 ر.س.');
ok('حبه للبيع 87المديل: 15000 ر.س = 15000 SAR', pi.price === 15000 && pi.currency === 'SAR', JSON.stringify(pi));

// ── 2) Gate rules ──────────────────────────────────────────────────────────
const base = {
  title: 'لابتوب HP 15 فضي نظيف وكالة',
  description: 'جهاز لابتوب مستعمل بحالة ممتازة مع شاحن أصلي، المعالج Core i5 والرام 16 جيجا وهارد SSD سعة 512 جيجا، البيع لسبب السفر.',
  category: 'e_marketing',
  price: 265, currency: 'USD', city: 'صنعاء',
  image_url: 'https://example.supabase.co/storage/v1/object/public/listing-images/x/a.webp',
  fields: { sourceCategory: 'أجهزة إلكترونية' },
};
let r = decide(base);
ok('مجتاز يُنشر (active)', r.gate.ok === true && r.decision === 'published' && r.status === 'active', JSON.stringify(r.gate.reasons));

r = decide({ ...base, title: 'سياره للبيع بحالة ممتازة', price: 50000, currency: 'YER', fields: { sourceCategory: 'حراج سيارات', sourceSubcategory: 'انفنيتي' } });
ok('سعر شاذ (سيارة 50000 YER) يُحجز', r.gate.ok === false && r.decision === 'held' && r.gate.reasons.some((x) => /خارج النطاق/.test(x)), JSON.stringify(r.gate.reasons));

r = decide({ ...base, title: 'حبه للبيع 87المديل', price: 15000, currency: 'SAR', fields: { sourceCategory: 'حراج سيارات', sourceSubcategory: 'تويوتا' } });
ok('سعر شاذ (سيارة 15000 SAR) يُحجز', r.gate.ok === false && r.gate.reasons.some((x) => /خارج النطاق/.test(x)), JSON.stringify(r.gate.reasons));

r = decide({ ...base, title: 'مجلس ضغط للبيع', price: 14000, currency: 'YER', fields: { sourceCategory: 'اثاث وديكور', sourceSubcategory: 'تحف وديكور' } });
ok('سعر شاذ (أثاث 14000 YER) يُحجز', r.gate.ok === false && r.gate.reasons.some((x) => /خارج النطاق/.test(x)), JSON.stringify(r.gate.reasons));

r = decide({ ...base, title: 'تصنيع افران البيتزا الحديثة', price: 14000, currency: 'YER', fields: { sourceCategory: 'خدمات', sourceSubcategory: 'تصنيع' } });
ok('خدمات/تصنيع: 14000 YER ضمن نطاق الخدمات (5,000–5,000,000 YER)', r.gate.ok === true && r.gate.reasons.length === 0, JSON.stringify(r.gate.reasons));

r = decide({ ...base, image_url: null, fields: { sourceCategory: 'أجهزة إلكترونية', images: [] } });
ok('بلا صورة يُحجز', r.gate.ok === false && r.decision === 'held' && r.gate.reasons.some((x) => /صورة/.test(x)), JSON.stringify(r.gate.reasons));

r = decide({ ...base, description: 'قصير جداً' });
ok('وصف أقصر من 40 حرفاً يُحجز', r.gate.ok === false && r.gate.reasons.some((x) => /أقصر من 40/.test(x)), JSON.stringify(r.gate.reasons));

r = decide({ ...base, title: 'HP Laptop 2020 good condition', description: base.description });
ok('عنوان غير عربي يُحجز', r.gate.ok === false && r.gate.reasons.some((x) => /العنوان/.test(x)), JSON.stringify(r.gate.reasons));

r = decide({ ...base, category: 'jobs', price: null, currency: null, title: 'عمل عن بُعد في التسويق الرقمي', description: 'فرصة عمل عن بعد في مجال التسويق الرقمي وإدارة الحملات الإعلانية، يفضل من لديه خبرة سنة على الأقل في إدارة صفحات التواصل الاجتماعي، الراتب حسب الخبرة ويرسل السيرة الذاتية.' });
ok('jobs: price=null وcurrency=null ووصف قوي يُنشر', r.gate.ok === true && r.decision === 'published', JSON.stringify(r.gate.reasons));

r = decide({ ...base, category: 'jobs', price: null, currency: 'USD', title: 'عمل عن بُعد في التسويق الرقمي', description: base.description });
ok('price=null مع currency غير فارغة يُحجز', r.gate.ok === false && r.gate.reasons.some((x) => /العملة/.test(x)), JSON.stringify(r.gate.reasons));

r = decide({ ...base, category: 'e_marketing', price: null, currency: null, title: 'لابتوب HP 15 فضي نظيف وكالة', description: base.description });
ok('price=null لإعلان سلعة (ليس وظيفة/خدمة) يُحجز', r.gate.ok === false && r.gate.reasons.some((x) => /وظيفة\/خدمة/.test(x)), JSON.stringify(r.gate.reasons));

r = decide(base, true);
ok('مكرر لمنشور قائم يُحجز', r.gate.ok === false && r.decision === 'held' && r.gate.reasons.some((x) => /مكرر/.test(x)), JSON.stringify(r.gate.reasons));

// ── 3) Replay the 11 pending hrajye rows (staged first run) ─────────────────
const audit = JSON.parse(readFileSync('release/v6.33.0/AUDIT_PENDING.json', 'utf8'));
const hrajye = audit.pending.filter((x) => /hrajye\.com/.test(x.source_url || ''));
const results = hrajye.map((row) => {
  const l = {
    title: row.title, description: row.description, category: row.category,
    price: row.price, currency: row.currency, city: row.city,
    image_url: row.image_url, quality_override: row.quality_override,
    fields: { sourceCategory: row.sourceCategory, sourceSubcategory: row.sourceSubcategory, images: row.image_url ? [row.image_url] : [] },
  };
  return { ...row, ...decide(l) };
});
const pub = results.filter((x) => x.decision === 'published');
const held = results.filter((x) => x.decision === 'held');
ok('تدقيق: 3 صفوف حراجية معلقة متبقية بعد v6.33.0', hrajye.length === 3, String(hrajye.length));
// v6.34.1 recalibration: oven (تصنيع) moves to the service range and would pass,
// but the 3 held v6.33.0 rows are NOT re-run (owner keeps them held; published 8 untouched).
ok('تدقيق v6.34.1: 1 تُنشر لو أُعيد الفحص (الفرن كخدمة)', pub.length === 1, pub.length + ': ' + pub.map((x) => x.title).join(' | '));
ok('تدقيق v6.34.1: 2 تُحجز (السيارتان)', held.length === 2, held.length + ': ' + held.map((x) => x.title).join(' | '));
const heldTitles = held.map((x) => x.title).sort();
ok('المحجوزة هما السيارتان', JSON.stringify(heldTitles) === JSON.stringify([
  'حبه للبيع 87المديل', 'سياره للبيع بحالة ممتازة',
].sort()), JSON.stringify(heldTitles));
ok('الفرن (تصنيع) صار ضمن نطاق الخدمات بعد المعايرة', results.find((x) => x.title === 'تصنيع افران البيتزا الحديثة')?.decision === 'published');

if (failed) process.exit(1);
console.log('RESULT: ALL PASS');
