import AsyncStorage from '@react-native-async-storage/async-storage';

export async function safeFetch(url, options = {}, cacheKey = null) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error('Bad response');
    const json = await res.json();
    if (cacheKey) await AsyncStorage.setItem(cacheKey, JSON.stringify(json));
    return { data: json, source: 'online', error: null };
  } catch (e) {
    if (cacheKey) {
      const cached = await AsyncStorage.getItem(cacheKey);
      if (cached) return { data: JSON.parse(cached), source: 'offline', error: null };
    }
    return { data: [], source: 'offline', error: e.message };
  }
}
