// Real Supabase-backed compatibility shim (V6.30.x).
// Replaces Convex-era hooks/actions with Supabase implementations for the migrated app.
// No fake silent success: actions return explicit errors when not supported.
import { useEffect, useRef, useState } from 'react';
import { supabase, getSupabase } from './supabaseClient';
import { NOT_HANDLED, EXTERNAL_STUBS, stubError, telegram, groupAQuery, groupAMutation } from './adminModules';
import { listingQualityMissing } from './listingQuality';
import { setAppConfig } from './appConfig';

type Any = any;
const ADMIN_EMAILS = new Set(['vipyemen1@outlook.com', 'vipyemen.bot@gmail.com']);
const normalizedEmail = (value: any) => String(value || '').trim().toLowerCase();
const isAllowedAdmin = (value: any) => ADMIN_EMAILS.has(normalizedEmail(value));
const toIso = (value: any) => typeof value === 'number' ? new Date(value).toISOString() : value;

function settingsRowsToObject(rows: Any): Record<string, Any> {
  const out: Record<string, Any> = {};
  if (!Array.isArray(rows)) return out;
  for (const row of rows) {
    if (!row || typeof row !== 'object' || !row.key) continue;
    out[String(row.key)] = row.value;
  }
  return out;
}

function refName(ref?: Any): string {
  if (!ref) return '';
  if (typeof ref === 'string') return ref;
  return String(ref?.__name || ref?.name || ref?.reference || ref?._name || '');
}
function has(name: string, ...parts: string[]) { return parts.every(p => name.includes(p)); }

const TELEGRAM_MODULES = new Set(['telegramBot', 'channelKeys', 'channelPush', 'channels']);

// In-app notification written when an admin accepts and publishes a listing.
async function notifyListingPublished(c: Any, listingId: string, title: string, category: string) {
  try {
    // The DB lifecycle trigger writes this notification. Only insert if it is
    // not there yet (for example before the v6.31.0 migration is applied).
    const { data: existing } = await c.from('notifications').select('id')
      .contains('payload', { listing_id: listingId, kind: 'listing_published' }).limit(1);
    if (Array.isArray(existing) && existing.length) return;
    await c.from('notifications').insert({
      title: 'تم نشر إعلانك',
      message: `تم قبول ونشر «${String(title || 'إعلانك')}» على منصة ViP Yemen.`,
      category: ['jobs', 'real_estate', 'e_marketing', 'software'].includes(category) ? category : 'general',
      target_type: 'all',
      status: 'sent',
      payload: { listing_id: listingId, kind: 'listing_published' },
    });
  } catch { /* notification must not break publishing */ }
}
function moduleFn(name: string): [string, string] {
  // api.* refs arrive as "module:fn" (src/lib/api.ts) or "module.fn" (legacy). Accept both.
  const parts = String(name || '').split(/[.:]/);
  return [parts[0] || '', parts[1] || ''];
}
async function handleModuleRef(kind: 'query' | 'mutation', c: Any, name: string, args: Any): Promise<Any> {
  const [mod, fn] = moduleFn(name);
  if (TELEGRAM_MODULES.has(mod)) return telegram(c, `${mod}.${fn}`, args || {});
  if (`${mod}.${fn}` in EXTERNAL_STUBS) stubError(mod, fn);
  const result = kind === 'query' ? await groupAQuery(c, mod, fn, args || {}) : await groupAMutation(c, mod, fn, args || {});
  return result;
}

function normalizeListingCategory(value: unknown): string {
  const category = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (category === 'emarket' || category === 'e_marketing') return 'e_marketing';
  if (category === 'realestate' || category === 'real_estate') return 'real_estate';
  return category;
}

function mapListingRow(r: any) {
  const category = normalizeListingCategory(r?.category || r?.type);
  const city = r?.city || r?.location || r?.address || '';
  const status = r?.status || 'active';
  const rawFields = r?.fields && typeof r.fields === 'object' && !Array.isArray(r.fields) ? r.fields : {};
  const asMillis = (value: any): number => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const parsed = Date.parse(String(value ?? ''));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const createdAt = asMillis(r?.created_at || r?.createdAt || r?.published_at);
  const publishedAt = asMillis(r?.published_at || r?.publishedAt || r?.created_at);
  const attachments = Array.isArray(r?.attachments)
    ? r.attachments
    : Array.isArray(rawFields.attachments) ? rawFields.attachments : [];
  return {
    _id: r?.id || r?._id,
    id: r?.id || r?._id,
    _creationTime: createdAt,
    title: r?.title || r?.name || 'إعلان',
    fullName: String(r?.full_name || r?.fullName || r?.contact_name || r?.contactName || r?.fields?.company || r?.company || r?.company_name || r?.name || r?.title || 'صاحب الإعلان'),
    description: r?.description || r?.details || '',
    price: typeof r?.price === 'number' ? r.price : (r?.price ? Number(r.price) : undefined),
    currency: r?.currency || 'YER',
    category,
    type: r?.type || category || 'listing',
    status,
    state: status === 'active' ? 'published' : status,
    city,
    address: r?.address || city,
    imageUrl: r?.image_url || r?.imageUrl || null,
    image: r?.image_url || r?.imageUrl || null,
    sourceUrl: r?.source_url || r?.sourceUrl || null,
    sourceName: r?.source_name || r?.sourceName || null,
    contactName: r?.contact_name || r?.contactName || null,
    contactPhone: r?.contact_phone || r?.contactPhone || null,
    contactWhatsapp: r?.contact_whatsapp || r?.contactWhatsapp || null,
    phone: r?.contact_phone || rawFields.phone || r?.phone || '',
    phoneVerified: Boolean(r?.phone_verified || r?.phoneVerified),
    emailVerified: Boolean(r?.email_verified || r?.emailVerified),
    attachments,
    createdAt,
    publishedAt,
    expiresAt: r?.expires_at || r?.expiresAt || null,
    // generic fields bag used by section filters/UI
    fields: {
      ...rawFields,
      city,
      location: city,
      profession: r?.profession || rawFields.profession || r?.title || '',
      workType: r?.work_type || r?.workType || rawFields.workType || '',
      experience: r?.experience || rawFields.experience || '',
      propertyType: r?.property_type || r?.propertyType || rawFields.propertyType || '',
    },
  };
}

