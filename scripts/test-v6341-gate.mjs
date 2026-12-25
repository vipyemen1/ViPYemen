// v6.34.1 gate fix tests: Arabic word requirement + price ranges per subcategory.
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
if (!existsSync('/tmp/v6341_quality.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/quality.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6341_quality.mjs'], { stdio: 'inherit' });
}
const Q = await import(pathToFileURL('/tmp/v6341_quality.mjs').href + '?t=' + Date.now());
let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); failed = 1; process.exitCode = 1; } else console.log('PASS:', name);
};
const base = {
  description: 'إعلان حقيقي بوصف كافٍ لا يقل عن أربعين حرفاً ويشرح التفاصيل المهمة للمشتري بوضوح تام.',
  category: 'e_marketing', price: 2385000, currency: 'YER', city: 'صنعاء',
  image_url: 'https://example.supabase.org/x.webp', fields: { sourceCategory: 'حراج سيارات' },
};

// 1) Title Arabic-word rule
ok('عنوان إنجليزي صرف MINI Cooper 2013 يُحجز', Q.titleIsArabicDescriptive('MINI Cooper 2013') === false);
ok('عنوان إنجليزي مع أرقام/رموز يُحجز', Q.titleIsArabicDescriptive('HP Laptop 15 - 512GB') === false);
ok('عنوان عربي "ميني كوبر 2013" يجتاز', Q.titleIsArabicDescriptive('ميني كوبر 2013') === true);
ok('عنوان مختلط "MINI Cooper 2013 | ميني كوبر" يجتاز', Q.titleIsArabicDescriptive('MINI Cooper 2013 | ميني كوبر 2013') === true);
ok('عنوان عربي مع موديل ورقم يجتاز', Q.titleIsArabicDescriptive('لابتوب HP 15 فضي نظيف') === true);
ok('بوابة النشر تحجز MINI Cooper 2013 بلا كلمة عربية', Q.publishGate({ ...base, title: 'MINI Cooper 2013' }).ok === false);
ok('سبب الحجز يذكر العنوان', Q.publishGate({ ...base, title: 'MINI Cooper 2013' }).reasons.some((x) => /العنوان/.test(x)));
ok('بوابة النشر تقبل "ميني كوبر 2013"', Q.publishGate({ ...base, title: 'ميني كوبر 2013' }).ok === true);

// 2) Price classes per subcategory
const cls = (title, cat, sub, price, currency) => Q.publishGate({ ...base, title, category: cat, price, currency, fields: { sourceCategory: cat, sourceSubcategory: sub } });
ok('سيارات: 2,385,000 YER ضمن نطاق السيارة', cls('ميني كوبر 2013', 'حراج سيارات', 'تويوتا', 2385000, 'YER').ok === true);
ok('سيارات: 50,000 YER خارج نطاق السيارة', cls('سيارة قديمة للبيع', 'حراج سيارات', 'انفنيتي', 50000, 'YER').ok === false);
ok('أثاث: 14,000 YER خارج نطاق الأثاث', cls('مجلس ضغط للبيع', 'اثاث وديكور', 'تحف وديكور', 14000, 'YER').ok === false);
ok('أثاث: 300,000 YER ضمن نطاق الأثاث', cls('مجلس ضغط للبيع', 'اثاث وديكور', 'مجالس', 300000, 'YER').ok === true);
ok('خدمات/تصنيع: 14,000 YER ضمن نطاق الخدمات', cls('تصنيع افران البيتزا الحديثة', 'خدمات', 'تصنيع', 14000, 'YER').ok === true);
ok('خدمات/تصنيع: 1,000 YER خارج نطاق الخدمات', cls('تصنيع افران البيتزا الحديثة', 'خدمات', 'تصنيع', 1000, 'YER').ok === false);
ok('خدمات/تصنيع: 9,000 YER لصيانة ضمن النطاق', cls('صيانة مكيفات منزلية', 'خدمات', 'صيانة', 9000, 'YER').ok === true);
ok('إلكترونيات: 9,900 YER ضمن النطاق', cls('منظار ميكروسكوب رقمي', 'أجهزة إلكترونية', 'كاميرات', 9900, 'YER').ok === true);
ok('أثاث: فرق النطاق عن الخدمات (14,000 يُرفض للأثاث ويُقبل للتصنيع)', Q.priceClassOf({ title: 'مجلس', fields: { sourceSubcategory: 'تحف' } }) === 'furniture' && Q.priceClassOf({ title: 'تصنيع أفران', fields: {} }) === 'service');
const rng = Q.CLASS_RANGES;
ok('جدول النطاقات: خدمة YER 5,000–5,000,000', rng.service.YER[0] === 5000 && rng.service.YER[1] === 5000000);
ok('جدول النطاقات: أثاث YER 100,000–1,000,000,000', rng.furniture.YER[0] === 100000 && rng.furniture.YER[1] === 1000000000);

