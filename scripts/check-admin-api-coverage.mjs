#!/usr/bin/env node
// Reports how many api.* functions used by the web admin UI are handled by
// src/lib/backendShim.ts. Missing ones make the web tab show "استعلام غير مدعوم".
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
const handled = new Set();
for (const m of shim.matchAll(/has\(name,\s*'([^']+)',\s*'([^']+)'\)/g)) handled.add(`api.${m[1]}.${m[2]}`);
const missing = [...used].filter((u) => !handled.has(u)).sort();
const groups = {};
for (const u of missing) { const mod = u.split('.')[1]; (groups[mod] ||= []).push(u.split('.')[2]); }
console.log(`api.* used: ${used.size} | handled: ${used.size - missing.length} | missing: ${missing.length}`);
for (const mod of Object.keys(groups).sort()) console.log(`- ${mod} (${groups[mod].length}): ${groups[mod].sort().join(', ')}`);
if (process.argv.includes('--strict') && missing.length) process.exit(1);
