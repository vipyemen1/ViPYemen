import { useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, ScrollView } from 'react-native';
import { checkIsAdmin, adminLogout, getConfigError } from '../lib/adminGuard';
import { safeSelect } from '../lib/safeApi';
import { useLiveRefresh } from '../lib/useLive';
import { ui, C } from '../lib/ui';

/**
 * نظرة عامة — port of web AdminOverview (api.submissions.getAdminStats +
 * api.submissions.listAll + ads/offers/profiles/publishing_logs).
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

export default function AdminDashboard() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [checked, setChecked] = useState(false);
  const [status, setStatus] = useState('جاهز');
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState([]);
  const [user, setUser] = useState(null);

  useEffect(() => { init(); }, []);
  useLiveRefresh(loadStats, ['listings', 'ads', 'offers', 'profiles', 'publishing_logs', 'notifications'], { pollMs: 30000 });

  async function init() {
    const cfg = getConfigError();
    if (cfg) { setStatus('إعدادات Supabase غير مكتملة'); setChecked(true); return; }
    try {
      const res = await checkIsAdmin();
      if (res.ok) { setIsAdmin(true); setUser(res.user); setStatus('متصل - Supabase'); await loadStats(); }
      else if (res.reason === 'OFFLINE') setStatus('وضع Offline - تعذر الاتصال');
      else if (res.reason === 'NO_SESSION') setStatus('يرجى تسجيل الدخول');
      else if (res.reason === 'NOT_ADMIN') setStatus('هذا الحساب ليس أدمن');
      else setStatus(res.error || 'غير مسجل');
    } catch { setStatus('تعذر التحقق من الجلسة'); }
    finally { setChecked(true); }
  }

  async function loadStats() {
    setLoading(true);
    try {
      const [listings, ads, offers, profiles, orders, logs] = await Promise.all([
        safeSelect('listings', { select: 'id,category,status,origin,created_at', limit: 5000 }).catch(() => []),
        safeSelect('ads', { select: 'id,status,created_at', limit: 500 }).catch(() => []),
        safeSelect('offers', { select: 'id,status,created_at', limit: 500 }).catch(() => []),
        safeSelect('profiles', { select: 'id,role,status,created_at', limit: 1000 }).catch(() => []),
        safeSelect('orders', { select: 'id,status,created_at', limit: 500 }).catch(() => []),
        safeSelect('publishing_logs', { select: 'id,action,entity_type,channel,status,created_at', order: { col: 'created_at', ascending: false }, limit: 20 }).catch(() => []),
      ]);
      const now = Date.now();
      const day = 24 * 60 * 60 * 1000;
      const inLast = (arr, ms) => (arr || []).filter((x) => x?.created_at && (now - new Date(x.created_at).getTime()) <= ms).length;
      const userListings = (listings || []).filter((l) => l.origin === 'user');
      const byStatus = {};
      const byCategory = {};
      for (const l of userListings) {
        byStatus[l.status] = (byStatus[l.status] || 0) + 1;
        byCategory[l.category] = (byCategory[l.category] || 0) + 1;
      }
      const total = userListings.length;
      const pending = byStatus.pending_review || 0;
      const archived = byStatus.archived || 0;
      const published = Math.max(0, total - pending - archived);
      setStats({
        total, pending, archived, published,
        approvalRate: total ? Math.round((published / total) * 100) : 0,
        pendingRate: total ? Math.round((pending / total) * 100) : 0,
        archiveRate: Math.round((archived / (total || 1)) * 100),
        byStatus, byCategory,
        users: (profiles || []).length,
        usersNew7: inLast(profiles, 7 * day),
        ads: (ads || []).length,
        adsActive: (ads || []).filter((a) => a.status === 'active').length,
        offers: (offers || []).length,
        offersPublished: (offers || []).filter((o) => o.status === 'published').length,
        orders: (orders || []).length,
        ordersNew: (orders || []).filter((o) => o.status === 'new').length,
        logs: logs || [],
      });
      setRecent(userListings.slice(0, 10));
      setStatus('متصل - Supabase');
    } catch { setStatus('متصل جزئياً (تعذر تحميل بعض الإحصائيات)'); }
    finally { setLoading(false); }
  }

  if (!checked) return <View style={[ui.screen, { justifyContent: 'center', alignItems: 'center' }]}><ActivityIndicator size="large" color={C.gold400} /><Text style={[ui.body, { marginTop: 10 }]}>جارٍ التحقق...</Text></View>;

  if (!isAdmin) {
    return (
      <ScrollView style={ui.scroll} contentContainerStyle={{ flexGrow: 1, padding: 20, justifyContent: 'center' }}>
        <View style={ui.header}>
          <Text style={ui.headerTitle}>نظرة عامة</Text>
          <Text style={ui.headerSub}>سجّل الدخول من شاشة الدخول لعرض الإحصائيات.</Text>
        </View>
        <Text style={[getConfigError() ? ui.error : ui.ok, { marginBottom: 10 }]}>{getConfigError() || status}</Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.header}>
        <Text style={ui.headerTitle}>لوحة تحكم ViP Yemen</Text>
        <Text style={ui.headerSub}>{user?.email || ''}</Text>
        <Text style={[ui.muted, { marginTop: 6 }]}>الحالة: {status}</Text>
      </View>

      <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 12 }}>
        <Pressable onPress={loadStats} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
        <Pressable onPress={async () => { await adminLogout(); setIsAdmin(false); setStats(null); setStatus('تم تسجيل الخروج'); }} style={[ui.dangerBtn, { flex: 1, justifyContent: 'center', alignItems: 'center' }]}><Text style={ui.dangerBtnText}>تسجيل خروج</Text></Pressable>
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

      <View style={ui.card}>
        <Text style={ui.h2}>أحدث الطلبات</Text>
        {recent.length === 0 ? <Text style={ui.muted}>لا توجد طلبات.</Text> : recent.map((l) => (
          <View key={String(l.id)} style={ui.row}>
            <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{l.title || l.id}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{CATEGORY_LABELS[l.category] || l.category} • {STATUS_LABELS[l.status] || l.status} • {l.created_at ? new Date(l.created_at).toLocaleDateString() : ''}</Text>
          </View>
        ))}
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
    </ScrollView>
  );
}
