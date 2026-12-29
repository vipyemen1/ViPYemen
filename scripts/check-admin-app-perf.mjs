#!/usr/bin/env node
// Static guard for the admin app performance work (v6.36.4).
// Ensures the speed infrastructure stays in place:
// lazy screens, paginated virtualized lists, smart cache, single realtime
// channel, request timeout, thumbnails, bundled dashboard RPC, indexes,
// crash/startup tracking and written budgets.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (p) => readFileSync(join(root, p), 'utf8');
const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const has = (p, needle, msg) => ok(existsSync(join(root, p)) && read(p).includes(needle), msg);

// 1) Lazy screen loading (fast cold start, no all-screens import at boot).
const master = read('apps/admin-app/screens/AdminMaster.js');
ok(!/import\s+\w+\s+from\s+'\.\/\w+Screen'/.test(master) && !/import\s+AdminDashboard/.test(master), 'AdminMaster still statically imports screens');
ok(/require\('\.\/AdminDashboard'\)/.test(master), 'AdminMaster does not lazy-require screens');
ok(/FlatList/.test(master), 'AdminMaster section list is not virtualized');

// 2) Shared infrastructure files.
for (const f of ['cache.js', 'telemetry.js', 'thumbs.js', 'useQuery.js']) {
  ok(existsSync(join(root, 'apps/admin-app/lib', f)), `missing lib/${f}`);
}
has('apps/admin-app/lib/cache.js', 'AsyncStorage', 'cache is not persisted');
has('apps/admin-app/lib/cache.js', 'fetchShared', 'cache has no request de-duplication');
has('apps/admin-app/lib/telemetry.js', 'startupMs: 2000', 'startup budget 2s not declared');
has('apps/admin-app/lib/telemetry.js', 'listMs: 1000', 'list budget 1s not declared');
has('apps/admin-app/lib/telemetry.js', 'maxCrashesPerSession: 0', 'crash budget 0 not declared');
has('apps/admin-app/App.js', 'installGlobalErrorHandler', 'global crash handler not installed');
has('apps/admin-app/App.js', 'captureError', 'error boundary does not report crashes');

// 3) Virtualized + paginated lists (server pages, cached first page).
for (const [file, marker] of [['ListingsScreen.js', 'listings:'], ['RecordsScreen.js', 'records:'], ['ClientsScreen.js', 'clients:']]) {
  const src = read(`apps/admin-app/screens/${file}`);
  ok(/usePagedList/.test(src), `${file}: missing server-side pagination hook`);
  ok(/FlatList/.test(src), `${file}: list is not virtualized with FlatList`);
  ok(/onEndReached/.test(src), `${file}: no load-more on scroll`);
  ok(!/\.limit\(5000\)/.test(src), `${file}: still loads 5000 rows`);
  ok(src.includes(marker), `${file}: cache key missing`);
}
has('apps/admin-app/screens/ListingsScreen.js', 'LazyThumb', 'ListingsScreen: no lazy thumbnails');
has('apps/admin-app/screens/PromotionsScreen.js', 'pageLimit', 'PromotionsScreen: full control list has no pagination');

// 4) Dashboard: one bundled RPC instead of six big table downloads.
has('apps/admin-app/screens/AdminDashboard.js', 'admin_home_bundle', 'dashboard does not use bundled RPC');
has('apps/admin-app/screens/AdminDashboard.js', 'useCachedQuery', 'dashboard does not use smart cache');
ok(!/limit:\s*5000/.test(read('apps/admin-app/screens/AdminDashboard.js')), 'dashboard still loads 5000 listings');

// 5) Cache adopted by other lists.
for (const file of ['AdsScreen.js', 'OffersScreen.js', 'NotificationsScreen.js']) {
  const src = read(`apps/admin-app/screens/${file}`);
  ok(/cachedFetch|usePagedList/.test(src), `${file}: no smart cache`);
}

// 6) Network + realtime hardening.
has('apps/admin-app/lib/supabaseClient.js', 'AbortController', 'no request timeout');
has('apps/admin-app/lib/supabaseClient.js', 'REQUEST_TIMEOUT_MS = 10000', 'request timeout is not 10s');
has('apps/admin-app/lib/supabaseClient.js', 'RETRY_DELAY_MS', 'no retry on network failure');

// 6b) Security of cache + admin checks.
has('apps/admin-app/lib/cache.js', 'clearAllCache', 'no full cache wipe');
has('apps/admin-app/lib/cache.js', 'MAX_AGE_MS', 'no cache expiry');
has('apps/admin-app/lib/adminGuard.js', 'clearAllCache()', 'logout does not wipe cache');
has('supabase/migrations/20261229000000_v6364_admin_perf.sql', "role = 'admin'", 'admin RPC does not check admin role');
has('apps/admin-app/screens/AdminMaster.js', 'SectionErrorBoundary', 'no per-section ErrorBoundary');
has('apps/admin-app/lib/thumbs.js', 'triedOriginal', 'no fallback when image transform is unavailable');
has('apps/admin-app/lib/network.js', 'NetInfo', 'network status module missing');
has('apps/admin-app/lib/network.js', 'NetworkBanner', 'offline stale-data banner missing');
has('apps/admin-app/lib/useLive.js', 'NetInfo', 'no auto-refresh when network returns');
has('apps/admin-app/App.js', 'NetworkBanner', 'offline banner not mounted');
has('supabase/migrations/20261229010000_v6365_named_publish_alerts.sql', 'publish_section_red', 'no named alert per red publish_health section');
has('supabase/migrations/20261229010000_v6365_named_publish_alerts.sql', 'v_label', 'named alert does not use section label');

