#!/usr/bin/env node
// Static verification for the admin app navigation (v6.30.10).
// Checks: 20 unique sections, unique labels (no duplicate), each card opens a
// real screen file that is imported and mapped in AdminMaster, no placeholder
// screen text, and each screen talks to Supabase and has loading + error states.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const sectionsSrc = readFileSync(join(root, 'apps/admin-app/lib/webSections.js'), 'utf8');
const masterSrc = readFileSync(join(root, 'apps/admin-app/screens/AdminMaster.js'), 'utf8');
const entries = [...sectionsSrc.matchAll(/\{\s*key:\s*'([^']+)',\s*label:\s*'([^']+)',\s*icon:\s*'([^']+)',\s*screen:\s*'([^']+)'([^}]*)\}/g)]
  .map((m) => ({ key: m[1], label: m[2], icon: m[3], screen: m[4] }));

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };

ok(entries.length === 21, `expected 21 sections (20 original + health monitoring), got ${entries.length}`);
ok(new Set(entries.map((e) => e.key)).size === entries.length, 'duplicate section keys');
ok(new Set(entries.map((e) => e.label)).size === entries.length, 'duplicate section labels');
ok(!sectionsSrc.includes('غير منقول بعد'), 'placeholder label text still present');

// Lazy SCREENS map: Route: () => require('./File').default
// (or legacy imports: import Component from './File' + Route: Component).
const fileByComponent = new Map();
for (const m of masterSrc.matchAll(/import\s+(\w+)\s+from\s+'\.\/(\w+)'/g)) fileByComponent.set(m[1], m[2]);
const compByRoute = new Map();
const fileByRoute = new Map();
const screenBlock = masterSrc.match(/const SCREENS = \{([\s\S]*?)\};/);
if (screenBlock) {
  for (const m of screenBlock[1].matchAll(/(\w+):\s*\(\)\s*=>\s*require\('\.\/(\w+)'\)/g)) fileByRoute.set(m[1], m[2]);
  for (const m of screenBlock[1].matchAll(/(\w+):\s*(\w+)\s*,/g)) compByRoute.set(m[1], m[2]);
}

const filesChecked = new Set();
for (const s of entries) {
  const comp = compByRoute.get(s.screen);
  const file = fileByRoute.get(s.screen) || (comp ? fileByComponent.get(comp) : null);
  ok(!!file, `section ${s.key}: route '${s.screen}' not mapped in SCREENS to a real screen file`);
  if (!file) continue;
  const path = `apps/admin-app/screens/${file}.js`;
  ok(existsSync(join(root, path)), `missing screen file: ${path}`);
  if (!existsSync(join(root, path)) || filesChecked.has(path)) continue;
  filesChecked.add(path);
  let src = readFileSync(join(root, path), 'utf8');
  // Thin wrapper screens (Applications/Operations/Contracts) delegate to RecordsScreen.
  const wrapper = src.match(/import\s+\w+\s+from\s+'\.\/(RecordsScreen)'/);
  if (wrapper) src += '\n' + readFileSync(join(root, `apps/admin-app/screens/${wrapper[1]}.js`), 'utf8');
  ok(/getSupabase|fetchRows|safeSelect|supabaseClient/.test(src), `${file}: no live Supabase data source`);
  ok(/ActivityIndicator/.test(src), `${file}: no loading state`);
  ok(/ErrorState/.test(src) || /status/.test(src), `${file}: no error state`);
  ok(/Pressable/.test(src), `${file}: no actionable controls`);
  ok(!/placeholder screen|TODO|not implemented/i.test(src), `${file}: placeholder marker found`);
}

ok(/onPress=\{\(\)\s*=>\s*(setActiveKey\(|onOpen\()/.test(masterSrc), 'cards do not open a section');
ok(/SCREENS\[[^\]]+\]/.test(masterSrc) && /setActiveKey\(/.test(masterSrc), 'active section is not rendered');

// Permanent parity rule: the admin app must have the same sections, order and
// labels as the web dashboard (src/pages/AdminPage.tsx TABS). Any section added
// to one side without the other fails this check.
const adminPage = readFileSync(join(root, 'src/pages/AdminPage.tsx'), 'utf8');
const webTabs = [...adminPage.matchAll(/\{\s*key:\s*"([a-z_]+)"\s*as AdminTab,\s*label:\s*(?:t\.[a-z_]+|"([^"]+)")/g)]
  .map((m) => ({ key: m[1], label: m[2] || null }));
const appKeys = entries.map((e) => e.key);
const webKeys = webTabs.map((t) => t.key);
ok(webKeys.length === appKeys.length, `section parity: web has ${webKeys.length} tabs, admin app has ${appKeys.length}`);
ok(JSON.stringify(webKeys) === JSON.stringify(appKeys), `section parity mismatch:\n  web: ${webKeys.join(',')}\n  app: ${appKeys.join(',')}`);
for (let i = 0; i < webTabs.length; i++) {
  const w = webTabs[i]; const a = entries[i];
  if (!a) continue;
  if (w.label && w.label !== a.label) failures.push(`label parity at ${w.key}: web="${w.label}" vs app="${a.label}"`);
}
// Admin app must port the full listings/offers control tab (same core actions as web).
const promo = readFileSync(join(root, 'apps/admin-app/screens/PromotionsScreen.js'), 'utf8');
for (const needle of ["key: 'control'", 'saveEdit(true)', 'commissionOverride', 'admin_audit_logs', "action === 'reject'", "action === 'pause'", "action === 'delete'", "action === 'feature'", "action === 'pin'"]) {
  ok(promo.includes(needle), `PromotionsScreen full control missing: ${needle}`);
}

console.log(`sections: ${entries.length}, unique labels: ${new Set(entries.map((e) => e.label)).size}, routes: ${fileByRoute.size + compByRoute.size}, screen files: ${filesChecked.size}, web tabs: ${webKeys.length}`);
if (failures.length) {
  console.error('ADMIN APP SECTION FAILURES:');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log('RESULT: all 21 admin sections are wired to real screens (unique labels, data, loading, error, actions).');
