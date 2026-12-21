import { useState } from 'react';
import { ScrollView, View, Text, Pressable } from 'react-native';
import { WEB_ADMIN_SECTIONS, WEB_SECTION_COUNT } from '../lib/webSections';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import AdminDashboard from './AdminDashboard';
import ControlScreen from './ControlScreen';
import ListingsScreen from './ListingsScreen';
import ApplicationsScreen from './ApplicationsScreen';
import OperationsScreen from './OperationsScreen';
import RequestsScreen from './RequestsScreen';
import PromotionsScreen from './PromotionsScreen';
import AdsScreen from './AdsScreen';
import OffersScreen from './OffersScreen';
import NotificationsScreen from './NotificationsScreen';
import ClientsScreen from './ClientsScreen';
import EmailCampaignsScreen from './EmailCampaignsScreen';
import ContractsScreen from './ContractsScreen';
import PublishingScreen from './PublishingScreen';
import AutoIngestScreen from './AutoIngestScreen';
import HealthScreen from './HealthScreen';
import SettingsScreen from './SettingsScreen';

/**
 * Admin navigation — 20 real sections. Tapping a card opens its real screen
 * inside this screen (a local router: no dependency on stack route names),
 * with a back bar. All screens read live Supabase data and run real actions.
 */
const SCREENS = {
  Dashboard: AdminDashboard,
  Control: ControlScreen,
  Listings: ListingsScreen,
  Applications: ApplicationsScreen,
  Operations: OperationsScreen,
  Requests: RequestsScreen,
  Promotions: PromotionsScreen,
  Ads: AdsScreen,
  Offers: OffersScreen,
  Notifications: NotificationsScreen,
  Clients: ClientsScreen,
  EmailCampaigns: EmailCampaignsScreen,
  Contracts: ContractsScreen,
  Publishing: PublishingScreen,
  AutoIngest: AutoIngestScreen,
  Health: HealthScreen,
  Settings: SettingsScreen,
};

export default function AdminMaster({ navigation }) {
  const [activeKey, setActiveKey] = useState(null);
  const active = WEB_ADMIN_SECTIONS.find((s) => s.key === activeKey);

  if (active) {
    const Screen = SCREENS[active.screen];
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10, backgroundColor: C.ink950, borderBottomWidth: 1, borderColor: C.cardBorder }}>
          <Pressable onPress={() => setActiveKey(null)} accessibilityRole="button" style={ui.smallBtn}>
            <Text style={ui.smallBtnText}>→ رجوع للأقسام</Text>
          </Pressable>
          <Text style={{ color: C.gold400, fontSize: 14, fontWeight: '800' }}>{active.label}</Text>
        </View>
        <View style={{ flex: 1 }}>
          {Screen ? (
            <Screen navigation={navigation} route={{ params: active.params || {} }} />
          ) : (
            <View style={ui.card}><Text style={ui.error}>الشاشة غير مرتبطة: {active.screen}</Text></View>
          )}
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.header}>
        <Text style={ui.headerTitle}>ViP Yemen Admin</Text>
        <Text style={ui.headerSub}>أقسام لوحة التحكم ({WEB_SECTION_COUNT}) — اضغط أي قسم لفتح شاشته</Text>
      </View>
      {WEB_ADMIN_SECTIONS.map((s) => (
        <Pressable
          key={s.key}
          onPress={() => setActiveKey(s.key)}
          accessibilityRole="button"
          accessibilityLabel={s.label}
          style={[ui.card, { flexDirection: 'row-reverse', alignItems: 'center', paddingVertical: 14, marginBottom: 10 }]}
        >
          <View style={{ marginLeft: 12 }}>
            <Icon name={s.icon} size={20} color={C.gold400} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.textTitle, fontSize: 14, fontWeight: '800', textAlign: 'right' }}>{s.label}</Text>
            <Text style={{ color: C.textBody, fontSize: 11, marginTop: 3, textAlign: 'right' }}>{s.desc || 'فتح القسم'}</Text>
          </View>
          <Text style={{ color: C.goldText, fontSize: 16, marginRight: 8 }}>‹</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
