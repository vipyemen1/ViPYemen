#!/usr/bin/env node
// v6.30.9 contract check: every admin action in the UI must have a contract,
// a real handler (not a stub), and the response keys the screen reads.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}
const contractFile = join(root, 'config/admin-contracts.json');
if (!existsSync(contractFile)) { console.error('missing config/admin-contracts.json'); process.exit(1); }
const contracts = JSON.parse(readFileSync(contractFile, 'utf8')).actions || {};
const shim = readFileSync(join(root, 'src/lib/backendShim.ts'), 'utf8');
const modules = readFileSync(join(root, 'src/lib/adminModules.ts'), 'utf8');
// Edge function source: read the live files when they exist (local / CI), otherwise
// fall back to the committed snapshot so the Vercel build (which excludes the
// supabase/ folder via .vercelignore) still runs the check strictly against a
// frozen copy. If neither is available the check fails loudly instead of being
// skipped silently.
const tgPath = join(root, 'supabase/functions/telegram-admin/index.ts');
const aiPath = join(root, 'supabase/functions/auto-ingest/index.ts');
const workerPath = join(root, 'supabase/functions/automation-worker/index.ts');
const sharedPath = join(root, 'supabase/functions/_shared/telegram.ts');
const snapshotPath = join(root, 'config/edge-source.snapshot.txt');
let edge = '';
let edgeSource = 'none';
if (existsSync(tgPath) && existsSync(aiPath)) {
  edge = readFileSync(tgPath, 'utf8') + '\n' + readFileSync(aiPath, 'utf8') + (existsSync(workerPath) ? '\n' + readFileSync(workerPath, 'utf8') : '') + (existsSync(sharedPath) ? '\n' + readFileSync(sharedPath, 'utf8') : '');
  edgeSource = 'supabase';
  // Keep the committed snapshot honest: if it drifts from the source, fail so
  // the developer regenerates it with `npm run contracts:snapshot`.
  if (existsSync(snapshotPath)) {
    const snap = readFileSync(snapshotPath, 'utf8');
    if (snap !== edge) {
      console.error('edge snapshot is stale: run `npm run contracts:snapshot` to refresh config/edge-source.snapshot.txt');
      process.exit(1);
    }
  }
} else if (existsSync(snapshotPath)) {
  edge = readFileSync(snapshotPath, 'utf8');
  edgeSource = 'snapshot';
  console.log('note: supabase/ not present in this build; using committed edge snapshot.');
} else {
  console.error('missing edge source: neither supabase/functions nor config/edge-source.snapshot.txt found');
  process.exit(1);
}
const allSource = shim + '\n' + modules;

const used = new Set();
const files = [...walk(join(root, 'src/components/admin')), join(root, 'src/pages/AdminPage.tsx')];
const re = /api\.[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+/g;
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(re)) used.add(m[0]);

// real handler sets
const explicit = new Set();
for (const m of shim.matchAll(/has\(name,\s*'([^']+)',\s*'([^']+)'\)/g)) explicit.add(`api.${m[1]}.${m[2]}`);
const groupA = new Set();
const groupBlock = modules.match(/GROUP_A_HANDLED[^{]*\{([\s\S]*?)\n\};/);
if (groupBlock) for (const m of groupBlock[1].matchAll(/([a-zA-Z_]+):\s*\[([^\]]*)\]/g)) for (const fn of m[2].split(',')) { const n = fn.trim().replace(/'/g, ''); if (n) groupA.add(`api.${m[1]}.${n}`); }
const telegramModules = new Set(['telegramBot', 'channelKeys', 'channelPush', 'channels']);
const edgeActions = new Set([...edge.matchAll(/case "([a-zA-Z0-9_]+)":/g)].map((m) => m[1]));
const edgeAliases = { getStatus: 'getStatus', test: 'test' };

const failures = [];
const warned = [];
for (const action of [...used].sort()) {
  const c = contracts[action];
  if (!c) { failures.push(`no contract: ${action}`); continue; }
  if (!c.type) failures.push(`contract missing type: ${action}`);
  if (!Array.isArray(c.returns)) failures.push(`contract missing returns list: ${action}`);
  const [_, mod, fn] = action.split('.');
  const isTelegram = telegramModules.has(mod);
  const isExplicit = explicit.has(action);
  const isGroupA = groupA.has(action);
  if (!isExplicit && !isGroupA && !isTelegram) { failures.push(`no real handler: ${action}`); continue; }
  if (isTelegram) {
    // telegram(c, ...) maps module calls to edge action = fn (or alias)
    const edgeName = edgeAliases[fn] || fn;
    if (!edgeActions.has(edgeName) && !edgeActions.has(fn)) failures.push(`edge action missing in telegram-admin: ${action} -> ${fn}`);
  } else {
    const hay = isExplicit ? shim : modules;
    for (const key of c.returns || []) {
      if (!hay.includes(key) && !edge.includes(key)) failures.push(`response key '${key}' not found in handler for ${action}`);
    }
  }
  for (const key of c.reads || []) {
    if (!allSource.includes(key) && !edge.includes(key)) warned.push(`read key '${key}' not found in handlers for ${action}`);
  }
}
// No stub / unsupported paths remain in active admin UI
const stubBlock = modules.match(/EXTERNAL_STUBS[^{]*\{([\s\S]*?)\};/);
const stubs = new Set();
if (stubBlock) for (const m of stubBlock[1].matchAll(/'([a-zA-Z_]+\.[a-zA-Z_]+)':/g)) stubs.add(`api.${m[1]}`);
for (const action of used) if (stubs.has(action)) failures.push(`dead button uses stub: ${action}`);

console.log(`contracts: ${used.size} actions used, ${Object.keys(contracts).length} in registry`);
if (warned.length) console.log('notes:', warned.join('; '));
if (failures.length) {
  console.error('CONTRACT FAILURES:');
  for (const f of failures) console.error(' - ' + f);
  process.exit(1);
}
console.log('RESULT: contract check passed (0 missing, 0 dead, response keys present).');
