import { useEffect, useState } from 'react';
import { View, Text, Button, FlatList, ActivityIndicator, Alert } from 'react-native';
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

  useEffect(() => { init(); }, []);

  async function init() {
    const ok = await checkIsAdmin();
    setIsAdmin(ok);
    setChecked(true);
    if (ok) loadAdmin();
  }

  async function loadAdmin() {
    try {
      const cached = await AsyncStorage.getItem('vipyemen_admin_cache');
      if (cached) { setData(JSON.parse(cached)); setStatus('offline - من الجهاز'); }
    } catch {}
    try {
      const pb = new PocketBase(process.env.EXPO_PUBLIC_POCKETBASE_URL);
      const records = await pb.collection('users').getList(1, 20, { requestKey: null });
      setData(records.items);
      setStatus('متصل - PocketBase');
      await AsyncStorage.setItem('vipyemen_admin_cache', JSON.stringify(records.items));
    } catch {
      setStatus('offline - يعمل من الجهاز');
    }
  }

  if (!checked) return <ActivityIndicator size="large" style={{ flex: 1 }} />;

  if (!isAdmin) {
    return (
      <View style={{ flex: 1, padding: 20, justifyContent: 'center' }}>
        <Text style={{ fontSize: 20, fontWeight: 'bold', textAlign: 'center' }}>دخول الإدارة</Text>
        <Text style={{ textAlign: 'center', marginVertical: 10, color: '#666' }}>هذه الشاشة للمسؤولين فقط</Text>
        <Button title="دخول" onPress={async () => {
          try { await adminLogin(email, password); setIsAdmin(true); loadAdmin(); }
          catch { Alert.alert('خطأ', 'بيانات الدخول غير صحيحة'); }
        }} />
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
      <Button title="تسجيل خروج" color="red" onPress={async () => { await adminLogout(); setIsAdmin(false); }} />
    </View>
  );
    }
