import { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, FlatList } from 'react-native';
import { checkIsAdmin, adminLogout, getConfigError } from '../lib/adminGuard';
import { safeSelect } from '../lib/safeApi';
import { getSupabase } from '../lib/supabaseClient';
import { useCachedQuery } from '../lib/useQuery';
import { useLiveRefresh } from '../lib/useLive';
import { ui, C } from '../lib/ui';

/**
 * نظرة عامة — one bundled RPC (admin_home_bundle) + cached instant paint.
 * Falls back to small head-count queries if the RPC migration is not applied.
 */
function StatCard({ label, value, color }) {
  return (
    <View style={ui.statCard}>
      <Text style={ui.statLabel}>{label}</Text>
      <Text style={[ui.statValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

const CATEGORY_LABELS = {
  jobs: 'توظيف', real_estate: 'عقارات', realestate: 'عقارات',
  e_marketing: 'تسويق إلكتروني', emarket: 'تسويق إلكتروني', software: 'برمجيات',
};
const STATUS_LABELS = {
  pending_review: 'بانتظار المراجعة', active: 'منشور', archived: 'مؤرشف',
  blocked: 'محظور', sold: 'تم البيع', hired: 'تم التوظيف', expired: 'منتهي',
};

async function countOf(table, applyFilters = (q) => q) {
  try {
    let q = getSupabase().from(table).select('id', { count: 'exact', head: true });
    q = applyFilters(q);
    const { count } = await q;
    return count || 0;
  } catch { return 0; }
}

async function fetchBundle() {
  const sb = getSupabase();
  try {
    const { data, error } = await sb.rpc('admin_home_bundle');
    if (!error && data && typeof data === 'object') return data;
  } catch { /* fallback below */ }
  const [total, pending, archived, users, usersNew7, ads, adsActive, offers, offersPublished, orders, ordersNew, logs] = await Promise.all([
    countOf('listings', (q) => q.eq('origin', 'user')),
    countOf('listings', (q) => q.eq('origin', 'user').eq('status', 'pending_review')),
    countOf('listings', (q) => q.eq('origin', 'user').eq('status', 'archived')),
    countOf('profiles'),
    countOf('profiles', (q) => q.gte('created_at', new Date(Date.now() - 7 * 86400000).toISOString())),
    countOf('ads'),
    countOf('ads', (q) => q.eq('status', 'active')),
    countOf('offers'),
    countOf('offers', (q) => q.eq('status', 'published')),
    countOf('orders'),
    countOf('orders', (q) => q.eq('status', 'new')),
    safeSelect('publishing_logs', { select: 'id,action,entity_type,channel,status,created_at', order: { col: 'created_at', ascending: false }, limit: 20 }).catch(() => []),
  ]);
  const recent = await safeSelect('listings', {
    select: 'id,title,category,status,created_at',
    filters: [{ op: 'eq', col: 'origin', val: 'user' }],
    order: { col: 'created_at', ascending: false },
    limit: 10,
  }).catch(() => []);
  return {
    listings_total: total, listings_pending: pending, listings_archived: archived,
    by_status: {}, by_category: {}, users, users_new7: usersNew7,
    ads, ads_active: adsActive, offers, offers_published: offersPublished,
    orders, orders_new: ordersNew, logs: logs || [], recent: recent || [],
  };
}

function buildStats(b) {
  const byStatus = b.by_status || {};
  const byCategory = b.by_category || {};
  const total = Number(b.listings_total) || 0;
  const pending = Number(b.listings_pending) || 0;
  const archived = Number(b.listings_archived) || 0;
  const published = Math.max(0, total - pending - archived);
  return {
    total, pending, archived, published,
    approvalRate: total ? Math.round((published / total) * 100) : 0,
    pendingRate: total ? Math.round((pending / total) * 100) : 0,
    archiveRate: Math.round((archived / (total || 1)) * 100),
    byStatus, byCategory,
    users: Number(b.users) || 0,
    usersNew7: Number(b.users_new7) || 0,
    ads: Number(b.ads) || 0,
    adsActive: Number(b.ads_active) || 0,
    offers: Number(b.offers) || 0,
    offersPublished: Number(b.offers_published) || 0,
    orders: Number(b.orders) || 0,
    ordersNew: Number(b.orders_new) || 0,
    logs: b.logs || [],
  };
}

export default function AdminDashboard() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [checked, setChecked] = useState(false);
  const [status, setStatus] = useState('جاهز');
  const [user, setUser] = useState(null);

  const query = useCachedQuery('dashboard:bundle', fetchBundle, { ttl: 30000, enabled: isAdmin, screen: 'dashboard' });
  const stats = useMemo(() => (query.data ? buildStats(query.data) : null), [query.data]);
  const recent = query.data?.recent || [];
  const loading = query.loading || query.refreshing;

  useEffect(() => { init(); }, []);
  useLiveRefresh(() => { if (isAdmin) query.reload(); }, ['listings', 'ads', 'offers', 'profiles', 'publishing_logs', 'notifications'], { pollMs: 90000 });

  async function init() {
    const cfg = getConfigError();
    if (cfg) { setStatus('إعدادات Supabase غير مكتملة'); setChecked(true); return; }
    try {
      const res = await checkIsAdmin();
      if (res.ok) { setIsAdmin(true); setUser(res.user); setStatus('متصل - Supabase'); }
      else if (res.reason === 'OFFLINE') setStatus('وضع Offline - تعذر الاتصال');
      else if (res.reason === 'NO_SESSION') setStatus('يرجى تسجيل الدخول');
      else if (res.reason === 'NOT_ADMIN') setStatus('هذا الحساب ليس أدمن');
      else setStatus(res.error || 'غير مسجل');
    } catch { setStatus('تعذر التحقق من الجلسة'); }
    finally { setChecked(true); }
  }

  if (!checked) return <View style={[ui.screen, { justifyContent: 'center', alignItems: 'center' }]}><ActivityIndicator size="large" color={C.gold400} /><Text style={[ui.body, { marginTop: 10 }]}>جارٍ التحقق...</Text></View>;

  if (!isAdmin) {
    return (
      <View style={{ flexGrow: 1, padding: 20, justifyContent: 'center' }}>
        <View style={ui.header}>
          <Text style={ui.headerTitle}>نظرة عامة</Text>
          <Text style={ui.headerSub}>سجّل الدخول من شاشة الدخول لعرض الإحصائيات.</Text>
        </View>
        <Text style={[getConfigError() ? ui.error : ui.ok, { marginBottom: 10 }]}>{getConfigError() || status}</Text>
      </View>
    );
  }

  const renderRecent = ({ item: l }) => (
    <View style={ui.card}>
      <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{l.title || l.id}</Text>
      <Text style={[ui.muted, { marginTop: 2 }]}>{CATEGORY_LABELS[l.category] || l.category} • {STATUS_LABELS[l.status] || l.status} • {l.created_at ? new Date(l.created_at).toLocaleDateString() : ''}</Text>
    </View>
  );

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={ui.content}
      data={recent}
      keyExtractor={(item) => String(item.id)}
      renderItem={renderRecent}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      removeClippedSubviews
      ListHeaderComponent={(
        <>
      <View style={ui.header}>
        <Text style={ui.headerTitle}>لوحة تحكم ViP Yemen</Text>
        <Text style={ui.headerSub}>{user?.email || ''}</Text>
        <Text style={[ui.muted, { marginTop: 6 }]}>الحالة: {query.error ? 'تعذر التحديث — البيانات المعروضة من الذاكرة' : status}</Text>
      </View>

      <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 12 }}>
        <Pressable onPress={query.reload} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
        <Pressable onPress={async () => { await adminLogout(); setIsAdmin(false); setStatus('تم تسجيل الخروج'); }} style={[ui.dangerBtn, { flex: 1, justifyContent: 'center', alignItems: 'center' }]}><Text style={ui.dangerBtnText}>تسجيل خروج</Text></Pressable>
      </View>

      <View style={ui.statGrid}>
        <StatCard label="إجمالي الطلبات" value={stats?.total ?? '—'} />
        <StatCard label="بانتظار المراجعة" value={stats?.pending ?? '—'} color={C.warning} />
        <StatCard label="منشورة" value={stats?.published ?? '—'} color={C.success} />
        <StatCard label="مؤرشفة" value={stats?.archived ?? '—'} />
        <StatCard label="نسبة القبول" value={stats ? `${stats.approvalRate}%` : '—'} color={C.success} />
        <StatCard label="نسبة الانتظار" value={stats ? `${stats.pendingRate}%` : '—'} color={C.warning} />
        <StatCard label="المستخدمون" value={stats?.users ?? '—'} />
        <StatCard label="جدد (7 أيام)" value={stats?.usersNew7 ?? '—'} color={C.success} />
        <StatCard label="الإعلانات النشطة" value={stats?.adsActive ?? '—'} />
        <StatCard label="العروض المنشورة" value={stats?.offersPublished ?? '—'} />
        <StatCard label="الطلبات" value={stats?.orders ?? '—'} />
        <StatCard label="طلبات جديدة" value={stats?.ordersNew ?? '—'} color={C.warning} />
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>حسب الحالة</Text>
        {stats && Object.keys(stats.byStatus).length ? Object.entries(stats.byStatus).map(([k, v]) => (
          <View key={k} style={ui.row}>
            <Text style={{ color: C.textTitle, fontWeight: '600', textAlign: 'right' }}>{STATUS_LABELS[k] || k}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{v}</Text>
          </View>
        )) : <Text style={ui.muted}>لا توجد بيانات.</Text>}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>حسب التصنيف</Text>
        {stats && Object.keys(stats.byCategory).length ? Object.entries(stats.byCategory).map(([k, v]) => (
          <View key={k} style={ui.row}>
            <Text style={{ color: C.textTitle, fontWeight: '600', textAlign: 'right' }}>{CATEGORY_LABELS[k] || k}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{v}</Text>
          </View>
        )) : <Text style={ui.muted}>لا توجد بيانات.</Text>}
      </View>

      <View style={[ui.card, { paddingVertical: 10 }]}>
        <Text style={ui.h2}>أحدث الطلبات ({recent.length})</Text>
        {recent.length === 0 ? <Text style={ui.muted}>لا توجد طلبات.</Text> : null}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>آخر سجلات النشر</Text>
        {(stats?.logs || []).length === 0 ? <Text style={ui.muted}>لا توجد سجلات بعد.</Text> : (stats.logs || []).slice(0, 8).map((l) => (
          <View key={String(l.id)} style={ui.row}>
            <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{l.action} — {l.entity_type}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{l.channel} • {l.status} • {l.created_at ? new Date(l.created_at).toLocaleString() : ''}</Text>
          </View>
        ))}
      </View>
        </>
      )}
    />
  );
}
