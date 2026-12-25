import { mkdirSync, writeFileSync } from 'node:fs';
const URL_BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!KEY) { console.error('missing key'); process.exit(1); }
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
async function rest(path) {
  const r = await fetch(`${URL_BASE}/rest/v1/${path}`, { headers: H });
  const t = await r.text(); if (!r.ok) throw new Error(`${r.status} ${path}: ${t.slice(0,300)}`); return t ? JSON.parse(t) : [];
}
const li = await rest('listings?select=id,title,description,status,category,price,currency,city,contact_phone,source_id,source_name,source_url,image_url,fields,published_at,created_at,telegram_message_id,telegram_published_at,admin_note,origin,dedupe_key&order=telegram_published_at.desc.nullslast&limit=40');
const src = await rest('ingest_sources?select=id,name,url,category,is_active,created_at,last_run_at,last_checked_at,last_status,fail_count&order=created_at.asc');
const logs = await rest('ingest_logs?select=*&order=run_at.desc&limit=80');
const target = li.filter(x => /772855446/.test(`${x.title} ${x.description} ${JSON.stringify(x.fields||{})} ${x.source_url||''}`) || (String(x.currency||'').toUpperCase()==='USD' && Number(x.price)===1400000));
const tg20 = li.filter(x => x.telegram_message_id).slice(0,20);
const cfg = await rest('app_config?select=key,value&key=in.(automation_control,telegram_channel,telegram_channel_state,telegram_health)');
const at = new Date().toISOString();
const out = { at, target, tg20, sources: src, logs, config: cfg };
mkdirSync('release/v6.37.0', { recursive: true });
writeFileSync('release/v6.37.0/telegram_audit.json', JSON.stringify(out, null, 2));
const esc = v => String(v ?? '').replace(/\|/g,'\\|').replace(/\n/g,' ').slice(0,200);
let md = `# تدقيق منشورات تليجرام الآلية — ${at}\n\n`;
md += `## الإعلانات المستهدفة (772855446 أو 1,400,000 USD)\n\n`;
md += '| id | العنوان | السعر | العملة | الهاتف | المصدر | source_id | الحالة | أُنشئ | نُشر | تليجرام id | تليجرام وقت | admin_note |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n';
for (const x of target) md += `| ${x.id} | ${esc(x.title)} | ${x.price} | ${x.currency} | ${esc(x.contact_phone)} | ${esc(x.source_name)} ${esc(x.source_url)} | ${x.source_id} | ${x.status} | ${x.created_at} | ${x.published_at} | ${x.telegram_message_id} | ${x.telegram_published_at} | ${esc(x.admin_note)} |\n`;
md += `\n## المصادر\n\n| id | الاسم | URL | التصنيف | نشط | أُنشئ | آخر تشغيل | آخر حالة |\n|---|---|---|---|---|---|---|---|\n`;
for (const s of src) md += `| ${s.id} | ${esc(s.name)} | ${esc(s.url)} | ${s.category} | ${s.is_active} | ${s.created_at} | ${s.last_run_at} | ${esc(s.last_status)} |\n`;
md += `\n## آخر 20 منشوراً آلياً في تليجرام\n\n| # | العنوان | المصدر | وقت تليجرام | حالة القاعدة | صورة | هاتف | سعر |\n|---|---|---|---|---|---|---|---|\n`;
tg20.forEach((x,i) => { md += `| ${i+1} | ${esc(x.title)} | ${esc(x.source_name || x.source_url)} | ${x.telegram_published_at} | ${x.status} | ${x.image_url ? 'نعم' : 'لا'} | ${esc(x.contact_phone)} | ${x.price ?? ''} ${x.currency ?? ''} |\n`; });
md += `\n## آخر سجلات الجلب\n\n| الوقت | source_id | fetched | inserted | skipped_dup | published | pending | rejected | error |\n|---|---|---|---|---|---|---|---|---|\n`;
for (const l of logs.slice(0,40)) md += `| ${l.run_at} | ${l.source_id} | ${l.fetched} | ${l.inserted} | ${l.skipped_duplicate} | ${l.published ?? ''} | ${l.pending ?? ''} | ${l.rejected ?? ''} | ${esc(l.error)} |\n`;
md += `\n## الإعدادات\n\n\`\`\`json\n${JSON.stringify(cfg, null, 2)}\n\`\`\`\n`;
writeFileSync('release/v6.37.0/telegram_audit.md', md);
console.log('ok', { target: target.length, tg20: tg20.length, sources: src.length, logs: logs.length });
