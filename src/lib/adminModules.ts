/**
 * Group A / B / C handlers for the web admin shim.
 *
 * Group A: real tables (see supabase/migrations/20261215110000_v6303_group_a_tables.sql).
 * Group B: Telegram goes to the `telegram-admin` edge function; the bot token
 *          never reaches the browser and is never logged.
 * Group B2/C: no secret configured here, so they return a clear
 *          "NOT_CONFIGURED: ..." error. They never report success.
 */
import { listingQualityMissing } from './listingQuality';

type Any = any;

export const NOT_HANDLED = { notHandled: true } as const;

/** Group A functions implemented below (used by scripts/check-admin-api-coverage.mjs). */
export const GROUP_A_HANDLED: Record<string, string[]> = {
  sources: ['list', 'getAnonymityStatus', 'updateAnonymity', 'create', 'update', 'remove', 'setAutomation', 'findSubmissions', 'attachToSubmission'],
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
  ingest: ['status', 'syncNow', 'listPending', 'reviewPending', 'addBlocklist', 'removeBlocklist'],
  submissions: ['logPublication'],
  users: ['listEditorsQuery'],
  system: ['health', 'listRuns', 'listJobs', 'runJobs', 'runCleanup'],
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
  const fn = action.includes('.') || action.includes(':') ? action.split(/[.:]/).pop() || action : action;
  const { data, error } = await c.functions.invoke('telegram-admin', { body: { action: fn, ...args } });
  if (error) throw new Error(`TELEGRAM_EDGE_ERROR: ${error.message || 'invoke failed'} (deploy supabase/functions/telegram-admin)`);
  if (data && data.ok === false) throw new Error(String(data.error || 'TELEGRAM_ERROR'));
  return data;
}

const env = (k: string) => (import.meta as Any).env?.[k];