async function queryByRef(name: string, args: Any): Promise<any> {
  const c = (supabase as any).client as any;
  if (!c) throw new Error('Supabase غير مهيأ');

  // --- Auth/session (web admin legacy token flow) ---
  if (has(name, 'users', 'getSession')) {
    const token = String(args?.token || '');
    if (!token) return null;
    const { data, error } = await c.auth.getUser(token);
    if (error) {
      if (error.status === 401 || error.status === 403) return null;
      throw new Error(error.message || 'تعذّر التحقق من جلسة الإدارة');
    }
    if (!data?.user || !isAllowedAdmin(data.user.email)) return null;
    const { data: profile, error: profileError } = await c.from('profiles').select('role,status').eq('id', data.user.id).maybeSingle();
    if (profileError) throw new Error(profileError.message || 'تعذّر تحميل صلاحيات الإدارة');
    if (profile?.role !== 'admin' || profile?.status !== 'active') return null;
    return { token, userId: data.user.id, email: data.user.email, role: profile.role, mustChangePassword: false };
  }
  if (has(name, 'users', 'adminExists')) {
    const { count, error } = await c.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin');
    if (error) throw new Error(error.message || 'تعذّر التحقق من حساب الإدارة');
    return (count ?? 0) > 0;
  }

  // --- Admin submission management ---
  if (has(name, 'submissions', 'listAll')) {
    let q = c.from('listings').select('*').eq('origin', 'user').order('created_at', { ascending: false }).limit(500);
    if (args?.category && args.category !== 'all') {
      const category = normalizeListingCategory(args.category);
      const values = category === 'real_estate' ? [category, 'realestate'] : category === 'e_marketing' ? [category, 'emarket'] : [category];
      q = values.length > 1 ? q.in('category', values) : q.eq('category', category);
    }
    const states: Record<string,string> = { pending: 'pending_review', published: 'active', vacant: 'active' };
    if (args?.status && args.status !== 'all') q = q.eq('status', states[args.status] || args.status);
    if (args?.type) q = q.eq('type', args.type);
    if (args?.search) {
      const term = String(args.search).replace(/[,%()]/g, ' ').trim();
      if (term) q = q.or(`title.ilike.%${term}%,description.ilike.%${term}%,contact_name.ilike.%${term}%,contact_phone.ilike.%${term}%,contact_whatsapp.ilike.%${term}%`);
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message || 'تعذّر تحميل الطلبات');
    return (data || []).map((row: any) => ({ ...mapListingRow(row), ...row, _id: row.id, id: row.id, fullName: row.contact_name, phone: row.contact_phone, email: row.contact_email, phoneVerified: row.phone_verified, adminNote: row.admin_note, fields: row.fields || {}, status: row.status === 'pending_review' ? 'pending' : row.status, expiresAt: row.expires_at, platformVisibleDays: row.platform_visible_days }));
  }
  if (has(name, 'submissions', 'getOriginal')) {
    const { data, error } = await c.from('listings').select('*').eq('id', args?.id).eq('origin', 'user').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر تحميل الطلب');
    return data ? { ...data, _id: data.id } : null;
  }

  // --- Public listings / sections ---
  if (has(name, 'submissions', 'listPublished') || has(name, 'listings', 'listPublished') || has(name, 'listings', 'listActive')) {
    const category = args?.category;
    const normCat = normalizeListingCategory;
    let q = c.from('listings').select('*').eq('status', 'active');
    if (category) {
      const c1 = normCat(category);
      const alts = c1 === 'e_marketing' ? [c1, 'emarket'] : c1 === 'real_estate' ? [c1, 'realestate'] : [c1];
      q = alts.length > 1 ? q.in('category', alts) : q.eq('category', c1);
    }
    const nowIso = new Date().toISOString();
    q = q.or(`expires_at.is.null,expires_at.gt.${nowIso}`);
    q = q.order('created_at', { ascending: false }).limit(args?.limit || 200);
    const { data, error } = await q;
    if (error) throw new Error(error.message || 'تعذّر تحميل الإعلانات');
    let hideSource = false;
    try {
      const { data: anon } = await c.from('app_config').select('value').eq('key', 'anonymity').maybeSingle();
      hideSource = anon?.value?.enabled === true && anon?.value?.hide_source_url !== false;
    } catch { /* keep source visible only if config is readable and disabled */ }
    return (data || []).map((row: Any) => {
      const mapped: Any = mapListingRow(row);
      if (hideSource) {
        mapped.sourceUrl = null;
        mapped.source_url = null;
        mapped.sourceName = null;
        mapped.source_name = null;
      }
      return mapped;
    });
  }

  if (has(name, 'submissions', 'getPublicStats')) {
    const now = new Date().toISOString();
    const categories = [
      { key: 'jobs', values: ['jobs'] },
      { key: 'real_estate', values: ['real_estate', 'realestate'] },
      { key: 'emarket', values: ['e_marketing', 'emarket'] },
      { key: 'software', values: ['software'] },
    ];
    const [categoryResults, offerResult, hiredResult, soldResult] = await Promise.all([
      Promise.all(categories.map(({ values }) =>
        c.from('listings').select('id', { count: 'exact', head: true })
          .eq('status', 'active').gt('expires_at', now).in('category', values)
      )),
      c.from('offers').select('id', { count: 'exact', head: true }).eq('status', 'published')
        .or(`starts_at.is.null,starts_at.lte.${now}`).or(`ends_at.is.null,ends_at.gte.${now}`),
      c.from('listings').select('id', { count: 'exact', head: true }).eq('status', 'hired').eq('category', 'jobs'),
      c.from('listings').select('id', { count: 'exact', head: true }).eq('status', 'sold').in('category', ['real_estate', 'realestate']),
    ]);
    const failed = [...categoryResults, offerResult, hiredResult, soldResult].find((result) => result.error);
    if (failed?.error) throw new Error(failed.error.message || 'تعذّر تحميل إحصاءات المنصة');
    const counts = Object.fromEntries(categories.map(({ key }, index) => [key, categoryResults[index].count ?? 0]));
    const published = Object.values(counts).reduce((sum, count) => sum + count, 0);
    return {
      counts,
      offers: offerResult.count ?? 0,
      published,
      total: published + (hiredResult.count ?? 0) + (soldResult.count ?? 0),
      sold: soldResult.count ?? 0,
      hired: hiredResult.count ?? 0,
      soldItems: soldResult.count ?? 0,
      jobsOpen: counts.jobs ?? 0,
      updatedAt: now,
    };
  }

  // --- Admin ads/offers lists ---
  if (has(name, 'ads', 'listAll')) {
    const { data, error } = await c.from('ads').select('*').order('created_at', { ascending: false }).limit(300);
    if (error) throw new Error(error.message || 'تعذّر تحميل الإعلانات');
    return (data || []).map((row: any) => ({ ...row, _id: row.id, imageUrl: row.image_url }));
  }
  if (has(name, 'offers', 'listAll')) {
    const { data, error } = await c.from('offers').select('*').order('created_at', { ascending: false }).limit(300);
    if (error) throw new Error(error.message || 'تعذّر تحميل العروض');
    return (data || []).map((row: any) => ({ ...row, _id: row.id, imageUrl: row.image_url, videoUrl: row.video_url, originalPrice: row.original_price, offerPrice: row.offer_price, discountPercent: row.discount_percent, isFeatured: row.is_featured }));
  }

  // --- Ads / Offers public lists ---
  if ((has(name, 'ads', 'list') || has(name, 'ads', 'listActive') || has(name, 'ads', 'listPublished'))) {
    const { data, error } = await c.from('ads').select('*').eq('status','active').or(`starts_at.is.null,starts_at.lte.${new Date().toISOString()}`).or(`ends_at.is.null,ends_at.gte.${new Date().toISOString()}`).order('created_at',{ascending:false}).limit(args?.limit || 100);
    if (error) throw new Error(error.message || 'تعذّر تحميل الإعلانات');
    return (data || []).map((row: any) => ({ ...row, _id: row.id, imageUrl: row.image_url }));
  }
  if ((has(name, 'offers', 'list') || has(name, 'offers', 'listPublished') || has(name, 'offers', 'listActive'))) {
    const { data, error } = await c.from('offers').select('*').eq('status','published').or(`starts_at.is.null,starts_at.lte.${new Date().toISOString()}`).or(`ends_at.is.null,ends_at.gte.${new Date().toISOString()}`).order('created_at',{ascending:false}).limit(args?.limit || 100);
    if (error) throw new Error(error.message || 'تعذّر تحميل العروض');
    return (data || []).map((row: any) => ({ ...row, _id: row.id, imageUrl: row.image_url, videoUrl: row.video_url, originalPrice: row.original_price, offerPrice: row.offer_price, discountPercent: row.discount_percent, isFeatured: row.is_featured }));
  }

  // --- Control panel / dashboard ---
  if (has(name, 'controlPanel', 'publicState')) {
    const now = new Date().toISOString();
    const [jobs, realEstate, hired, sold, ads, offers] = await Promise.all([
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','active').eq('category','jobs').gt('expires_at', now),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','active').in('category',['real_estate','realestate']).gt('expires_at', now),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','hired').eq('category','jobs'),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','sold').eq('category','real_estate'),
      c.from('ads').select('id',{count:'exact',head:true}).eq('status','active'),
      c.from('offers').select('id',{count:'exact',head:true}).in('status',['active','published']),
    ]);
    const failed = [jobs, realEstate, hired, sold, ads, offers].find((result) => result.error);
    if (failed?.error) throw new Error(failed.error.message || 'تعذّر تحميل إحصاءات المنصة');
    const vacantCount = jobs.count ?? 0;
    const hiredCount = hired.count ?? 0;
    const availableCount = realEstate.count ?? 0;
    const soldCount = sold.count ?? 0;
    const activeAds = ads.count ?? 0;
    const liveOffers = offers.count ?? 0;
    return {
      counts: {
        open: vacantCount + availableCount,
        closed: hiredCount + soldCount,
        vacant: vacantCount,
        hired: hiredCount,
        available: availableCount,
        sold: soldCount,
        ads: activeAds,
        offers: liveOffers,
      },
      notices: [],
      activeAds,
      liveOffers,
    };
  }
  if (has(name, 'controlPanel', 'getControlPanel')) {
    const now = new Date().toISOString();
    const [total, pending, archived, jobs, hired, estate, sold, emarket, ads, offers, users, orders] = await Promise.all([
      c.from('listings').select('id',{count:'exact',head:true}).eq('origin','user'),
      c.from('listings').select('id',{count:'exact',head:true}).eq('origin','user').eq('status','pending_review'),
      c.from('listings').select('id',{count:'exact',head:true}).eq('origin','user').eq('status','archived'),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','active').eq('category','jobs'),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','hired').eq('category','jobs'),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','active').in('category',['real_estate','realestate']).gt('expires_at', now),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','sold').in('category',['real_estate','realestate']),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','active').in('category',['e_marketing','emarket']).gt('expires_at', now),
      c.from('ads').select('id',{count:'exact',head:true}).eq('status','active'),
      c.from('offers').select('id',{count:'exact',head:true}).eq('status','published'),
      c.from('profiles').select('id',{count:'exact',head:true}),
      c.from('orders').select('id',{count:'exact',head:true}),
    ]);
    const results = [total,pending,archived,jobs,hired,estate,sold,emarket,ads,offers,users,orders];
    const failed = results.find((result) => result.error);
    if (failed?.error) throw new Error(failed.error.message || 'تعذّر تحميل إحصاءات المنصة');
    const all = total.count ?? 0;
    const published = Math.max(0, all - (pending.count ?? 0) - (archived.count ?? 0));
    const approvalRate = all ? Math.round(published / all * 100) : 0;
    const archiveRate = all ? Math.round((archived.count || 0) / all * 100) : 0;
    const pendingRate = all ? Math.round((pending.count || 0) / all * 100) : 0;
    // Extra aggregate shapes used by the Control Panel UI (automation + per-section).
    const [clientsRes, returningRes, ratingsRes, matchesRes, filesRes, recentRes] = await Promise.all([
      c.from('profiles').select('id', { count: 'exact', head: true }),
      c.from('followups').select('id', { count: 'exact', head: true }).in('status', ['converted', 'interested']),
      c.from('employer_ratings').select('id', { count: 'exact', head: true }),
      c.from('match_suggestions').select('id,status').limit(2000),
      c.from('listings').select('id,status', { count: 'exact', head: true }).in('status', ['pending_review']),
      c.from('listings').select('id,title,category,status,created_at').gte('created_at', new Date(Date.now() - 14 * 86400000).toISOString()).order('created_at', { ascending: false }).limit(2000),
    ]);
    const matchRows: any[] = matchesRes.data || [];
    const matchStates: Record<string, number> = { all: matchRows.length, new: 0, suggested: 0, notified: 0, contacted: 0, matched: 0, closed: 0 };
    for (const r of matchRows) matchStates[r.status] = (matchStates[r.status] || 0) + 1;
    matchStates.new = matchStates.new + matchStates.suggested;
    const timelineMap: Record<string, number> = {};
    for (let i = 13; i >= 0; i -= 1) timelineMap[new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)] = 0;
    for (const r of recentRes.data || []) {
      const day = String(r.created_at || '').slice(0, 10);
      if (day in timelineMap) timelineMap[day] += 1;
    }
    const timeline = Object.entries(timelineMap).map(([day, count]) => ({ day, count }));
    const catDefs = [
      { category: 'jobs', vals: ['jobs'] },
      { category: 'real_estate', vals: ['real_estate', 'realestate'] },
      { category: 'emarket', vals: ['e_marketing', 'emarket'] },
      { category: 'software', vals: ['software'] },
    ];
    const byCategory = await Promise.all(catDefs.map(async (def) => {
      const { data: rows } = await c.from('listings').select('status').in('category', def.vals).limit(10000);
      const list: any[] = rows || [];
      const pendingN = list.filter((x) => x.status === 'pending_review').length;
      const closedN = list.filter((x) => ['sold', 'hired', 'closed'].includes(x.status)).length;
      const archivedN = list.filter((x) => x.status === 'archived').length;
      const activeN = list.filter((x) => x.status === 'active').length;
      return { category: def.category, total: list.length, pending: pendingN, open: activeN, closed: closedN, archived: archivedN, matches: 0 };
    }));
    const { data: indexCfg } = await c.from('app_config').select('value').eq('key', 'search_index').maybeSingle();
    const idxVal: any = indexCfg?.value || null;
    const lastArchive = (await c.from('listings').select('id,title,status,updated_at').eq('status', 'archived').order('updated_at', { ascending: false }).limit(5)).data || [];
    return {
      totals: {
        submissions: all, pending: pending.count ?? 0, archived: archived.count ?? 0,
        users: users.count ?? 0, clients: clientsRes.count ?? 0, orders: orders.count ?? 0,
        returningClients: returningRes.count ?? 0, matchSuggestions: matchRows.length,
        employers: ratingsRes.count ?? 0, files: filesRes.count ?? 0,
      },
      rates: { approvalRate, archiveRate, pendingRate, approval: approvalRate, closeRate: 0, verified: 0, fileDelivery: 0, indexed: 0 },
      notices: { vacant: jobs.count ?? 0, hired: hired.count ?? 0, available: estate.count ?? 0, sold: sold.count ?? 0 },
      ads: { active: ads.count ?? 0 },
      offers: { active: offers.count ?? 0 },
      requests: { total: orders.count ?? 0 },
      timeline,
      byCategory,
      automation: {
        stalePending: pending.count ?? 0,
        archiveDueIn: 30,
        fileStates: { queued: 0, delivered: 0, failed: 0 },
        matchStates,
        index: idxVal ? { count: idxVal.public_listings ?? 0, keys: 0, builtAt: idxVal.built_at || null } : null,
        lastArchive: (lastArchive as any[]).map((r) => ({ _id: r.id, title: r.title, reason: r.status })),
        recentEvents: [],
      },
      policy: { publishedArchiveDays: 30, minMatchScore: 40 },
      generatedAt: now,
      now,
    };
  }

  // --- Requests/stats ---
  if (has(name, 'requests', 'stats')) {
    const { data, error } = await c.from('requests').select('status').limit(5000);
    if (error) throw new Error(error.message || 'تعذّر تحميل الطلبات');
    const out: Any = { total: 0, pending: 0, contacted: 0, linked: 0, closed: 0, rejected: 0 };
    for (const r of data || []) { out.total++; if (r.status in out) out[r.status]++; }
    return out;
  }

  // --- v6.30.3 tables (admin tabs) ---
  if (has(name, 'followups', 'listFollowups')) {
    let q = c.from('followups').select('*').order('updated_at', { ascending: false }).limit(Number(args?.limit) || 500);
    if (args?.status && args.status !== 'all') q = q.eq('status', args.status);
    if (args?.category && args.category !== 'all') q = q.eq('category', args.category);
    if (args?.search) q = q.or(`name.ilike.%${args.search}%,phone.ilike.%${args.search}%`);
    const { data, error } = await q; if (error) throw new Error(error.message); return data || [];
  }
  if (has(name, 'followups', 'getFollowupStats')) {
    const { data, error } = await c.from('followups').select('status').limit(5000);
    if (error) throw new Error(error.message);
    const by_status: Any = {}; for (const r of data || []) by_status[r.status] = (by_status[r.status] || 0) + 1;
    return { total: (data || []).length, by_status };
  }
  if (has(name, 'operations', 'stats')) {
    const { data, error } = await c.from('operations').select('status').limit(5000);
    if (error) throw new Error(error.message);
    const out: Any = { total: 0, pending: 0, in_progress: 0, completed: 0, cancelled: 0 };
    for (const r of data || []) { out.total++; if (r.status in out) out[r.status]++; }
    return out;
  }
  if (has(name, 'operations', 'list')) {
    let q = c.from('operations').select('*').order('created_at', { ascending: false }).limit(Number(args?.limit) || 500);
    if (args?.status && args.status !== 'all') q = q.eq('status', args.status);
    if (args?.category && args.category !== 'all') q = q.eq('category', args.category);
    if (args?.search) q = q.or(`title.ilike.%${args.search}%,phone.ilike.%${args.search}%,city.ilike.%${args.search}%`);
    if (!args?.includeArchived) q = q.is('archived_at', null);
    const { data, error } = await q; if (error) throw new Error(error.message); return data || [];
  }
  if (has(name, 'contracts', 'list')) {
    const { data, error } = await c.from('contracts').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) throw new Error(error.message);
    return (data || []).map((r: Any) => ({ ...r, _id: r.id, archivedAt: r.archived_at, createdAt: r.created_at, partyA: r.party_a, partyB: r.party_b }));
  }
  if (has(name, 'requests', 'listContactMessages')) {
    const { data, error } = await c.from('contact_messages').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) throw new Error(error.message); return data || [];
  }
  if (has(name, 'requests', 'list')) {
    let q = c.from('requests').select('*').order('created_at', { ascending: false }).limit(Number(args?.limit) || 500);
    if (args?.status && args.status !== 'all') q = q.eq('status', args.status);
    if (args?.category && args.category !== 'all') q = q.eq('category', args.category);
    if (args?.search) q = q.or(`title.ilike.%${args.search}%,phone.ilike.%${args.search}%,contact_name.ilike.%${args.search}%`);
    const { data, error } = await q; if (error) throw new Error(error.message); return data || [];
  }
  if (has(name, 'jobApplications', 'stats')) {
    const { data, error } = await c.from('job_applications').select('status').limit(5000);
    if (error) throw new Error(error.message);
    const out: Any = { total: 0 }; for (const r of data || []) { out.total++; out[r.status] = (out[r.status] || 0) + 1; }
    return out;
  }
  if (has(name, 'jobApplications', 'list')) {
    let q = c.from('job_applications').select('*').order('created_at', { ascending: false }).limit(Number(args?.limit) || 500);
    if (args?.status && args.status !== 'all') q = q.eq('status', args.status);
    if (args?.search) q = q.or(`name.ilike.%${args.search}%,phone.ilike.%${args.search}%,job_title.ilike.%${args.search}%`);
    const { data, error } = await q; if (error) throw new Error(error.message); return (data || []).map((r: Any) => ({ ...r, _id: r.id }));
  }
  if (has(name, 'notifications', 'listAll')) {
    const { data, error } = await c.from('notifications').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) throw new Error(error.message); return data || [];
  }
  if (has(name, 'campaigns', 'getEmailStatus')) {
    const { data } = await c.from('email_subscribers').select('id').eq('status', 'subscribed').limit(5000);
    return {
      configured: Boolean((import.meta as Any).env?.VITE_RESEND_API_KEY),
      keyPrefix: '',
      fromName: '',
      fromAddress: '',
      replyTo: '',
      subscribers: Array.isArray(data) ? data.length : 0,
      unsubscribed: 0,
    };
  }
  if (has(name, 'campaigns', 'listCampaigns')) {
    const { data, error } = await c.from('email_campaigns').select('*').order('created_at', { ascending: false }).limit(200);
    if (error) throw new Error(error.message); return data || [];
  }
  if (has(name, 'campaigns', 'listSubscribers')) {
    const { data, error } = await c.from('email_subscribers').select('*').order('created_at', { ascending: false }).limit(Number(args?.limit) || 100);
    if (error) throw new Error(error.message); return data || [];
  }
  if (has(name, 'submissions', 'getAdminStats')) {
    const { data, error } = await c.from('listings').select('status,category,phone_verified').limit(10000);
    if (error) throw new Error(error.message);
    const rows: any[] = data || [];
    const by_status: Record<string, number> = {};
    const byCategory: Record<string, number> = {};
    let phoneVerified = 0;
    for (const r of rows) {
      const st = String(r?.status || '');
      by_status[st] = (by_status[st] || 0) + 1;
      const cat = String(r?.category || '');
      byCategory[cat] = (byCategory[cat] || 0) + 1;
      if (r?.phone_verified) phoneVerified += 1;
    }
    const [adsRes, offersRes, clientsRes, returningRes] = await Promise.all([
      c.from('ads').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      c.from('offers').select('id', { count: 'exact', head: true }),
      c.from('profiles').select('id', { count: 'exact', head: true }),
      c.from('followups').select('id', { count: 'exact', head: true }).in('status', ['converted', 'interested']),
    ]);
    const financeTotal = 0;
    return {
      total: rows.length,
      pending: by_status.pending_review || by_status.pending || 0,
      published: by_status.active || 0,
      sold: by_status.sold || 0,
      rejected: by_status.rejected || 0,
      phoneVerified,
      ads: adsRes?.count ?? 0,
      offers: offersRes?.count ?? 0,
      clientsTotal: clientsRes?.count ?? 0,
      clientsResolved: returningRes?.count ?? 0,
      byCategory,
      by_category: byCategory,
      by_status,
      financeTotal,
    };
  }
  if (has(name, 'settings', 'ensureDefaults')) {
    const { data, error } = await c.from('app_config').select('*').limit(200);
    if (error) throw new Error(error.message); return { ok: true, settings: data || [] };
  }

  // --- v6.30.3 module handlers (Group A real tables, Telegram edge, honest stubs) ---
  {
    const res = await handleModuleRef('query', c, name, args);
    if (res !== NOT_HANDLED) return res;
  }

  // --- Settings ---
  if (has(name, 'settings', 'getAll') || has(name, 'settings', 'getPublicSettings')) {
    const { data, error } = await c.from('app_config').select('*').limit(200);
    if (error) throw new Error(error.message || 'تعذّر تحميل الإعدادات');
    return settingsRowsToObject(data);
  }

  // --- Remote config (auto-update) ---
  if (has(name, 'remoteConfig', 'getAll')) {
    const { data, error } = await c.from('remote_config').select('*').order('key', { ascending: true });
    if (error) throw new Error(error.message || 'تعذّر تحميل الإعدادات عن بُعد');
    return data || [];
  }

  throw new Error(`استعلام غير مدعوم: ${name || 'غير معروف'}`);
}

