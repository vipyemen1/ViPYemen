// v6.34.0 job sources tests (offline fixtures captured from live sources 2026-12-25).
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

if (!existsSync('/tmp/v6340_jobs.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/jobs.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6340_jobs.mjs'], { stdio: 'inherit' });
}
const J = await import(pathToFileURL('/tmp/v6340_jobs.mjs').href + '?t=' + Date.now());
let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); failed = 1; process.exitCode = 1; }
  else console.log('PASS:', name);
};
const NOW = new Date('2026-12-25T12:00:00Z');

// ── 1) Bab Al-Yemen official structured export ─────────────────────────────
const llms = readFileSync('release/v6.34.0/fixtures/al-yemen-jobs-llms-sample.txt', 'utf8');
const bab = J.parseBabYemenLlms(llms);
ok('باب اليمن: قراءة 3 إعلانات من الملف الرسمي', bab.length >= 3, String(bab.length));
const op = bab.find((x) => x.title === 'Operations Officer');
ok('باب اليمن: استخراج المسمى والجهة والمدينة والدوام والموعد ورابط التقديم',
  op && op.organization === 'INSO' && op.city === 'عدن' && op.workType === 'عقد' && op.deadline === '2026-12-30' && op.applyUrl.startsWith('https://yemenhr.com/jobs/'),
  JSON.stringify(op));
