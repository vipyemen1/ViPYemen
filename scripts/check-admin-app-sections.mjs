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

// imports: import Component from './File'
const fileByComponent = new Map();
for (const m of masterSrc.matchAll(/import\s+(\w+)\s+from\s+'\.\/(\w+)'/g)) fileByComponent.set(m[1], m[2]);
// SCREENS map: Route: Component,
const compByRoute = new Map();
const screenBlock = masterSrc.match(/const SCREENS = \{([\s\S]*?)\};/);
if (screenBlock) for (const m of screenBlock[1].matchAll(/(\w+):\s*(\w+)/g)) compByRoute.set(m[1], m[2]);

const filesChecked = new Set();
for (const s of entries) {
  const comp = compByRoute.get(s.screen);
  ok(!!comp, `section ${s.key}: route '${s.screen}' not mapped in SCREENS`);
  const file = comp ? fileByComponent.get(comp) : null;
  ok(!!file, `section ${s.key}: component for '${s.screen}' not imported in AdminMaster`);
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

ok(/onPress=\{\(\)\s*=>\s*setActiveKey\(s\.key\)\}/.test(masterSrc), 'cards do not open a section');
ok(/SCREENS\[active\.screen\]/.test(masterSrc), 'active section is not rendered');

console.log(`sections: ${entries.length}, unique labels: ${new Set(entries.map((e) => e.label)).size}, routes: ${compByRoute.size}, screen files: ${filesChecked.size}`);
if (failures.length) {
  console.error('ADMIN APP SECTION FAILURES:');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log('RESULT: all 21 admin sections are wired to real screens (unique labels, data, loading, error, actions).');
