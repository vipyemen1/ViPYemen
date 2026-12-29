// Network status + offline banner (v6.36.4).
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';

export function useNetworkStatus() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    let alive = true;
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (!alive) return;
      const connected = state.isConnected !== false && state.isInternetReachable !== false;
      setOnline(connected);
    });
    return () => { alive = false; unsubscribe(); };
  }, []);
  return online;
}

export function NetworkBanner() {
  const online = useNetworkStatus();
  if (online) return null;
  return (
    <View style={{ backgroundColor: '#3a2a05', borderBottomWidth: 1, borderColor: '#b45309', paddingVertical: 6, paddingHorizontal: 12 }}>
      <Text style={{ color: '#fbbf24', fontSize: 11, fontWeight: '800', textAlign: 'center' }}>
        لا يوجد اتصال — تُعرض بيانات محفوظة، وسيُحدَّث تلقائياً عند عودة الشبكة.
      </Text>
    </View>
  );
}
