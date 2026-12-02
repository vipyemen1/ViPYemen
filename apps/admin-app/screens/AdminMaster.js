import { View, Text, TouchableOpacity, ScrollView } from 'react-native';

const SECTIONS = [
  { id: 'Dashboard', name: 'لوحة التحكم', icon: '📊' },
  { id: 'Users', name: 'إدارة المستخدمين', icon: '👥' },
  { id: 'Offers', name: 'العروض والإعلانات', icon: '🎁' },
  { id: 'Publishing', name: 'النشر التلقائي', icon: '🚀' },
  { id: 'Notifications', name: 'الإشعارات والتنبيهات', icon: '🔔' },
  { id: 'Orders', name: 'الطلبات والمهام', icon: '📦' },
  { id: 'Releases', name: 'الإصدارات ورفع APK', icon: '📱' },
  { id: 'Settings', name: 'إعدادات المنصة', icon: '⚙️' },
];

export default function AdminMaster({ navigation }) {
  return (
    <ScrollView style={{ flex: 1, padding: 16, paddingTop: 50, backgroundColor: '#f5f5f5' }}>
      <Text style={{ fontSize: 24, fontWeight: 'bold' }}>ViPYemen Admin</Text>
      <Text style={{ color: '#666', marginBottom: 16 }}>إدارة كاملة - خاص بالإدارة فقط - Android + Windows</Text>
      {SECTIONS.map(s => (
        <TouchableOpacity key={s.id} onPress={() => navigation.navigate(s.id)} style={{ padding: 16, backgroundColor: '#fff', borderRadius: 12, marginBottom: 10, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 16 }}>{s.icon} {s.name}</Text>
          <Text>›</Text>
        </TouchableOpacity>
      ))}
      <TouchableOpacity onPress={() => navigation.navigate('Releases')} style={{ padding: 16, backgroundColor: '#000', borderRadius: 12, marginTop: 10 }}>
        <Text style={{ color: '#fff', textAlign: 'center', fontWeight: 'bold' }}>🚀 رفع إصدار جديد + نشر APK</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}
