// v6.32.0: run auto-ingest once (service role), then read the newest ingest_logs row
// and write it to release/v6.32.0/INGEST_LOG_LAST.md. Never publishes.
import { mkdirSync, writeFileSync } from 'node:fs';

const URL_BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

const res = await fetch(`${URL_BASE}/functions/v1/auto-ingest`, {
  method: 'POST', headers,
  body: JSON.stringify({ action: 'sync', source: 'v6320-fix-verified-once' }),
});
const runText = await res.text();
console.log(`auto-ingest HTTP=${res.status}`);
let runJson = null;
try { runJson = JSON.parse(runText); } catch { /* keep text */ }

await new Promise((r) => setTimeout(r, 2000));
const logRes = await fetch(`${URL_BASE}/rest/v1/ingest_logs?select=*&order=run_at.desc&limit=1`, { headers });
const logRows = await logRes.json();
if (!logRes.ok) throw new Error(`ingest_logs read failed: ${logRes.status} ${JSON.stringify(logRows).slice(0, 300)}`);
const row = Array.isArray(logRows) ? logRows[0] : null;
if (!row) throw new Error('no ingest_logs row returned');

const keys = ['id', 'run_at', 'source_id', 'run_id', 'fetched', 'inserted', 'pending', 'rejected', 'published', 'blocked', 'skipped_duplicate', 'skipped_non_listing', 'skip_reasons', 'reject_reasons', 'error'];
const lines = [
  '# v6.32.0 — أحدث صف في ingest_logs بعد إصلاح revive_error وتقدّم sitemap',
  '',
  `- وقت التشغيل (UTC): ${new Date().toISOString()}`,
  `- HTTP لدالة auto-ingest: ${res.status}`,
  `- ok: ${runJson?.ok === true}`,
  '',
  '| الحقل | القيمة |',
  '|---|---|',
  ...keys.map((k) => `| ${k} | ${JSON.stringify(row[k] ?? null)} |`),
  '',
  '## الصف الكامل (JSON)',
  '',
  '```json',
  JSON.stringify(row, null, 2),
  '```',
  '',
];
mkdirSync('release/v6.32.0', { recursive: true });
writeFileSync('release/v6.32.0/INGEST_LOG_LAST.md', lines.join('\n'));
writeFileSync('release/v6.32.0/INGEST_LOG_LAST.json', JSON.stringify({ run_http: res.status, run: runJson, ingest_log: row }, null, 2));
console.log(JSON.stringify(row));
