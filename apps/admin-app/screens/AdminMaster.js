import { View, Text, Pressable, ScrollView } from 'react-native';

const SECTIONS = [
  { id: 'Dashboard', name: 'لوحة التحكم', icon: '📊', desc: 'إحصائيات وملخص النظام' },
  { id: 'Ads', name: 'الإعلانات', icon: '📢', desc: 'إنشاء/تعديل/تفعيل/أرشفة الإعلانات' },
  { id: 'Offers', name: 'العروض', icon: '🎁', desc: 'إدارة العروض والخصومات' },
  { id: 'Publishing', name: 'النشر والسجلات', icon: '🚀', desc: 'نشر يدوي/فوري + سجل النشر' },
  { id: 'Notifications', name: 'الإشعارات', icon: '🔔', desc: 'إرسال إشعار للمستخدمين' },
  { id: 'Users', name: 'المستخدمون', icon: '👥', desc: 'عرض وإدارة المستخدمين والأدوار' },
  { id: 'Settings', name: 'الإعدادات', icon: '⚙️', desc: 'إعدادات التطبيق والتحديث والرسائل' },
];

export default function AdminMaster({ navigation }) {
  return (
    <ScrollView style={{ flex: 1, padding: 16, backgroundColor: '#F6F7FB' }} contentContainerStyle={{ paddingBottom: 30 }}>
      <View style={{ backgroundColor:'#0B1B2B', borderRadius:16, padding:18, marginBottom:16 }}>
        <Text style={{ color:'#F5D76E', fontSize:24, fontWeight:'bold' }}>ViP Yemen Admin</Text>
        <Text style={{ color:'#D7E2F0', marginTop:6 }}>تطبيق إدارة خاص — Supabase + نشر تلقائي</Text>
        <Text style={{ color:'#9FB3C8', marginTop:6, fontSize:12 }}>غير مخصص للمستخدمين. لا روابط GitHub.</Text>
      </View>
      {SECTIONS.map(s => (
        <Pressable key={s.id} onPress={() => navigation.navigate(s.id)} style={{ padding: 16, backgroundColor: '#fff', borderRadius: 14, marginBottom: 10, borderWidth: 1, borderColor: '#E7EAF0' }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color:'#0B1B2B' }}>{s.icon}  {s.name}</Text>
          <Text style={{ color: '#607080', marginTop: 6, fontSize: 13 }}>{s.desc}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
