import { useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, Alert, TextInput, ScrollView } from 'react-native';
import { checkIsAdmin, adminLogin, adminLogout, getConfigError } from '../lib/adminGuard';
import { safeSelect } from '../lib/safeApi';

function StatCard({ label, value, color }) {
  return (
    <View style={{ flex:1, minWidth:'45%', backgroundColor:'#fff', borderRadius:14, padding:14, borderWidth:1, borderColor:'#E7EAF0', marginBottom:10 }}>
      <Text style={{ color:'#607080', fontSize:12 }}>{label}</Text>
      <Text style={{ color: color || '#0B1B2B', fontSize:24, fontWeight:'bold', marginTop:6 }}>{value}</Text>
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
        safeSelect('ads', { select:'id,status,created_at', limit:500 }).catch(()=>[]),
        safeSelect('offers', { select:'id,status,created_at', limit:500 }).catch(()=>[]),
        safeSelect('profiles', { select:'id,role,status,created_at', limit:1000 }).catch(()=>[]),
        safeSelect('orders', { select:'id,status,created_at', limit:500 }).catch(()=>[]),
        safeSelect('publishing_logs', { select:'id,status,created_at', order:{col:'created_at',ascending:false}, limit:20 }).catch(()=>[]),
      ]);
      const now = Date.now();
      const day = 24*60*60*1000;
      const inLast = (arr, ms) => (arr||[]).filter(x => x?.created_at && (now - new Date(x.created_at).getTime()) <= ms).length;
      setStats({
        users: (profiles||[]).length,
        usersNew7: inLast(profiles, 7*day),
        ads: (ads||[]).length,
        adsActive: (ads||[]).filter(a=>a.status==='active').length,
        offers: (offers||[]).length,
        offersPublished: (offers||[]).filter(o=>o.status==='published').length,
        orders: (orders||[]).length,
        ordersNew: (orders||[]).filter(o=>o.status==='new').length,
        logs: logs||[],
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

  if (!checked) return <View style={{flex:1,justifyContent:'center',alignItems:'center'}}><ActivityIndicator size="large" /><Text style={{marginTop:10}}>جارٍ التحقق...</Text></View>;

  if (!isAdmin) {
    return (
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 20, justifyContent: 'center', backgroundColor: '#F6F7FB' }}>
        <View style={{ backgroundColor:'#0B1B2B', borderRadius:16, padding:20, marginBottom:16 }}>
          <Text style={{ fontSize: 24, fontWeight: 'bold', textAlign: 'center', color:'#F5D76E' }}>دخول الإدارة</Text>
          <Text style={{ textAlign: 'center', marginTop: 10, color: '#D7E2F0' }}>Supabase Auth — حساب أدمن فقط</Text>
        </View>
        <Text style={{ textAlign: 'center', marginBottom: 10, color: getConfigError() ? '#b42318' : '#1a7f37', fontSize: 12 }}>{getConfigError() || 'إعدادات Supabase موجودة'}</Text>
        <TextInput style={S.input} placeholder="بريد الأدمن" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <TextInput style={S.input} placeholder="كلمة المرور" secureTextEntry value={password} onChangeText={setPassword} />
        <Pressable onPress={handleLogin} disabled={loading} style={{ backgroundColor: loading ? '#999' : '#D4AF37', padding: 14, borderRadius: 10 }}>
          <Text style={{ color: '#0B1B2B', textAlign: 'center', fontWeight: 'bold' }}>{loading ? 'جارٍ الدخول...' : 'دخول'}</Text>
        </Pressable>
        <Text style={{ marginTop: 14, color: '#666', fontSize: 12, textAlign: 'center' }}>الاتصال المباشر: Supabase فقط. بدون WebView وبدون GitHub.</Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, padding: 16, backgroundColor: '#F6F7FB' }} contentContainerStyle={{ paddingBottom: 30 }}>
      <View style={{ backgroundColor:'#0B1B2B', borderRadius:16, padding:16, marginBottom:12 }}>
        <Text style={{ fontSize: 22, fontWeight: 'bold', color:'#F5D76E' }}>لوحة تحكم ViP Yemen</Text>
        <Text style={{ color:'#D7E2F0', marginTop:4 }}>{user?.name || ''} {user?.email ? `(${user.email})` : ''}</Text>
        <Text style={{ color:'#9FB3C8', marginTop:6, fontSize:12 }}>الحالة: {status}</Text>
      </View>

      <View style={{ flexDirection:'row', gap:8, marginBottom: 12 }}>
        <Pressable onPress={loadStats} style={{ backgroundColor:'#0B1B2B', padding:10, borderRadius:8, flex:1 }}><Text style={{color:'#F5D76E',textAlign:'center',fontWeight:'700'}}>تحديث</Text></Pressable>
        <Pressable onPress={async () => { await adminLogout(); setIsAdmin(false); setStats(null); setStatus('تم تسجيل الخروج'); }} style={{ backgroundColor:'#b42318', padding:10, borderRadius:8, flex:1 }}><Text style={{color:'#fff',textAlign:'center',fontWeight:'700'}}>تسجيل خروج</Text></Pressable>
      </View>

      <View style={{ flexDirection:'row', flexWrap:'wrap', justifyContent:'space-between' }}>
        <StatCard label="المستخدمون" value={stats?.users ?? '—'} />
        <StatCard label="جدد (7 أيام)" value={stats?.usersNew7 ?? '—'} color="#1a7f37" />
        <StatCard label="الإعلانات" value={stats?.ads ?? '—'} />
        <StatCard label="الإعلانات النشطة" value={stats?.adsActive ?? '—'} color="#1a7f37" />
        <StatCard label="العروض" value={stats?.offers ?? '—'} />
        <StatCard label="العروض المنشورة" value={stats?.offersPublished ?? '—'} color="#1a7f37" />
        <StatCard label="الطلبات" value={stats?.orders ?? '—'} />
        <StatCard label="طلبات جديدة" value={stats?.ordersNew ?? '—'} color="#b45309" />
      </View>

      <View style={{ backgroundColor:'#fff', borderRadius:14, padding:14, borderWidth:1, borderColor:'#E7EAF0', marginTop:6 }}>
        <Text style={{ fontWeight:'700', marginBottom:8, color:'#0B1B2B' }}>آخر سجلات النشر</Text>
        {(stats?.logs||[]).length === 0 ? <Text style={{color:'#666'}}>لا توجد سجلات بعد.</Text> : (stats.logs||[]).slice(0,8).map((l) => (
          <View key={String(l.id)} style={{ paddingVertical:8, borderBottomWidth:1, borderColor:'#F0F2F5' }}>
            <Text style={{ color:'#0B1B2B', fontWeight:'600' }}>{l.action} — {l.entity_type}</Text>
            <Text style={{ color:'#666', fontSize:12 }}>{l.channel} • {l.status} • {l.created_at ? new Date(l.created_at).toLocaleString() : ''}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
const S = { input: { borderWidth: 1, borderColor: '#D7DCE5', backgroundColor:'#fff', borderRadius: 10, padding: 12, marginBottom: 10 } };
