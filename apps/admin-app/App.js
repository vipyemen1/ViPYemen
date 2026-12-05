import React from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const Stack = createNativeStackNavigator();

class ErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state={error:null}; }
  static getDerivedStateFromError(error){ return {error}; }
  componentDidCatch(error, info){ try{ console.log('AdminAppError', error, info); }catch{} }
  render(){
    if(this.state.error){
      return (
        <ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:24,backgroundColor:'#0B1B2B'}}>
          <Text style={{color:'#F5D76E',fontSize:22,fontWeight:'bold',textAlign:'center',marginBottom:12}}>حدث خطأ في تطبيق الإدارة</Text>
          <Text style={{color:'#fff',marginBottom:16,textAlign:'center'}}>التطبيق اكتشف الخطأ ولم ينهَر بصمت:</Text>
          <View style={{backgroundColor:'#13263a',padding:12,borderRadius:8}}>
            <Text style={{color:'#ffb4b4',fontSize:12}}>{String(this.state.error?.message || this.state.error)}</Text>
            <Text style={{color:'#ffd7a0',fontSize:11,marginTop:8}}>{String(this.state.error?.stack || '').slice(0,1200)}</Text>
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

function LazyScreen(loader, name){
  return function Lazy(props){
    try {
      const mod = loader();
      const C = mod.default || mod[name] || mod;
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

const AdminMasterScreen = LazyScreen(() => require('./screens/AdminMaster'), 'AdminMaster');
const AdminDashboardScreen = LazyScreen(() => require('./screens/AdminDashboard'), 'AdminDashboard');
const PublishingScreen = LazyScreen(() => require('./screens/PublishingScreen'), 'PublishingScreen');

function App() {
  return (
    <ErrorBoundary>
      <NavigationContainer>
        <Stack.Navigator initialRouteName="AdminMaster" screenOptions={{ headerShown: true }}>
          <Stack.Screen name="AdminMaster" component={AdminMasterScreen} options={{ title: 'ViP Yemen Admin' }} />
          <Stack.Screen name="Dashboard" component={AdminDashboardScreen} options={{ title: 'لوحة التحكم' }} />
          <Stack.Screen name="Publishing" component={PublishingScreen} options={{ title: 'النشر' }} />
        </Stack.Navigator>
      </NavigationContainer>
    </ErrorBoundary>
  );
}

// Required: register the root component (Expo entry).
try {
  // Expo SDK 51
  const { registerRootComponent } = require('expo');
  registerRootComponent(App);
} catch (e) {
  // fallback for environments where expo module shape differs
  try {
    const { AppRegistry } = require('react-native');
    AppRegistry.registerComponent('main', () => App);
  } catch {}
}

export default App;
