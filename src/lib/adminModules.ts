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
import { setAppConfig } from './appConfig';
import { normalizeCategory, normalizeStatus, normalizeCurrency, listingErrorMessage } from './listingConstraints';

type Any = any;

export const NOT_HANDLED = { notHandled: true } as const;

/** Phase 3 addendum: unified listings/offers commission control helpers. */
export const COMMISSION_CATEGORIES = ['realestate', 'jobs', 'market', 'emarket'];
export function normalizeListingCategory(cat: Any): string {
  const c = String(cat || '').trim().toLowerCase();
  if (['e_marketing', 'emarketing', 'marketing', 'digital', 'emarket'].includes(c)) return 'emarket';
  if (['real_estate', 'realestate', 'aqar', 'عقاري', 'عقارات'].includes(c)) return 'realestate';
  if (['jobs', 'job', 'توظيف', 'وظائف'].includes(c)) return 'jobs';
  if (['market', 'souq', 'سوق'].includes(c)) return 'market';
  return c || 'market';
}
async function auditListing(c: Any, action: string, listingId: Any, details: Any) {
  try {
    await c.rpc('admin_audit', { p_action: action, p_entity_type: 'listing', p_entity_id: String(listingId || ''), p_details: details || {} });
  } catch (_) { /* audit must not break the action */ }
}
async function notifyListingOwner(c: Any, listing: Any, title: string, message: string) {
  const uid = listing?.user_id || null;
  try {
    await c.from('notifications').insert({
      title, message, category: 'listing', target_type: uid ? 'user' : 'all', target_user_id: uid,
      payload: { listing_id: listing?.id || null, kind: 'listing_update' },
    });
  } catch (_) { /* notification best effort */ }
}

