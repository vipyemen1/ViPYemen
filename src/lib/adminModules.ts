/**
 * Group A / B / C handlers for the web admin shim.
 *
 * Group A: real tables (see supabase/migrations/20261215110000_v6303_group_a_tables.sql).
 * Group B: Telegram goes to the `telegram-admin` edge function; the bot token
 *          never reaches the browser and is never logged.
 * Group B2/C: no secret configured here, so they return a clear
 *          "NOT_CONFIGURED: ..." error. They never report success.
 */
type Any = any;

export const NOT_HANDLED = { notHandled: true } as const;

/** Group A functions implemented below (used by scripts/check-admin-api-coverage.mjs). */
export const GROUP_A_HANDLED: Record<string, string[]> = {
  twoFactor: ['status', 'begin', 'enable', 'disable'],
  sources: ['list', 'getAnonymityStatus', 'create', 'update', 'remove', 'setAutomation', 'findSubmissions', 'attachToSubmission'],
  contracts: ['getVoiceUrl'],
  promotions: ['board', 'replyToCustomer', 'runVerificationSweep'],
  controlPanel: ['listArchive', 'listLiveNotices', 'listReturningClients', 'searchIndex', 'publishLiveNotice', 'runArchiveNow', 'buildIndexNow'],
  employers: ['listRatings', 'getRatingStats', 'setRating', 'recalcNow'],
  matching: ['listMatches', 'listSuggestions', 'getMatchStats', 'updateSuggestion', 'runMatchNow'],
  storage: ['stats', 'generateUploadUrl'],
  finance: ['listEntries', 'addEntry', 'deleteEntry'],
  payments: ['listPayments', 'reviewPayment', 'settlePayment', 'deletePayment'],
  secureDocs: ['listDocs', 'upsertDoc', 'getDocValue', 'getFileUrl', 'uploadFile', 'deleteDoc'],
  releases: ['listAll', 'createRelease', 'updateRelease', 'deleteRelease'],
  usageMetrics: ['summary', 'collectNow', 'purgeArchivedFiles'],
  sinkSource: ['mirrorStatus'],
  ingest: ['status', 'syncNow'],
  submissions: ['logPublication'],
  users: ['listEditorsQuery'],
};

/** External services that this web app cannot call without a server secret. */
export const EXTERNAL_STUBS: Record<string, string> = {
  'whatsapp.connectWhatsApp': 'WHATSAPP_TOKEN',
  'whatsapp.getWhatsAppStatus': 'WHATSAPP_TOKEN',
  'openwa.saveConfig': 'OPENWA_API_KEY',
  'openwa.testConnection': 'OPENWA_API_KEY',
  'facebook.connectFacebook': 'FACEBOOK_TOKEN',
  'facebook.testPosting': 'FACEBOOK_TOKEN',
  'facebookStore.getFacebookStatus': 'FACEBOOK_TOKEN',
  'facebookStore.refreshNow': 'FACEBOOK_TOKEN',
  'youtube.getSetup': 'YOUTUBE_API_KEY',
  'youtube.uploadVideo': 'YOUTUBE_API_KEY',
  'channelKeys.saveYouTube': 'YOUTUBE_API_KEY',
  'sinkSource.mirrorStatus': 'INGEST_EDGE_FUNCTION',
  'campaigns.startCampaign': 'RESEND_API_KEY',
  'campaigns.sendTestEmail': 'RESEND_API_KEY',
  'matching.notifyPair': 'WHATSAPP_TOKEN',
  'matching.notifyMatchedParties': 'WHATSAPP_TOKEN',
  'submissions.resendEmailVerification': 'SUPABASE_SERVICE_ROLE_KEY',
  'users.addEditorAction': 'SUPABASE_SERVICE_ROLE_KEY',
  'users.removeEditorAction': 'SUPABASE_SERVICE_ROLE_KEY',
  'users.changeEditorRoleAction': 'SUPABASE_SERVICE_ROLE_KEY',
  'users.resetEditorPasswordAction': 'SUPABASE_SERVICE_ROLE_KEY',
  'storage.cleanupOrphansNow': 'SUPABASE_SERVICE_ROLE_KEY',
};

