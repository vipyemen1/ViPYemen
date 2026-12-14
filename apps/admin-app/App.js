import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View, Text, ScrollView, Pressable } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { checkIsAdmin } from './lib/adminGuard';

const Stack = createNativeStackNavigator();

class ErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state={error:null}; }
  static getDerivedStateFromError(error){ return {error}; }
  componentDidCatch(error, info){ try{ console.log('AdminAppError', error?.message, info?.componentStack); }catch{} }
  render(){
    if(this.state.error){
      return (
        <ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:24,backgroundColor:'#0B1B2B'}}>
          <Text style={{color:'#F5D76E',fontSize:22,fontWeight:'bold',textAlign:'center',marginBottom:12}}>حدث خطأ في تطبيق الإدارة</Text>
          <Text style={{color:'#fff',marginBottom:16,textAlign:'center'}}>التطبيق اكتشف الخطأ ولم ينهَر بصمت:</Text>
          <View style={{backgroundColor:'#13263a',padding:12,borderRadius:8}}>
            <Text style={{color:'#ffb4b4',fontSize:12}}>{String(this.state.error?.message || this.state.error)}</Text>
          </View>
          <Pressable onPress={()=>this.setState({error:null})} style={{marginTop:16,backgroundColor:'#D4AF37',padding:12,borderRadius:8}}>
            <Text style={{textAlign:'center',fontWeight:'bold',color:'#0B1B2B'}}>إعادة المحاولة</Text>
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
      const C = mod.default || mod;
      return <C {...props} />;
    } catch (e) {
      return (
        <ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:24,backgroundColor:'#fff'}}>
          <Text style={{fontSize:18,fontWeight:'bold',marginBottom:10}}>تعذر تحميل الشاشة</Text>
          <Text style={{color:'#b00020'}}>{String(e?.message || e)}</Text>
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
        else if (result.reason === 'NEED_2FA' || result.reason === 'NEED_2FA_SETUP') {
          navigation.reset({ index: 0, routes: [{ name: 'TwoFactor' }] });
        } else navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      },
      () => {
        if (active) navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      },
    );
    return () => { active = false; };
  }, [navigation]);
  if (!authorized) {
    return <View style={{ flex: 1, backgroundColor: '#F6F7FB', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#D4AF37" /><Text style={{ color: '#0B1B2B', marginTop: 10 }}>التحقق من صلاحية الإدارة…</Text></View>;
  }
  return <Screen navigation={navigation} {...props} />;
}

function protectedScreen(loader) {
  const Screen = LazyScreen(loader);
  return function Protected(props) { return <ProtectedScreen Screen={Screen} {...props} />; };
}

const AdminLoginScreen = LazyScreen(() => require('./screens/AdminLogin'));
const TwoFactorScreen = LazyScreen(() => require('./screens/TwoFactorScreen'));
const AdminMasterScreen = protectedScreen(() => require('./screens/AdminMaster'));
const AdminDashboardScreen = protectedScreen(() => require('./screens/AdminDashboard'));
const AdsScreen = protectedScreen(() => require('./screens/AdsScreen'));
const OffersScreen = protectedScreen(() => require('./screens/OffersScreen'));
const PublishingScreen = protectedScreen(() => require('./screens/PublishingScreen'));
const NotificationsScreen = protectedScreen(() => require('./screens/NotificationsScreen'));
const UsersScreen = protectedScreen(() => require('./screens/UsersScreen'));
const SettingsScreen = protectedScreen(() => require('./screens/SettingsScreen'));
const AutoIngestScreen = protectedScreen(() => require('./screens/AutoIngestScreen'));

const navTheme = {
  dark: false,
  colors: { primary:'#D4AF37', background:'#F6F7FB', card:'#0B1B2B', text:'#FFFFFF', border:'#1f2f45', notification:'#D4AF37' },
};

export default function App() {
  return (
    <ErrorBoundary>
      <NavigationContainer theme={navTheme}>
        <Stack.Navigator initialRouteName="Login" screenOptions={{ headerStyle:{backgroundColor:'#0B1B2B'}, headerTintColor:'#F5D76E', contentStyle:{backgroundColor:'#F6F7FB'} }}>
          <Stack.Screen name="Login" component={AdminLoginScreen} options={{ title: 'تسجيل دخول الإدارة' }} />
          <Stack.Screen name="TwoFactor" component={TwoFactorScreen} options={{ title: 'التحقق بخطوتين', headerBackVisible: false }} />
          <Stack.Screen name="AdminMaster" component={AdminMasterScreen} options={{ title: 'ViP Yemen Admin' }} />
          <Stack.Screen name="Dashboard" component={AdminDashboardScreen} options={{ title: 'لوحة التحكم' }} />
          <Stack.Screen name="Ads" component={AdsScreen} options={{ title: 'الإعلانات' }} />
          <Stack.Screen name="Offers" component={OffersScreen} options={{ title: 'العروض' }} />
          <Stack.Screen name="Publishing" component={PublishingScreen} options={{ title: 'النشر' }} />
          <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: 'الإشعارات' }} />
          <Stack.Screen name="Users" component={UsersScreen} options={{ title: 'المستخدمون' }} />
          <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'الإعدادات' }} />
          <Stack.Screen name="AutoIngest" component={AutoIngestScreen} options={{ title: 'مصادر السحب الآلي' }} />
        </Stack.Navigator>
      </NavigationContainer>
    </ErrorBoundary>
  );
}

try {
  const { registerRootComponent } = require('expo');
  registerRootComponent(App);
} catch (e) {
  try { const { AppRegistry } = require('react-native'); AppRegistry.registerComponent('main', () => App); } catch {}
}
