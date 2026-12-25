// v6.31.8 unit tests: Arabic price parser + text-beats-JSON-LD rule.
// The five literal phrases from the bug report MUST all pass.
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); failed = 1; process.exitCode = 1; }
  else console.log('PASS:', name);
};
if (!existsSync('/tmp/v6318_extract.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', ['supabase/functions/_shared/extract.ts', '--bundle', '--format=esm', '--outfile=/tmp/v6318_extract.mjs'], { stdio: 'inherit' });
}
const X = await import(pathToFileURL('/tmp/v6318_extract.mjs').href + '?t=' + Date.now());

// 1) The five literal phrases from pending_review.
let pi = X.detectPriceInfo('1 مليون و400 الف دولار');
ok('1 مليون و400 الف دولار = 1400000 USD', pi.price === 1400000 && pi.currency === 'USD', JSON.stringify(pi));
pi = X.detectPriceInfo('1 مليون و450 الف دولار');
ok('1 مليون و450 الف دولار = 1450000 USD', pi.price === 1450000 && pi.currency === 'USD', JSON.stringify(pi));
pi = X.detectPriceInfo('مليون و700 الف دولار');
ok('مليون و700 الف دولار = 1700000 USD', pi.price === 1700000 && pi.currency === 'USD', JSON.stringify(pi));
pi = X.detectPriceInfo('مليون و600 الف دولار');
ok('مليون و600 الف دولار = 1600000 USD', pi.price === 1600000 && pi.currency === 'USD', JSON.stringify(pi));
pi = X.detectPriceInfo('مليون دولار', 'https://www.sanaaonline.net/2026/12/x.html', { price: 400000, currency: 'USD' });
ok('مليون دولار = 1000000 and beats JSON-LD 400000', pi.price === 1000000 && pi.currency === 'USD' && pi.priceSource === 'text', JSON.stringify(pi));
ok('conflict 1000000 vs 400000 recorded', pi.priceConflict && pi.priceConflict.textPrice === 1000000 && pi.priceConflict.ldPrice === 400000 && pi.priceConflict.chosen === 'text', JSON.stringify(pi.priceConflict));

// 2) Half, quarter, Arabic-Indic digits, spelling variants.
ok('نصف مليون = 500000', X.detectPriceInfo('نصف مليون دولار').price === 500000);
ok('ربع مليون = 250000', X.detectPriceInfo('ربع مليون دولار').price === 250000);
ok('١ مليون و٤٠٠ الف دولار = 1400000', X.detectPriceInfo('١ مليون و٤٠٠ الف دولار').price === 1400000);
ok('٤٥٠ ألف = 450000', X.detectPriceInfo('٤٥٠ ألف ريال يمني').price === 450000);
ok('400 الاف = 400000', X.detectPriceInfo('400 الاف دولار').price === 400000);
ok('400 آلاف = 400000', X.detectPriceInfo('400 آلاف دولار').price === 400000);
ok('48 مليون = 48000000', X.detectPriceInfo('48 مليون').price === 48000000);
ok('400 الف = 400000', X.detectPriceInfo('400 الف دولار').price === 400000);
ok('400 ألف = 400000', X.detectPriceInfo('400 ألف دولار').price === 400000);

// 3) Same price in text and JSON-LD = no conflict.
pi = X.detectPriceInfo('بيت للبيع 48 مليون ريال يمني', 'https://sakank.com/ar/property/SA-X', { price: 48000000, currency: 'YER' });
ok('text = JSON-LD has no conflict', pi.price === 48000000 && pi.priceConflict === null, JSON.stringify(pi));

// 4) Text missing price -> JSON-LD used and marked as source.
pi = X.detectPriceInfo('مستودع للإيجار', 'https://sakank.com/ar/property/SA-7B853A', { price: 80000, currency: 'YER OLD' });
ok('JSON-LD only used when no text price', pi.price === 80000 && pi.currency === 'YER' && pi.priceSource === 'json_ld' && /JSON-LD/.test(pi.currencySource), JSON.stringify(pi));

// 5) No silent currency guess on unknown source.
ok('unknown source without currency word stays empty', X.detectPriceInfo('شقة 500 الف', 'https://example.com/x').currency === '');

console.log(failed ? 'RESULT: FAIL' : 'RESULT: ALL PASS');
process.exit(failed ? 1 : 0);
