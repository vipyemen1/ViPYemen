import { View, Text, Pressable, ScrollView } from 'react-native';

const SECTIONS = [
  { id: 'Dashboard', name: 'لوحة التحكم / المستخدمون', icon: '📊', desc: 'دخول الأدمن ومراقبة الحالة والبيانات' },
  { id: 'Publishing', name: 'النشر التلقائي للإعلانات والعروض', icon: '🚀', desc: 'إنشاء عرض/إعلان ونشره إلى PocketBase' },
];

export default function AdminMaster({ navigation }) {
  return (
    <ScrollView style={{ flex: 1, padding: 16, paddingTop: 20, backgroundColor: '#f5f5f5' }}>
      <Text style={{ fontSize: 24, fontWeight: 'bold' }}>ViPYemen Admin</Text>
      <Text style={{ color: '#666', marginBottom: 8 }}>تطبيق إدارة خاص — لا يُنشر للمستخدمين</Text>
      <Text style={{ color: '#666', marginBottom: 16, fontSize: 12 }}>الاتصال: PocketBase فقط (بدون WebView/بدون اعتماد على موقع الويب).</Text>
      {SECTIONS.map(s => (
        <Pressable key={s.id} onPress={() => navigation.navigate(s.id)} style={{ padding: 16, backgroundColor: '#fff', borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#eee' }}>
          <Text style={{ fontSize: 16, fontWeight: '600' }}>{s.icon} {s.name}</Text>
          <Text style={{ color: '#666', marginTop: 6, fontSize: 13 }}>{s.desc}</Text>
        </Pressable>
      ))}
      <View style={{ padding: 14, backgroundColor: '#fff7ed', borderRadius: 12, marginTop: 8, borderWidth: 1, borderColor: '#fed7aa' }}>
        <Text style={{ fontWeight: '700', marginBottom: 6 }}>سياسة الأمان</Text>
        <Text style={{ color: '#7c2d12', fontSize: 12 }}>هذا التطبيق للإدارة فقط. لا يُضمَّن في تطبيق المستخدمين. التوقيع/الحزمة منفصلة عن تطبيق المستخدمين.</Text>
      </View>
    </ScrollView>
  );
}
