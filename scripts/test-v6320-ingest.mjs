// v6.32.0 unit tests:
// 1) Two consecutive runs process different sitemap links (cursor rotates).
// 2) A previously rejected row revived with the new code never gets published_at = null.
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

if (!existsSync('/tmp/v6320_ingest_cursor.mjs')) {
  execFileSync('./node_modules/.bin/esbuild', [
    'supabase/functions/_shared/ingestCursor.ts', '--bundle', '--format=esm',
    '--outfile=/tmp/v6320_ingest_cursor.mjs',
  ], { stdio: 'inherit' });
}
const C = await import(pathToFileURL('/tmp/v6320_ingest_cursor.mjs').href + '?t=' + Date.now());

let failed = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) { console.error('FAIL:', name, extra); failed = 1; process.exitCode = 1; }
  else console.log('PASS:', name);
};

// Simulated sitemap: 40 links. Items already processed are skipped without
// consuming the per-run limit (same rule as auto-ingest).
const links = Array.from({ length: 40 }, (_, i) => ({ link: `https://hrajye.com/115/${1000 + i}/` }));
const nowIso = '2026-12-25T10:00:00.000Z';
const LIMIT = 10;
const processed = new Set();

function runOnce(lastUrl) {
  const ordered = C.orderItemsForCursor(links, lastUrl);
  const touched = [];
  let cursor = lastUrl || null;
  for (const item of ordered) {
    if (touched.filter((x) => !processed.has(x)).length >= LIMIT) break;
    cursor = item.link;
    if (processed.has(item.link)) { touched.push(item.link); continue; }
    touched.push(item.link);
  }
  const newlyProcessed = touched.filter((x) => !processed.has(x));
  newlyProcessed.forEach((x) => processed.add(x));
  return { touched, newlyProcessed, cursor };
}

const run1 = runOnce(null);
const run2 = runOnce(run1.cursor);
ok('run1 processes 10 links', run1.newlyProcessed.length === 10, String(run1.newlyProcessed.length));
ok('run2 processes 10 different links', run2.newlyProcessed.length === 10, run2.newlyProcessed.length + '');
const overlap = run2.newlyProcessed.filter((u) => run1.newlyProcessed.includes(u));
ok('run1 and run2 links are disjoint', overlap.length === 0, JSON.stringify(overlap));
ok('run1 covers items 0..9', run1.newlyProcessed[0] === links[0].link && run1.newlyProcessed[9] === links[9].link);
ok('run2 starts at item 10', run2.newlyProcessed[0] === links[10].link, run2.newlyProcessed[0]);

// Previously processed links do not block reaching new links: 3 more runs cover the rest.
let last = run2.cursor;
let covered = run1.newlyProcessed.length + run2.newlyProcessed.length;
for (let i = 0; i < 3; i++) {
  const r = runOnce(last);
  last = r.cursor;
  covered += r.newlyProcessed.length;
}
ok('all 40 links get processed across runs', processed.size === 40, `${covered}/${processed.size}`);

// Unknown last_url (sitemap changed) starts from the top.
const changed = C.orderItemsForCursor(links, 'https://hrajye.com/115/999999/');
ok('unknown cursor starts from first link', changed[0].link === links[0].link);

// Revive must never send published_at = null.
ok('revive keeps original published_at', C.resolvePublishedAt('2026-12-20T21:25:11.324+00:00', nowIso) === '2026-12-20T21:25:11.324+00:00');
ok('revive fills now() when original is null', C.resolvePublishedAt(null, nowIso) === nowIso);
ok('revive fills now() when original is empty', C.resolvePublishedAt('', nowIso) === nowIso);

// Simulated revive update: rejected row -> pending_review, patch always non-null.
const rejected = { id: 'r1', title: 'قديم', status: 'rejected', source_url: links[0].link, dedupe_key: 'dk1', published_at: null };
const row = { status: 'pending_review', title: 'جديد', source_url: rejected.source_url, published_at: null, created_at: nowIso, updated_at: nowIso };
const { id, created_at, dedupe_key, ...patch } = { ...row, id: rejected.id, dedupe_key: rejected.dedupe_key };
const upd = { ...patch, dedupe_key: rejected.dedupe_key, published_at: C.resolvePublishedAt(rejected.published_at, nowIso) };
ok('revived row has non-null published_at', typeof upd.published_at === 'string' && upd.published_at.length > 0, JSON.stringify(upd.published_at));
ok('revived row keeps original published_at when present', (() => {
  const withOriginal = { ...rejected, published_at: '2026-12-19T00:00:00.000Z' };
  const u = { ...patch, published_at: C.resolvePublishedAt(withOriginal.published_at, nowIso) };
  return u.published_at === '2026-12-19T00:00:00.000Z';
})());

if (failed) process.exit(1);
console.log('ALL PASS');
