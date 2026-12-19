// Real Supabase-backed compatibility shim (V6.30.x).
// Replaces Convex-era hooks/actions with Supabase implementations for the migrated app.
// No fake silent success: actions return explicit errors when not supported.
import { useEffect, useRef, useState } from 'react';
import { supabase, getSupabase } from './supabaseClient';
import { NOT_HANDLED, EXTERNAL_STUBS, stubError, telegram, groupAQuery, groupAMutation } from './adminModules';

type Any = any;
const ADMIN_EMAILS = new Set(['vipyemen1@outlook.com', 'vipyemen.bot@gmail.com']);
const normalizedEmail = (value: any) => String(value || '').trim().toLowerCase();
const isAllowedAdmin = (value: any) => ADMIN_EMAILS.has(normalizedEmail(value));
const toIso = (value: any) => typeof value === 'number' ? new Date(value).toISOString() : value;

function refName(ref?: Any): string {
  if (!ref) return '';
  if (typeof ref === 'string') return ref;
  return String(ref?.__name || ref?.name || ref?.reference || ref?._name || '');
}
function has(name: string, ...parts: string[]) { return parts.every(p => name.includes(p)); }

const TELEGRAM_MODULES = new Set(['telegramBot', 'channelKeys', 'channelPush', 'channels']);
function moduleFn(name: string): [string, string] {
  const parts = String(name || '').split('.');
  return [parts[1] || '', parts[2] || ''];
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
    phone: r?.contact_phone || r?.phone || '',
    phoneVerified: Boolean(r?.phone_verified || r?.phoneVerified),
    emailVerified: Boolean(r?.email_verified || r?.emailVerified),
    attachments,
    createdAt,
    publishedAt,
    expiresAt: r?.expires_at || r?.expiresAt || null,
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
      if (term) q = q.or(`title.ilike.%${term}%,description.ilike.%${term}%,contact_name.ilike.%${term}%,contact_phone.ilike.%${term}%`);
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
  if (has(name, 'submissions', 'listPublished') || has(name, 'listings', 'listPublished') || has(name, 'listings', 'listActive')) {
    const category = args?.category;
    const normCat = normalizeListingCategory;
    let q = c.from('listings').select('*').eq('status', 'active');
    if (category) {
      const c1 = normCat(category);
      const alts = c1 === 'e_marketing' ? [c1, 'emarket'] : c1 === 'real_estate' ? [c1, 'realestate'] : [c1];
      q = alts.length > 1 ? q.in('category', alts) : q.eq('category', c1);
    }
    q = q.gt('expires_at', new Date().toISOString());
    q = q.order('created_at', { ascending: false }).limit(args?.limit || 200);
    const { data, error } = await q;
    if (error) throw new Error(error.message || 'تعذّر تحميل الإعلانات');
    return (data || []).map(mapListingRow);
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
    return {
      totals: { submissions: all, pending: pending.count ?? 0, archived: archived.count ?? 0, users: users.count ?? 0, orders: orders.count ?? 0 },
      rates: { approvalRate, archiveRate, pendingRate, approval: approvalRate, closeRate: 0, verified: 0, fileDelivery: 0, indexed: 0 },
      notices: { vacant: jobs.count ?? 0, hired: hired.count ?? 0, available: estate.count ?? 0, sold: sold.count ?? 0 },
      ads: { active: ads.count ?? 0 },
      offers: { active: offers.count ?? 0 },
      requests: { total: orders.count ?? 0 },
      timeline: [],
      byCategory: [],
      now,
    };
  }
  if (has(name, 'requests', 'stats')) {
    const { data, error } = await c.from('requests').select('status').limit(5000);
    if (error) throw new Error(error.message || 'تعذّر تحميل الطلبات');
    const out: Any = { total: 0, pending: 0, contacted: 0, linked: 0, closed: 0, rejected: 0 };
    for (const r of data || []) { out.total++; if (r.status in out) out[r.status]++; }
    return out;
  }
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
    if (args?.status && args.status !== 'all') q = q.eq('st
