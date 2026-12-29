import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View, Text, ScrollView, Pressable } from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { checkIsAdmin } from './lib/adminGuard';
import AppLockGate from './components/AppLockGate';
import { C } from './lib/ui';
import { NetworkBanner } from './lib/network';
import { captureError, initTelemetry, installGlobalErrorHandler, markAppReady, getPerformanceSummary } from './lib/telemetry';

installGlobalErrorHandler();
initTelemetry();

const Stack = createNativeStackNavigator();

class ErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state={error:null}; }
  static getDerivedStateFromError(error){ return {error}; }
  componentDidCatch(error, info){ try{ captureError(error, { source: 'error_boundary', componentStack: info?.componentStack }); console.log('AdminAppError', error?.message); }catch{} }
  componentDidMount(){ global.__VipAdminPerf = getPerformanceSummary; }
  render(){
    if(this.state.error){
      return (
        <ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:24,backgroundColor:C.bg}}>
          <Text style={{color:C.gold400,fontSize:22,fontWeight:'bold',textAlign:'center',marginBottom:12}}>حدث خطأ في تطبيق الإدارة</Text>
          <Text style={{color:C.text,marginBottom:16,textAlign:'center'}}>التطبيق اكتشف الخطأ ولم ينهَر بصمت:</Text>
          <View style={{backgroundColor:C.cardSolid,borderWidth:1,borderColor:C.cardBorder,padding:12,borderRadius:12}}>
            <Text style={{color:C.danger,fontSize:12}}>{String(this.state.error?.message || this.state.error)}</Text>
          </View>
          <Pressable onPress={()=>this.setState({error:null})} style={{marginTop:16,backgroundColor:C.gold500,padding:12,borderRadius:12}}>
            <Text style={{textAlign:'center',fontWeight:'bold',color:C.onGold}}>إعادة المحاولة</Text>
          </Pressable>
        </ScrollView>
      );
    }
    return this.props.children;
  }
}

function LazyScreen(loader){
  return function Lazy(props){
    try {
      const mod = loader();
      const Cmp = mod.default || mod;
      return <Cmp {...props} />;
    } catch (e) {
      return (
        <ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:24,backgroundColor:C.bg}}>
          <Text style={{fontSize:18,fontWeight:'bold',marginBottom:10,color:C.textTitle}}>تعذر تحميل الشاشة</Text>
          <Text style={{color:C.danger}}>{String(e?.message || e)}</Text>
        </ScrollView>
      );
    }
  };
}

function ProtectedScreen({ Screen, navigation, ...props }) {
  const [authorized, setAuthorized] = useState(false);
  useEffect(() => {
    let active = true;
    checkIsAdmin().then(
      (result) => {
        if (!active) return;
        if (result.ok) setAuthorized(true);
        else navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      },
      () => {
        if (active) navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      },
    );
    return () => { active = false; };
  }, [navigation]);
  if (!authorized) {
    return <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={C.gold400} /><Text style={{ color: C.text, marginTop: 10 }}>التحقق من صلاحية الإدارة…</Text></View>;
  }
  return <Screen navigation={navigation} {...props} />;
}

function protectedScreen(loader) {
  const Screen = LazyScreen(loader);
  return function Protected(props) { return <ProtectedScreen Screen={Screen} {...props} />; };
}

const AdminLoginScreen = LazyScreen(() => require('./screens/AdminLogin'));
const AdminMasterScreen = protectedScreen(() => require('./screens/AdminMaster'));
const AdminDashboardScreen = protectedScreen(() => require('./screens/AdminDashboard'));
const AdsScreen = protectedScreen(() => require('./screens/AdsScreen'));
const OffersScreen = protectedScreen(() => require('./screens/OffersScreen'));
const PublishingScreen = protectedScreen(() => require('./screens/PublishingScreen'));
const NotificationsScreen = protectedScreen(() => require('./screens/NotificationsScreen'));
const ListingsScreen = protectedScreen(() => require('./screens/ListingsScreen'));
const ClientsScreen = protectedScreen(() => require('./screens/ClientsScreen'));
const SettingsScreen = protectedScreen(() => require('./screens/SettingsScreen'));
const AutoIngestScreen = protectedScreen(() => require('./screens/AutoIngestScreen'));
const ControlScreen = protectedScreen(() => require('./screens/ControlScreen'));
const ApplicationsScreen = protectedScreen(() => require('./screens/ApplicationsScreen'));
const OperationsScreen = protectedScreen(() => require('./screens/OperationsScreen'));
const RequestsScreen = protectedScreen(() => require('./screens/RequestsScreen'));
const PromotionsScreen = protectedScreen(() => require('./screens/PromotionsScreen'));
const EmailCampaignsScreen = protectedScreen(() => require('./screens/EmailCampaignsScreen'));
const ContractsScreen = protectedScreen(() => require('./screens/ContractsScreen'));

