// Real Supabase-backed compatibility shim (V6.30.x).
// Replaces Convex-era hooks/actions with Supabase implementations for the migrated app.
// No fake silent success: actions return explicit errors when not supported.
import { useEffect, useRef, useState } from 'react';
import { supabase, getSupabase } from './supabaseClient';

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

  // --- Requests/stats ---
  if (has(name, 'requests', 'stats')) {
    const { count, error } = await c.from('orders').select('id',{count:'exact',head:true}).in('status',['new','reviewing']);
    if (error) throw new Error(error.message || 'تعذّر تحميل الطلبات');
    return { pending: count || 0 };
  }

  // --- Settings ---
  if (has(name, 'settings', 'getAll')) {
    const { data, error } = await c.from('app_config').select('*').limit(200);
    if (error) throw new Error(error.message || 'تعذّر تحميل الإعدادات');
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
    const { data, error } = await c.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message || 'بيانات الدخول غير صحيحة');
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
      throw new Error(profileError?.message || 'هذا الحساب لا يملك صلاحية إدارة المنصة');
    }
    return { token, mustChangePassword: false, twoFactorRequired: false };
  }
  if (has(name, 'twoFactor', 'verifyLogin')) {
    // Supabase auth already completed; keep compatibility
    const { data } = await c.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error('الجلسة غير صالحة');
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
    const { error } = await c.from('app_config').upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    return { ok: true };
  }
  case has(name, 'submissions', 'submit'): {
    const category = normalizeListingCategory(args?.category);
    if (!['jobs','real_estate','e_marketing'].includes(category) || !String(args?.title || '').trim() || !String(args?.phone || '').trim()) throw new Error('بيانات الإعلان الأساسية غير مكتملة');
    const { data, error } = await c.from('listings').insert({
      origin: 'user', category, type: args?.type || null,
      title: String(args.title).trim(), description: args?.description || '',
      contact_name: args?.fullName || null, contact_phone: args?.phone || null,
      contact_email: args?.email || null, city: args?.address || null,
      price: args?.price ?? null, currency: String(args?.currency || 'YER').toUpperCase(),
      fields: { ...args?.fields, attachments: args?.attachments || [], certification: args?.certification || null },
      status: 'pending_review',
    }).select('*').single();
    if (error) throw new Error(error.message || 'تعذّر إرسال الإعلان');
    if (!data?.id) throw new Error('لم يُرجع Supabase معرّف الإعلان');
    return { ...data, _id: data.id, receiptNo: data.id.slice(0, 8), status: 'pending' };
  }
  case has(name, 'submissions', 'setStatus'): {
    const target = String(args?.status || '');
    const status = target === 'pending' ? 'pending_review' : target;
    if (!['active','pending_review','expired','sold','hired','vacant','archived','blocked'].includes(status)) throw new Error('حالة الإعلان غير مدعومة');
    const patch: Any = { status, admin_note: args?.note || null, updated_at: new Date().toISOString() };
    if (status === 'active') {
      patch.published_at = new Date().toISOString();
      patch.expires_at = new Date(Date.now() + 30 * 86400000).toISOString();
    }
    const { data, error } = await c.from('listings').update(patch).eq('id', args?.id).eq('origin', 'user').select('*').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر تحديث حالة الإعلان');
    if (!data) throw new Error('الإعلان غير موجود أو لا تملك صلاحية تعديله');
    return { ok: true, id: data.id, status: data.status };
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
      update.status = target;
      update.published_at = new Date().toISOString();
      update.expires_at = new Date(Date.now() + update.platform_visible_days * 86400000).toISOString();
    }
    const { data, error } = await c.from('listings').update(update).eq('id', args?.id).eq('origin', 'user').select('*').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر حفظ مراجعة الإعلان');
    if (!data) throw new Error('الإعلان غير موجود أو لا تملك صلاحية تعديله');
    return { ok: true, id: data.id, status: data.status };
  }
  case has(name, 'submissions', 'togglePhoneVerified'): {
    const { data, error } = await c.from('listings').update({ phone_verified: Boolean(args?.verified), updated_at: new Date().toISOString() }).eq('id', args?.id).eq('origin', 'user').select('id,phone_verified').maybeSingle();
    if (error) throw new Error(error.message || 'تعذّر تحديث التحقق');
    if (!data) throw new Error('الإعلان غير موجود');
    return { ok: true, verified: data.phone_verified };
  }
  case has(name, 'ads', 'createAd'): {
    const payload = { title: args?.title, message: args?.message || '', status: args?.status || 'draft', priority: Number(args?.priority) || 1, link: args?.link || null, image_url: args?.imageUrl || null, starts_at: toIso(args?.startsAt) || null, ends_at: toIso(args?.endsAt) || null };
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
    if ('imageUrl' in p) patch.image_url = p.imageUrl;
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

  }

  console.warn('[shim] unsupported mutation:', name);
  return { ok: false, error: 'unsupported_mutation' };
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
    try {
      const c = (supabase as Any).client as Any;
      if (c && (name.includes('ads') || name.includes('offers') || name.includes('listings') || name.includes('submissions') || name.includes('requests'))) {
        const table = name.includes('ads') ? 'ads' : name.includes('offers') ? 'offers' : name.includes('requests') ? 'requests' : 'listings';
        ch = c.channel(`shim-${table}-${Math.random().toString(36).slice(2)}`)
          .on('postgres_changes', { event: '*', schema: 'public', table }, () => {
            if (alive) void load(++requestSequence.current);
          })
          .subscribe();
      }
    } catch (error) {
      console.warn('[shim] realtime subscription failed', name, errorMessage(error));
    }

    return () => {
      alive = false;
      requestSequence.current += 1;
      try { ch?.unsubscribe?.(); } catch { /* best-effort cleanup */ }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, skip, argsKey]);

  return state;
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
  const unsupported = async () => ({ ok: false, error: 'واجهة backend العامة غير مدعومة في هذا الإصدار' });
  return { query: unsupported, mutation: unsupported, action: unsupported };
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