export function stubError(mod: string, fn: string): never {
  const key = `${mod}.${fn}`;
  const env = EXTERNAL_STUBS[key] ?? 'server secret';
  if (env === 'RESEND_API_KEY') {
    throw new Error('NOT_CONFIGURED: no email provider. Connect Resend/SendGrid in Supabase Auth > SMTP and set RESEND_API_KEY. See docs/integrations-setup.md');
  }
  throw new Error(`NOT_CONFIGURED: ${env} not set. See docs/integrations-setup.md`);
}

/** Telegram calls: the edge function holds the token. */
export async function telegram(c: Any, action: string, args: Any = {}): Promise<Any> {
  const { data, error } = await c.functions.invoke('telegram-admin', { body: { action, ...args } });
  if (error) throw new Error(`TELEGRAM_EDGE_ERROR: ${error.message || 'invoke failed'} (deploy supabase/functions/telegram-admin)`);
  if (data && data.ok === false) throw new Error(String(data.error || 'TELEGRAM_ERROR'));
  return data;
}

const env = (k: string) => (import.meta as Any).env?.[k];

/* ------------------------------ TOTP ------------------------------ */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function fromBase32(s: string): Uint8Array {
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of s.replace(/=+$/, '').toUpperCase()) { const i = B32.indexOf(ch); if (i < 0) continue; value = (value << 5) | i; bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
export async function totpCode(secret: string, offset = 0): Promise<string> {
  const counter = Math.floor(Date.now() / 30000) + offset;
  const buf = new ArrayBuffer(8); const view = new DataView(buf);
  view.setUint32(0, Math.floor(counter / 2 ** 32)); view.setUint32(4, counter >>> 0);
  const keyBytes = fromBase32(secret) as unknown as BufferSource;
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
  const o = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}
async function verifyTotp(secret: string, code: string): Promise<boolean> {
  for (const off of [-1, 0, 1]) if ((await totpCode(secret, off)) === String(code).trim()) return true;
  return false;
}

/* ------------------------------ Group A queries ------------------------------ */
export async function groupAQuery(c: Any, mod: string, fn: string, args: Any): Promise<Any> {
  const limit = Number(args?.limit) || 500;

  if (mod === 'twoFactor' && fn === 'status') {
    const { data: u } = await c.auth.getUser();
    if (!u?.user?.id) return { enabled: false, configured: false };
    const { data, error } = await c.from('admin_2fa').select('enabled,confirmed_at,last_verified_at').eq('user_id', u.user.id).maybeSingle();
    if (error) throw new Error(error.message);
    return { enabled: Boolean(data?.enabled), configured: Boolean(data?.secret), confirmedAt: data?.confirmed_at ?? null };
  }
  if (mod === 'sources' && fn === 'list') {
    const { data, error } = await c.from('ingest_sources').select('*').order('created_at', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message); return data || [];
  }
  if (mod === 'sources' && fn === 'getAnonymityStatus') {
    const { data, error } = await c.from('app_config').select('value').eq('key', 'anonymity').maybeSingle();
    if (error) throw new Error(error.message);
    return { configured: Boolean(data?.value), ...(data?.value || {}) };
  }
  if (mod === 'contracts' && fn === 'getVoiceUrl') {
    const { data, error } = await c.from('contracts').select('voice_url').eq('id', args?.id).maybeSingle();
    if (error) throw new Error(error.message); return { url: data?.voice_url ?? null };
  }
  if (mod === 'promotions' && fn === 'board') {
    const [{ data: pubs, error: e1 }, { data: verifs, error: e2 }, { data: offers }, { data: ads }] = await Promise.all([
      c.from('promotion_publishers').select('*').order('created_at', { ascending: false }).limit(limit),
      c.from('promotion_verifications').select('*').order('created_at', { ascending: false }).limit(limit),
      c.from('offers').select('id,title,status,is_featured,created_at').limit(limit),
      c.from('ads').select('id,title,status,created_at').limit(limit),
    ]);
    if (e1) throw new Error(e1.message); if (e2) throw new Error(e2.message);
    return { publishers: pubs || [], verifications: verifs || [], offers: offers || [], ads: ads || [] };
  }
  if (mod === 'controlPanel') {
    if (fn === 'listArchive') {
      const { data, error } = await c.from('listings').select('*').eq('status', 'archived').order('updated_at', { ascending: false }).limit(limit);
      if (error) throw new Error(error.message); return data || [];
    }
    if (fn === 'listLiveNotices') {
      const { data, error } = await c.from('app_config').select('value').eq('key', 'live_notices').maybeSingle();
      if (error) throw new Error(error.message); return Array.isArray(data?.value) ? data.value : [];
    }
    if (fn === 'listReturningClients') {
      const { data, error } = await c.from('followups').select('*').in('status', ['converted', 'interested']).order('updated_at', { ascending: false }).limit(limit);
      if (error) throw new Error(error.message); return data || [];
    }
    if (fn === 'searchIndex') {
      const q = String(args?.query || '').trim();
      if (!q) return { results: [] };
      const { data, error } = await c.from('listings').select('id,title,category,status,city,created_at').or(`title.ilike.%${q}%,city.ilike.%${q}%`).limit(50);
      if (error) throw new Error(error.message); return { results: data || [] };
    }
  }
  if (mod === 'employers') {
    if (fn === 'listRatings' || fn === 'getRatingStats') {
      const { data, error } = await c.from('employer_ratings').select('*').order('created_at', { ascending: false }).limit(limit);
      if (error) throw new Error(error.message);
      if (fn === 'listRatings') return data || [];
      const by: Any = {}; for (const r of data || []) { const k = r.employer_key; by[k] = by[k] || { count: 0, sum: 0 }; by[k].count++; by[k].sum += Number(r.rating) || 0; }
      for (const k of Object.keys(by)) { by[k].avg = by[k].count ? by[k].sum / by[k].count : 0; delete by[k].sum; }
      return { total: (data || []).length, employers: by };
    }
  }
  if (mod === 'matching') {
    if (fn === 'listMatches' || fn === 'listSuggestions' || fn === 'getMatchStats') {
      let q = c.from('match_suggestions').select('*').order('created_at', { ascending: false }).limit(limit);
      if (fn === 'listSuggestions' && args?.status) q = q.eq('status', args.status);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      if (fn !== 'getMatchStats') return data || [];
      const by: Any = { total: (data || []).length };
      for (const r of data || []) by[r.status] = (by[r.status] || 0) + 1;
      return by;
    }
  }
  if (mod === 'storage' && fn === 'stats') {
    const counts = await Promise.all([
      c.from('listings').select('id', { count: 'exact', head: true }),
      c.from('ads').select('id', { count: 'exact', head: true }).not('image_url', 'is', null),
      c.from('offers').select('id', { count: 'exact', head: true }).not('image_url', 'is', null),
    ]);
    return { listings: counts[0].count || 0, adImages: counts[1].count || 0, offerImages: counts[2].count || 0 };
  }
  if (mod === 'finance' && fn === 'listEntries') {
    const { data, error } = await c.from('finance').select('*').order('created_at', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message); return data || [];
  }
  if (mod === 'payments' && fn === 'listPayments') {
    const { data, error } = await c.from('payments').select('*').order('created_at', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message); return data || [];
  }
  if (mod === 'secureDocs' && fn === 'listDocs') {
    const { data, error } = await c.from('secure_docs').select('id,key,label,file_path,created_at,updated_at').order('updated_at', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message); return data || [];
  }
  if (mod === 'releases' && fn === 'listAll') {
    const { data, error } = await c.from('releases').select('*').order('created_at', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message); return data || [];
  }
  if (mod === 'usageMetrics' && fn === 'summary') {
    const [live, archived, ads, logs] = await Promise.all([
      c.from('listings').select('id', { count: 'exact', head: true }).neq('status', 'archived'),
      c.from('listings').select('id', { count: 'exact', head: true }).eq('status', 'archived'),
      c.from('ads').select('id', { count: 'exact', head: true }),
      c.from('admin_audit_logs').select('id', { count: 'exact', head: true }),
    ]);
    return { listings: live.count || 0, archived: archived.count || 0, ads: ads.count || 0, auditLogs: logs.count || 0 };
  }
  if (mod === 'sinkSource' && fn === 'mirrorStatus') {
    const { data, error } = await c.from('mirror_cursor').select('*').limit(10);
    if (error) throw new Error(error.message); return { cursors: data || [] };
  }
  if (mod === 'ingest' && fn === 'status') {
    const [{ data: src }, { data: logs }] = await Promise.all([
      c.from('ingest_sources').select('*').order('created_at', { ascending: false }).limit(200),
      c.from('ingest_logs').select('*').order('created_at', { ascending: false }).limit(50),
    ]);
    return { sources: src || [], logs: logs || [] };
  }
  if (mod === 'users' && fn === 'listEditorsQuery') {
    const { data, error } = await c.from('profiles').select('id,email,name,role,status,created_at').eq('role', 'admin').order('created_at', { ascending: true }).limit(200);
    if (error) throw new Error(error.message); return data || [];
  }
  return NOT_HANDLED;
}

/* ------------------------------ Group A mutations ------------------------------ */
export async function groupAMutation(c: Any, mod: string, fn: string, args: Any): Promise<Any> {
  const now = new Date().toISOString();
  if (mod === 'submissions' && fn === 'logPublication') {
    const { data, error } = await c.from('publishing_logs').insert({
      entity_type: ['ad', 'offer', 'notification'].includes(args?.entityType) ? args.entityType : 'manual',
      entity_id: args?.entityId || null, action: args?.action || 'publish', channel: args?.channel || 'app',
      status: args?.status || 'success', details: args?.details || {},
    }).select().maybeSingle();
    if (error) throw new Error(error.message); return data;
  }
  if (mod === 'sources') {
    if (fn === 'create') {
      const { data, error } = await c.from('ingest_sources').insert({ name: args?.name || '', url: args?.url, category: args?.category || 'jobs', type: args?.type || 'rss', is_active: args?.isActive !== false }).select().maybeSingle();
      if (error) throw new Error(error.message); return data;
    }
    if (fn === 'update') {
      const patch: Any = {}; for (const k of ['name', 'url', 'category', 'type', 'is_active', 'isActive']) if (args?.[k] !== undefined) patch[k === 'isActive' ? 'is_active' : k] = args[k];
      const { data, error } = await c.from('ingest_sources').update(patch).eq('id', args?.id).select().maybeSingle();
      if (error) throw new Error(error.message); return data || { ok: true };
    }
    if (fn === 'remove') { const { error } = await c.from('ingest_sources').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true }; }
    if (fn === 'setAutomation') {
      const { error } = await c.from('ingest_sources').update({ is_active: Boolean(args?.enabled) }).eq('id', args?.id);
      if (error) throw new Error(error.message); return { ok: true };
    }
    if (fn === 'findSubmissions') {
      const q = String(args?.query || '').trim(); if (!q) return [];
      const { data, error } = await c.from('listings').select('id,title,category,status,phone').or(`title.ilike.%${q}%,phone.ilike.%${q}%`).limit(50);
      if (error) throw new Error(error.message); return data || [];
    }
    if (fn === 'attachToSubmission') {
      const { error } = await c.from('listings').update({ source_url: args?.url || null, updated_at: now }).eq('id', args?.listingId);
      if (error) throw new Error(error.message); return { ok: true };
    }
  }
  if (mod === 'promotions') {
    if (fn === 'replyToCustomer') {
      const { data, error } = await c.from('promotion_replies').insert({ promotion_id: args?.promotionId || null, publisher_id: args?.publisherId || null, channel: args?.channel || 'whatsapp', message: args?.message || '' }).select().maybeSingle();
      if (error) throw new Error(error.message); return data;
    }
    if (fn === 'runVerificationSweep') {
      const cutoff = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
      const { data, error } = await c.from('promotion_verifications').update({ result: 'no_answer' }).eq('result', 'pending').lt('created_at', cutoff).select('id');
      if (error) throw new Error(error.message); return { updated: (data || []).length };
    }
  }
  if (mod === 'controlPanel') {
    if (fn === 'publishLiveNotice') {
      const { data: row } = await c.from('app_config').select('value').eq('key', 'live_notices').maybeSingle();
      const list = Array.isArray(row?.value) ? row.value : [];
      list.unshift({ message: args?.message || '', level: args?.level || 'info', at: now });
      const { error } = await c.from('app_config').upsert({ key: 'live_notices', value: list.slice(0, 20), updated_at: now });
      if (error) throw new Error(error.message); return { ok: true, notices: list.slice(0, 20) };
    }
    if (fn === 'runArchiveNow') {
      const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      const { data, error } = await c.from('listings').update({ status: 'archived', updated_at: now }).in('status', ['sold', 'expired', 'closed']).lt('updated_at', cutoff).select('id');
      if (error) throw new Error(error.message); return { archived: (data || []).length };
    }
    if (fn === 'buildIndexNow') {
      const { data } = await c.from('listings').select('id', { count: 'exact', head: true }).eq('status', 'published');
      const value = { built_at: now, public_listings: (data as Any)?.length ?? 0 };
      const { error } = await c.from('app_config').upsert({ key: 'search_index', value, updated_at: now });
      if (error) throw new Error(error.message); return { ok: true, ...value };
    }
  }
  if (mod === 'employers') {
    if (fn === 'setRating') {
      const { data, error } = await c.from('employer_ratings').insert({ employer_key: args?.employerKey || args?.key || '', employer_name: args?.name || null, rating: Number(args?.rating) || 0, note: args?.note || null }).select().maybeSingle();
      if (error) throw new Error(error.message); return data;
    }
    if (fn === 'recalcNow') {
      const { data, error } = await c.from('employer_ratings').select('employer_key,rating').limit(5000);
      if (error) throw new Error(error.message);
      const by: Any = {}; for (const r of data || []) { by[r.employer_key] = by[r.employer_key] || { count: 0, sum: 0 }; by[r.employer_key].count++; by[r.employer_key].sum += Number(r.rating) || 0; }
      const out: Any = {}; for (const k of Object.keys(by)) out[k] = { count: by[k].count, avg: by[k].sum / by[k].count };
      const { error: e2 } = await c.from('app_config').upsert({ key: 'employer_ratings', value: out, updated_at: now });
      if (e2) throw new Error(e2.message); return { ok: true, employers: out };
    }
  }
  if (mod === 'matching') {
    if (fn === 'updateSuggestion') {
      const { data, error } = await c.from('match_suggestions').update({ status: args?.status || 'suggested', updated_at: now }).eq('id', args?.id).select().maybeSingle();
      if (error) throw new Error(error.message); return data || { ok: true };
    }
    if (fn === 'runMatchNow') {
      const { data: listings, error } = await c.from('listings').select('id,title,category,city').eq('status', 'published').limit(200);
      if (error) throw new Error(error.message);
      const rows: Any[] = [];
      for (const l of listings || []) for (const m of listings || []) {
        if (l.id === m.id || l.category !== m.category) continue;
        if (l.city && m.city && l.city !== m.city) continue;
        rows.push({ listing_id: l.id, candidate_id: m.id, kind: l.category === 'jobs' ? 'job' : l.category === 'real_estate' ? 'property' : 'product', score: l.city && m.city ? 0.9 : 0.6, status: 'suggested' });
        if (rows.length >= 200) break;
      }
      if (rows.length) { const { error: e2 } = await c.from('match_suggestions').insert(rows); if (e2) throw new Error(e2.message); }
      return { created: rows.length };
    }
  }
  if (mod === 'storage' && fn === 'generateUploadUrl') {
    const path = args?.path || `uploads/${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const { data, error } = await c.storage.from(args?.bucket || 'listing-images').createSignedUploadUrl(path);
    if (error) throw new Error(error.message); return { path, ...data };
  }
  if (mod === 'finance') {
    if (fn === 'addEntry') {
      const { data, error } = await c.from('finance').insert({ kind: args?.kind || 'income', title: args?.title || '', amount: Number(args?.amount) || 0, currency: args?.currency || 'YER', note: args?.note || null }).select().maybeSingle();
      if (error) throw new Error(error.message); return data;
    }
    if (fn === 'deleteEntry') { const { error } = await c.from('finance').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true }; }
  }
  if (mod === 'payments') {
    if (fn === 'reviewPayment') {
      const { data, error } = await c.from('payments').update({ status: args?.status || 'reviewing', note: args?.note ?? undefined, updated_at: now }).eq('id', args?.id).select().maybeSingle();
      if (error) throw new Error(error.message); return data || { ok: true };
    }
    if (fn === 'settlePayment') {
      const { data, error } = await c.from('payments').update({ status: 'settled', settled_at: now, updated_at: now }).eq('id', args?.id).select().maybeSingle();
      if (error) throw new Error(error.message); return data || { ok: true };
    }
    if (fn === 'deletePayment') { const { error } = await c.from('payments').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true }; }
  }
  if (mod === 'secureDocs') {
    if (fn === 'upsertDoc') {
      const { data, error } = await c.from('secure_docs').upsert({ key: args?.key || '', label: args?.label || null, value_cipher: args?.value ?? null, updated_at: now }, { onConflict: 'key' }).select('id,key,label').maybeSingle();
      if (error) throw new Error(error.message); return data;
    }
    if (fn === 'getDocValue') {
      const { data, error } = await c.from('secure_docs').select('value_cipher').eq('key', args?.key).maybeSingle();
      if (error) throw new Error(error.message); return { value: data?.value_cipher ?? null };
    }
    if (fn === 'getFileUrl' || fn === 'uploadFile') {
      const path = args?.path || `${args?.key || 'doc'}-${Date.now()}`;
      if (fn === 'uploadFile') { const { data, error } = await c.storage.from('secure-docs').createSignedUploadUrl(path); if (error) throw new Error(error.message); return { path, ...data }; }
      const { data, error } = await c.storage.from('secure-docs').createSignedUrl(path, 600);
      if (error) throw new Error(error.message); return { url: data?.signedUrl };
    }
    if (fn === 'deleteDoc') { const { error } = await c.from('secure_docs').delete().eq('key', args?.key); if (error) throw new Error(error.message); return { ok: true }; }
  }
  if (mod === 'releases') {
    if (fn === 'createRelease') {
      const { data, error } = await c.from('releases').insert({ version: args?.version || '', title: args?.title || '', notes: args?.notes || '', url: args?.url || null, published_at: args?.publishedAt || now }).select().maybeSingle();
      if (error) throw new Error(error.message); return data;
    }
    if (fn === 'updateRelease') {
      const patch: Any = {}; for (const k of ['version', 'title', 'notes', 'url', 'published_at']) if (args?.[k] !== undefined) patch[k] = args[k];
      const { data, error } = await c.from('releases').update(patch).eq('id', args?.id).select().maybeSingle();
      if (error) throw new Error(error.message); return data || { ok: true };
    }
    if (fn === 'deleteRelease') { const { error } = await c.from('releases').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true }; }
  }
  if (mod === 'usageMetrics') {
    if (fn === 'collectNow') {
      const [live, archived, ads] = await Promise.all([
        c.from('listings').select('id', { count: 'exact', head: true }).neq('status', 'archived'),
        c.from('listings').select('id', { count: 'exact', head: true }).eq('status', 'archived'),
        c.from('ads').select('id', { count: 'exact', head: true }),
      ]);
      const { data, error } = await c.from('usage_metrics').insert({ listings: live.count || 0, archived_listings: archived.count || 0, storage_files: ads.count || 0 }).select().maybeSingle();
      if (error) throw new Error(error.message); return data;
    }
    if (fn === 'purgeArchivedFiles') {
      const cutoff = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString();
      const { data, error } = await c.from('admin_audit_logs').delete().lt('created_at', cutoff).select('id');
      if (error) throw new Error(error.message); return { purged: (data || []).length };
    }
  }
  if (mod === 'ingest' && fn === 'syncNow') {
    const { data, error } = await c.functions.invoke('auto-ingest', { body: { action: 'sync' } });
    if (error) throw new Error(`INGEST_EDGE_ERROR: ${error.message}`);
    return data ?? { ok: true };
  }
  if (mod === 'twoFactor') {
    const { data: u } = await c.auth.getUser();
    if (!u?.user?.id) throw new Error('الجلسة غير صالحة');
    if (fn === 'begin') {
      const secret = base32(crypto.getRandomValues(new Uint8Array(20)));
      const { error } = await c.from('admin_2fa').upsert({ user_id: u.user.id, secret, enabled: false, updated_at: now }, { onConflict: 'user_id' });
      if (error) throw new Error(error.message);
      const label = encodeURIComponent(`ViP Yemen Admin:${u.user.email || ''}`);
      return { secret, otpauth: `otpauth://totp/${label}?secret=${secret}&issuer=ViP%20Yemen&period=30&digits=6` };
    }
    if (fn === 'enable') {
      const { data, error } = await c.from('admin_2fa').select('secret').eq('user_id', u.user.id).maybeSingle();
      if (error) throw new Error(error.message);
      if (!data?.secret) throw new Error('ابدأ إعداد التحقق بخطوتين أولاً');
      if (!(await verifyTotp(data.secret, String(args?.code || '')))) throw new Error('رمز التحقق غير صحيح');
      const { error: e2 } = await c.from('admin_2fa').update({ enabled: true, confirmed_at: now, last_verified_at: now, failed_attempts: 0 }).eq('user_id', u.user.id);
      if (e2) throw new Error(e2.message); return { ok: true, enabled: true };
    }
    if (fn === 'disable') {
      const { error } = await c.from('admin_2fa').update({ enabled: false, updated_at: now }).eq('user_id', u.user.id);
      if (error) throw new Error(error.message); return { ok: true, enabled: false };
    }
  }
  return NOT_HANDLED;
}