/** Group A functions implemented below (used by scripts/check-admin-api-coverage.mjs). */
export const GROUP_A_HANDLED: Record<string, string[]> = {
  sources: ['list', 'getAnonymityStatus', 'updateAnonymity', 'create', 'update', 'remove', 'setAutomation', 'findSubmissions', 'attachToSubmission'],
  contracts: ['getVoiceUrl'],
  promotions: ['board', 'fullControl', 'auditLog', 'commissionConfig', 'commissionReport', 'updateListingFull', 'setListingState', 'saveCommissionConfig', 'saveListingCommission', 'collectCommission', 'replyToCustomer', 'runVerificationSweep'],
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
  system: ['health', 'listRuns', 'listJobs', 'runJobs', 'runCleanup', 'setAutoPublish'],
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
    // v6.39.1: build the full board shape the web AdminPromotions screen reads
    // ({stats, publishers, listings[]}) instead of raw tables (crash fix).
    const [{ data: pubs, error: e1 }, { data: verifs, error: e2 }, { data: offers }, { data: ads }, { data: reqs }] = await Promise.all([
      c.from('promotion_publishers').select('*').order('created_at', { ascending: false }).limit(limit),
      c.from('promotion_verifications').select('*').order('created_at', { ascending: false }).limit(limit),
      c.from('offers').select('*').order('created_at', { ascending: false }).limit(limit),
      c.from('ads').select('*').order('created_at', { ascending: false }).limit(limit),
      c.from('requests').select('*').order('created_at', { ascending: false }).limit(limit),
    ]);
    if (e1) throw new Error(e1.message); if (e2) throw new Error(e2.message);
    const publishers = pubs || [];
    const verifications = verifs || [];
    const requests = reqs || [];
    const ms = (v: Any) => (v ? new Date(v).getTime() : undefined);
    const stateOf = (result?: string) => result === 'confirmed' ? 'confirmed' : result === 'rejected' ? 'unavailable' : result === 'no_answer' ? 'recheck' : 'pending';
    const build = (kind: 'offer' | 'ad', row: Any) => {
      const vs = verifications.filter((v: Any) => String(v.listing_id || '') === String(row.id));
      const latest = vs[0];
      const pub = publishers.find((p: Any) => latest && String(p.id) === String(latest.publisher_id)) || publishers[0] || null;
      const phones = Array.isArray(pub?.phones) ? pub.phones : (pub?.phones ? [String(pub.phones)] : []);
      const linkedReqs = requests.filter((r: Any) => String(r.title || '').includes(String(row.title || '\u0000')) && String(row.title || '').length >= 3);
      const rlist = linkedReqs.map((r: Any) => ({
        _id: r.id, requesterName: r.contact_name || r.title || 'عميل', requesterPhone: r.phone || '', requesterNote: r.description || undefined,
        status: r.status === 'pending' ? 'new' : r.status === 'rejected' ? 'declined' : r.status, createdAt: ms(r.created_at) || 0, handledBy: r.admin_note || undefined,
      }));
      return {
        kind, _id: row.id, title: row.title || '', category: kind === 'offer' ? 'offers' : 'ads', type: kind, status: row.status || 'active',
        price: kind === 'offer' ? (row.offer_price ?? row.original_price ?? undefined) : undefined, currency: 'YER',
        createdAt: ms(row.created_at) || 0, publishedAt: ms(row.starts_at || row.created_at), liveUntil: ms(row.ends_at),
        publisher: {
          phone: phones[0] || '', name: pub?.name || 'جهة النشر', email: pub?.email || undefined,
          address: pub?.address || undefined, location: pub?.location || undefined, activity: pub?.activity || (kind === 'offer' ? 'offers' : 'ads'),
          sections: [kind === 'offer' ? 'offers' : 'ads'], listings: 1, requests: rlist.length, newRequests: rlist.filter((x: Any) => x.status === 'new').length,
          lastRequestAt: rlist[0]?.createdAt,
        },
        contact: {
          name: pub?.name || 'غير محددة', phones, whatsapp: phones[0] || undefined, email: pub?.email || undefined,
          address: pub?.address || undefined, location: pub?.location || undefined, capturedFrom: 'source_ad', capturedAt: ms(row.created_at),
        },
        verification: {
          state: stateOf(latest?.result), attempts: vs.length, lastContactAt: ms(latest?.forwarded_at || latest?.created_at),
          confirmedAt: latest?.result === 'confirmed' ? ms(latest.created_at) : undefined, method: 'whatsapp', note: latest?.note || undefined,
          history: vs.map((v: Any) => ({ at: ms(v.created_at), action: v.result, note: v.note || undefined })),
        },
        requestsTotal: rlist.length, requestsNew: rlist.filter((x: Any) => x.status === 'new').length, requests: rlist,
      };
    };
    let listings: Any[] = [
      ...(offers || []).map((o: Any) => build('offer', o)),
      ...(ads || []).map((a: Any) => build('ad', a)),
    ];
    if (args?.category && args.category !== 'all') listings = listings.filter((l: Any) => l.category === args.category);
    if (args?.verification && args.verification !== 'all') listings = listings.filter((l: Any) => l.verification.state === args.verification);
    const q = String(args?.search || '').trim().toLowerCase();
    if (q) listings = listings.filter((l: Any) => [l.title, l.contact?.name, ...(l.contact?.phones || []), l.contact?.email].filter(Boolean).some((v: Any) => String(v).toLowerCase().includes(q)));
    const stats = {
      listed: listings.length, ads: (ads || []).length, publishedAds: (ads || []).filter((a: Any) => a.status === 'active').length,
      offers: (offers || []).length, publishers: publishers.length, requests: requests.length,
      newRequests: requests.filter((r: Any) => r.status === 'pending').length, pendingPublishers: 0,
      verified: listings.filter((l: Any) => l.verification.state === 'confirmed').length,
      needVerification: listings.filter((l: Any) => l.verification.state === 'pending').length,
      recheck: listings.filter((l: Any) => l.verification.state === 'recheck').length,
      unavailable: listings.filter((l: Any) => l.verification.state === 'unavailable').length,
    };
    return { stats, publishers, verifications, offers: offers || [], ads: ads || [], listings };
  }
  if (mod === 'promotions' && fn === 'fullControl') {
    const { data, error } = await c.from('listings').select('*').order('updated_at', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message);
    let rows: Any[] = data || [];
    const cfg = await c.from('app_config').select('value').eq('key', 'commission_rates').maybeSingle();
    const rates = cfg?.data?.value && typeof cfg.data.value === 'object' ? cfg.data.value : {};
    const countAll = rows.length;
    const cat = args?.category && args.category !== 'all' ? normalizeCategory(args.category) : '';
    const st = args?.status && args.status !== 'all' ? String(args.status) : '';
    const q = String(args?.search || '').trim().toLowerCase();
    if (cat) rows = rows.filter((l: Any) => normalizeCategory(l.category) === cat);
    if (st) rows = rows.filter((l: Any) => String(l.status || '') === st);
    if (q) rows = rows.filter((l: Any) => [l.title, l.description, l.city, l.contact_name, l.contact_phone, l.contact_whatsapp, l.id].filter(Boolean).some((v: Any) => String(v).toLowerCase().includes(q)));
    const stats: Any = { total: countAll, active: 0, pending: 0, paused: 0, rejected: 0, featured: 0 };
    (data || []).forEach((l: Any) => {
      const s = String(l.status || '');
      if (s === 'active') stats.active += 1;
      if (s === 'pending_review') stats.pending += 1;
      if (s === 'archived' || l.fields?.paused) stats.paused += 1;
      if (s === 'rejected') stats.rejected += 1;
      if (l.fields?.featured || l.fields?.pinned) stats.featured += 1;
    });
    return { listings: rows, stats, commissionRates: rates, categories: COMMISSION_CATEGORIES };
  }
  if (mod === 'promotions' && fn === 'commissionConfig') {
    const { data, error } = await c.from('app_config').select('value').eq('key', 'commission_rates').maybeSingle();
    if (error) throw new Error(error.message);
    return { rates: data?.value && typeof data.value === 'object' ? data.value : {} };
  }
  if (mod === 'promotions' && fn === 'commissionReport') {
    const [ls, fin, cfg] = await Promise.all([
      c.from('listings').select('id,title,category,status,price,currency,fields,user_id,created_at').limit(2000),
      c.from('finance_entries').select('*').ilike('category', '%commission%').limit(2000),
      c.from('app_config').select('value').eq('key', 'commission_rates').maybeSingle(),
    ]);
    const rates: Any = cfg?.data?.value && typeof cfg.data.value === 'object' ? cfg.data.value : {};
    const listings: Any[] = ls?.data || [];
    const entries: Any[] = fin?.data || [];
    const collectedByListing: Record<string, number> = {};
    entries.forEach((e: Any) => {
      const id = e?.meta?.listing_id || e?.listing_id || e?.reference || '';
      if (id) collectedByListing[String(id)] = (collectedByListing[String(id)] || 0) + (Number(e?.amount ?? e?.value ?? 0) || 0);
    });
    let dueTotal = 0, collectedTotal = 0;
    const rows = listings.map((l: Any) => {
      const cat = normalizeListingCategory(l.category);
      const rate = rates[cat] || { type: 'percent', value: 0 };
      const ov = l.fields?.commissionOverride;
      const eff = ov && (ov.value !== undefined || ov.amount !== undefined) ? ov : rate;
      const price = Number(l.price || 0) || 0;
      const type = String(eff.type || 'percent');
      const val = Number(eff.value ?? eff.amount ?? 0) || 0;
      const due = type === 'amount' || type === 'fixed' ? val : Math.round(price * val) / 100;
      const collected = Number(collectedByListing[String(l.id)] || 0) + (Number(l.fields?.commissionCollected || 0) || 0);
      const status = String(l.fields?.commissionStatus || (collected >= due && due > 0 ? 'collected' : collected > 0 ? 'partial' : 'due'));
      if (status !== 'waived' && l.status !== 'rejected') dueTotal += due;
      collectedTotal += collected;
      return { id: l.id, title: l.title, category: cat, status: l.status, price, currency: l.currency || 'USD', rate: eff, override: Boolean(ov), due, collected, commissionStatus: status, user_id: l.user_id, created_at: l.created_at };
    });
    return { rows, rates, totals: { due: dueTotal, collected: collectedTotal, outstanding: Math.max(0, dueTotal - collectedTotal) }, entriesCount: entries.length };
  }
  if (mod === 'promotions' && fn === 'auditLog') {
    const { data, error } = await c.from('admin_audit_logs').select('*').order('created_at', { ascending: false }).limit(limit);
    if (error) throw new Error(error.message);
    return data || [];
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
      const { data, error } = await c.from('listings').select('id,title,category,status,city,contact_phone,contact_whatsapp,created_at').or(`title.ilike.%${q}%,city.ilike.%${q}%,contact_phone.ilike.%${q}%,contact_whatsapp.ilike.%${q}%`).limit(50);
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
      // v6.36.3: publishing health (last publish per section + stall alerts).
      // Prefer the SQL function; fall back to the snapshot written by auto-ingest.
      let publishHealth: Any = null;
      try {
        const r = await c.rpc('publish_health');
        if (!r?.error && r?.data) publishHealth = r.data;
      } catch { /* fall through */ }
      if (!publishHealth) {
        try {
          const { data: cfg } = await c.from('app_config').select('value').eq('key', 'publish_health').maybeSingle();
          if (cfg?.value && typeof cfg.value === 'object') publishHealth = { ok: true, ...cfg.value };
        } catch { /* optional */ }
      }
      return { ...(data || { ok: false, error: 'empty_health' }), publish_health: publishHealth };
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
  if (mod === 'system' && fn === 'setAutoPublish') {
    const enable = args?.enabled !== false;
    const { data: cur } = await c.from('app_config').select('value').eq('key', 'automation_control').maybeSingle();
    const prev = cur?.value && typeof cur.value === 'object' ? cur.value : {};
    const value = { ...prev, auto_publish_paused: !enable, gate_auto_publish: enable, ingest_quarantine_mode: false, updated_by: args?.actorEmail || prev.updated_by || null, updated_at: now };
    const { error } = await setAppConfig(c, 'automation_control', value);
    if (error) throw new Error(error.message);
    return { ok: true, auto_publish_paused: value.auto_publish_paused };
  }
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
      const { error } = await setAppConfig(c, 'anonymity', value);
      if (error) throw new Error(error.message);
      return { ok: true, ...value, configured: true };
    }
    if (fn === 'findSubmissions') {
      const q = String(args?.query || '').trim(); if (!q) return [];
      const { data, error } = await c.from('listings').select('id,title,category,status,contact_phone,contact_whatsapp').or(`title.ilike.%${q}%,contact_phone.ilike.%${q}%,contact_whatsapp.ilike.%${q}%`).limit(50);
      if (error) throw new Error(error.message); return data || [];
    }
    if (fn === 'attachToSubmission') {
      const { error } = await c.from('listings').update({ source_url: args?.url || null, updated_at: now }).eq('id', args?.listingId);
      if (error) throw new Error(error.message); return { ok: true };
    }
  }
  if (mod === 'promotions') {
    if (fn === 'updateListingFull') {
      const id = args?.id;
      if (!id) throw new Error('معرّف الإعلان مطلوب');
      const { data: cur, error: e0 } = await c.from('listings').select('*').eq('id', id).maybeSingle();
      if (e0) throw new Error(e0.message);
      if (!cur) throw new Error('الإعلان غير موجود');
      const p = args?.patch || {};
      const oldFields = cur.fields && typeof cur.fields === 'object' ? cur.fields : {};
      const nextFields: Any = { ...oldFields };
      if (p.fields && typeof p.fields === 'object') Object.assign(nextFields, p.fields);
      if (Array.isArray(p.images)) {
        const imgs = p.images.map((u: Any) => String(u || '').trim()).filter(Boolean);
        nextFields.images = imgs;
        nextFields.imageUrl = imgs[0] || null;
      }
      if (p.image_url !== undefined) {
        nextFields.imageUrl = p.image_url || null;
        if (p.image_url) {
          const imgs = Array.isArray(nextFields.images) ? [...nextFields.images] : [];
          if (!imgs.includes(p.image_url)) imgs.unshift(p.image_url);
          nextFields.images = imgs;
        }
      }
      const patch: Any = { fields: nextFields, updated_at: new Date().toISOString() };
      // أعمدة listings الفعلية فقط (تحقق حي 2026-12-31). لا وجود لـ address/location/phone/whatsapp.
      // العنوان في الجدول هو city، فنقبل الأسماء القديمة من نسخ سابقة ونحوّلها قبل الكتابة.
      const merged: Any = { ...p };
      if (p.city === undefined) {
        if (p.address !== undefined) merged.city = p.address;
        else if (p.location !== undefined) merged.city = p.location;
      }
      if (p.contact_phone === undefined && p.phone !== undefined) merged.contact_phone = p.phone;
      if (p.contact_whatsapp === undefined && p.whatsapp !== undefined) merged.contact_whatsapp = p.whatsapp;
      const cols = ['title', 'description', 'price', 'currency', 'city', 'contact_name', 'contact_phone', 'contact_whatsapp', 'contact_email', 'category', 'status', 'type', 'image_url', 'expires_at', 'source_url'];
      const changes: Any = {};
      cols.forEach((k) => {
        if (merged[k] !== undefined) {
          if (k === 'category') patch[k] = normalizeCategory(merged[k]);
          else if (k === 'status') patch[k] = normalizeStatus(merged[k]);
          else if (k === 'currency') patch[k] = normalizeCurrency(merged[k]);
          else patch[k] = merged[k];
          if (String(cur[k] ?? '') !== String(patch[k] ?? '')) changes[k] = { from: cur[k] ?? null, to: patch[k] ?? null };
        }
      });
      if (p.images !== undefined) changes.images = { count: Array.isArray(p.images) ? p.images.length : 0 };
      if (p.fields !== undefined) changes.fields = Object.keys(p.fields || {});
      if (patch.image_url !== undefined || p.images !== undefined) patch.image_url = nextFields.imageUrl || null;
      const { data, error } = await c.from('listings').update(patch).eq('id', id).select().maybeSingle();
      if (error) throw new Error(listingErrorMessage(error, patch));
      await auditListing(c, 'listing.update', id, { title: cur.title, changes });
      await notifyListingOwner(c, data || cur, 'تم تعديل إعلانك', `تم تحديث بيانات إعلان «${String(patch.title || cur.title || '')}» من الإدارة.`);
      return { ok: true, listing: data };
    }
    if (fn === 'setListingState') {
      const id = args?.id;
      const action = String(args?.action || '');
      if (!id) throw new Error('معرّف الإعلان مطلوب');
      const { data: cur, error: e0 } = await c.from('listings').select('*').eq('id', id).maybeSingle();
      if (e0) throw new Error(e0.message);
      if (!cur) throw new Error('الإعلان غير موجود');
      const oldFields = cur.fields && typeof cur.fields === 'object' ? cur.fields : {};
      const nextFields: Any = { ...oldFields };
      const nowIso = new Date().toISOString();
      const reason = String(args?.reason || '').trim();
      let notifyTitle = '';
      let notifyMsg = '';
      let auditAction = `listing.${action}`;
      if (action === 'approve') {
        const patch: Any = { status: 'active', updated_at: nowIso, admin_note: null };
        if (Number(args?.days) > 0) patch.expires_at = new Date(Date.now() + Number(args.days) * 86400000).toISOString();
        nextFields.paused = false; nextFields.approvedAt = nowIso;
        patch.fields = nextFields;
        const { error } = await c.from('listings').update(patch).eq('id', id);
        if (error) throw new Error(listingErrorMessage(error, patch));
        notifyTitle = 'تم اعتماد إعلانك'; notifyMsg = `تم اعتماد ونشر إعلان «${cur.title || ''}» وأصبح ظاهراً للمستخدمين.`;
      } else if (action === 'reject') {
        if (!reason) throw new Error('سبب الرفض مطلوب ليصل إلى المعلن');
        const patch: Any = { status: 'rejected', admin_note: reason, updated_at: nowIso, fields: { ...nextFields, rejectedAt: nowIso, paused: false } };
        const { error } = await c.from('listings').update(patch).eq('id', id);
        if (error) throw new Error(listingErrorMessage(error, patch));
        notifyTitle = 'تم رفض إعلانك'; notifyMsg = `تم رفض إعلان «${cur.title || ''}». السبب: ${reason}`;
      } else if (action === 'pause') {
        const patch: Any = { status: 'archived', updated_at: nowIso, fields: { ...nextFields, paused: true, pausedAt: nowIso, previousStatus: cur.status || 'active' } };
        const { error } = await c.from('listings').update(patch).eq('id', id);
        if (error) throw new Error(listingErrorMessage(error, patch));
        notifyTitle = 'تم إيقاف إعلانك مؤقتاً'; notifyMsg = `تم إيقاف إعلان «${cur.title || ''}» مؤقتاً من الإدارة${reason ? ` (${reason})` : ''}.`;
      } else if (action === 'republish') {
        const patch: Any = { status: 'active', admin_note: null, updated_at: nowIso, fields: { ...nextFields, paused: false, republishedAt: nowIso, approvedAt: nowIso } };
        if (Number(args?.days) > 0) patch.expires_at = new Date(Date.now() + Number(args.days) * 86400000).toISOString();
        const { error } = await c.from('listings').update(patch).eq('id', id);
        if (error) throw new Error(listingErrorMessage(error, patch));
        notifyTitle = 'تمت إعادة نشر إعلانك'; notifyMsg = `تمت إعادة نشر إعلان «${cur.title || ''}» وأصبح التعديل ظاهراً فوراً.`;
      } else if (action === 'delete') {
        const { error } = await c.from('listings').delete().eq('id', id);
        if (error) throw new Error(error.message);
      } else if (action === 'feature' || action === 'unfeature' || action === 'pin' || action === 'unpin') {
        const on = action === 'feature' || action === 'pin';
        const key = action === 'feature' || action === 'unfeature' ? 'featured' : 'pinned';
        const patch: Any = { fields: { ...nextFields, [key]: on, [`${key}At`]: on ? nowIso : null }, updated_at: nowIso };
        const { error } = await c.from('listings').update(patch).eq('id', id);
        if (error) throw new Error(listingErrorMessage(error, patch));
      } else {
        throw new Error('إجراء غير مدعوم: ' + action);
      }
      await auditListing(c, auditAction, id, { title: cur.title, from: cur.status, action, reason: reason || null });
      if (notifyTitle) await notifyListingOwner(c, cur, notifyTitle, notifyMsg);
      return { ok: true, action, id };
    }
    if (fn === 'saveCommissionConfig') {
      const rates = args?.rates && typeof args.rates === 'object' ? args.rates : {};
      const clean: Any = {};
      COMMISSION_CATEGORIES.forEach((k) => {
        const r = rates[k] || {};
        clean[k] = { type: String(r.type || 'percent'), value: Math.max(0, Number(r.value ?? r.amount ?? 0) || 0) };
      });
      await setAppConfig(c, 'commission_rates', clean);
      await auditListing(c, 'commission.config', 'global', { rates: clean });
      return { ok: true, rates: clean };
    }
    if (fn === 'saveListingCommission') {
      const id = args?.id;
      if (!id) throw new Error('معرّف الإعلان مطلوب');
      const { data: cur, error: e0 } = await c.from('listings').select('*').eq('id', id).maybeSingle();
      if (e0) throw new Error(e0.message);
      if (!cur) throw new Error('الإعلان غير موجود');
      const fields: Any = { ...(cur.fields || {}) };
      const ov = args?.override;
      if (ov && (ov.value !== undefined || ov.amount !== undefined) && Number(ov.value ?? ov.amount) >= 0) {
        fields.commissionOverride = { type: String(ov.type || 'percent'), value: Number(ov.value ?? ov.amount) || 0 };
      } else {
        delete fields.commissionOverride;
      }
      const { error } = await c.from('listings').update({ fields, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw new Error(error.message);
      await auditListing(c, 'commission.override', id, { title: cur.title, override: fields.commissionOverride || null });
      return { ok: true, override: fields.commissionOverride || null };
    }
    if (fn === 'collectCommission') {
      const id = args?.id;
      if (!id) throw new Error('معرّف الإعلان مطلوب');
      const { data: cur, error: e0 } = await c.from('listings').select('*').eq('id', id).maybeSingle();
      if (e0) throw new Error(e0.message);
      if (!cur) throw new Error('الإعلان غير موجود');
      const amount = Math.max(0, Number(args?.amount) || 0);
      if (!amount) throw new Error('المبلغ المحصل مطلوب');
      const nowIso = new Date().toISOString();
      const entry: Any = { type: 'income', category: 'commission', amount, currency: args?.currency || cur.currency || 'USD', description: `عمولة إعلان: ${cur.title || cur.id}`, meta: { listing_id: id, listing_title: cur.title || '' }, created_at: nowIso };
      let financeId: Any = null;
      const fin = await c.from('finance_entries').insert(entry).select('id').maybeSingle();
      if (fin?.error) {
        const retry = await c.from('finance_entries').insert({ type: 'income', category: 'commission', amount, description: entry.description, listing_id: id }).select('id').maybeSingle();
        if (retry?.error) throw new Error(retry.error.message);
        financeId = retry?.data?.id || null;
      } else financeId = fin?.data?.id || null;
      const fields: Any = { ...(cur.fields || {}) };
      fields.commissionStatus = args?.status === 'waived' ? 'waived' : 'collected';
      fields.commissionCollected = (Number(fields.commissionCollected || 0) || 0) + amount;
      fields.commissionCollectedAt = nowIso;
      const { error } = await c.from('listings').update({ fields, updated_at: nowIso }).eq('id', id);
      if (error) throw new Error(error.message);
      await auditListing(c, 'commission.collect', id, { title: cur.title, amount, financeId });
      await notifyListingOwner(c, cur, 'تحصيل عمولة المنصة', `تم تسجيل عمولة بمبلغ ${amount} ${entry.currency} على إعلان «${cur.title || ''}».`);
      return { ok: true, financeId, amount };
    }
    if (fn === 'replyToCustomer') {
      const rid = args?.requestId || args?.id || null;
      if (rid) {
        const { error } = await c.from('requests').update({ status: 'contacted', updated_at: now }).eq('id', rid);
        if (error) throw new Error(error.message);
      }
      try {
        await c.from('promotion_replies').insert({ promotion_id: args?.promotionId || null, publisher_id: args?.publisherId || null, channel: args?.channel || 'whatsapp', message: args?.text || args?.message || '' });
      } catch { /* reply log is best effort */ }
      return { ok: true, requestId: rid };
    }
    if (fn === 'runVerificationSweep') {
      const cutoff = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
      const { data, error } = await c.from('promotion_verifications').update({ result: 'no_answer' }).eq('result', 'pending').lt('created_at', cutoff).select('id');
      if (error) throw new Error(error.message);
      const n = (data || []).length;
      return { initialized: n, hidden: n, updated: n };
    }
    if (fn === 'savePublisher') {
      const phones = Array.isArray(args?.phones) ? args.phones : String(args?.phones || '').split(',').map((s: string) => s.trim()).filter(Boolean);
      const patch: Any = { name: String(args?.name || '').trim(), phones, email: args?.email || null, address: args?.address || null, location: args?.location || null, updated_at: now };
      // AdminPromotions passes the listing id; resolve its linked publisher first.
      let pubId: string | null = args?.publisherId || null;
      if (!pubId && args?.id) {
        const { data: vs } = await c.from('promotion_verifications').select('publisher_id').eq('listing_id', args.id).not('publisher_id', 'is', null).limit(1);
        pubId = vs?.[0]?.publisher_id || null;
      }
      if (pubId) {
        const { data, error } = await c.from('promotion_publishers').update(patch).eq('id', pubId).select().maybeSingle();
        if (error) throw new Error(error.message); return data || { ok: true };
      }
      const { data, error } = await c.from('promotion_publishers').insert(patch).select().maybeSingle();
      if (error) throw new Error(error.message);
      if (args?.id && data?.id) {
        try { await c.from('promotion_verifications').insert({ listing_id: args.id, publisher_id: data.id, kind: args?.kind === 'ad' ? 'ad' : 'offer', result: 'pending', note: 'بيانات الناشر محفوظة من الإدارة' }); } catch { /* optional link */ }
      }
      return data;
    }
    if (fn === 'recordVerification') {
      const action = String(args?.action || args?.result || 'contact');
      const result = action === 'confirm' ? 'confirmed' : action === 'unavailable' ? 'rejected' : action === 'reopen' ? 'pending' : args?.result === 'confirmed' ? 'confirmed' : args?.result === 'rejected' ? 'rejected' : 'pending';
      let pubId: string | null = args?.publisherId || null;
      if (!pubId && args?.id) {
        const { data: vs } = await c.from('promotion_verifications').select('publisher_id').eq('listing_id', args.id).not('publisher_id', 'is', null).limit(1);
        pubId = vs?.[0]?.publisher_id || null;
      }
      const { data, error } = await c.from('promotion_verifications').insert({ listing_id: args?.id || args?.listingId || null, publisher_id: pubId, kind: args?.kind === 'ad' ? 'ad' : 'offer', result, note: args?.note || (args?.method ? `طريقة التواصل: ${args.method}` : null), forwarded_at: action === 'contact' ? now : null }).select().maybeSingle();
      if (error) throw new Error(error.message);
      return data || { ok: true };
    }
    if (fn === 'markForwarded') {
      const rid = args?.requestId || args?.id || null;
      if (rid) {
        const { error } = await c.from('requests').update({ status: 'linked', updated_at: now }).eq('id', rid);
        if (error) throw new Error(error.message);
      }
      return { ok: true, requestId: rid };
    }
  }
  if (mod === 'controlPanel') {
    if (fn === 'publishLiveNotice') {
      const { data: row } = await c.from('app_config').select('value').eq('key', 'live_notices').maybeSingle();
      const list = Array.isArray(row?.value) ? row.value : [];
      list.unshift({ message: args?.message || '', level: args?.level || 'info', at: now });
      const { error } = await setAppConfig(c, 'live_notices', list.slice(0, 20));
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
      const { error } = await setAppConfig(c, 'search_index', value);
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
      const { error: e2 } = await setAppConfig(c, 'employer_ratings', out);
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
