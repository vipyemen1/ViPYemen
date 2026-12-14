import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert, Switch, Linking } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { PRIVACY_URL } from '../lib/links';
import { ui, C } from '../lib/ui';

const DEFAULT = { maintenance_mode: false, maintenance_message: '', apkpure_url: 'https://apkpure.com/p/com.vip.yemen', play_url: 'https://play.google.com/store/apps/details?id=com.vip.yemen', appstore_url: 'https://apps.apple.com/app/id000000000', update_message: '' };

export default function SettingsScreen() {
  const [cfg, setCfg] = useState(DEFAULT);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const { data, error } = await sb.from('app_config').select('key,value');
      if (error) throw error;
      const next = { ...DEFAULT };
      for (const row of (data || [])) {
        next[row.key] = row.value?.value ?? row.value;
        if (row.key === 'store_links' && row.value) {
          next.apkpure_url = row.value.apkpure_url || next.apkpure_url;
          next.play_url = row.value.play_url || next.play_url;
          next.appstore_url = row.value.appstore_url || next.appstore_url;
        }
        if (row.key === 'maintenance' && row.value) {
          next.maintenance_mode = !!row.value.enabled;
          next.maintenance_message = row.value.message || '';
        }
        if (row.key === 'update_message' && row.value) next.update_message = row.value.text || '';
      }
      setCfg(next);
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function save() {
    try {
      const sb = getSupabase();
      const rows = [
        { key: 'maintenance', value: { enabled: !!cfg.maintenance_mode, message: cfg.maintenance_message || '' } },
        { key: 'store_links', value: { apkpure_url: cfg.apkpure_url || '', play_url: cfg.play_url || '', appstore_url: cfg.appstore_url || '' } },
        { key: 'update_message', value: { text: cfg.update_message || '' } },
      ];
      for (const row of rows) { const { error } = await sb.from('app_config').upsert(row, { onConflict: 'key' }); if (error) throw error; }
      Alert.alert('تم', 'تم حفظ الإعدادات في Supabase.');
      await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <Text style={ui.title}>الإعدادات</Text>
      <Text style={[ui.muted, { marginTop: 4, marginBottom: 12 }]}>إعدادات التطبيق (app_config) — بدون GitHub.</Text>
      <View style={ui.card}>
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <Text style={ui.h2}>وضع الصيانة</Text>
          <Switch value={!!cfg.maintenance_mode} onValueChange={(v) => setCfg((c) => ({ ...c, maintenance_mode: v }))} />
        </View>
        <TextInput style={[ui.input, ui.inputMultiline]} multiline placeholder="رسالة الصيانة" placeholderTextColor={C.textMuted} value={cfg.maintenance_message} onChangeText={(v) => setCfg((c) => ({ ...c, maintenance_message: v }))} />
        <Text style={ui.h2}>روابط المتاجر</Text>
        <TextInput style={ui.input} placeholder="رابط Apkpure" placeholderTextColor={C.textMuted} value={cfg.apkpure_url} onChangeText={(v) => setCfg((c) => ({ ...c, apkpure_url: v }))} />
        <TextInput style={ui.input} placeholder="رابط Google Play" placeholderTextColor={C.textMuted} value={cfg.play_url} onChangeText={(v) => setCfg((c) => ({ ...c, play_url: v }))} />
        <TextInput style={ui.input} placeholder="رابط App Store" placeholderTextColor={C.textMuted} value={cfg.appstore_url} onChangeText={(v) => setCfg((c) => ({ ...c, appstore_url: v }))} />
        <Text style={ui.h2}>رسالة التحديث</Text>
        <TextInput style={[ui.input, ui.inputMultiline]} multiline placeholder="رسالة تظهر للمستخدم عند توفر تحديث (تفتح المتجر)" placeholderTextColor={C.textMuted} value={cfg.update_message} onChangeText={(v) => setCfg((c) => ({ ...c, update_message: v }))} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={save} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>حفظ</Text></Pressable>
          <Pressable onPress={load} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>{loading ? '...' : 'إعادة تحميل'}</Text></Pressable>
        </View>
        <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} accessibilityRole="link" style={{ marginTop: 12, padding: 10 }}>
          <Text style={[ui.gold, { textAlign: 'center' }]}>سياسة الخصوصية</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
