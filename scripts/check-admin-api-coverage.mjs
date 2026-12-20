#!/usr/bin/env node
// Reports api.* coverage for the web admin UI.
// A function is HANDLED when one of these is true:
//   1. src/lib/backendShim.ts has an explicit handler,
//   2. src/lib/adminModules.ts implements it against real tables,
//   3. it belongs to a Telegram module (served by supabase/functions/telegram-admin),
//   4. it is an honest NOT_CONFIGURED stub listed in EXTERNAL_STUBS.
// Usage: node scripts/check-admin-api-coverage.mjs [--strict]
import { readFileSync, readdirSync, statSync } from 'node:fs';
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
const used = new Set();
const re = /api\.[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+/g;
for (const f of [...walk(join(root, 'src/components/admin')), join(root, 'src/pages/AdminPage.tsx')]) {
  for (const m of readFileSync(f, 'utf8').matchAll(re)) used.add(m[0]);
}
const shim = readFileSync(join(root, 'src/lib/backendShim.ts'), 'utf8');
const modules = readFileSync(join(root, 'src/lib/adminModules.ts'), 'utf8');

const explicit = new Set();
for (const m of shim.matchAll(/has\(name,\s*'([^']+)',\s*'([^']+)'\)/g)) explicit.add(`api.${m[1]}.${m[2]}`);
// Group A handlers declared in GROUP_A_HANDLED inside adminModules.ts
const groupA = new Set();
const groupBlock = modules.match(/GROUP_A_HANDLED[^{]*\{([\s\S]*?)\n\};/);
if (groupBlock) {
  for (const m of groupBlock[1].matchAll(/([a-zA-Z_]+):\s*\[([^\]]*)\]/g)) {
    for (const fn of m[2].split(',')) {
      const name = fn.trim().replace(/'/g, '');
      if (name) groupA.add(`api.${m[1]}.${name}`);
    }
  }
}
const stubBlock = modules.match(/EXTERNAL_STUBS[^{]*\{([\s\S]*?)\};/);
const stubs = new Set();
if (stubBlock) for (const m of stubBlock[1].matchAll(/'([a-zA-Z_]+\.[a-zA-Z_]+)':/g)) stubs.add(`api.${m[1]}`);
const telegramModules = new Set(['telegramBot', 'channelKeys', 'channelPush', 'channels']);

const handled = (u) => explicit.has(u) || groupA.has(u) || telegramModules.has(u.split('.')[1]);
const missing = [...used].filter((u) => !handled(u)).sort();
const groups = {};
for (const u of missing) { const mod = u.split('.')[1]; (groups[mod] ||= []).push(u.split('.')[2]); }

const count = (pred) => [...used].filter(pred).length;
console.log(`api.* used: ${used.size}`);
console.log(`handled: ${used.size - missing.length} (explicit shim/branch ${count((u) => explicit.has(u) || groupA.has(u))}, telegram edge ${count((u) => telegramModules.has(u.split('.')[1]))}, honest stubs ${count((u) => stubs.has(u))})`);
const stubsUsed = [...used].filter((u) => stubs.has(u)).sort();
if (stubsUsed.length) console.log(`dead buttons that must be removed: ${stubsUsed.join(', ')}`);
console.log(`missing: ${missing.length}`);
for (const mod of Object.keys(groups).sort()) console.log(`- ${mod} (${groups[mod].length}): ${groups[mod].sort().join(', ')}`);
if (missing.length === 0 && stubsUsed.length === 0) console.log(`RESULT: ${used.size}/${used.size} handled, 0 unsupported_action paths, 0 dead buttons.`);
if (process.argv.includes('--strict') && (missing.length || stubsUsed.length)) process.exit(1);