// Navigation theme — same palette as the Web Admin Dashboard (src/index.css).
const navTheme = {
  ...DefaultTheme,
  dark: true,
  colors: { ...DefaultTheme.colors, primary: C.gold500, background: C.bg, card: C.ink950, text: C.text, border: C.inputBorder, notification: C.gold500 },
};

export default function App() {
  React.useEffect(() => { markAppReady({ screens: 'lazy' }); }, []);
  return (
    <ErrorBoundary>
      <AppLockGate>
      <NetworkBanner />
      <NavigationContainer theme={navTheme}>
        <Stack.Navigator initialRouteName="Login" screenOptions={{ headerStyle:{backgroundColor:C.ink950}, headerTintColor:C.gold400, contentStyle:{backgroundColor:C.bg} }}>
          <Stack.Screen name="Login" component={AdminLoginScreen} options={{ title: 'دخول الإدارة' }} />
          <Stack.Screen name="AdminMaster" component={AdminMasterScreen} options={{ title: 'ViP Yemen Admin' }} />
          <Stack.Screen name="Dashboard" component={AdminDashboardScreen} options={{ title: 'نظرة عامة' }} />
          <Stack.Screen name="Ads" component={AdsScreen} options={{ title: 'الإعلانات الترويجية' }} />
          <Stack.Screen name="Offers" component={OffersScreen} options={{ title: 'العروض' }} />
          <Stack.Screen name="Publishing" component={PublishingScreen} options={{ title: 'النشر اليدوي في القنوات' }} />
          <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'الإشعارات' }} />
          <Stack.Screen name="Listings" component={ListingsScreen} options={({ route }) => ({ title: (route.params?.category === 'jobs' ? 'طلبات التوظيف' : route.params?.category === 'real_estate' ? 'طلبات العقارات' : route.params?.category === 'emarket' ? 'طلبات التسويق الإلكتروني' : route.params?.category === 'software' ? 'طلبات البرمجيات' : route.params?.archived ? 'الأرشيف' : 'الطلبات') })} />
          <Stack.Screen name="Clients" component={ClientsScreen} options={{ title: 'بيانات العملاء' }} />
          <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'قسم المطور' }} />
          <Stack.Screen name="AutoIngest" component={AutoIngestScreen} options={{ title: 'المصادر وإخفاء الهوية' }} />
          <Stack.Screen name="Control" component={ControlScreen} options={{ title: 'لوحة الكنترول' }} />
          <Stack.Screen name="Applications" component={ApplicationsScreen} options={{ title: 'طلبات التوظيف' }} />
          <Stack.Screen name="Operations" component={OperationsScreen} options={{ title: 'العمليات' }} />
          <Stack.Screen name="Requests" component={RequestsScreen} options={{ title: 'طلبات العملاء' }} />
          <Stack.Screen name="Promotions" component={PromotionsScreen} options={{ title: 'إدارة الإعلانات والعروض' }} />
          <Stack.Screen name="EmailCampaigns" component={EmailCampaignsScreen} options={{ title: 'الحملات البريدية' }} />
          <Stack.Screen name="Contracts" component={ContractsScreen} options={{ title: 'التوثيق الإلكتروني والعقود' }} />
        </Stack.Navigator>
      </NavigationContainer>
      </AppLockGate>
    </ErrorBoundary>
  );
}

try {
  const { registerRootComponent } = require('expo');
  registerRootComponent(App);
} catch (e) {
  try { const { AppRegistry } = require('react-native'); AppRegistry.registerComponent('main', () => App); } catch {}
}
