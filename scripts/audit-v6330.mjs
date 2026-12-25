// v6.33.0 READ-ONLY audit: pending_review status counts and every pending row.
// Uses Supabase REST with the service role key. Changes nothing.
import { mkdirSync, writeFileSync } from 'node:fs';

const URL_BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };

async function rest(path) {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, { headers });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${path}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const counts = {};
for (const st of ['pending_review', 'rejected', 'archived', 'blocked', 'active']) {
  const res = await fetch(`${URL_BASE}/rest/v1/listings?select=id&status=eq.${st}`, { headers: { ...headers, Prefer: 'count=exact', Range: '0-0' } });
  const cr = res.headers.get('content-range') || '';
  counts[st] = Number(cr.split('/')[1] || NaN) || 0;
}

const cols = 'id,title,description,status,category,price,currency,city,image_url,contact_phone,source_url,source_name,fields,admin_note,quality_override,created_at,updated_at';
const pending = await rest(`listings?select=${cols}&status=eq.pending_review&order=created_at.desc&limit=300`);

const cfg = await rest('app_config?select=key,value&key=in.(auto_publish_paused,ingest_quarantine_mode,automation_control)');

const out = pending.map((r) => ({
  id: r.id,
  title: r.title,
  source_url: r.source_url,
  source_name: r.source_name,
  category: r.category,
  price: r.price,
  currency: r.currency,
  city: r.city,
  has_image: Boolean(r.image_url || (Array.isArray(r.fields?.images) && r.fields.images.length)),
  image_url: r.image_url,
  images_count: Array.isArray(r.fields?.images) ? r.fields.images.length : 0,
  description_length: String(r.description || '').trim().length,
  description: String(r.description || ''),
  admin_note: r.admin_note,
  sourceCategory: r.fields?.sourceCategory || null,
  sourceSubcategory: r.fields?.sourceSubcategory || null,
  priceSource: r.fields?.priceSource || null,
  quality_override: r.quality_override === true,
  created_at: r.created_at,
}));

const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const byHost = {};
for (const r of out) byHost[host(r.source_url)] = (byHost[host(r.source_url)] || 0) + 1;

const payload = { at: new Date().toISOString(), counts, by_host: byHost, app_config: cfg, pending_count: out.length, pending: out };
mkdirSync('release/v6.33.0', { recursive: true });
writeFileSync('release/v6.33.0/AUDIT_PENDING.json', JSON.stringify(payload, null, 2));

const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 140);
let md = '# v6.33.0 — تدقيق pending_review قبل بوابة الجودة (قراءة فقط)\n\n';
md += `- التاريخ: ${payload.at}\n`;
md += `- الحالات: ${JSON.stringify(counts)}\n`;
md += `- pending_review حسب المضيف: ${JSON.stringify(byHost)}\n`;
md += `- app_config: ${JSON.stringify(cfg)}\n\n`;
md += '| # | id | العنوان | المضيف | القسم | السعر | العملة | مدينة | صورة | طول الوصف |\n|---|---|---|---|---|---|---|---|---|---|\n';
out.forEach((r, i) => {
  md += `| ${i + 1} | ${r.id} | ${esc(r.title)} | ${esc(host(r.source_url))} | ${esc(r.category)} | ${r.price ?? 'null'} | ${r.currency ?? 'null'} | ${esc(r.city)} | ${r.has_image ? 'نعم' : 'لا'} | ${r.description_length} |\n`;
});
md += '\n## الوصف الكامل لكل صف\n\n';
out.forEach((r, i) => {
  md += `### ${i + 1}. ${r.title}\n- id: ${r.id}\n- ${r.source_url}\n- السعر: ${r.price ?? 'null'} ${r.currency ?? ''}\n- الصورة: ${r.has_image ? 'نعم' : 'لا'} (${r.images_count})\n- الوصف (${r.description_length}):\n\n\`\`\`\n${r.description}\n\`\`\`\n\n`;
});
writeFileSync('release/v6.33.0/AUDIT_PENDING.md', md);
console.log(JSON.stringify({ counts, by_host: byHost, pending_count: out.length }));
