import { ScrollView, View, Text, Pressable, Alert } from 'react-native';
import { WEB_ADMIN_SECTIONS, WEB_SECTION_COUNT } from '../lib/webSections';
import { ui, C } from '../lib/ui';

/**
 * Admin navigation — same sections, same order, same names as the Web Admin
 * Dashboard (src/pages/AdminPage.tsx). Sections that are not ported yet say so.
 */
export default function AdminMaster({ navigation }) {
  function open(section) {
    if (section.screen) {
      navigation.navigate(section.screen);
      return;
    }
    Alert.alert('قسم من لوحة الويب', `«${section.label}» موجود في لوحة تحكم الويب ولم يُنقل إلى تطبيق الإدارة بعد.`);
  }

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.header}>
        <Text style={ui.headerTitle}>ViP Yemen Admin</Text>
        <Text style={ui.headerSub}>أقسام لوحة تحكم الويب ({WEB_SECTION_COUNT}) — نفس الأسماء والترتيب</Text>
      </View>
      {WEB_ADMIN_SECTIONS.map((s) => (
        <Pressable
          key={s.key}
          onPress={() => open(s)}
          accessibilityRole="button"
          style={[
            ui.card,
            { flexDirection: 'row-reverse', alignItems: 'center', paddingVertical: 14, marginBottom: 10 },
            s.screen ? null : { opacity: 0.65 },
          ]}
        >
          <Text style={{ fontSize: 20, marginLeft: 12 }}>{s.icon}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: s.screen ? C.textTitle : C.textBody, fontSize: 14, fontWeight: '800', textAlign: 'right' }}>{s.label}</Text>
            <Text style={{ color: s.screen ? C.goldText : C.textMuted, fontSize: 11, marginTop: 3, textAlign: 'right' }}>
              {s.screen ? 'متوفر في التطبيق' : 'غير منقول بعد'}
            </Text>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}
