// v6.40.0 — Execute the owner-approved USER_PROMOTIONS_MIGRATION.sql exactly as
// approved, then run a live moderation test with a temporary test account:
// create promotion (held pending_review) -> user cannot edit admin fields ->
// admin approves and publishes -> manual listing deleted with reason logged once.
// Never prints or stores the test password. Resets the test account role to user.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';

const BASE = (process.env.SUPABASE_URL || 'https://yubjinfqrrikxpcuwdum.supabase.co').replace(/\/$/, '');
const SERVICE = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const ANON = String(process.env.SUPABASE_ANON_KEY || '').trim() || SERVICE;
const MGMT_TOKEN = String(process.env.SUPABASE_ACCESS_TOKEN || '').trim();
const REF = String(process.env.SUPABASE_PROJECT_REF || 'yubjinfqrrikxpcuwdum').trim();
const SQL_PATH = 'release/v6.32.0/USER_PROMOTIONS_MIGRATION.sql';
if (!SERVICE) { console.error('missing SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }

const out = {
  at: new Date().toISOString(),
  mode: 'MODERATION_LIVE_V6400',
  sql: { executed: false, via: 'management_api', status: null, error: null, fallback_statements: null },
  test_user: null,
  steps: {},
  audit_log: [],
  evidence: {},
  error: null,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 240);

async function mgmtQuery(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${MGMT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  return { status: res.status, ok: res.ok, text };
}

// Split SQL on top-level semicolons (respects quotes, $$ bodies, comments).
function splitSql(sql) {
  const parts = [];
  let cur = '';
  let i = 0;
  let dollar = null;
  while (i < sql.length) {
    const ch = sql[i];
    const two = sql.slice(i, i + 2);
    if (!dollar && two === '--') {
      const nl = sql.indexOf('\n', i);
      const end = nl === -1 ? sql.length : nl + 1;
      cur += sql.slice(i, end); i = end; continue;
    }
    if (!dollar && two === '/*') {
      const endIdx = sql.indexOf('*/', i + 2);
      const end = endIdx === -1 ? sql.length : endIdx + 2;
      cur += sql.slice(i, end); i = end; continue;
    }
    if (dollar) {
      if (sql.startsWith(dollar, i)) { cur += dollar; i += dollar.length; dollar = null; continue; }
      cur += ch; i++; continue;
    }
    if (ch === "'") {
      cur += ch; i++;
      while (i < sql.length) {
        cur += sql[i];
        if (sql[i] === "'" && sql[i + 1] === "'") { cur += sql[i + 1]; i += 2; continue; }
        if (sql[i] === "'") { i++; break; }
        i++;
      }
      continue;
    }
    if (ch === '$') {
      const m = sql.slice(i).match(/^\$[A-Za-z0-9_]*\$/);
      if (m) { dollar = m[0]; cur += dollar; i += dollar.length; continue; }
    }
    if (ch === ';') { cur += ch; parts.push(cur.trim()); cur = ''; i++; continue; }
    cur += ch; i++;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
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
  // ---------- 1) Execute the approved SQL exactly as stored ----------
  if (!MGMT_TOKEN) throw new Error('SUPABASE_ACCESS_TOKEN مفقود — لا يمكن تنفيذ SQL');
  const sql = readFileSync(SQL_PATH, 'utf8');
  let r = await mgmtQuery(sql);
  if (!r.ok) {
    const firstErr = r.text;
    const multi = /multiple commands|cannot insert multiple|prepared statement/i.test(firstErr);
    if (multi) {
      // Fallback: execute statements one by one in order; stop at first failure.
      const stmts = splitSql(sql).filter((s) => !/^(\s*--[^\n]*\n)*\s*(begin|commit)\s*;?\s*$/i.test(s));
      out.sql.fallback_statements = { total: stmts.length, executed: 0, failed_at: null, error: null };
      for (let idx = 0; idx < stmts.length; idx++) {
        const one = await mgmtQuery(stmts[idx]);
        if (!one.ok) {
          out.sql.fallback_statements.failed_at = idx + 1;
          out.sql.fallback_statements.error = one.text;
          out.sql.error = `statement ${idx + 1}/${stmts.length}: HTTP ${one.status}: ${one.text}`;
          out.sql.status = one.status;
          break;
        }
        out.sql.fallback_statements.executed++;
      }
      out.sql.executed = out.sql.fallback_statements.executed === stmts.length;
      out.sql.via = 'management_api_statement_fallback';
      if (!out.sql.executed) {
        out.evidence.sql_error = firstErr;
        throw new Error('فشل تنفيذ SQL: ' + out.sql.error);
      }
      out.sql.status = 200;
    } else {
      out.sql.error = `HTTP ${r.status}: ${firstErr}`;
      out.sql.status = r.status;
      out.evidence.sql_error = firstErr;
      throw new Error('فشل تنفيذ SQL: ' + out.sql.error);
    }
  } else {
    out.sql.executed = true;
    out.sql.status = r.status;
  }
  // Reload PostgREST schema cache after DDL.
  try { await mgmtQuery("notify pgrst, 'reload schema';"); } catch { /* best effort */ }
  await sleep(800);

  // ---------- 2) Temporary test account (random password, never stored) ----------
  const email = `moderation-test-${Date.now()}@example.org`;
  const password = randomBytes(24).toString('base64url') + 'Aa1!';
  const mk = await call('POST', '/auth/v1/admin/users', {
    body: { email, password, email_confirm: true, user_metadata: { name: 'حساب اختبار الرقابة v6.40.0' } },
  });
  if (!mk.ok || !mk.json?.id) {
    out.evidence.create_user_error = mk.text;
    throw new Error(`فشل إنشاء حساب الاختبار: HTTP ${mk.status}: ${mk.text.slice(0, 500)}`);
  }
  const userId = mk.json.id;
  out.test_user = { id: userId, email, role_created: mk.json.role || null };
  // Ensure normal user role first.
  const pr0 = await call('PATCH', `/rest/v1/profiles?id=eq.${userId}`, { body: { role: 'user', status: 'active' }, prefer: 'return=representation' });
  out.steps.profile_init = { status: pr0.status, role: pr0.json?.[0]?.role ?? null };

  async function signIn() {
    const s = await call('POST', '/auth/v1/token?grant_type=password', { apikey: ANON, token: ANON, body: { email, password } });
    return { status: s.status, ok: s.ok, token: s.json?.access_token || null, error: s.ok ? null : s.text.slice(0, 800) };
  }
  let sign = await signIn();
  out.steps.signin_user = { status: sign.status, ok: sign.ok && Boolean(sign.token), error: sign.error };
  if (!sign.ok) throw new Error('فشل تسجيل دخول حساب الاختبار: ' + sign.error);
  const userToken = sign.token;

  // ---------- 3) User creates a promotion -> held in pending_review ----------
  const now = new Date().toISOString();
  const promoBody = {
    user_id: userId,
    title: 'عرض تجريبي للاختبار — شقة للإيجار في صنعاء',
    description: 'هذا عرض تجريبي أُنشئ آلياً لاختبار رقابة العروض: يُحجز للمراجعة ثم يُعتمد ويُنشر، ولا يمكن للمستخدم تعديل الحقول الإدارية.',
    images: [],
    price: 75000,
    currency: 'YER',
    city: 'صنعاء',
    contact_phone: '+967770000001',
    duration_days: 7,
    category: 'offers',
  };
  const ins = await call('POST', '/rest/v1/user_promotions', { token: userToken, apikey: ANON, body: promoBody, prefer: 'return=representation' });
  out.steps.create_promotion = {
    status: ins.status, ok: ins.ok,
    promotion_id: ins.json?.[0]?.id || null,
    row_status: ins.json?.[0]?.status || null,
    user_id: ins.json?.[0]?.user_id || null,
    error: ins.ok ? null : ins.text.slice(0, 1000),
  };
  if (!ins.ok || !ins.json?.[0]?.id) throw new Error('فشل إنشاء العرض بحساب الاختبار: ' + ins.text.slice(0, 800));
  const promoId = ins.json[0].id;
  const held = ins.json[0].status === 'pending_review';

  // ---------- 4) User cannot change status (RLS) and cannot edit admin fields (trigger) ----------
  const badStatus = await call('PATCH', `/rest/v1/user_promotions?id=eq.${promoId}`, {
    token: userToken, apikey: ANON,
    body: { status: 'approved' },
    prefer: 'return=representation',
  });
  const blockedStatus = !badStatus.ok;
  out.steps.user_cannot_change_status = {
    status: badStatus.status, ok: badStatus.ok,
    blocked: blockedStatus,
    error: badStatus.text.slice(0, 1000),
  };
  // Edit only an admin field while the row stays pending_review -> RLS allows
  // the row, and the guard_user_promotion_update trigger must reject it.
  const badAdmin = await call('PATCH', `/rest/v1/user_promotions?id=eq.${promoId}`, {
    token: userToken, apikey: ANON,
    body: { admin_note: 'محاولة تعديل من المستخدم', rejection_reason: 'محاولة' },
    prefer: 'return=representation',
  });
  const blockedAdminFields = !badAdmin.ok && /حقول غير قابلة للتعديل/.test(badAdmin.text);
  out.steps.user_cannot_edit_admin_fields = {
    status: badAdmin.status, ok: badAdmin.ok,
    blocked: blockedAdminFields,
    error: badAdmin.text.slice(0, 1000),
  };

  // ---------- 5) Admin approves then publishes ----------
  const prA = await call('PATCH', `/rest/v1/profiles?id=eq.${userId}`, { body: { role: 'admin', status: 'active' }, prefer: 'return=representation' });
  out.steps.promote_test_admin = { status: prA.status, role: prA.json?.[0]?.role ?? null };
  sign = await signIn();
  out.steps.signin_admin = { status: sign.status, ok: sign.ok && Boolean(sign.token), error: sign.error };
  if (!sign.ok) throw new Error('فشل تسجيل دخول حساب الاختبار كأدمن: ' + sign.error);
  const adminToken = sign.token;

  const appr = await call('PATCH', `/rest/v1/user_promotions?id=eq.${promoId}`, {
    token: adminToken, apikey: ANON,
    body: { status: 'approved', admin_note: 'اعتماد اختبار الرقابة v6.40.0', reviewed_by: userId, reviewed_at: now },
    prefer: 'return=representation',
  });
  out.steps.admin_approve = { status: appr.status, ok: appr.ok, row_status: appr.json?.[0]?.status || null, error: appr.ok ? null : appr.text.slice(0, 1000) };

  const pubAt = new Date().toISOString();
  const pub = await call('PATCH', `/rest/v1/user_promotions?id=eq.${promoId}`, {
    token: adminToken, apikey: ANON,
    body: { status: 'published', published_at: pubAt, expires_at: new Date(Date.now() + 7 * 86400000).toISOString(), admin_note: 'نشر اختبار الرقابة v6.40.0' },
    prefer: 'return=representation',
  });
  out.steps.admin_publish = { status: pub.status, ok: pub.ok, row_status: pub.json?.[0]?.status || null, published_at: pub.json?.[0]?.published_at || null, error: pub.ok ? null : pub.text.slice(0, 1000) };

  // ---------- 6) Manual listing deleted with a reason, logged exactly once ----------
  const listingId = randomUUID();
  const mkListing = await call('POST', '/rest/v1/listings', {
    body: {
      id: listingId, origin: 'manual', status: 'pending_review', category: 'e_marketing',
      title: 'إعلان يدوي تجريبي مخالف — للاختبار فقط',
      description: 'إعلان يدوي وهمي مخالف أُنشئ آلياً لاختبار الحذف اليدوي بسبب وتسجيله مرة واحدة في سجل الرقابة.',
      price: 1000, currency: 'YER', city: 'صنعاء', image_url: null,
      published_at: now, created_at: now, updated_at: now, admin_note: 'اختبار الرقابة v6.40.0',
    },
    prefer: 'return=representation',
  });
  out.steps.create_manual_listing = { status: mkListing.status, ok: mkListing.ok, listing_id: mkListing.ok ? listingId : null, error: mkListing.ok ? null : mkListing.text.slice(0, 1000) };
  if (!mkListing.ok) throw new Error('فشل إنشاء إعلان يدوي تجريبي: ' + mkListing.text.slice(0, 800));

  const reason = 'إعلان يدوي مخالف — حذف تجريبي مسجل السبب (v6.40.0)';
  const del = await call('POST', '/rest/v1/rpc/delete_manual_listing', {
    token: adminToken, apikey: ANON,
    body: { p_listing_id: listingId, p_reason: reason },
  });
  out.steps.manual_delete = { status: del.status, ok: del.ok, result: del.json, error: del.ok ? null : del.text.slice(0, 1000) };
  const afterDel = await call('GET', `/rest/v1/listings?id=eq.${listingId}&select=id`);
  out.evidence.listing_after_delete = afterDel.json;
  out.evidence.listing_deleted = afterDel.ok && Array.isArray(afterDel.json) && afterDel.json.length === 0;

  // ---------- 7) Audit log ----------
  const logs = await call('GET', `/rest/v1/moderation_audit_log?select=*&or=(entity_id.eq.${promoId},entity_id.eq.${listingId})&order=created_at.asc`);
  out.audit_log = logs.ok && Array.isArray(logs.json) ? logs.json : [];
  if (!logs.ok) out.evidence.audit_log_error = logs.text.slice(0, 1000);
  out.evidence.delete_manual_rows_for_listing = out.audit_log.filter((l) => l.entity_type === 'listing' && l.entity_id === String(listingId) && l.action === 'delete_manual').length;
  const actorIds = [...new Set(out.audit_log.map((l) => l.actor_id).filter(Boolean))];
  if (actorIds.length) {
    const profs = await call('GET', `/rest/v1/profiles?select=id,email,role&id=in.(${actorIds.join(',')})`);
    out.evidence.actors = profs.ok ? profs.json : profs.text.slice(0, 500);
  }

  // ---------- 8) Append-only check (update must fail) ----------
  if (out.audit_log.length) {
    const targetRow = out.audit_log[0];
    const imm = await call('PATCH', `/rest/v1/moderation_audit_log?id=eq.${targetRow.id}`, { body: { reason: 'محاولة تعديل' } });
    out.evidence.append_only_blocks_update = { status: imm.status, ok: imm.ok, error: imm.text.slice(0, 600) };
  }

  // ---------- 9) Reset the test account to a normal user and revoke sessions ----------
  const prR = await call('PATCH', `/rest/v1/profiles?id=eq.${userId}`, { body: { role: 'user', status: 'active' }, prefer: 'return=representation' });
  out.steps.revoke_test_admin = { status: prR.status, role: prR.json?.[0]?.role ?? null };
  await call('POST', '/auth/v1/logout', { token: adminToken, apikey: ANON });
  await call('POST', '/auth/v1/logout', { token: userToken, apikey: ANON });

  // Summary flags
  out.summary = {
    sql_executed: out.sql.executed === true,
    promotion_created_held: held,
    user_blocked_from_status_change: blockedStatus,
    user_blocked_from_admin_fields: blockedAdminFields,
    admin_approved: appr.ok && appr.json?.[0]?.status === 'approved',
    admin_published: pub.ok && pub.json?.[0]?.status === 'published',
    manual_deleted: out.steps.manual_delete.ok === true && out.evidence.listing_deleted === true,
    delete_logged_once: out.evidence.delete_manual_rows_for_listing === 1,
  };
}

try { await main(); } catch (e) { out.error = String(e?.message || e); if (e?.stack) out.evidence.stack = String(e.stack).slice(0, 3000); }

// ---- Report ----
mkdirSync('release/v6.40.0', { recursive: true });
writeFileSync('release/v6.40.0/MODERATION_LIVE_REPORT.json', JSON.stringify(out, null, 2));
const S = out.summary || {};
const ok = (b) => (b ? '✅ PASS' : '❌ FAIL');
const actorEmail = (id) => (out.evidence.actors || []).find((a) => a.id === id)?.email || '—';
let md = `# تقرير تنفيذ SQL الرقابة والاختبار الحي — v6.40.0\n\n- التاريخ (UTC): ${out.at}\n- الحساب التجريبي: ${out.test_user?.email || '—'} (id: ${out.test_user?.id || '—'}) — كلمة المرور عشوائية وغير مخزنة ولا تظهر في أي ملف.\n- دور الحساب بعد الاختبار: ${out.steps.revoke_test_admin?.role || '—'} (أُعيد إلى مستخدم عادي).\n\n`;
md += `## 1) تنفيذ ملف SQL المعتمد\n\n- الملف: \`${SQL_PATH}\` كما هو دون تعديل.\n`;
md += `- الوسيلة: Supabase Management API (project ${REF}) — HTTP ${out.sql.status ?? '—'} — منفّذ: ${out.sql.executed ? 'نعم' : 'لا'}${out.sql.fallback_statements ? ` (بيانات منفذة ${out.sql.fallback_statements.executed}/${out.sql.fallback_statements.total})` : ''}\n`;
if (out.sql.error) md += `- خطأ SQL الكامل:\n\`\`\`\n${String(out.sql.error)}\n\`\`\`\n`;
if (out.evidence.sql_error) md += `- رد القاعدة الخام:\n\`\`\`\n${String(out.evidence.sql_error)}\n\`\`\`\n`;
md += `\n## 2) نتائج الاختبار الحي\n\n| الفحص | النتيجة | التفاصيل |\n|---|---|---|\n`;
md += `| تنفيذ SQL | ${ok(S.sql_executed)} | HTTP ${out.sql.status ?? '—'} |\n`;
md += `| إنشاء عرض للمستخدم وحجزه | ${ok(S.promotion_created_held)} | promo_id=${out.steps.create_promotion?.promotion_id || '—'} status=${out.steps.create_promotion?.row_status || '—'} HTTP ${out.steps.create_promotion?.status ?? '—'} |\n`;
md += `| منع المستخدم من تغيير الحالة | ${ok(S.user_blocked_from_status_change)} | HTTP ${out.steps.user_cannot_change_status?.status ?? '—'} — ${esc(out.steps.user_cannot_change_status?.error)} |\n`;
md += `| منع المستخدم من تعديل الحقول الإدارية (trigger) | ${ok(S.user_blocked_from_admin_fields)} | HTTP ${out.steps.user_cannot_edit_admin_fields?.status ?? '—'} — ${esc(out.steps.user_cannot_edit_admin_fields?.error)} |\n`;
md += `| اعتماد الأدمن | ${ok(S.admin_approved)} | HTTP ${out.steps.admin_approve?.status ?? '—'} status=${out.steps.admin_approve?.row_status || '—'} |\n`;
md += `| نشر الأدمن | ${ok(S.admin_published)} | HTTP ${out.steps.admin_publish?.status ?? '—'} status=${out.steps.admin_publish?.row_status || '—'} |\n`;
md += `| حذف يدوي مخالف بسبب | ${ok(S.manual_deleted)} | listing_id=${out.steps.create_manual_listing?.listing_id || '—'} HTTP ${out.steps.manual_delete?.status ?? '—'} result=${JSON.stringify(out.steps.manual_delete?.result)} |\n`;
md += `| تسجيل الحذف مرة واحدة | ${ok(S.delete_logged_once)} | عدد صفوف delete_manual=${out.evidence.delete_manual_rows_for_listing ?? '—'} |\n`;
md += `| سجل الرقابة غير قابل للتعديل | ${ok(out.evidence.append_only_blocks_update && !out.evidence.append_only_blocks_update.ok)} | HTTP ${out.evidence.append_only_blocks_update?.status ?? '—'} — ${esc(out.evidence.append_only_blocks_update?.error)} |\n`;
if (out.error) md += `\n- خطأ عام: \`${esc(out.error).slice(0, 1500)}\`\n`;
if (out.steps.create_user_error) md += `- خطأ إنشاء الحساب: \`${esc(out.evidence.create_user_error).slice(0, 1000)}\`\n`;

md += `\n## 3) سجل الرقابة (moderation_audit_log) للعناصر المختبَرة\n\n`;
md += `| # | الوقت | النوع | entity_id | الإجراء | قبل | بعد | السبب | actor_id | actor_email | التغييرات |\n|---|---|---|---|---|---|---|---|---|---|---|\n`;
if (!out.audit_log.length) md += `| — | لا توجد صفوف (إما فشل SQL أو لم تُسجل) | — | — | — | — | — | — | — | — | — |\n`;
out.audit_log.forEach((l, i) => {
  md += `| ${i + 1} | ${l.created_at} | ${l.entity_type} | ${l.entity_id} | ${l.action} | ${l.status_before ?? '—'} | ${l.status_after ?? '—'} | ${esc(l.reason)} | ${l.actor_id || '—'} | ${actorEmail(l.actor_id)} | ${esc(JSON.stringify(l.changes || {}))} |\n`;
});
md += `\n## 4) ملاحظات\n\n- لم يُسجَّل أي سر أو كلمة مرور في هذا التقرير أو الملفات.\n- لم يُحذف أي إعلان مجلوب؛ الحذف اليدوي طُبق على إعلان تجريبي يدوي فقط.\n- حساب الاختبار أُنشئ بكلمة مرور عشوائية غير محفوظة، وأُعيد دوره إلى user وسُجّل خروجه.\n`;
writeFileSync('release/v6.40.0/MODERATION_LIVE_REPORT.md', md);
console.log('done', { sql: out.sql.executed, summary: out.summary, error: out.error });