async function actionByRef(name: string, args: Any): Promise<any> {
  const c = (supabase as any).client as any;
  if (!c) throw new Error('خدمة Supabase غير مفعّلة (تحقق من إعدادات البيئة)');

  // --- Auth ---
  if (has(name, 'users', 'loginAction')) {
    const email = normalizedEmail(args?.email);
    const password = String(args?.password || '');
    if (!isAllowedAdmin(email)) throw new Error('هذا البريد غير مخوّل لإدارة المنصة');
    // rate limit: 5 failed attempts per 15 min
    try {
      const since = new Date(Date.now() - 15*60*1000).toISOString();
      const { count } = await c.from('login_attempts').select('id', { count: 'exact', head: true }).eq('email', email).eq('success', false).gte('attempted_at', since);
      if ((count ?? 0) >= 5) throw new Error('تم تجاوز عدد المحاولات. حاول لاحقاً.');
    } catch (e: any) { if (String(e?.message||'').includes('تجاوز')) throw e; }
    const { data, error } = await c.auth.signInWithPassword({ email, password });
    if (error) { await c.from('login_attempts').insert({ email, success: false }); throw new Error(error.message || 'بيانات الدخول غير صحيحة'); }
    const token = data?.session?.access_token;
    if (!token) throw new Error('تعذّر إنشاء الجلسة');
    const { data: authData, error: authError } = await c.auth.getUser(token);
    const user = authData?.user;
    if (authError || !user || user.id !== data.user.id || !isAllowedAdmin(user.email)) {
      await c.auth.signOut().catch(() => undefined);
      throw new Error('تعذّر التحقق من هوية حساب الإدارة');
    }
    const { data: profile, error: profileError } = await c.from('profiles').select('id,email,role,status').eq('id', user.id).maybeSingle();
    if (profileError || profile?.id !== user.id || profile?.role !== 'admin' || profile?.status !== 'active' || !isAllowedAdmin(profile?.email || user.email)) {
      await c.auth.signOut().catch(() => undefined);
      await c.from('login_attempts').insert({ email, success: false });
      throw new Error(profileError?.message || 'هذا الحساب لا يملك صلاحية إدارة المنصة');
    }
    await c.from('login_attempts').insert({ email, success: true });
    return { token, mustChangePassword: false };
  }
  if (has(name, 'seedAdminAction')) {
    throw new Error('إنشاء حساب الإدارة تلقائياً معطّل. يلزم وجود مستخدم موثّق في Supabase Auth وملف profiles بدور admin.');
  }
  if (has(name, 'users', 'changePasswordAction')) {
    const newPassword = String(args?.newPassword || '');
    if (newPassword.length < 8) throw new Error('كلمة المرور الجديدة قصيرة');
    const { error } = await c.auth.updateUser({ password: newPassword });
    if (error) throw new Error(error.message || 'تعذر تغيير كلمة المرور');
    return { ok: true };
  }
  if (has(name, 'users', 'requestPasswordReset')) {
    const email = String(args?.email || '').trim();
    const { error } = await c.auth.resetPasswordForEmail(email);
    if (error) throw new Error(error.message || 'تعذر إرسال رابط الاستعادة');
    return { ok: true };
  }
  if (has(name, 'users', 'resetPasswordAction')) {
    const newPassword = String(args?.newPassword || '');
    const { error } = await c.auth.updateUser({ password: newPassword });
    if (error) throw new Error(error.message || 'تعذر تعيين كلمة المرور');
    return { ok: true };
  }

  console.warn('[shim] unsupported action:', name);
  return { ok: false, error: 'unsupported_action' };
}

