import { useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, Alert, TextInput, ScrollView } from 'react-native';
import { checkIsAdmin, adminLogin, adminLogout } from '../lib/adminGuard';
import { convexQuery } from '../lib/convexApi';
import { getConvexUrl } from '../lib/convexApi';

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
    try {
      const res = await checkIsAdmin();
      if (res.ok) { setIsAdmin(true); setUser(res.user); setStatus(res.offline ? 'offline - جلسة محلية' : 'متصل - Convex'); await loadStats(res.token); }
      else { setStatus(res.reason === 'OFFLINE' ? 'offline - لا يوجد اتصال' : 'غير مسجل'); }
    } catch { setStatus('غير مسجل'); }
    finally { setChecked(true); }
  }

  async function loadStats(token) {
    try {
      const [offers, ads] = await Promise.all([
        convexQuery('offers:listAll', { token }).catch(() => []),
        convexQuery('ads:listAll', { token }).catch(() => []),
      ]);
      const o = Array.isArray(offers) ? offers : [];
      const a = Array.isArray(ads) ? ads : [];
      setStats({
        offers: o.length,
        offersPublished: o.filter(x => x.status === 'published').length,
        ads: a.length,
        adsActive: a.filter(x => x.status === 'active').length,
      });
      setStatus('متصل - Convex');
    } catch (e) {
      setStatus('متصل جزئياً (تعذر تحميل الإحصائيات)');
    }
  }

  async function handleLogin() {
    if (loading) return;
    if (!email.trim() || !password) { Alert.alert('تنبيه', 'أدخل البريد وكلمة المرور'); return; }
    setLoading(true);
    try {
      const res = await adminLogin(email.trim(), password);
      setIsAdmin(true);
      setUser(res);
      setPassword('');
      setStatus('متصل - Convex');
      await loadStats(res.token);
    } catch (e) {
      const msg = String(e?.message || e);
      if (e?.code === '2FA_REQUIRED') Alert.alert('التحقق بخطوتين', 'هذا الحساب مفعّل عليه 2FA. أكمل الدخول من لوحة الويب ثم استخدم التطبيق، أو عطّل 2FA مؤقتاً.');
      else if (msg.includes('Network request failed') || msg.includes('fetch')) Alert.alert('تعذر الاتصال', 'لا يمكن الوصول لخادم Convex الآن. تحقق من الإنترنت وحاول مرة أخرى.');
      else Alert.alert('فشل الدخول', msg);
    } finally { setLoading(false); }
  }

  if (!checked) return <View style={{flex:1,justifyContent:'center',alignItems:'center'}}><ActivityIndicator size="large" /><Text style={{marginTop:10}}>جارٍ التحقق...</Text></View>;

  if (!isAdmin) {
    return (
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 20, justifyContent: 'center', backgroundColor: '#fff' }}>
        <Text style={{ fontSize: 22, fontWeight: 'bold', textAlign: 'center' }}>دخول الإدارة</Text>
        <Text style={{ textAlign: 'center', marginVertical: 10, color: '#666' }}>تطبيق إداري خاص — متصل بنفس Backend (Convex) الذي يقرأ منه تطبيق المستخدمين</Text>
        <Text style={{ textAlign: 'center', marginBottom: 10, color: '#1a7f37', fontSize: 12 }}>الخادم: {getConvexUrl()}</Text>
        <TextInput style={S.input} placeholder="بريد الأدمن" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <TextInput style={S.input} placeholder="كلمة المرور" secureTextEntry value={password} onChangeText={setPassword} />
        <Pressable onPress={handleLogin} disabled={loading} style={{ backgroundColor: loading ? '#999' : '#0b57d0', padding: 14, borderRadius: 10 }}>
          <Text style={{ color: '#fff', textAlign: 'center', fontWeight: 'bold' }}>{loading ? 'جارٍ الدخول...' : 'دخول'}</Text>
        </Pressable>
        <Text style={{ marginTop: 14, color: '#666', fontSize: 12, textAlign: 'center' }}>لا يستخدم WebView. اتصال مباشر بـ Convex API.</Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, padding: 16, backgroundColor: '#fff' }} contentContainerStyle={{ paddingBottom: 30 }}>
      <Text style={{ fontSize: 22, fontWeight: 'bold' }}>لوحة تحكم ViP Yemen</Text>
      <Text style={{ color:'#666', marginTop:4 }}>{user?.email || ''}</Text>
      <Text style={{ backgroundColor: status.includes('offline') ? '#fff3cd' : '#d1fadf', padding: 10, marginVertical: 10, borderRadius: 8 }}>الحالة: {status}</Text>

      <View style={{ flexDirection:'row', gap:8, marginBottom: 12 }}>
        <Pressable onPress={async () => { const r = await checkIsAdmin(); if (r.ok) await loadStats(r.token); else setStatus('الجلسة منتهية'); }} style={{ backgroundColor:'#111827', padding:10, borderRadius:8, flex:1 }}><Text style={{color:'#fff',textAlign:'center'}}>تحديث</Text></Pressable>
        <Pressable onPress={async () => { await adminLogout(); setIsAdmin(false); setStats(null); setStatus('تم تسجيل الخروج'); }} style={{ backgroundColor:'#dc2626', padding:10, borderRadius:8, flex:1 }}><Text style={{color:'#fff',textAlign:'center'}}>تسجيل خروج</Text></Pressable>
      </View>

      <View style={{ backgroundColor:'#f8fafc', borderRadius:12, padding:14, borderWidth:1, borderColor:'#e5e7eb' }}>
        <Text style={{ fontWeight:'700', marginBottom:8 }}>ملخص</Text>
        <Text>العروض: {stats?.offers ?? '—'} (منشور: {stats?.offersPublished ?? '—'})</Text>
        <Text style={{ marginTop:6 }}>الإعلانات: {stats?.ads ?? '—'} (نشط: {stats?.adsActive ?? '—'})</Text>
      </View>

      <Text style={{ marginTop: 16, color:'#666', fontSize: 12, lineHeight: 18 }}>
        ملاحظة: النشر من هنا يكتب إلى Convex مباشرة، لذلك يظهر فوراً في تطبيق المستخدمين (نفس المصدر).
      </Text>
    </ScrollView>
  );
}
const S = { input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, marginBottom: 10 } };