/* ------------------------------ Group A queries ------------------------------ */
export async function groupAQuery(c: Any, mod: string, fn: string, args: Any): Promise<Any> {
  const limit = Number(args?.limit) || 500;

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
      const rows: Any[] = data || [];
      const by: Any = {}; for (const r of rows) { const k = r.employer_key; by[k] = by[k] || { count: 0, sum: 0 }; by[k].count++; by[k].sum += Number(r.rating) || 0; }
      for (const k of Object.keys(by)) { by[k].avg = by[k].count ? by[k].sum / by[k].count : 0; delete by[k].sum; }
      const buckets: Any = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      let sum = 0;
      for (const r of rows) { const v = Math.max(1, Math.min(5, Number(r.rating) || 1)); buckets[v] = (buckets[v] || 0) + 1; sum += v; }
      return { total: Object.keys(by).length, ratingsCount: rows.length, average: rows.length ? sum / rows.length : 0, filled: 0, manual: 0, buckets, employers: by };
    }
  }
  if (mod === 'matching') {
    if (fn === 'getMatchStats') {
      const { data, error } = await c.from('match_suggestions').select('score,status').limit(5000);
      if (error) throw new Error(error.message);
      const rows: Any[] = data || [];
      const counts: Any = { all: rows.length, new: 0, suggested: 0, notified: 0, contacted: 0, matched: 0, accepted: 0, rejected: 0, closed: 0 };
      let sum = 0; let top = 0;
      for (const r of rows) {
        const st = String(r.status || 'suggested');
        counts[st] = (counts[st] || 0) + 1;
        if (st === 'suggested' || st === 'new') counts.new += 1;
        if (st === 'accepted' || st === 'matched') counts.matched += 1;
        const sc = Number(r.score) || 0;
        sum += sc; if (sc > top) top = sc;
      }
      const avgNum = rows.length ? sum / rows.length : 0;
      const average = avgNum <= 1 ? Math.round(avgNum * 100) : Math.round(avgNum);
      return { total: rows.length, top: top <= 1 ? Math.round(top * 100) : Math.round(top), average, counts };
    }
    if (fn === 'listMatches') {
      const { data, error } = await c.from('match_suggestions').select('*').order('score', { ascending: false }).limit(limit);
      if (error) throw new Error(error.message);
      const rows: Any[] = data || [];
      const ids = [...new Set(rows.flatMap((r) => [r.listing_id, r.candidate_id]).filter(Boolean))];
      const { data: listings } = ids.length ? await c.from('listings').select('id,title,city,contact_name,contact_phone,category').in('id', ids) : { data: [] };
      const byId = new Map((listings || []).map((l: Any) => [l.id, l]));
      const minScore = Number(args?.minScore) || 0;
      const matches = rows
        .map((r) => {
          const score = Number(r.score) <= 1 ? Math.round(Number(r.score) * 100) : Math.round(Number(r.score) || 0);
          const req: Any = byId.get(r.listing_id) || {};
          const off: Any = byId.get(r.candidate_id) || {};
          return {
            key: r.id, id: r.id, score, category: req.category || 'jobs',
            request: { id: req.id, title: req.title || '—', name: req.contact_name || '', phone: req.contact_phone || '', address: req.city || '' },
            offer: { id: off.id, title: off.title || '—', name: off.contact_name || '', phone: off.contact_phone || '', address: off.city || '' },
          };
        })
        .filter((m) => m.score >= minScore);
      return { matches, total: matches.length };
    }
    if (fn === 'listSuggestions') {
      let q = c.from('match_suggestions').select('*').order('created_at', { ascending: false }).limit(limit);
      if (args?.status) q = q.eq('status', args.status);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      const rows: Any[] = data || [];
      const ids = [...new Set(rows.flatMap((r) => [r.listing_id, r.candidate_id]).filter(Boolean))];
      const { data: listings } = ids.length ? await c.from('listings').select('id,title,contact_name,contact_phone,category,status').in('id', ids) : { data: [] };
      const byId = new Map((listings || []).map((l: Any) => [l.id, l]));
      return rows.map((r) => {
        const req: Any = byId.get(r.listing_id) || {};
        const off: Any = byId.get(r.candidate_id) || {};
        const score = Number(r.score) <= 1 ? Math.round(Number(r.score) * 100) : Math.round(Number(r.score) || 0);
        return {
          _id: r.id, id: r.id, score, status: r.status, kind: r.kind, category: req.category || 'jobs',
          requestTitle: req.title || '—', requestPhone: req.contact_phone || '',
          offerTitle: off.title || '—', offerPhone: off.contact_phone || '',
          title: `${req.title || '—'} ↔ ${off.title || '—'}`,
        };
      });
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
    const { data, error } = await c.from('usage_metrics').select('*').order('captured_at', { ascending: false }).limit(14);
    if (error) throw new Error(error.message);
    const rows = Array.isArray(data) ? data : [];
    const mapped = rows.map((row: Any) => ({
      collectedAt: row.captured_at,
      totalDocs: Number(row.listings) || 0,
      attachmentRefs: Number(row.storage_files) || 0,
      archivedListings: Number(row.archived_listings) || 0,
      reclaimableRefs: Number(row?.details?.reclaimableRefs) || 0,
      counts: row?.details && typeof row.details === 'object' && row.details.counts && typeof row.details.counts === 'object'
        ? row.details.counts
        : { listings: Number(row.listings) || 0, archived_listings: Number(row.archived_listings) || 0, storage_files: Number(row.storage_files) || 0 },
    }));
    const latest = mapped[0] || null;
    const history = mapped.slice().reverse();
    const weekAgo = history.length > 7 ? history[history.length - 8] : null;
    const growth = weekAgo && weekAgo.totalDocs > 0 ? Math.round(((latest.totalDocs - weekAgo.totalDocs) / weekAgo.totalDocs) * 100) : null;
    return {
      latest,
      history,
      weeklyGrowthPct: growth,
      quotas: { source: 'https://supabase.com/docs/guides/platform/billing-on-free-tier' },
    };
  }
  if (mod === 'sinkSource' && fn === 'mirrorStatus') {
    // mirror_cursor is locked down (RLS deny + revoked grants). Report honestly instead of crashing.
    try {
      const { data, error } = await c.from('mirror_cursor').select('*').limit(10);
      if (error) throw error;
      const rows = Array.isArray(data) ? data : [];
      return {
        sources: rows.map((r: Any) => String(r.source)).filter(Boolean),
        status: {
          configured: rows.length > 0,
          ok: rows.length > 0,
          lastRunAt: null,
          mirrored: undefined,
          urlSource: undefined,
          perSource: {},
          error: null,
          reason: rows.length ? undefined : 'لا توجد مؤشرات مزامنة بعد',
        },
        governor: null,
      };
    } catch (err: Any) {
      return {
        sources: [],
        status: { configured: false, ok: false, reason: String(err?.message || 'mirror_cursor غير متاح للوحة الويب') },
        governor: null,
      };
    }
  }
  if (mod === 'ingest' && fn === 'status') {
    const [{ data: src }, { data: logs }, { data: blocked }] = await Promise.all([
      c.from('ingest_sources').select('*').order('created_at', { ascending: false }).limit(200),
      c.from('ingest_logs').select('*').order('run_at', { ascending: false }).limit(50),
      c.from('ingest_blocklist').select('keyword,reason').order('keyword', { ascending: true }).limit(200),
    ]);
    return { sources: src || [], logs: logs || [], blocklist: blocked || [] };
  }
  if (mod === 'users' && fn === 'listEditorsQuery') {
    const { data, error } = await c.from('profiles').select('id,email,name,role,status,created_at').eq('role', 'admin').order('created_at', { ascending: true }).limit(200);
    if (error) throw new Error(error.message); return data || [];
  }
  if (mod === 'system') {
    if (fn === 'health') {
      // system_health shape: ok, generated_at, components, queue, runs, errors,
      // audit, failed_jobs, stale_pending, telegram, sources, realtime, db.
      const { data, error } = await c.rpc('system_health');
      if (error) throw new Error(error.message || 'تعذّر تحميل حالة النظام — طبّق ترحيل v6.31.0');
      return data || { ok: false, error: 'empty_health' };
    }
    if (fn === 'listRuns') {
      const { data, error } = await c.from('automation_runs').select('*').order('started_at', { ascending: false }).limit(Number(args?.limit) || 40);
      if (error) throw new Error(error.message); return data || [];
    }
    if (fn === 'listJobs') {
      const { data, error } = await c.from('system_jobs').select('*').order('created_at', { ascending: false }).limit(Number(args?.limit) || 40);
      if (error) throw new Error(error.message); return data || [];
    }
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
      const { data, error } = await c.from('ingest_sources').insert({ name: args?.name || '', url: args?.url, category: args?.category || 'jobs', type: args?.type || 'rss', is_active: args?.isActive !== false, inactive_reason: args?.inactiveReason || null, mixed: Boolean(args?.mixed) }).select().maybeSingle();
      if (error) throw new Error(error.message); return data;
    }
    if (fn === 'update') {
      const patch: Any = {}; for (const k of ['name', 'url', 'category', 'type', 'is_active', 'isActive', 'inactive_reason', 'inactiveReason', 'mixed']) if (args?.[k] !== undefined) patch[k === 'isActive' ? 'is_active' : k === 'inactiveReason' ? 'inactive_reason' : k] = args[k];
      const { data, error } = await c.from('ingest_sources').update(patch).eq('id', args?.id).select().maybeSingle();
      if (error) throw new Error(error.message); return data || { ok: true };
    }
    if (fn === 'remove') { const { error } = await c.from('ingest_sources').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true }; }
    if (fn === 'setAutomation') {
      const { error } = await c.from('ingest_sources').update({ is_active: Boolean(args?.enabled) }).eq('id', args?.id);
      if (error) throw new Error(error.message); return { ok: true };
    }
    if (fn === 'updateAnonymity') {
      const patch: Any = {};
      for (const k of ['enabled', 'hide_source_name', 'hide_source_url', 'display_label']) if (args?.[k] !== undefined) patch[k] = args[k];
      const { data: cur } = await c.from('app_config').select('value').eq('key', 'anonymity').maybeSingle();
      const value = { ...(cur?.value && typeof cur.value === 'object' ? cur.value : {}), ...patch, updated_at: now };
      const { error } = await c.from('app_config').upsert({ key: 'anonymity', value, updated_at: now }, { onConflict: 'key' });
      if (error) throw new Error(error.message);
      return { ok: true, ...value, configured: true };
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
  if (mod === 'ingest' && fn === 'listPending') {
    const { data, error } = await c.from('listings').select('*').eq('status', 'pending_review').order('created_at', { ascending: false }).limit(200);
    if (error) throw new Error(error.message); return data || [];
  }
  if (mod === 'ingest' && fn === 'reviewPending') {
    const id = args?.id;
    const decision = String(args?.decision || '');
    if (!id) throw new Error('معرّف الإعلان مطلوب');
    if (!['approve', 'reject', 'delete'].includes(decision)) throw new Error('قرار غير مدعوم: ' + decision);
    if (decision === 'delete') {
      const { error } = await c.from('listings').delete().eq('id', id);
      if (error) throw new Error(error.message);
      return { ok: true, id, deleted: true };
    }
    const { data: row, error: e1 } = await c.from('listings').select('*').eq('id', id).maybeSingle();
    if (e1) throw new Error(e1.message);
    if (!row) throw new Error('الإعلان غير موجود');
    if (decision === 'reject') {
      const { data, error } = await c.from('listings').update({ status: 'rejected', admin_note: args?.note || null, updated_at: now }).eq('id', id).select('id,status').maybeSingle();
      if (error) throw new Error(error.message);
      return { ok: true, id, status: data?.status || 'rejected' };
    }
    const override = args?.override === true;
    if (!override && !row.quality_override) {
      const missing = listingQualityMissing({ ...row, fields: row.fields || {} });
      if (missing.length) throw new Error(`QUALITY_GATE: لا يمكن النشر — الحقول الناقصة: ${missing.join('، ')}`);
    }
    const days = row.category === 'jobs' ? 30 : row.category === 'real_estate' ? 45 : 21;
    const qualityPatch: Any = override ? { quality_override: true, quality_override_reason: String(args?.overrideReason || 'استثناء صريح من الأدمن').slice(0, 300) } : {};
    const { data, error } = await c.from('listings').update({
      status: 'active', published_at: now,
      expires_at: new Date(Date.now() + days * 86400000).toISOString(),
      platform_visible_days: days, updated_at: now, ...qualityPatch,
    }).eq('id', id).select('id,status').maybeSingle();
    if (error) throw new Error(error.message);
    let telegram: Any = null;
    try { telegram = await telegram(c, 'channelPush.publishListing', { listingId: id }); }
    catch (tgErr: Any) { telegram = { ok: false, error: String(tgErr?.message || tgErr) }; }
    try {
      await c.from('notifications').insert({
        title: 'تم نشر إعلانك',
        message: `تم قبول ونشر «${String(row.title || 'إعلانك')}» على منصة ViP Yemen.`,
        category: ['jobs', 'real_estate', 'e_marketing', 'software'].includes(String(row.category)) ? row.category : 'general',
        target_type: 'all', status: 'sent', payload: { listing_id: id, kind: 'listing_published' },
      });
    } catch { /* notification must not break publishing */ }
    return { ok: true, id, status: data?.status || 'active', telegram };
  }
  if (mod === 'ingest' && fn === 'addBlocklist') {
    const keyword = String(args?.keyword || '').trim();
    if (!keyword) throw new Error('الكلمة المفتاحية مطلوبة');
    const { data, error } = await c.from('ingest_blocklist').upsert({ keyword, reason: args?.reason || 'manual' }).select().maybeSingle();
    if (error) throw new Error(error.message); return data || { ok: true, keyword };
  }
  if (mod === 'ingest' && fn === 'removeBlocklist') {
    const { error } = await c.from('ingest_blocklist').delete().eq('keyword', args?.keyword);
    if (error) throw new Error(error.message); return { ok: true };
  }
  if (mod === 'ingest' && fn === 'syncNow') {
    const { data, error } = await c.functions.invoke('auto-ingest', { body: { action: 'sync' } });
    if (error) throw new Error(`INGEST_EDGE_ERROR: ${error.message}`);
    return data ?? { ok: true };
  }
  if (mod === 'system') {
    if (fn === 'runJobs') {
      const { data, error } = await c.functions.invoke('automation-worker', { body: { action: 'run', limit: args?.limit || 10 } });
      if (error) throw new Error(`WORKER_EDGE_ERROR: ${error.message || 'invoke failed'} (deploy supabase/functions/automation-worker)`);
      if (data && data.ok === false) throw new Error(String(data.error || 'WORKER_ERROR'));
      return data ?? { ok: true };
    }
    if (fn === 'runCleanup') {
      const { data, error } = await c.rpc('run_cleanup_now');
      if (error) throw new Error(error.message);
      if (data && data.ok === false) throw new Error(String(data.error || 'cleanup failed'));
      return data || { ok: true };
    }
  }
  return NOT_HANDLED;
}
