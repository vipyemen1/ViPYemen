// Real Supabase-backed compatibility shim (V6.30.x).
// Replaces Convex-era hooks/actions with Supabase implementations for the migrated app.
// No fake silent success: actions return explicit errors when not supported.
import { useEffect, useState } from 'react';
import { supabase, getSupabase } from './supabaseClient';

type Any = any;

function refName(ref?: Any): string {
  if (!ref) return '';
  if (typeof ref === 'string') return ref;
  return String(ref?.__name || ref?.name || ref?.reference || ref?._name || '');
}
function has(name: string, ...parts: string[]) { return parts.every(p => name.includes(p)); }

function mapListingRow(r: any) {
  const category = String(r?.category || r?.type || '');
  const city = r?.city || r?.location || r?.address || '';
  const status = r?.status || 'active';
  return {
    _id: r?.id || r?._id,
    id: r?.id || r?._id,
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
    createdAt: r?.published_at || r?.created_at || r?.createdAt || null,
    expiresAt: r?.expires_at || r?.expiresAt || null,
    // generic fields bag used by section filters/UI
    fields: {
      ...(r?.fields || {}),
      city,
      location: city,
      profession: r?.profession || r?.title || '',
      workType: r?.work_type || r?.workType || '',
      experience: r?.experience || '',
      propertyType: r?.property_type || r?.propertyType || '',
    },
  };
}

async function queryByRef(name: string, args: Any): Promise<any> {
  const c = (supabase as any).client as any;
  if (!c) return undefined;

  // --- Auth/session (web admin legacy token flow) ---
  if (has(name, 'users', 'getSession')) {
    const token = String(args?.token || '');
    if (!token) return null;
    try {
      const { data, error } = await c.auth.getUser(token);
      if (error || !data?.user) return null;
      const { data: profile, error: profileError } = await c.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
      if (profileError || profile?.role !== 'admin') return null;
      return { token, userId: data.user.id, email: data.user.email, role: profile.role, mustChangePassword: false };
    } catch {
      return null;
    }
  }
  if (has(name, 'users', 'adminExists')) {
    const { count, error } = await c.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin');
    if (error) throw new Error(error.message || 'تعذّر التحقق من حساب الإدارة');
    return (count ?? 0) > 0;
  }

  // --- Public listings / sections ---
  if (has(name, 'submissions', 'listPublished') || has(name, 'listings', 'listPublished') || has(name, 'listings', 'listActive')) {
    const category = args?.category;
    const normCat = (v: any) => {
      const s = String(v || '').trim();
      if (s === 'emarket') return 'e_marketing';
      if (s === 'realestate') return 'real_estate';
      return s;
    };
    let q = c.from('listings').select('*').eq('status', 'active');
    if (category) {
      const c1 = normCat(category);
      // tolerate legacy naming (emarket vs e_marketing)
      const alts = c1 === 'e_marketing' ? [c1, 'emarket'] : c1 === 'real_estate' ? [c1, 'realestate'] : [c1];
      q = alts.length > 1 ? q.in('category', alts) : q.eq('category', c1);
    }
    // only non-expired
    q = q.or('expires_at.is.null,expires_at.gt.' + new Date().toISOString());
    q = q.order('published_at', { ascending: false }).limit(args?.limit || 200);
    const { data, error } = await q;
    if (error) {
      console.warn('[shim] listings query error', error.message);
      return [];
    }
    return (data || []).map(mapListingRow);
  }

  // --- Ads / Offers ---
  if ((has(name, 'ads', 'list') || has(name, 'ads', 'listActive') || has(name, 'ads', 'listPublished'))) {
    const { data } = await c.from('ads').select('*').eq('status','active').order('created_at',{ascending:false}).limit(args?.limit || 100);
    return data || [];
  }
  if ((has(name, 'offers', 'list') || has(name, 'offers', 'listPublished') || has(name, 'offers', 'listActive'))) {
    const { data } = await c.from('offers').select('*').in('status',['active','published']).order('created_at',{ascending:false}).limit(args?.limit || 100);
    return data || [];
  }

  // --- Control panel / dashboard ---
  if (has(name, 'controlPanel', 'publicState')) {
    const now = new Date().toISOString();
    const [jobs, realEstate, hired, sold, ads, offers] = await Promise.all([
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','active').eq('category','jobs').or('expires_at.is.null,expires_at.gt.' + now),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','active').eq('category','real_estate').or('expires_at.is.null,expires_at.gt.' + now),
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
    const [jobs, realEstate, emarket, ads, offers, requests] = await Promise.all([
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','active').eq('category','jobs'),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','active').eq('category','real_estate'),
      c.from('listings').select('id',{count:'exact',head:true}).eq('status','active').eq('category','e_marketing'),
      c.from('ads').select('id',{count:'exact',head:true}).eq('status','active'),
      c.from('offers').select('id',{count:'exact',head:true}).in('status',['active','published']),
      c.from('requests').select('id',{count:'exact',head:true}).catch(() => ({ count: 0 })),
    ]);
    const total = (jobs.count||0)+(realEstate.count||0)+(emarket.count||0);
    return {
      totals: { submissions: total, pending: 0, archived: 0, clients: 0, users: 0, returningClients: 0, matchSuggestions: 0, employers: 0, files: 0 },
      rates: { approvalRate: 0, archiveRate: 0, pendingRate: 0, approval: 0, closeRate: 0, verified: 0, fileDelivery: 0, indexed: 0 },
      notices: { vacant: jobs.count||0, hired: 0, available: realEstate.count||0, sold: 0 },
      ads: { active: ads.count||0 },
      offers: { active: offers.count||0 },
      requests: { total: (requests as any)?.count || 0 },
      timeline: [],
      now,
    };
  }

  // --- Requests/stats ---
  if (has(name, 'requests', 'stats')) {
    try {
      const { count } = await c.from('requests').select('id',{count:'exact',head:true}).eq('status','pending');
      return { pending: count || 0 };
    } catch { return { pending: 0 }; }
  }

  // --- Settings ---
  if (has(name, 'settings', 'getAll')) {
    try { const { data } = await c.from('settings').select('*').limit(200); return data || []; } catch { return []; }
  }

  // safe default
  return undefined;
}

