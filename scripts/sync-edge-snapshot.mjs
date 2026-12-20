#!/usr/bin/env node
// Regenerate config/edge-source.snapshot.txt from the live Supabase edge\n// functions. Run this whenever telegram-admin or auto-ingest changes, then\n// commit the snapshot so the Vercel build (which excludes supabase/) keeps a\n// strict contract check.\nimport { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const tgPath = join(root, 'supabase/functions/telegram-admin/index.ts');
const aiPath = join(root, 'supabase/functions/auto-ingest/index.ts');
const outPath = join(root, 'config/edge-source.snapshot.txt');

if (!existsSync(tgPath) || !existsSync(aiPath)) {
  console.error('supabase edge functions not found; cannot regenerate snapshot.');
  process.exit(1);
}
const edge = readFileSync(tgPath, 'utf8') + '\n' + readFileSync(aiPath, 'utf8');
writeFileSync(outPath, edge);
console.log(`wrote ${outPath} (${edge.length} bytes)`);