// 3) Strict real estate profile
const re = {
  title: 'شقة للبيع في حدة صنعاء', description: 'شقة سكنية جديدة للبيع في حي حدة بمدينة صنعاء، مساحة 120 متراً، три غرف وصالة ومطبخ وتشطيب جيد، السعر قابل للتفاوض والتواصل متاح على الرقم.',
  category: 'real_estate', price: 90000, currency: 'USD', city: 'صنعاء',
  image_url: 'https://example.supabase.org/1.webp', source_url: 'https://sakank.com/ar/property/SA-1',
  fields: { district: 'حدة', propertyType: 'شقة', purpose: 'للبيع', area: '120 متر', phone: '777123456', images: ['https://x/1.webp', 'https://x/2.webp', 'https://x/3.webp'], postedAt: new Date().toISOString().slice(0, 10) },
};
let r = Q.publishGate(re, { strictRealEstate: true });
ok('عقار: مكتمل 8 بنود + 3 صور يجتاز', r.ok === true, JSON.stringify(r.reasons));
r = Q.publishGate({ ...re, image_url: null, fields: { ...re.fields, images: ['https://x/1.webp', 'https://x/2.webp'] } }, { strictRealEstate: true });
ok('عقار: صورتان فقط تُحجز', r.ok === false && r.reasons.some((x) => /صور .*المطلوب 3/.test(x)), JSON.stringify(r.reasons));
r = Q.publishGate({ ...re, fields: { ...re.fields, district: '' } }, { strictRealEstate: true });
ok('عقار: بلا حي يُحجز', r.ok === false && r.reasons.some((x) => /الحي/.test(x)), JSON.stringify(r.reasons));
r = Q.publishGate({ ...re, fields: { ...re.fields, area: '' } }, { strictRealEstate: true });
const titleNoArea = r.reasons.some((x) => /المساحة/.test(x));
ok('عقار: بلا مساحة تُحجز', r.ok === false && titleNoArea, JSON.stringify(r.reasons));
r = Q.publishGate({ ...re, fields: { ...re.fields, phone: '12345' } }, { strictRealEstate: true });
ok('عقار: هاتف غير يمني مع رابط مصدر — يُقبل برابط المصدر', r.ok === true, JSON.stringify(r.reasons));
r = Q.publishGate({ ...re, source_url: '', fields: { ...re.fields, phone: '12345' } }, { strictRealEstate: true });
ok('عقار: هاتف غير صحيح وبلا رابط مصدر يُحجز', r.ok === false && r.reasons.some((x) => /التواصل/.test(x)), JSON.stringify(r.reasons));
r = Q.publishGate({ ...re, fields: { ...re.fields, postedAt: '2026-10-01' } }, { strictRealEstate: true });
ok('عقار: أقدم من 30 يوماً يُحجز', r.ok === false && r.reasons.some((x) => /30/.test(x)), JSON.stringify(r.reasons));

// Load saved gate report to prove the already published 8 stay as decided by owner.
const rep = JSON.parse(readFileSync('release/v6.33.0/GATE_HRJYE_REPORT.json', 'utf8'));
const mini = rep.gate.items.find((x) => /MINI Cooper/.test(x.title));
ok('ميني كوبر بقي منشوراً بقرار مالك (لم يُسحب)', mini?.decision === 'published');
ok('التقرير القديم: 8 منشورة و3 محجوزة', rep.gate.published === 8 && rep.gate.held === 3);

if (failed) process.exit(1);
console.log('RESULT: ALL PASS');