ok('باب اليمن: الوصف هو الملخص الرسمي', op && /مسؤول عمليات/.test(op.description));
ok('باب اليمن: صفحة المصدر رابط al-yemen.com', op && /^https:\/\/al-yemen\.com\/jobs\//.test(op.sourceUrl));
const saudi = bab.find((x) => x.city === 'السعودية');
ok('باب اليمن: وظيفة خارج اليمن ليست ذات صلة', saudi && J.isJobRelevantToYemen(saudi.city, saudi.title, saudi.description) === false);
ok('باب اليمن: وظيفة عدن ذات صلة باليمن', J.isJobRelevantToYemen('عدن', 'Operations Officer') === true);
ok('عن بُعد: وظيفة remote لليمنيين ذات صلة', J.isJobRelevantToYemen('Remote', 'Home-based translator', 'Open to candidates based in Yemen') === true);

// ── 2) HR Yemen HTML page ──────────────────────────────────────────────────
const html = readFileSync('release/v6.34.0/fixtures/yemenhr-job-sample.html', 'utf8');
const yhr = J.parseYemenHrHtml(html, 'https://yemenhr.com/jobs/admin-assistant-ssfd-hajjah-92669ace');
ok('HR Yemen: المسمى Admin Assistant', yhr && yhr.title === 'Admin Assistant', JSON.stringify(yhr && yhr.title));
ok('HR Yemen: الجهة SSFD', yhr && yhr.organization === 'SSFD', JSON.stringify(yhr && yhr.organization));
ok('HR Yemen: المدينة Hajjah City', yhr && /Hajjah/i.test(yhr.city), JSON.stringify(yhr && yhr.city));
ok('HR Yemen: آخر موعد 2027-01-02', yhr && yhr.deadline === '2027-01-02', JSON.stringify(yhr && yhr.deadline));
ok('HR Yemen: رابط التقديم رابط الإعلان الأصلي', yhr && yhr.applyUrl === 'https://yemenhr.com/jobs/admin-assistant-ssfd-hajjah-92669ace');
ok('HR Yemen: وصف حقيقي طويل', yhr && yhr.description.length >= 200, String(yhr && yhr.description.length));

// ── 3) UN jobs via ReliefWeb API item ──────────────────────────────────────
const rw = JSON.parse(readFileSync('release/v6.34.0/fixtures/reliefweb-api-sample.json', 'utf8')).data[0];
const un = J.parseReliefWebJob(rw);
ok('أمم متحدة: العنوان والجهة والموعد', un && un.title === 'WASH Officer (National)' && un.organization === 'UNICEF' && un.deadline === '2027-01-15', JSON.stringify(un));
ok('أمم متحدة: الملخص فقط بلا نص كامل', un && un.description.length <= 320 && /UNICEF Yemen/.test(un.description), String(un && un.description.length));

// ── 4) Deadline parsing and expiry ─────────────────────────────────────────
ok('آخر موعد: 02 Jan, 27 = 2027-01-02', J.parseDeadline('02 Jan, 27') === '2027-01-02');
ok('آخر موعد: 2 January 2027 = 2027-01-02', J.parseDeadline('2 January 2027') === '2027-01-02');
ok('آخر موعد: 2027-01-02 = 2027-01-02', J.parseDeadline('2027-01-02') === '2027-01-02');
const expiredJob = { ...op, deadline: '2026-12-24' };
const eg = J.jobPublishGate(expiredJob, { now: NOW });
ok('إعلان منتهي: يُحجز/يُؤرشف ولا يُنشر', eg.ok === false && eg.expired === true && eg.missing.includes('انتهى آخر موعد للتقديم'), JSON.stringify(eg.missing));

// ── 5) Dedupe between the three sources and hrajye ─────────────────────────
const dupYhr = { title: 'Operations Officer', organization: 'INSO' };
ok('تكرار: نفس المسمى والجهة من مصدرين = مفتاح واحد', J.jobDedupeKey(op) === J.jobDedupeKey(dupYhr), `${J.jobDedupeKey(op)} vs ${J.jobDedupeKey(dupYhr)}`);
const dupVariant = { title: '  Operations  Officer ', organization: 'INSO Foundation' };
ok('تكرار: فروق المسافات ولاحقة Foundation لا تمنع الكشف', J.jobDedupeKey(op) === J.jobDedupeKey(dupVariant), J.jobDedupeKey(dupVariant));
ok('تكرار: مسمى أو جهة مختلفة = ليس مكرراً', J.jobDedupeKey(op) !== J.jobDedupeKey({ title: 'Finance Officer', organization: 'INSO' }));
const dupGate = J.jobPublishGate({ ...op, deadline: '2027-01-10' }, { now: NOW, duplicateAcrossSources: true });
ok('تكرار بين المصادر: يُحجز بسبب التكرار', dupGate.ok === false && dupGate.publish.reasons.some((x) => /مكرر/.test(x)), JSON.stringify(dupGate.publish.reasons));

// ── 6) Quality gate on real parsed jobs ────────────────────────────────────
const arJob = bab.find((x) => /[\u0600-\u06FF]/.test(x.title) && J.isJobRelevantToYemen(x.city, x.title, x.description));
if (arJob) {
  const g = J.jobPublishGate({ ...arJob, deadline: '2027-01-10' }, { now: NOW });
  ok('بوابة الجودة: إعلان عربي كامل العناصر يُقبل', g.ok === true, JSON.stringify(g.publish.reasons));
} else {
  console.log('SKIP: no Arabic relevant job in sample');
}
const shortDesc = J.jobPublishGate({ ...op, deadline: '2027-01-10', description: 'قصير' }, { now: NOW });
ok('بوابة الجودة: وصف قصير يُحجز', shortDesc.ok === false && shortDesc.publish.reasons.some((x) => /أقصر من 40/.test(x)), JSON.stringify(shortDesc.publish.reasons));
const noOrg = J.jobPublishGate({ ...op, organization: '', deadline: '2027-01-10' }, { now: NOW });
ok('محلل التوظيف: جهة مفقودة تُحجز', noOrg.ok === false && noOrg.missing.includes('الجهة مفقودة'), JSON.stringify(noOrg.missing));
const noDeadline = J.jobPublishGate({ ...op, deadline: null }, { now: NOW });
ok('محلل التوظيف: آخر موعد مفقود يُحجز', noDeadline.ok === false && noDeadline.missing.includes('آخر موعد للتقديم مفقود'), JSON.stringify(noDeadline.missing));
const enJob = J.jobPublishGate({ ...op, deadline: '2027-01-10' }, { now: NOW });
ok('بوابة الوظائف v6.39.0: وظيفة كاملة بعنوان إنجليزي بلا سعر وصورة تُقبل', enJob.ok === true, JSON.stringify(enJob.publish.reasons));
const enPrice = J.jobPublishGate({ ...op, deadline: '2027-01-10', description: 'a'.repeat(50) }, { now: NOW });
ok('بوابة الوظائف v6.39.0: لا تشترط سعراً ولا صورة', enPrice.ok === true && !enPrice.publish.reasons.some((x) => /صورة|سعر/.test(x)), JSON.stringify(enPrice.publish.reasons));
const listUrls = J.parseYemenHrList('<a href="/jobs/operations-officer-inso-aden-87638a10">x</a><a href="https://yemenhr.com/jobs/operations-officer-inso-aden-87638a10">y</a><a href="/jobs/jobtypes">z</a>');
ok('HR Yemen: قائمة الوظائف تستخرج روابط فريدة فقط', listUrls.length === 1 && listUrls[0] === 'https://yemenhr.com/jobs/operations-officer-inso-aden-87638a10', JSON.stringify(listUrls));

// ── 7) Unified Telegram message ────────────────────────────────────────────
const msg = J.buildJobTelegramMessage({ ...op, deadline: '2027-01-10' }, 'https://vi-p-yemen.vercel.app/job/00000000-0000-0000-0000-000000000000');
ok('تليجرام: الرسالة تضم المسمى والجهة والمدينة والموعد ورابط المنصة والتقديم',
  ['Operations Officer', 'INSO', 'عدن', '2027-01-10', 'https://vi-p-yemen.vercel.app/job/', 'https://yemenhr.com/jobs/'].every((s) => msg.includes(s)), msg);

if (failed) process.exit(1);
console.log('RESULT: ALL PASS');
