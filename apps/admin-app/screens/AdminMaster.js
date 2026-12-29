import React, { useState, useCallback, Suspense, memo } from 'react';
import { captureError, trackEvent } from '../lib/telemetry';
import { ActivityIndicator, FlatList, View, Text, Pressable } from 'react-native';
import { WEB_ADMIN_SECTIONS, WEB_SECTION_COUNT } from '../lib/webSections';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';

/**
 * Admin navigation — 21 real sections, same order/labels as the web dashboard.
 * Screens are loaded lazily on first open (much faster cold start). Each card
 * opens its real screen inside a local router with a back bar.
 */
const SCREENS = {
  Dashboard: () => require('./AdminDashboard').default,
  Control: () => require('./ControlScreen').default,
  Listings: () => require('./ListingsScreen').default,
  Applications: () => require('./ApplicationsScreen').default,
  Operations: () => require('./OperationsScreen').default,
  Requests: () => require('./RequestsScreen').default,
  Promotions: () => require('./PromotionsScreen').default,
  Ads: () => require('./AdsScreen').default,
  Offers: () => require('./OffersScreen').default,
  Notifications: () => require('./NotificationsScreen').default,
  Clients: () => require('./ClientsScreen').default,
  EmailCampaigns: () => require('./EmailCampaignsScreen').default,
  Contracts: () => require('./ContractsScreen').default,
  Publishing: () => require('./PublishingScreen').default,
  AutoIngest: () => require('./AutoIngestScreen').default,
  Health: () => require('./HealthScreen').default,
  Settings: () => require('./SettingsScreen').default,
};

const NO_ROUTE = () => null;

class SectionErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { try { captureError(error, { source: 'section_boundary', section: this.props.sectionKey, componentStack: info?.componentStack }); } catch { /* ignore */ } }
  componentDidUpdate(prev) { if (prev.sectionKey !== this.props.sectionKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (this.state.error) {
      return (
        <View style={{ padding: 20 }}>
          <View style={ui.card}>
            <Text style={[ui.h2, { color: C.danger }]}>حدث خطأ في هذا القسم</Text>
            <Text style={ui.muted}>التطبيق لم يخرج. أعد المحاولة أو ارجع للأقسام.</Text>
            <Text style={[ui.error, { marginTop: 6 }]}>{String(this.state.error?.message || this.state.error)}</Text>
            <Pressable onPress={() => this.setState({ error: null })} style={[ui.btnGold, { marginTop: 12 }]}>
              <Text style={ui.btnGoldText}>إعادة المحاولة</Text>
            </Pressable>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

function LazySection({ routeName, activeKey, navigation, params }) {
  const loader = SCREENS[routeName] || NO_ROUTE;
  let Screen = null;
  let loadError = null;
  try {
    Screen = loader();
  } catch (e) {
    loadError = e;
  }
  if (loadError || !Screen) {
    return (
      <View style={ui.card}>
        <Text style={ui.error}>تعذر تحميل القسم: {routeName}{loadError ? ` — ${String(loadError?.message || loadError)}` : ''}</Text>
      </View>
    );
  }
  return (
    <Suspense fallback={<View style={{ padding: 24, alignItems: 'center' }}><ActivityIndicator color={C.gold400} /></View>}>
      <Screen navigation={navigation} route={{ params: params || {} }} />
    </Suspense>
  );
}

const SectionCard = memo(function SectionCard({ section, onOpen }) {
  return (
    <Pressable
      onPress={() => onOpen(section.key)}
      accessibilityRole="button"
      accessibilityLabel={section.label}
      style={[ui.card, { flexDirection: 'row-reverse', alignItems: 'center', paddingVertical: 14, marginBottom: 10 }]}
    >
      <View style={{ marginLeft: 12 }}>
        <Icon name={section.icon} size={20} color={C.gold400} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.textTitle, fontSize: 14, fontWeight: '800', textAlign: 'right' }}>{section.label}</Text>
        <Text style={{ color: C.textBody, fontSize: 11, marginTop: 3, textAlign: 'right' }}>{section.desc || 'فتح القسم'}</Text>
      </View>
      <Text style={{ color: C.goldText, fontSize: 16, marginRight: 8 }}>‹</Text>
    </Pressable>
  );
});

export default function AdminMaster({ navigation }) {
  const [activeKey, setActiveKey] = useState(null);
  const active = WEB_ADMIN_SECTIONS.find((s) => s.key === activeKey);

  const openSection = useCallback((key) => {
    trackEvent('section_open', { key });
    setActiveKey(key);
  }, []);

  if (active) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10, backgroundColor: C.ink950, borderBottomWidth: 1, borderColor: C.cardBorder }}>
          <Pressable onPress={() => setActiveKey(null)} accessibilityRole="button" style={ui.smallBtn}>
            <Text style={ui.smallBtnText}>→ رجوع للأقسام</Text>
          </Pressable>
          <Text style={{ color: C.gold400, fontSize: 14, fontWeight: '800' }}>{active.label}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <SectionErrorBoundary sectionKey={active.key}>
            <LazySection routeName={active.screen} activeKey={active.key} navigation={navigation} params={active.params} />
          </SectionErrorBoundary>
        </View>
      </View>
    );
  }

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={ui.content}
      data={WEB_ADMIN_SECTIONS}
      keyExtractor={(s) => s.key}
      initialNumToRender={10}
      windowSize={5}
      removeClippedSubviews
      renderItem={({ item }) => <SectionCard section={item} onOpen={openSection} />}
      ListHeaderComponent={(
        <View style={ui.header}>
          <Text style={ui.headerTitle}>ViP Yemen Admin</Text>
          <Text style={ui.headerSub}>أقسام لوحة التحكم ({WEB_SECTION_COUNT}) — اضغط أي قسم لفتح شاشته</Text>
        </View>
      )}
    />
  );
}
