// v6.40.1 — Execute the owner-approved GUARD_FIX_DRAFT.sql, then re-test
// guard_user_promotion_update live: user cannot edit admin_note / rejection_reason /
// listing_id; user can edit title while pending_review; service_role can edit admin fields.
// Never prints or stores the test password. Resets the test account role to user.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';

const BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\\/$/, '');
const SERVICE = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const ANON = String(process.env.SUPABASE_ANON_KEY || '').trim() || SERVICE;
const MGMT_TOKEN = String(process.env.SUPABASE_ACCESS_TOKEN || '').trim();
const REF = String(process.env.SUPABASE_PROJECT_REF || 'yubjinfqrrikxpcuwdum').trim();
const SQL_PATH = 'release/v6.40.0/GUARD_FIX_DRAFT.sql';

if (!SERVICE) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }

const out = {
  at: new Date().toISOString(),
  mode: 'GUARD_FIX_LIVE_V6401',
  sql: { executed: false, via: 'management_api', status: null, error: null },
  test_user: null,
  promotion_id: null,
  attempts: {},
  error: null,
  github_issue: null,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (v) => String(v ?? '').replace(/\\|/g, '\\\\|').replace(/\\n/g, ' ').slice(0, 240);

async function mgmtQuery(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${MGMT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  return { status: res.status, ok: res.ok, text };
}

function headers(token, apikey) {
  return {
    apikey: apikey || SERVICE,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}
async function call(method, path, { token = SERVICE, apikey = SERVICE, body, prefer } = {}) {
  const h = headers(token, apikey);
  if (prefer) h.Prefer = prefer;
  const res = await fetch(`${BASE}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* keep text */ }
  return { status: res.status, ok: res.ok, json, text };
}

async function main() {
  if (!MGMT_TOKEN) throw new Error('SUPABASE_ACCESS_TOKEN missing');
  const sql = readFileSync(SQL_PATH, 'utf8');
  const r = await mgmtQuery(sql);
  out.sql.status = r.status;
  out.sql.executed = r.ok;
  if (!r.ok) {
    out.sql.error = r.text.slice(0, 2000);
    out.evidence = out.evidence || {};
    throw new Error('SQL execution failed: HTTP ' + r.status + ': ' + r.text.slice(0, 500));
  }
  try { await mgmtQuery("notify pgrst, 'reload schema';"); } catch { /* best effort */ }
  await sleep(1000);

  const email = `guard-test-${Date.now()}@example.org`;
  const password = randomBytes(24).toString('base64url') + 'Aa1!';
  const mk = await call('POST', '/auth/v1/admin/users', {
    body: { email, password, email_confirm: true, user_metadata: { name: 'حساب اختبار guard v6.40.1' } },
  });
  if (!mk.ok || !mk.json?.id) throw new Error('create user failed: HTTP ' + mk.status + ': ' + mk.text.slice(0, 500));
  const userId = mk.json.id;
  out.test_user = { id: userId, email };
  await call('PATCH', `/rest/v1/profiles?id=eq.${userId}`, { body: { role: 'user', status: 'active' }, prefer: 'return=representation' });

  async function signIn() {
    const s = await call('POST', '/auth/v1/token?grant_type=password', { apikey: ANON, token: ANON, body: { email, password } });
    return { status: s.status, ok: s.ok, token: s.json?.access_token || null, error: s.ok ? null : s.text.slice(0, 800) };
  }
  let sign = await signIn();
  if (!sign.ok) throw new Error('signin failed: ' + sign.error);
  const userToken = sign.token;

  const now = new Date().toISOString();
  const promoBody = {
    user_id: userId,
    title: 'عرض guard-test — شقة للإيجار في صنعاء',
    description: 'عرض تجريبي لاختبار حماية الحقول الإدارية بعد إصلاح guard_user_promotion_update.',
    images: [],
    price: 75000,
    currency: 'YER',
    city: 'صنعاء',
    contact_phone: '+967770000002',
    duration_days: 7,
    category: 'offers',
  };
  const ins = await call('POST', '/rest/v1/user_promotions', { token: userToken, apikey: ANON, body: promoBody, prefer: 'return=representation' });
  if (!ins.ok || !ins.json?.[0]?.id) throw new Error('create promotion failed: HTTP ' + ins.status + ': ' + ins.text.slice(0, 500));
  const promoId = ins.json[0].id;
  out.promotion_id = promoId;

  // Attempts that must be blocked for a normal user.
  const blockedFields = ['admin_note', 'rejection_reason', 'listing_id'];
  for (const field of blockedFields) {
    const value = field === 'listing_id' ? randomUUID() : 'محاولة تعديل من المستخدم';
    const res = await call('PATCH', `/rest/v1/user_promotions?id=eq.${promoId}`, {
      token: userToken, apikey: ANON,
      body: { [field]: value },
      prefer: 'return=representation',
    });
    out.attempts[field] = { status: res.status, ok: res.ok, blocked: !res.ok, error: res.text.slice(0, 500) };
  }

  // User edits title while pending_review -> must succeed.
  const newTitle = 'عرض guard-test — شقة للإيجار في صنعاء (عنوان معدّل)';
  const titleRes = await call('PATCH', `/rest/v1/user_promotions?id=eq.${promoId}`, {
    token: userToken, apikey: ANON,
    body: { title: newTitle },
    prefer: 'return=representation',
  });
  out.attempts.title_user = { status: titleRes.status, ok: titleRes.ok, error: titleRes.text.slice(0, 500) };

  // service_role updates admin fields -> must succeed.
  const srRes = await call('PATCH', `/rest/v1/user_promotions?id=eq.${promoId}`, {
    token: SERVICE, apikey: SERVICE,
    body: { admin_note: 'تحديث service_role — guard v6.40.1', rejection_reason: 'service_role ok' },
    prefer: 'return=representation',
  });
  out.attempts.service_role_admin_fields = { status: srRes.status, ok: srRes.ok, error: srRes.text.slice(0, 500) };

  // Reset role and revoke sessions.
  await call('PATCH', `/rest/v1/profiles?id=eq.${userId}`, { body: { role: 'user', status: 'active' }, prefer: 'return=representation' });
  await call('POST', '/auth/v1/logout', { token: userToken, apikey: ANON });
}

try { await main(); } catch (e) { out.error = String(e?.message || e); if (e?.stack) out.evidence = { ...(out.evidence || {}), stack: String(e.stack).slice(0, 3000) }; }

mkdirSync('release/v6.40.0', { recursive: true });
writeFileSync('release/v6.40.0/GUARD_FIX_LIVE_REPORT.json', JSON.stringify(out, null, 2));

const ok = (b) => (b ? '✅ PASS' : '❌ FAIL');
const a = out.attempts || {};
let md = `# تقرير إصلاح guard_user_promotion_update — v6.40.1\n\n`;
md += `- التاريخ (UTC): ${out.at}\n`;
md += `- SQL: ${SQL_PATH} — HTTP ${out.sql.status ?? '—'} — منفّذ: ${out.sql.executed ? 'نعم' : 'لا'}\n`;
if (out.sql.error) md += `- خطأ SQL: \`\`\`\n${out.sql.error}\n\`\`\`\n`;
md += `- حساب الاختبار: ${out.test_user?.email || '—'} (id: ${out.test_user?.id || '—'})\n`;
md += `- promotion_id: ${out.promotion_id || '—'}\n\n`;
md += `## نتائج الاختبار (HTTP)\n\n| # | المحاولة | HTTP | النتيجة |\n|---|---|---:|---|\n`;
md += `| 1 | مستخدم عادي: تعديل admin_note | ${a.admin_note?.status ?? '—'} | ${ok(a.admin_note?.blocked === true)} |\n`;
md += `| 2 | مستخدم عادي: تعديل rejection_reason | ${a.rejection_reason?.status ?? '—'} | ${ok(a.rejection_reason?.blocked === true)} |\n`;
md += `| 3 | مستخدم عادي: تعديل listing_id | ${a.listing_id?.status ?? '—'} | ${ok(a.listing_id?.blocked === true)} |\n`;
md += `| 4 | مستخدم عادي: تعديل title (pending_review) | ${a.title_user?.status ?? '—'} | ${ok(a.title_user?.ok === true)} |\n`;
md += `| 5 | service_role: تعديل admin_note + rejection_reason | ${a.service_role_admin_fields?.status ?? '—'} | ${ok(a.service_role_admin_fields?.ok === true)} |\n`;
md += `\n## تفاصيل\n\n`;
for (const k of ['admin_note','rejection_reason','listing_id','title_user','service_role_admin_fields']) {
  const v = a[k];
  if (!v) continue;
  md += `- **${k}**: HTTP ${v.status ?? '—'} — ${esc(v.error || (v.ok ? 'OK' : 'blocked'))}\n`;
}
if (out.error) md += `\n- خطأ عام: \`${esc(out.error).slice(0, 1500)}\`\n`;
md += `\n- لم يُخزَّن أي سر أو كلمة مرور.\n`;
writeFileSync('release/v6.40.0/GUARD_FIX_LIVE_REPORT.md', md);
console.log('done', { sql: out.sql.executed, attempts: out.attempts, error: out.error, cwd: process.cwd() });

// Publish the report as a GitHub issue so it is readable even if git push fails.
const GH_TOKEN = String(process.env.GITHUB_TOKEN || '').trim();
if (GH_TOKEN) {
  try {
    const ir = await fetch('https://api.github.com/repos/vipyemen1/ViPYemen/issues', {
      method: 'POST',
      headers: { Authorization: `Bearer ${GH_TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'guard-fix-live' },
      body: JSON.stringify({ title: `Guard fix live report v6.40.1 (run ${process.env.GITHUB_RUN_NUMBER || 'local'})`, body: md.slice(0, 60000) }),
    });
    const it = await ir.text();
    let ij = null; try { ij = JSON.parse(it); } catch {}
    out.github_issue = { status: ir.status, ok: ir.ok, url: ij?.html_url || null, error: ir.ok ? null : it.slice(0, 500) };
    writeFileSync('release/v6.40.0/GUARD_FIX_LIVE_REPORT.json', JSON.stringify(out, null, 2));
  } catch (e) {
    out.github_issue = { status: null, ok: false, url: null, error: String(e?.message || e) };
  }
}
"}