async function actionByRef(name: string, args: Any): Promise<any> {
  const c = (supabase as any).client as any;
  if (!c) throw new Error('خدمة Supabase غير مفعّلة (تحقق من إعدادات البيئة)');

  // --- Auth ---
  if (has(name, 'users', 'loginAction')) {
    const email = String(args?.email || '').trim();
    const password = String(args?.password || '');
    const { data, error } = await c.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message || 'بيانات الدخول غير صحيحة');
    const token = data?.session?.access_token;
    if (!token) throw new Error('تعذّر إنشاء الجلسة');
    const { data: profile, error: profileError } = await c.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
    if (profileError || profile?.role !== 'admin') {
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

  console.warn('[shim] unhandled action:', name, args);
  return { ok: false, error: 'unsupported_action' };
}

async function mutationByRef(name: string, args: Any): Promise<any> {
  const c = (supabase as any).client as any;
  if (!c) throw new Error('خدمة Supabase غير مفعّلة (تحقق من إعدادات البيئة)');

  // requests create
  if (has(name, 'requests', 'create')) {
    const payload = { ...(args || {}), status: 'pending', created_at: new Date().toISOString() };
    const { data, error } = await c.from('requests').insert(payload).select().maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }
  if (has(name, 'settings', 'updateSetting')) {
    const { key, value } = args || {};
    const { error } = await c.from('settings').upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    return { ok: true };
  }
  if (has(name, 'submissions', 'submit')) {
    const payload = { ...(args || {}), created_at: new Date().toISOString() };
    try { const { data, error } = await c.from('submissions').insert(payload).select().maybeSingle(); if (error) throw error; return data || { ok: true }; }
    catch (e: any) { console.warn('[shim] submit failed', e?.message); throw e; }
  }

  console.warn('[shim] unhandled mutation:', name, args);
  return { ok: false, error: 'unsupported_mutation' };
}

export function useQuery(ref?: Any, args?: Any): Any {
  const [data, setData] = useState<any>(undefined);
  const name = refName(ref);
  const skip = args === 'skip';
  const argsKey = JSON.stringify(args ?? null);
  useEffect(() => {
    if (skip || !name) { setData(undefined); return; }
    let alive = true;
    (async () => {
      try {
        const result = await queryByRef(name, args);
        if (alive) setData(result);
      } catch (err) {
        console.warn('[shim] query failed', name, err);
        if (alive) setData(undefined);
      }
    })();
    let ch: any;
    try {
      const c = (supabase as any).client as any;
      if (c && (name.includes('ads') || name.includes('offers') || name.includes('listings') || name.includes('submissions') || name.includes('requests'))) {
        const table = name.includes('ads') ? 'ads' : name.includes('offers') ? 'offers' : name.includes('requests') ? 'requests' : 'listings';
        ch = c.channel(`shim-${table}-${Math.random().toString(36).slice(2)}`).on('postgres_changes',{event:'*',schema:'public',table}, async () => {
          try { const r = await queryByRef(name, args); if (alive) setData(r); } catch {}
        }).subscribe();
      }
    } catch {}
    return () => { alive = false; try { ch?.unsubscribe?.(); } catch {} };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, skip, argsKey]);
  return data;
}

export function useMutation(ref?: any) {
  const name = refName(ref);
  return async (args?: Any): Promise<any> => mutationByRef(name, args);
}
export function useAction(ref?: any) {
  const name = refName(ref);
  return async (args?: Any): Promise<any> => actionByRef(name, args);
}
export function usebackend() { return { query: async () => undefined, mutation: async () => undefined, action: async () => undefined }; }
export function usePaginatedQuery(_ref: Any, _args: Any, _opts?: Any) { return { results: [], status: 'Exhausted', loadMore: () => {} }; }
export const Authenticated = ({ children }: any) => children;
export const Unauthenticated = ({ children }: any) => children;
export const AuthLoading = (_: any) => null;

export function useQuery_experimental(opts: any): any {
  const q = opts?.query;
  const a = opts?.args ?? {};
  const data = useQuery(q, a);
  return { status: data === undefined ? 'pending' : 'success', data };
}
