import { useEffect, useState } from 'react';
import { View, Text, Button, FlatList, ActivityIndicator, Alert, TextInput } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PocketBase from 'pocketbase';
import { checkIsAdmin, adminLogin, adminLogout } from '../lib/adminGuard';

export default function AdminDashboard() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [checked, setChecked] = useState(false);
  const [data, setData] = useState([]);
  const [status, setStatus] = useState('offline');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => { init(); }, []);

  async function init() {
    try {
      const ok = await checkIsAdmin();
      setIsAdmin(ok);
      if (ok) loadAdmin();
    } catch {
      setIsAdmin(false);
    } finally {
      setChecked(true);
    }
  }

  async function loadAdmin() {
    try {
      const cached = await AsyncStorage.getItem('vipyemen_admin_cache');
      if (cached) { setData(JSON.parse(cached)); setStatus('offline - من الجهاز'); }
    } catch {}
    const url = process.env.EXPO_PUBLIC_POCKETBASE_URL;
    if (!url) { setStatus('offline - لم يتم ضبط رابط السيرفر'); return; }
    try {
      const pb = new PocketBase(url.replace(/\/$/, ''));
      const records = await pb.collection('users').getList(1, 20, { requestKey: null });
      setData(records.items);
      setStatus('متصل - PocketBase');
      await AsyncStorage.setItem('vipyemen_admin_cache', JSON.stringify(records.items));
    } catch {
      setStatus('offline - يعمل من الجهاز');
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
      loadAdmin();
    } catch (e) {
      if (e && e.message === 'NO_URL') {
        Alert.alert('رابط السيرفر غير مضبوط', 'EXPO_PUBLIC_POCKETBASE_URL غير موجود في التطبيق. ضعه في app.json ثم أعد التشغيل.');
      } else {
        Alert.alert('خطأ', 'بيانات الدخول غير صحيحة أو السيرفر نائم. افتح رابط Render في المتصفح أولاً ثم حاول.');
      }
    } finally {
      setLoading(false);
    }
  }

  if (!checked) return <ActivityIndicator size="large" style={{ flex: 1 }} />;

  if (!isAdmin) {
    return (
      <View style={{ flex: 1, padding: 20, justifyContent: 'center' }}>
        <Text style={{ fontSize: 20, fontWeight: 'bold', textAlign: 'center' }}>دخول الإدارة</Text>
        <Text style={{ textAlign: 'center', marginVertical: 10, color: '#666' }}>هذه الشاشة للمسؤولين فقط</Text>
        <TextInput
          style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, marginBottom: 10 }}
          placeholder="بريد الأدمن"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          style={{ borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, marginBottom: 15 }}
          placeholder="كلمة المرور"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
        <Button title={loading ? 'جارٍ الدخول...' : 'دخول'} onPress={handleLogin} disabled={loading} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, padding: 16, paddingTop: 50 }}>
      <Text style={{ fontSize: 22, fontWeight: 'bold' }}>لوحة تحكم ViPYemen</Text>
      <Text style={{ backgroundColor: status.includes('offline') ? '#ffcc00' : '#00cc66', padding: 8, marginVertical: 10, borderRadius: 8 }}>الحالة: {status}</Text>
      <Button title="تحديث" onPress={loadAdmin} />
      <FlatList
        data={data}
        keyExtractor={(item, i) => item.id || String(i)}
        renderItem={({ item }) => (
          <View style={{ padding: 12, borderBottomWidth: 1, borderColor: '#eee' }}>
            <Text>{item.name || item.email || item.id}</Text>
          </View>
        )}
        ListEmptyComponent={<Text style={{ marginTop: 20, textAlign: 'center' }}>لا توجد بيانات - يعمل Offline</Text>}
      />
      <Button title="تسجيل خروج" color="red" onPress={async () => { await adminLogout(); setIsAdmin(false); setData([]); }} />
    </View>
  );
}
