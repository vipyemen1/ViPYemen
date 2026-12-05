import React from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AdminMaster from './screens/AdminMaster';
import AdminDashboard from './screens/AdminDashboard';
import PublishingScreen from './screens/PublishingScreen';

const Stack = createNativeStackNavigator();

class ErrorBoundary extends React.Component {
  constructor(props){ super(props); this.state={error:null}; }
  static getDerivedStateFromError(error){ return {error}; }
  componentDidCatch(error, info){ console.log('AdminAppError', error, info); }
  render(){
    if(this.state.error){
      return (
        <ScrollView contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:24,backgroundColor:'#0B1B2B'}}>
          <Text style={{color:'#F5D76E',fontSize:22,fontWeight:'bold',textAlign:'center',marginBottom:12}}>حدث خطأ في تطبيق الإدارة</Text>
          <Text style={{color:'#fff',marginBottom:16,textAlign:'center'}}>التطبيق لم ينهَر بشكل صامت. التفاصيل:</Text>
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

export default function App() {
  return (
    <ErrorBoundary>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: true }}>
          <Stack.Screen name="AdminMaster" component={AdminMaster} options={{ title: 'ViP Yemen Admin' }} />
          <Stack.Screen name="Dashboard" component={AdminDashboard} options={{ title: 'لوحة التحكم' }} />
          <Stack.Screen name="Publishing" component={PublishingScreen} options={{ title: 'النشر' }} />
        </Stack.Navigator>
      </NavigationContainer>
    </ErrorBoundary>
  );
}
