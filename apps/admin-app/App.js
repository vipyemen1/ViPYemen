import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AdminMaster from './screens/AdminMaster';
import AdminDashboard from './screens/AdminDashboard';
import PublishingScreen from './screens/PublishingScreen';

const Stack = createNativeStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: true }}>
        <Stack.Screen name="AdminMaster" component={AdminMaster} options={{ title: 'ViPYemen Admin' }} />
        <Stack.Screen name="Dashboard" component={AdminDashboard} options={{ title: 'لوحة التحكم' }} />
        <Stack.Screen name="Publishing" component={PublishingScreen} options={{ title: 'النشر' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