// 6c) Stable pagination order and stale-data indicator.
for (const file of ['ListingsScreen.js', 'RecordsScreen.js', 'ClientsScreen.js']) {
  const src = read(`apps/admin-app/screens/${file}`);
  ok(/\.order\('id',\s*\{\s*ascending:\s*false\s*\}\)/.test(src), `${file}: no stable secondary order by id`);
  ok(/بيانات محفوظة/.test(src), `${file}: no stale cached-data notice on network error`);
}

// 6d) Converted screens must stay FlatList + server pagination.
for (const [file, marker] of [['HealthScreen.js', 'health:jobs'], ['PublishingScreen.js', 'publishing:'], ['RequestsScreen.js', 'requests:'], ['EmailCampaignsScreen.js', 'emailcamp:'], ['SettingsScreen.js', 'settings:'], ['AutoIngestScreen.js', 'autoingest:']]) {
  const src = read(`apps/admin-app/screens/${file}`);
  ok(/FlatList/.test(src), `${file}: not converted to FlatList yet`);
  ok(/usePagedList/.test(src), `${file}: no server-side pagination yet`);
  ok(src.includes(marker), `${file}: cache key missing`);
}

// 6e) Every admin screen: virtualized lists, no heavy fetch, no client filter.
import { readdirSync } from 'node:fs';
const screenFiles = readdirSync(join(root, 'apps/admin-app/screens')).filter((f) => f.endsWith('.js') && !['AdminLogin.js', 'AdminMaster.js'].includes(f));
const recordsSrc = read('apps/admin-app/screens/RecordsScreen.js');
ok(/FlatList/.test(recordsSrc) && /usePagedList/.test(recordsSrc), 'RecordsScreen: wrapper target missing FlatList/usePagedList');
for (const file of screenFiles) {
  const src = read(`apps/admin-app/screens/${file}`);
  if (/^import RecordsScreen from '\.\/RecordsScreen';/m.test(src)) continue; // thin wrapper over RecordsScreen (FlatList/paged)
  // No vertical ScrollView lists (horizontal chip scroll is allowed).
  for (const line of src.split('\n')) {
    if (line.includes('<ScrollView') && !line.includes('horizontal')) failures.push(`${file}: vertical ScrollView list remains`);
  }
  // Large downloads (>=200 rows) are forbidden in screens.
  if (/limit:\s*([2-9][0-9]{2}|[0-9]{4,})|\.limit\(\s*([2-9][0-9]{2}|[0-9]{4,})/.test(src)) failures.push(`${file}: still fetches 200+ rows`);
  // No local search/filter arrays over fetched rows.
  if (/const filtered\b|filteredPublishers|filtered\.map|filtered\.length/.test(src)) failures.push(`${file}: still filters rows on the device`);
  if (/FlatList/.test(src) === false) failures.push(`${file}: not using FlatList`);
}
for (const file of ['AdsScreen.js', 'OffersScreen.js', 'NotificationsScreen.js', 'PromotionsScreen.js', 'SettingsScreen.js', 'AutoIngestScreen.js']) {
  const src = read(`apps/admin-app/screens/${file}`);
  ok(/FlatList/.test(src), `${file}: missing FlatList`);
  ok(/usePagedList/.test(src), `${file}: missing server-side pagination`);
  ok(/ilike\./.test(src), `${file}: missing server-side search filter`);
}
for (const file of ['ControlScreen.js', 'AdminDashboard.js']) {
  const src = read(`apps/admin-app/screens/${file}`);
  ok(/FlatList/.test(src), `${file}: missing FlatList`);
}
has('apps/admin-app/lib/adminGuard.js', 'GUARD_TTL_MS', 'admin check has no short cache/single-flight');
const live = read('apps/admin-app/lib/useLive.js');
ok((live.match(/sb\.channel\(/g) || []).length === 1, 'useLive must create one channel per screen, not one per table');
ok(/running/.test(live), 'useLive does not prevent overlapping refreshes');

// 7) Thumbnail transform.
has('apps/admin-app/lib/thumbs.js', '/storage/v1/render/image/public/', 'thumbnail transform missing');

// 8) Database indexes + bundled RPC migration.
const mig = 'supabase/migrations/20261229000000_v6364_admin_perf.sql';
ok(existsSync(join(root, mig)), 'missing admin perf migration');
if (existsSync(join(root, mig))) {
  const sql = read(mig);
  const indexes = (sql.match(/create index if not exists/gi) || []).length;
  ok(indexes >= 25, `expected at least 25 indexes, got ${indexes}`);
  ok(/gin_trgm_ops/.test(sql), 'no trigram indexes for text search');
  ok(/admin_home_bundle/.test(sql), 'missing admin_home_bundle RPC');
  ok(/create or replace function/i.test(sql), 'migration is not idempotent');
}

// 9) Budgets documented.
const doc = 'docs/ADMIN-APP-PERFORMANCE-2026-12-29.md';
ok(existsSync(join(root, doc)), 'performance report doc missing');
if (existsSync(join(root, doc))) {
  const d = read(doc);
  ok(/2000|ثانيتين/.test(d) && /1000|ثانية/.test(d), 'doc does not state budgets');
  ok(/قياس|لم يُقَس|الجهاز/.test(d), 'doc does not state measurement status');
}

if (failures.length) {
  console.error('ADMIN APP PERFORMANCE FAILURES:');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log('RESULT: admin app performance guard passed (lazy screens, paginated FlatLists, cache, single channel, timeout, thumbnails, indexes, budgets).');
