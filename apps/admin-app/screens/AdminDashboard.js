import { useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, Alert, TextInput, ScrollView } from 'react-native';
import { checkIsAdmin, adminLogin, adminLogout, getConfigError } from '../lib/adminGuard';
import { safeSelect } from '../lib/safeApi';
import { ui, C } from '../lib/ui';

function StatCard({ label, value, color }) {
  return (
    <View style={ui.statCard}>
      <Text style={ui.statLabel}>{label}</Text>
      <Text style={[ui.statValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

export default function AdminDashboard() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [checked, setChecked] = useState(false);
  const [status, setStatus] = useState('جاهز');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState(null);
  const [user, setUser] = useState(null);

  useEffect(() => { init(); }, []);

  async function init() {
    const cfg = getConfigError();
    if (cfg) { setStatus('إعدادات Supabase غير مكتملة'); setChecked(true); return; }
    try {
      const res = await checkIsAdmin();
      if (res.ok) { setIsAdmin(true); setUser(res.user); setStatus('متصل - Supabase'); await loadStats(); }
      else {
        if (res.reason === 'OFFLINE') setStatus('وضع Offline - تعذر الاتصال');
        else if (res.reason === 'NO_SESSION') setStatus('يرجى تسجيل الدخول');
        else if (res.reason === 'NOT_ADMIN') setStatus('هذا الحساب ليس أدمن');
        else setStatus(res.error || 'غير مسجل');
      }
    } catch (e) { setStatus('تعذر التحقق من الجلسة'); }
    finally { setChecked(true); }
  }

  async function loadStats() {
    try {
      const [ads, offers, profiles, orders, logs] = await Promise.all([
        safeSelect('ads', { select: 'id,status,created_at', limit: 500 }).catch(() => []),
        safeSelect('offers', { select: 'id,status,created_at', limit: 500 }).catch(() => []),
        safeSelect('profiles', { select: 'id,role,status,created_at', limit: 1000 }).catch(() => []),
        safeSelect('orders', { select: 'id,status,created_at', limit: 500 }).catch(() => []),
        safeSelect('publishing_logs', { select: 'id,status,created_at', order: { col: 'created_at', ascending: false }, limit: 20 }).catch(() => []),
      ]);
      const now = Date.now();
      const day = 24 * 60 * 60 * 1000;
      const inLast = (arr, ms) => (arr || []).filter((x) => x?.created_at && (now - new Date(x.created_at).getTime()) <= ms).length;
      setStats({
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
      setStatus('متصل - Supabase');
    } catch (e) {
      setStatus('متصل جزئياً (تعذر تحميل بعض الإحصائيات)');
    }
  }

  async function handleLogin() {
    if (loading) return;
    if (!email.trim() || !password) { Alert.alert('تنبيه', 'أدخل البريد وكلمة المرور'); return; }
    setLoading(true);
    try {
      const res = await adminLogin(email.trim(), password);
      setIsAdmin(true);
      setUser(res.user);
      setPassword('');
      setStatus('متصل - Supabase');
      await loadStats();
    } catch (e) {
      const msg = String(e?.message || e);
      if (msg.includes('NOT_ADMIN')) Alert.alert('رفض الدخول', 'هذا الحساب ليس حساب أدمن.');
      else if (msg.includes('Invalid login credentials')) Alert.alert('فشل الدخول', 'البريد أو كلمة المرور غير صحيحة.');
      else if (msg.toLowerCase().includes('email not confirmed')) Alert.alert('فشل الدخول', 'البريد لم يتم تأكيده في Supabase. فعّل الحساب أو عطّل شرط تأكيد البريد.');
      else if (msg.toLowerCase().includes('fetch') || msg.includes('Network request failed')) Alert.alert('تعذر الاتصال', 'لا يمكن الوصول إلى Supabase حالياً. تحقق من الإنترنت ثم حاول مرة أخرى.');
      else Alert.alert('تعذر الدخول', msg);
    } finally { setLoading(false); }
  }

  if (!checked) return <View style={[ui.screen, { justifyContent: 'center', alignItems: 'center' }]}><ActivityIndicator size="large" color={C.gold400} /><Text style={[ui.body, { marginTop: 10 }]}>جارٍ التحقق...</Text></View>;

  if (!isAdmin) {
    return (
      <ScrollView style={ui.scroll} contentContainerStyle={{ flexGrow: 1, padding: 20, justifyContent: 'center' }}>
        <View style={ui.header}>
          <Text style={ui.headerTitle}>دخول الإدارة</Text>
          <Text style={ui.headerSub}>Supabase Auth — حساب أدمن فقط</Text>
        </View>
        <Text style={[getConfigError() ? ui.error : ui.ok, { marginBottom: 10 }]}>{getConfigError() || 'إعدادات Supabase موجودة'}</Text>
        <TextInput style={ui.input} placeholder="بريد الأدمن" placeholderTextColor={C.textMuted} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <TextInput style={ui.input} placeholder="كلمة المرور" placeholderTextColor={C.textMuted} secureTextEntry value={password} onChangeText={setPassword} />
        <Pressable onPress={handleLogin} disabled={loading} style={[ui.btnGold, { opacity: loading ? 0.6 : 1 }]}>
          <Text style={ui.btnGoldText}>{loading ? 'جارٍ الدخول...' : 'دخول'}</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.header}>
        <Text style={ui.headerTitle}>لوحة تحكم ViP Yemen</Text>
        <Text style={ui.headerSub}>{user?.name || ''} {user?.email ? `(${user.email})` : ''}</Text>
        <Text style={[ui.muted, { marginTop: 6 }]}>الحالة: {status}</Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        <Pressable onPress={loadStats} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>تحديث</Text></Pressable>
        <Pressable onPress={async () => { await adminLogout(); setIsAdmin(false); setStats(null); setStatus('تم تسجيل الخروج'); }} style={[ui.dangerBtn, { flex: 1, justifyContent: 'center', alignItems: 'center' }]}><Text style={ui.dangerBtnText}>تسجيل خروج</Text></Pressable>
      </View>

      <View style={ui.statGrid}>
        <StatCard label="المستخدمون" value={stats?.users ?? '—'} />
        <StatCard label="جدد (7 أيام)" value={stats?.usersNew7 ?? '—'} color={C.success} />
        <StatCard label="الإعلانات" value={stats?.ads ?? '—'} />
        <StatCard label="الإعلانات النشطة" value={stats?.adsActive ?? '—'} color={C.success} />
        <StatCard label="العروض" value={stats?.offers ?? '—'} />
        <StatCard label="العروض المنشورة" value={stats?.offersPublished ?? '—'} color={C.success} />
        <StatCard label="الطلبات" value={stats?.orders ?? '—'} />
        <StatCard label="طلبات جديدة" value={stats?.ordersNew ?? '—'} color={C.warning} />
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>آخر سجلات النشر</Text>
        {(stats?.logs || []).length === 0 ? <Text style={ui.muted}>لا توجد سجلات بعد.</Text> : (stats.logs || []).slice(0, 8).map((l) => (
          <View key={String(l.id)} style={ui.row}>
            <Text style={{ color: C.textTitle, fontWeight: '700' }}>{l.action} — {l.entity_type}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{l.channel} • {l.status} • {l.created_at ? new Date(l.created_at).toLocaleString() : ''}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