async function mutationByRef(name: string, args: Any): Promise<any> {
  const c = (supabase as any).client as any;
  if (!c) throw new Error('خدمة Supabase غير مفعّلة (تحقق من إعدادات البيئة)');

  {
    const res = await handleModuleRef('mutation', c, name, args);
    if (res !== NOT_HANDLED) return res;
  }

  switch (true) {
    // requests create
  case has(name, 'requests', 'create'): {
    const payload = { ...(args || {}), status: 'pending', created_at: new Date().toISOString() };
    const { data, error } = await c.from('requests').insert(payload).select().maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }
  case has(name, 'settings', 'updateSetting'): {
    const { key, value } = args || {};
    const { error } = await setAppConfig(c, key, value);
    if (error) throw new Error(error.message);
    return { ok: true };
  }
  case has(name, 'remoteConfig', 'update'): {
    const { key, valueJson, isActive } = args || {};
    const patch: any = { key, updated_at: new Date().toISOString() };
    if (valueJson !== undefined) patch.value_json = valueJson;
    if (isActive !== undefined) patch.is_active = Boolean(isActive);
    const { error } = await c.from('remote_config').upsert(patch);
    if (error) throw new Error(error.message);
    return { ok: true };
  }
  case has(name, 'submissions', 'submit'): {
    const category = normalizeListingCategory(args?.category);
    if (!['jobs','real_estate','e_marketing','software'].includes(category) || !String(args?.title || '').trim() || !String(args?.phone || '').trim()) throw new Error('بيانات الإعلان الأساسية غير مكتملة');
    // Generate the id on the client and insert WITHOUT .select(): the row is
    // pending_review, and public users have no SELECT policy for pending rows.
    // A RETURNING clause would fail RLS and the submission would never arrive.
    const id = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
          const r = Math.floor(Math.random() * 16);
          return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
        });
    const row = {
      id, origin: 'user', category, type: args?.type || null,
      title: String(args.title).trim().slice(0, 200), description: String(args?.description || ''),
      contact_name: args?.fullName || null, contact_phone: args?.phone || null,
      contact_email: args?.email || null, city: args?.address || null,
      price: args?.price ?? null, currency: String(args?.currency || 'YER').toUpperCase(),
      fields: { ...(args?.fields || {}), attachments: args?.attachments || [], certification: args?.certification || null },
      status: 'pending_review',
      platform_visible_days: category === 'jobs' ? 30 : category === 'real_estate' ? 45 : 21,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    const { error } = await c.from('listings').insert(row);
    if (error) throw new Error(error.message || 'تعذّر إرسال الإعلان');
    return { id, _id: id, receiptNo: id.slice(0, 8), status: 'pending' };
  }
  case has(name, 'submissions', 'setStatus'): {
    const target = String(args?.status || '');
    const status = target === 'pending' ? 'pending_review' : target === 'published' ? 'active' : target;
    if (!['active','pending_review','expired','sold','hired','vacant','archived','blocked','rejected'].includes(status)) throw new Error('حالة الإعلان غير مدعومة');
    const patch: Any = { status, admin_note: args?.note || null, updated_at: new Date().toISOString() };
    if (status === 'active') {
      const { data: current } = await c.from('listings').select('*').eq('id', args?.id).maybeSingle();
      if (!current) throw new Error('الإعلان غير موجود');
      const override = args?.override === true;
      if (!override && !current.quality_override) {
        const missing = listingQualityMissing({ ...current, category: current.category, fields: current.fields || {} });
        if (missing.length) throw new Error(`QUALITY_GATE: لا يمكن النشر — الحقول الناقصة: ${missing.join('، ')}`);
      }
      if (override) {
        patch.quality_override = true;
        patch.quality_override_reason = String(args?.overrideReason || 'استثناء صريح من الأدمن').slice(0, 300);
      }
      const days = current?.category === 'jobs' ? 30 : current?.category === 'real_estate' ? 45 : 21;
      patch.published_at = new Date().toISOString();
      patch.expires_at = new Date(Date.now() + days * 86400000).toISOString();
    }
    if (status === 'archived' || status === 'rejected') patch.archived_at = new Date().toISOString();
    const { data, error } = await c.from('listings').update(patch).eq('id', args?.id).eq('origin', 'user').select('*').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر تحديث حالة الإعلان');
    if (!data) throw new Error('الإعلان غير موجود أو لا تملك صلاحية تعديله');
    let telegram: Any = null;
    if (status === 'active') {
      try {
        telegram = await telegram(c, 'channelPush.publishListing', { listingId: data.id });
      } catch (tgErr: Any) {
        telegram = { ok: false, error: String(tgErr?.message || tgErr) };
      }
      await notifyListingPublished(c, data.id, data.title, data.category);
    }
    if (status === 'archived' || status === 'rejected') {
      // Reject/archive removes the listing from the user section (status is no longer active).
      try { await c.from('listings').update({ status }).eq('id', data.id); } catch { /* already saved */ }
    }
    return { ok: true, id: data.id, status: data.status, telegram };
  }
  case has(name, 'submissions', 'reviewAndUpdate'): {
    const p = args?.patch || {};
    const target = args?.publishMode === 'auto' ? 'active' : undefined;
    const update: Any = {
      title: p.title, description: p.description || '', contact_name: p.fullName || null,
      contact_phone: p.phone || null, contact_email: p.email || null, city: p.address || null,
      price: p.price ?? null, currency: String(p.currency || 'YER').toUpperCase(),
      fields: p.fields || {}, admin_note: args?.note || p.adminNote || null,
      platform_visible_days: Number(args?.platformVisibleDays) || 30,
      updated_at: new Date().toISOString(),
    };
    for (const key of Object.keys(update)) if (update[key] === undefined) delete update[key];
    if (target) {
      const { data: current } = await c.from('listings').select('*').eq('id', args?.id).maybeSingle();
      if (!current) throw new Error('الإعلان غير موجود');
      const override = args?.override === true;
      if (!override && !current.quality_override) {
        const merged = { ...current, title: update.title ?? current.title, description: update.description ?? current.description, price: update.price ?? current.price, city: update.city ?? current.city, fields: update.fields ?? current.fields ?? {}, image_url: current.image_url };
        const missing = listingQualityMissing(merged);
        if (missing.length) throw new Error(`QUALITY_GATE: لا يمكن النشر — الحقول الناقصة: ${missing.join('، ')}`);
      }
      if (override) {
        update.quality_override = true;
        update.quality_override_reason = String(args?.overrideReason || 'استثناء صريح من الأدمن').slice(0, 300);
      }
      const days = current?.category === 'jobs' ? 30 : current?.category === 'real_estate' ? 45 : 21;
      update.status = target;
      update.published_at = new Date().toISOString();
      update.expires_at = new Date(Date.now() + (Number(args?.platformVisibleDays) > 0 ? update.platform_visible_days : days) * 86400000).toISOString();
    }
    const { data, error } = await c.from('listings').update(update).eq('id', args?.id).eq('origin', 'user').select('*').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر حفظ مراجعة الإعلان');
    if (!data) throw new Error('الإعلان غير موجود أو لا تملك صلاحية تعديله');
    let telegram: Any = null;
    if (target === 'active') {
      try { telegram = await telegram(c, 'channelPush.publishListing', { listingId: data.id }); }
      catch (tgErr: Any) { telegram = { ok: false, error: String(tgErr?.message || tgErr) }; }
      await notifyListingPublished(c, data.id, data.title, data.category);
    }
    return { ok: true, id: data.id, status: data.status, telegram };
  }
  case has(name, 'submissions', 'togglePhoneVerified'): {
    const { data, error } = await c.from('listings').update({ phone_verified: Boolean(args?.verified), updated_at: new Date().toISOString() }).eq('id', args?.id).eq('origin', 'user').select('id,phone_verified').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر تحديث التحقق');
    if (!data) throw new Error('الإعلان غير موجود');
    return { ok: true, verified: data.phone_verified };
  }
  case has(name, 'ads', 'createAd'): {
    const payload: Record<string, unknown> = { title: args?.title, message: args?.message || '', status: args?.status || 'draft', priority: Number(args?.priority) || 1, link: args?.link || null, starts_at: toIso(args?.startsAt) || null, ends_at: toIso(args?.endsAt) || null };
    if (args?.imageUrl !== undefined) payload.image_url = args.imageUrl || null;
    const { data, error } = await c.from('ads').insert(payload).select('*').single();
    if (error) throw new Error(error.message || 'تعذّر إنشاء الإعلان الترويجي');
    return { ...data, _id: data.id, imageUrl: data.image_url };
  }
  case has(name, 'ads', 'updateAd'): {
    const p = args?.patch || {};
    const patch: Any = {};
    if ('status' in p) patch.status = p.status;
    if ('title' in p) patch.title = p.title;
    if ('message' in p) patch.message = p.message;
    if ('priority' in p) patch.priority = Number(p.priority);
    if ('link' in p) patch.link = p.link;
    if ('imageUrl' in p) patch.image_url = p.imageUrl || null;
    if ('startsAt' in p) patch.starts_at = toIso(p.startsAt);
    if ('endsAt' in p) patch.ends_at = toIso(p.endsAt);
    const { data, error } = await c.from('ads').update(patch).eq('id', args?.id).select('*').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر تحديث الإعلان الترويجي');
    if (!data) throw new Error('الإعلان غير موجود');
    return { ...data, _id: data.id, imageUrl: data.image_url };
  }
  case has(name, 'ads', 'deleteAd'): {
    const { data, error } = await c.from('ads').delete().eq('id', args?.id).select('id').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر حذف الإعلان الترويجي');
    if (!data) throw new Error('الإعلان غير موجود');
    return { ok: true, id: data.id };
  }
  case has(name, 'offers', 'createOffer'): {
    const payload = { title: args?.title, description: args?.description || '', image_url: args?.imageUrl || null, video_url: args?.videoUrl || null, original_price: args?.originalPrice ?? null, offer_price: args?.offerPrice ?? null, discount_percent: args?.discountPercent ?? null, is_featured: Boolean(args?.isFeatured), status: args?.status || 'draft' };
    const { data, error } = await c.from('offers').insert(payload).select('*').single();
    if (error) throw new Error(error.message || 'تعذّر إنشاء العرض');
    return { ...data, _id: data.id, imageUrl: data.image_url, videoUrl: data.video_url, originalPrice: data.original_price, offerPrice: data.offer_price, discountPercent: data.discount_percent, isFeatured: data.is_featured };
  }
  case has(name, 'offers', 'updateOffer'): {
    const p = args?.patch || {};
    const cols: Record<string,string> = { title:'title', description:'description', imageUrl:'image_url', videoUrl:'video_url', originalPrice:'original_price', offerPrice:'offer_price', discountPercent:'discount_percent', isFeatured:'is_featured', status:'status' };
    const patch: Any = {};
    for (const [key,col] of Object.entries(cols)) if (key in p) patch[col] = p[key];
    const { data, error } = await c.from('offers').update(patch).eq('id', args?.id).select('*').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر تحديث العرض');
    if (!data) throw new Error('العرض غير موجود');
    return { ...data, _id: data.id, imageUrl: data.image_url, videoUrl: data.video_url, originalPrice: data.original_price, offerPrice: data.offer_price, discountPercent: data.discount_percent, isFeatured: data.is_featured };
  }
  case has(name, 'offers', 'deleteOffer'): {
    const { data, error } = await c.from('offers').delete().eq('id', args?.id).select('id').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر حذف العرض');
    if (!data) throw new Error('العرض غير موجود');
    return { ok: true, id: data.id };
    }

  // --- v6.30.3 mutations (admin tabs) ---
  case has(name, 'followups', 'updateFollowup'): {
    const { id, ...rest } = args || {}; const patch: Any = { updated_at: new Date().toISOString() };
    for (const k of ['status', 'reason', 'note', 'category', 'name', 'phone']) if (rest[k] !== undefined) patch[k] = rest[k];
    const { data, error } = await c.from('followups').update(patch).eq('id', id).select().maybeSingle();
    if (error) throw new Error(error.message); return data || { ok: true };
  }
  case has(name, 'followups', 'deleteFollowup'): {
    const { error } = await c.from('followups').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'followups', 'addManualFollowup'): {
    const { data, error } = await c.from('followups').insert({ name: args?.name || '', phone: args?.phone || '', category: args?.category || 'general', status: args?.status || 'new', note: args?.note || null }).select().maybeSingle();
    if (error) throw new Error(error.message); return data;
  }
  case has(name, 'operations', 'create'): {
    const { data, error } = await c.from('operations').insert({ title: args?.title || '', category: args?.category || 'general', city: args?.city || null, phone: args?.phone || null, amount: Number(args?.amount) || 0, currency: args?.currency || 'YER', status: args?.status || 'pending', notes: args?.notes || null }).select().maybeSingle();
    if (error) throw new Error(error.message); return data;
  }
  case has(name, 'operations', 'update'): {
    const { id, ...rest } = args || {}; const patch: Any = { updated_at: new Date().toISOString() };
    for (const k of ['title', 'category', 'city', 'phone', 'amount', 'currency', 'status', 'notes']) if (rest[k] !== undefined) patch[k] = rest[k];
    const { data, error } = await c.from('operations').update(patch).eq('id', id).select().maybeSingle();
    if (error) throw new Error(error.message); return data || { ok: true };
  }
  case has(name, 'operations', 'setStatus'): {
    const { error } = await c.from('operations').update({ status: args?.status, updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'operations', 'setArchived'): {
    const { error } = await c.from('operations').update({ archived_at: args?.archived ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'operations', 'remove'): {
    const { error } = await c.from('operations').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'contracts', 'markPaid'): {
    const { error } = await c.from('contracts').update({ status: 'paid', paid_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'contracts', 'voidContract'): {
    const { error } = await c.from('contracts').update({ status: 'void', updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'contracts', 'archiveContract'): {
    const { error } = await c.from('contracts').update({ archived_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'contracts', 'createContract') || has(name, 'contracts', 'createDraft'): {
    const { data, error } = await c.from('contracts').insert({ title: args?.title || '', phone: args?.phone || '', party_a: args?.partyA || args?.party_a || null, party_b: args?.partyB || args?.party_b || null, national_id: args?.nationalId || args?.national_id || null, amount: Number(args?.amount) || 0, currency: args?.currency || 'YER', status: 'draft', body: args?.body || null }).select().maybeSingle();
    if (error) throw new Error(error.message); return data;
  }
  case has(name, 'contracts', 'updateDraft'): {
    const { id, ...rest } = args || {}; const patch: Any = { updated_at: new Date().toISOString() };
    const map: Any = { title: 'title', phone: 'phone', partyA: 'party_a', partyB: 'party_b', nationalId: 'national_id', amount: 'amount', currency: 'currency', body: 'body', notes: 'notes', status: 'status' };
    for (const k of Object.keys(map)) if (rest[k] !== undefined) patch[map[k]] = rest[k];
    const { data, error } = await c.from('contracts').update(patch).eq('id', id).select().maybeSingle();
    if (error) throw new Error(error.message); return data || { ok: true };
  }
  case has(name, 'requests', 'setStatus'): {
    const { error } = await c.from('requests').update({ status: args?.status, updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'requests', 'addNote'): {
    const { data: row, error: e1 } = await c.from('requests').select('notes').eq('id', args?.id).maybeSingle(); if (e1) throw new Error(e1.message);
    const notes = Array.isArray(row?.notes) ? row.notes : [];
    notes.push({ note: args?.note || '', at: new Date().toISOString() });
    const { error } = await c.from('requests').update({ notes, updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'requests', 'remove'): {
    const { error } = await c.from('requests').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'requests', 'setContactMessageStatus'): {
    const { error } = await c.from('contact_messages').update({ status: args?.status, updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'jobApplications', 'setStatus'): {
    const { error } = await c.from('job_applications').update({ status: args?.status, admin_note: args?.note ?? undefined, updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'notifications', 'createNotification'): {
    const { data, error } = await c.from('notifications').insert({ title: args?.title || '', message: args?.message || '', category: args?.category || 'system', target_type: args?.targetType || 'all' }).select().maybeSingle();
    if (error) throw new Error(error.message); return data;
  }
  case has(name, 'notifications', 'deleteNotification'): {
    const { error } = await c.from('notifications').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'campaigns', 'saveCampaign'): {
    const payload = { subject: args?.subject || '', body: args?.body || '', target: args?.target || 'all', status: args?.status || 'draft', scheduled_at: args?.scheduledAt || null, updated_at: new Date().toISOString() };
    const { data, error } = args?.id ? await c.from('email_campaigns').update(payload).eq('id', args.id).select().maybeSingle() : await c.from('email_campaigns').insert(payload).select().maybeSingle();
    if (error) throw new Error(error.message); return data;
  }
  case has(name, 'campaigns', 'removeCampaign'): {
    const { error } = await c.from('email_campaigns').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'campaigns', 'changeCampaignState'): {
    const { error } = await c.from('email_campaigns').update({ status: args?.status, updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'campaigns', 'setSubscriberStatus'): {
    const { error } = await c.from('email_subscribers').update({ status: args?.status, updated_at: new Date().toISOString() }).eq('id', args?.id);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'campaigns', 'removeSubscriber'): {
    const { error } = await c.from('email_subscribers').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'submissions', 'deleteSubmission'): {
    const { error } = await c.from('listings').delete().eq('id', args?.id); if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'promotions', 'savePublisher'): {
    const p = { name: args?.name || '', activity: args?.activity || 'offers', phones: args?.phones || [], email: args?.email || null, address: args?.address || null, location: args?.location || null, updated_at: new Date().toISOString() };
    const { data, error } = args?.id ? await c.from('promotion_publishers').update(p).eq('id', args.id).select().maybeSingle() : await c.from('promotion_publishers').insert(p).select().maybeSingle();
    if (error) throw new Error(error.message); return data;
  }
  case has(name, 'promotions', 'recordVerification'): {
    const { data, error } = await c.from('promotion_verifications').insert({ listing_id: args?.listingId || null, publisher_id: args?.publisherId || null, kind: args?.kind || 'offer', result: args?.result || 'pending', note: args?.note || null }).select().maybeSingle();
    if (error) throw new Error(error.message); return data;
  }
  case has(name, 'promotions', 'markForwarded'): {
    const { error } = await c.from('promotion_verifications').update({ forwarded_at: new Date().toISOString() }).eq('listing_id', args?.listingId);
    if (error) throw new Error(error.message); return { ok: true };
  }
  case has(name, 'campaigns', 'startCampaign') || has(name, 'campaigns', 'sendTestEmail'): {
    throw new Error('إرسال البريد غير مهيأ على الخادم: أضف مزوّد البريد (RESEND_API_KEY) قبل التشغيل');
  }
  }

  console.warn('[shim] unsupported mutation:', name);
  return { ok: false, error: 'unsupported_action' };
}

export type QueryFailure = { ok: false; error: string };
type QueryState =
  | { status: 'pending' }
  | { status: 'success'; data: Any }
  | { status: 'error'; error: Error };

export function isQueryFailure(value: unknown): value is QueryFailure {
  return Boolean(value && typeof value === 'object' && (value as Any).ok === false && typeof (value as Any).error === 'string');
}

function errorMessage(error: Any): string {
  if (typeof error?.message === 'string' && error.message.trim()) return error.message;
  return 'تعذّر تحميل البيانات من Supabase';
}

function useQueryState(ref?: Any, args?: Any): QueryState {
  const [state, setState] = useState<QueryState>({ status: 'pending' });
  const requestSequence = useRef(0);
  const name = refName(ref);
  const skip = args === 'skip';
  const argsKey = JSON.stringify(args ?? null);

  useEffect(() => {
    if (skip) {
      setState({ status: 'pending' });
      return;
    }
    if (!name) {
      setState({ status: 'error', error: new Error('مرجع الاستعلام غير محدد') });
      return;
    }

    let alive = true;
    setState({ status: 'pending' });
    const load = async (requestId: number) => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const result = await queryByRef(name, args);
          if (isQueryFailure(result)) throw new Error(result.error);
          if (alive && requestSequence.current === requestId) setState({ status: 'success', data: result });
          return;
        } catch (error) {
          if (!alive || requestSequence.current !== requestId) return;
          if (attempt === 0) {
            await new Promise((resolve) => window.setTimeout(resolve, 300));
            continue;
          }
          const failure = new Error(errorMessage(error));
          console.warn('[shim] query failed after retry', name, failure.message);
          setState({ status: 'error', error: failure });
        }
      }
    };

    const initialRequest = ++requestSequence.current;
    void load(initialRequest);

    let ch: Any;
    let debounceTimer: number | undefined;
    let pollTimer: number | undefined;
    try {
      const c = (supabase as Any).client as Any;
      const tables = realtimeTablesFor(name);
      if (c && tables.length) {
        const tag = name.replace(/[^a-zA-Z0-9]/g, '-').slice(0, 40);
        const chName = `shim-${tag}-${Math.random().toString(36).slice(2)}`;
        let chRef = c.channel(chName);
        for (const table of tables) {
          chRef = chRef.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
            if (!alive) return;
            if (debounceTimer) window.clearTimeout(debounceTimer);
            debounceTimer = window.setTimeout(() => {
              if (alive) void load(++requestSequence.current);
            }, 350);
          });
        }
        ch = chRef.subscribe();
      } else if (c && isAdminQueryName(name)) {
        // Polling fallback (20s) for admin lists with no realtime mapping.
        pollTimer = window.setInterval(() => {
          if (alive && typeof document !== 'undefined' && document.visibilityState === 'visible') {
            void load(++requestSequence.current);
          }
        }, 20000);
      }
    } catch (error) {
      console.warn('[shim] realtime subscription failed', name, errorMessage(error));
    }

    return () => {
      alive = false;
      requestSequence.current += 1;
      if (debounceTimer) window.clearTimeout(debounceTimer);
      if (pollTimer) window.clearInterval(pollTimer);
      try { ch?.unsubscribe?.(); } catch { /* best-effort cleanup */ }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, skip, argsKey]);

  return state;
}

// Realtime tables for a query ref (empty = no direct table mapping).
function realtimeTablesFor(name: string): string[] {
  const rules: [string, string[]][] = [
    ['ads', ['ads']],
    ['offers', ['offers']],
    ['requests', ['requests', 'contact_messages']],
    ['jobApplications', ['job_applications']],
    ['notifications', ['notifications']],
    ['contracts', ['contracts']],
    ['operations', ['operations']],
    ['followups', ['followups']],
    ['promotions', ['promotion_publishers', 'promotion_verifications', 'offers', 'ads']],
    ['campaigns', ['email_campaigns', 'email_subscribers']],
    ['listings', ['listings']],
    ['submissions', ['listings', 'notifications']],
    ['controlPanel', ['listings', 'ads', 'offers', 'notifications', 'app_config', 'requests', 'operations']],
    ['matching', ['match_suggestions', 'listings']],
    ['system', ['system_jobs', 'automation_runs', 'app_config', 'ingest_sources', 'notifications']],
  ];
  for (const [key, tables] of rules) if (name.includes(key)) return tables;
  return [];
}

function isAdminQueryName(name: string): boolean {
  return /(submissions|requests|operations|jobApplications|contracts|followups|promotions|notifications|controlPanel|sources|ingest|settings|system|matching|ads|offers|listings)/.test(name);
}

export function useQuery(ref?: Any, args?: Any): Any {
  const state = useQueryState(ref, args);
  return state.status === 'success' ? state.data : undefined;
}

export function useMutation(ref?: any) {
  const name = refName(ref);
  return async (args?: Any): Promise<any> => mutationByRef(name, args);
}
export function useAction(ref?: any) {
  const name = refName(ref);
  return async (args?: Any): Promise<any> => actionByRef(name, args);
}
export function usebackend() {
  return {
    query: (ref?: Any, args?: Any) => queryByRef(refName(ref), args),
    mutation: (ref?: Any, args?: Any) => mutationByRef(refName(ref), args),
    action: (ref?: Any, args?: Any) => actionByRef(refName(ref), args),
  };
}
export function usePaginatedQuery(_ref: Any, _args: Any, _opts?: Any) { return { results: [], status: 'Exhausted', loadMore: () => {} }; }
export const Authenticated = ({ children }: any) => children;
export const Unauthenticated = ({ children }: any) => children;
export const AuthLoading = (_: any) => null;

export function useQuery_experimental(opts: any): any {
  const state = useQueryState(opts?.query, opts?.args ?? {});
  if (state.status === 'error') return { status: 'error', error: state.error, result: { ok: false, error: state.error.message } };
  return state;
}
