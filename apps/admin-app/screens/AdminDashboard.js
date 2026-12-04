import { useEffect, useState } from 'react';
import { View, Text, Pressable, FlatList, ActivityIndicator, Alert, TextInput, ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PocketBase from 'pocketbase';
import { checkIsAdmin, adminLogin, adminLogout, getPocketBaseUrl } from '../lib/adminGuard';

const CACHE_KEY = 'vipyemen_admin_cache_users';

export default function AdminDashboard() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [checked, setChecked] = useState(false);
  const [data, setData] = useState([]);
  const [status, setStatus] = useState('جاهز');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => { init(); }, []);

  async function init() {
    try {
      const res = await checkIsAdmin();
      if (res.ok) { setIsAdmin(true); await loadAdmin(); }
      else if (res.reason === 'NO_URL') setStatus('offline - لم يتم ضبط رابط السيرفر');
      else setIsAdmin(false);
    } catch {
      setIsAdmin(false);
    } finally {
      setChecked(true);
    }
  }

  async function loadAdmin() {
    try {
      const cached = await AsyncStorage.getItem(CACHE_KEY);
      if (cached) { setData(JSON.parse(cached)); setStatus('offline - من الجهاز'); }
    } catch {}

    const url = getPocketBaseUrl();
    if (!url) { setStatus('offline - لم يتم ضبط رابط السيرفر'); return; }
    try {
      const pb = new PocketBase(url);
      const records = await pb.collection('users').getList(1, 20, { requestKey: null });
      const items = Array.isArray(records?.items) ? records.items : [];
      setData(items);
      setStatus('متصل - PocketBase');
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(items));
    } catch (e) {
      setStatus('offline - يعمل من الجهاز (تحقق من السيرفر)');
    }
  }

  async function handleLogin() {
    if (loading) return;
    if (!email.trim() || !password) {
      Alert.alert('تنبيه', 'أدخل البريد وكلمة المرور أولاً');
      return;
    }
    setLoading(true);
    try {
      await adminLogin(email.trim(), password);
      setIsAdmin(true);
      setPassword('');
      await loadAdmin();
    } catch (e) {
      const msg = e?.message || '';
      if (msg === 'NO_URL') {
        Alert.alert('رابط السيرفر غير مضبوط', 'EXPO_PUBLIC_POCKETBASE_URL غير موجود. ضعه في إعدادات التطبيق/البيئة ثم أعد البناء.');
      } else if (msg.includes('Failed to authenticate') || e?.status === 400 || e?.status === 401) {
        Alert.alert('فشل الدخول', 'بيانات الدخول غير صحيحة أو الحساب ليس Superuser.');
      } else {
        Alert.alert('تعذر الاتصال', 'لا يمكن الوصول للسيرفر الآن. إذا كان Render نائماً افتحه ثم حاول مرة أخرى. تم إبقاء الوضع الآمن دون انهيار.');
      }
    } finally {
      setLoading(false);
    }
  }

  if (!checked) return <View style={{flex:1,justifyContent:'center',alignItems:'center'}}><ActivityIndicator size="large" /><Text style={{marginTop:10}}>جارٍ التحقق...</Text></View>;

  if (!isAdmin) {
    return (
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 20, justifyContent: 'center', backgroundColor: '#fff' }}>
        <Text style={{ fontSize: 22, fontWeight: 'bold', textAlign: 'center' }}>دخول الإدارة</Text>
        <Text style={{ textAlign: 'center', marginVertical: 10, color: '#666' }}>هذه الشاشة للمسؤولين فقط (PocketBase _superusers)</Text>
        <Text style={{ textAlign: 'center', marginBottom: 12, color: getPocketBaseUrl() ? '#1a7f37' : '#b42318' }}>
          {getPocketBaseUrl() ? 'رابط السيرفر مضبوط' : 'رابط السيرفر غير مضبوط'}
        </Text>
        <TextInput style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, marginBottom: 10 }} placeholder="بريد الأدمن" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <TextInput style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, marginBottom: 15 }} placeholder="كلمة المرور" secureTextEntry value={password} onChangeText={setPassword} />
        <Pressable onPress={handleLogin} disabled={loading} style={{ backgroundColor: loading ? '#999' : '#0b57d0', padding: 14, borderRadius: 10 }}>
          <Text style={{ color: '#fff', textAlign: 'center', fontWeight: 'bold' }}>{loading ? 'جارٍ الدخول...' : 'دخول'}</Text>
        </Pressable>
        <Text style={{ marginTop: 14, color: '#666', fontSize: 12, textAlign: 'center' }}>لا يستخدم WebView. الاتصال مباشر مع PocketBase فقط.</Text>
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, padding: 16, paddingTop: 20, backgroundColor: '#fff' }}>
      <Text style={{ fontSize: 22, fontWeight: 'bold' }}>لوحة تحكم ViPYemen</Text>
      <Text style={{ backgroundColor: status.includes('offline') ? '#fff3cd' : '#d1fadf', padding: 10, marginVertical: 10, borderRadius: 8 }}>الحالة: {status}</Text>
      <View style={{ flexDirection:'row', gap:8, marginBottom: 8 }}>
        <Pressable onPress={loadAdmin} style={{ backgroundColor:'#111827', padding:10, borderRadius:8, flex:1 }}><Text style={{color:'#fff',textAlign:'center'}}>تحديث</Text></Pressable>
        <Pressable onPress={async () => { await adminLogout(); setIsAdmin(false); setData([]); setStatus('تم تسجيل الخروج'); }} style={{ backgroundColor:'#dc2626', padding:10, borderRadius:8, flex:1 }}><Text style={{color:'#fff',textAlign:'center'}}>تسجيل خروج</Text></Pressable>
      </View>
      <Text style={{ marginBottom: 8, color: '#555' }}>آخر المستخدمين (قراءة آمنة):</Text>
      <FlatList
        data={data}
        keyExtractor={(item, i) => String(item?.id || i)}
        renderItem={({ item }) => (
          <View style={{ padding: 12, borderBottomWidth: 1, borderColor: '#eee' }}>
            <Text style={{ fontWeight: '600' }}>{item?.name || item?.email || item?.id}</Text>
            <Text style={{ color: '#666', fontSize: 12 }}>{item?.email || ''}</Text>
          </View>
        )}
        ListEmptyComponent={<Text style={{ marginTop: 20, textAlign: 'center', color:'#666' }}>لا توجد بيانات حالياً. يعمل الوضع الآمن دون انهيار.</Text>}
      />
    </View>
  );
}
