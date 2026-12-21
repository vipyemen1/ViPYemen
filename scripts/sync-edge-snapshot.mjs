#!/usr/bin/env node
// Regenerate config/edge-source.snapshot.txt from the live Supabase edge
// functions. Run this whenever telegram-admin or auto-ingest changes, then
// commit the snapshot so the Vercel build (which excludes supabase/) keeps a
// strict contract check.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const tgPath = join(root, 'supabase/functions/telegram-admin/index.ts');
const aiPath = join(root, 'supabase/functions/auto-ingest/index.ts');
const workerPath = join(root, 'supabase/functions/automation-worker/index.ts');
const sharedPath = join(root, 'supabase/functions/_shared/telegram.ts');
const outPath = join(root, 'config/edge-source.snapshot.txt');

if (!existsSync(tgPath) || !existsSync(aiPath)) {
  console.error('supabase edge functions not found; cannot regenerate snapshot.');
  process.exit(1);
}
const parts = [readFileSync(tgPath, 'utf8'), readFileSync(aiPath, 'utf8')];
if (existsSync(workerPath)) parts.push(readFileSync(workerPath, 'utf8'));
if (existsSync(sharedPath)) parts.push(readFileSync(sharedPath, 'utf8'));
const edge = parts.join('\n');
writeFileSync(outPath, edge);
console.log(`wrote ${outPath} (${edge.length} bytes)`);
