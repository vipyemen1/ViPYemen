import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { fetchRows, showError } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { PRIVACY_URL } from '../lib/links';
import TelegramCard from '../lib/TelegramCard';
import { ui, C } from '../lib/ui';

/**
 * قسم المطور / الإعدادات — port of web AdminDeveloper + TeamAccessCard +
 * AdminSettings. Reads and writes app_config. Channel settings use the
 * telegram-admin edge function. Service-role actions are honest stubs.
 */
const NOT_CONFIGURED = (key) => `NOT_CONFIGURED: ${key} not set. See docs/integrations-setup.md`;

export default function SettingsScreen() {
  const [rows, setRows] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [cfg, setCfg] = useState({ maintenance_mode: false, maintenance_message: '', apkpure_url: '', play_url: '', appstore_url: '', update_message: '' });
  const [newKey, setNewKey] = useState({ key: '', value: '' });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newAdmin, setNewAdmin] = useState({ email: '', role: 'admin' });

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const [config, editors] = await Promise.all([
        fetchRows('app_config', { order: 'key', limit: 300 }),
        fetchRows('profiles', { limit: 300, filters: [{ col: 'role', val: 'admin' }] }),
      ]);
      setRows(config);
      setAdmins(editors);
      const next = { ...cfg };
      for (const row of config) {
        const value = row.value;
        if (row.key === 'maintenance') { next.maintenance_mode = !!value?.enabled; next.maintenance_message = value?.message || ''; }
        if (row.key === 'store_links') { next.apkpure_url = value?.apkpure_url || ''; next.play_url = value?.play_url || ''; next.appstore_url = value?.appstore_url || ''; }
        if (row.key === 'update_message') next.update_message = value?.text || '';
      }
      setCfg(next);
    } catch (e) { showError(e); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function upsert(key, value) {
    const sb = getSupabase();
    const { error } = await sb.from('app_config').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw error;
  }

  async function save() {
    setBusy(true);
    try {
      await upsert('maintenance', { enabled: !!cfg.maintenance_mode, message: cfg.maintenance_message || '' });
      await upsert('store_links', { apkpure_url: cfg.apkpure_url || '', play_url: cfg.play_url || '', appstore_url: cfg.appstore_url || '' });
      await upsert('update_message', { text: cfg.update_message || '' });
      Alert.alert('تم', 'تم حفظ الإعدادات في Supabase.');
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function saveConfigRow(row) {
    try {
      let parsed = row.value;
      try { parsed = JSON.parse(row.value); } catch { /* plain text value */ }
      await upsert(row.key, parsed);
      await load();
    } catch (e) { showError(e); }
  }

  async function addConfigRow() {
    if (!newKey.key.trim()) { Alert.alert('تنبيه', 'المفتاح مطلوب'); return; }
    setBusy(true);
    try {
      let parsed = newKey.value;
      try { parsed = JSON.parse(newKey.value); } catch { /* plain text */ }
      await upsert(newKey.key.trim(), parsed);
      setNewKey({ key: '', value: '' });
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  // Service-role actions need a server secret. Honest error, never fake success.
  function serviceRoleAction(label, key = 'SUPABASE_SERVICE_ROLE_KEY') {
    Alert.alert(`${label} — غير مهيأ`, NOT_CONFIGURED(key));
  }

  const rendered = rows.map((r) => ({ ...r, editText: typeof r.value === 'string' ? r.value : JSON.stringify(r.value ?? null) }));
  const [editValues, setEditValues] = useState({});
  const values = { ...Object.fromEntries(rendered.map((r) => [r.key, r.editText])), ...editValues };

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>قسم المطور</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>app_config • التكاملات • فريق الإدارة</Text>
        </View>
        <Pressable onPress={load} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
      </View>

      <View style={ui.card}>
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <Text style={ui.h2}>وضع الصيانة</Text>
          <Switch value={!!cfg.maintenance_mode} onValueChange={(v) => setCfg((c) => ({ ...c, maintenance_mode: v }))} />
        </View>
        <Text style={ui.label}>رسالة الصيانة</Text>
        <TextInput style={[ui.input, ui.inputMultiline]} multiline value={cfg.maintenance_message} onChangeText={(v) => setCfg((c) => ({ ...c, maintenance_message: v }))} />
        <Text style={ui.label}>رابط Apkpure</Text>
        <TextInput style={ui.input} autoCapitalize="none" value={cfg.apkpure_url} onChangeText={(v) => setCfg((c) => ({ ...c, apkpure_url: v }))} />
        <Text style={ui.label}>رابط Google Play</Text>
        <TextInput style={ui.input} autoCapitalize="none" value={cfg.play_url} onChangeText={(v) => setCfg((c) => ({ ...c, play_url: v }))} />
        <Text style={ui.label}>رابط App Store</Text>
        <TextInput style={ui.input} autoCapitalize="none" value={cfg.appstore_url} onChangeText={(v) => setCfg((c) => ({ ...c, appstore_url: v }))} />
        <Text style={ui.label}>رسالة التحديث</Text>
        <TextInput style={[ui.input, ui.inputMultiline]} multiline value={cfg.update_message} onChangeText={(v) => setCfg((c) => ({ ...c, update_message: v }))} />
        <Pressable onPress={save} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>{busy ? '...' : 'حفظ الإعدادات'}</Text></Pressable>
      </View>

      <TelegramCard />

      <View style={ui.card}>
        <Text style={ui.h2}>التكاملات الخارجية</Text>
        <Text style={[ui.muted, { marginBottom: 8 }]}>هذه تحتاج مفاتيح على الخادم. التطبيق لا يخزّن أي مفتاح.</Text>
        {[
          ['WhatsApp', 'WHATSAPP_TOKEN'],
          ['OpenWA', 'OPENWA_API_KEY'],
          ['Facebook', 'FACEBOOK_TOKEN'],
          ['YouTube', 'YOUTUBE_API_KEY'],
          ['البريد (Resend)', 'RESEND_API_KEY'],
        ].map(([label, key]) => (
          <View key={key} style={ui.row}>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{label}</Text>
              <View style={ui.chip}><Text style={ui.chipText}>{key}</Text></View>
            </View>
            <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 6 }}>
              <Pressable onPress={() => serviceRoleAction(label, key)} style={ui.smallBtn}><Text style={ui.smallBtnText}>اختبار الاتصال</Text></Pressable>
            </View>
          </View>
        ))}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>فريق الإدارة</Text>
        <Text style={[ui.label, { marginTop: 4 }]}>البريد</Text>
        <TextInput style={ui.input} autoCapitalize="none" keyboardType="email-address" value={newAdmin.email} onChangeText={(v) => setNewAdmin((a) => ({ ...a, email: v }))} />
        <Pressable onPress={() => serviceRoleAction('إضافة مشرف')} style={ui.btnGold}><Text style={ui.btnGoldText}>إضافة مشرف</Text></Pressable>
        {admins.map((a) => (
          <View key={a.id} style={ui.row}>
            <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{a.name || a.email || a.id}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{a.email || '-'} • {a.role} • {a.status || '-'}</Text>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
              <Pressable onPress={() => serviceRoleAction('تغيير الدور')} style={ui.smallBtn}><Text style={ui.smallBtnText}>تغيير الدور</Text></Pressable>
              <Pressable onPress={() => serviceRoleAction('إعادة تعيين كلمة المرور')} style={ui.smallBtn}><Text style={ui.smallBtnText}>إعادة تعيين كلمة المرور</Text></Pressable>
              <Pressable onPress={() => serviceRoleAction('إزالة مشرف')} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>إزالة</Text></Pressable>
            </View>
          </View>
        ))}
        {admins.length === 0 ? <Text style={[ui.muted, { marginTop: 8 }]}>لا يوجد مشرفون.</Text> : null}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>كل مفاتيح app_config ({rows.length})</Text>
        {rendered.map((row) => (
          <View key={row.key} style={{ marginBottom: 10 }}>
            <Text style={ui.label}>{row.key}</Text>
            <TextInput
              style={ui.input}
              value={values[row.key]}
              onChangeText={(v) => setEditValues((e) => ({ ...e, [row.key]: v }))}
              multiline={String(values[row.key]).length > 60}
            />
            <Pressable onPress={() => saveConfigRow({ key: row.key, value: values[row.key] })} style={ui.smallBtn}><Text style={ui.smallBtnText}>حفظ {row.key}</Text></Pressable>
          </View>
        ))}
        <Text style={[ui.label, { marginTop: 8 }]}>مفتاح جديد</Text>
        <TextInput style={ui.input} placeholder="key" placeholderTextColor={C.textMuted} value={newKey.key} onChangeText={(v) => setNewKey((k) => ({ ...k, key: v }))} />
        <TextInput style={[ui.input, ui.inputMultiline]} multiline placeholder='value (JSON أو نص)' placeholderTextColor={C.textMuted} value={newKey.value} onChangeText={(v) => setNewKey((k) => ({ ...k, value: v }))} />
        <Pressable onPress={addConfigRow} disabled={busy} style={ui.btnGhost}><Text style={ui.btnGhostText}>إضافة / تحديث</Text></Pressable>
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>الخصوصية</Text>
        <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} accessibilityRole="link" style={{ paddingVertical: 10 }}>
          <Text style={[ui.gold, { textAlign: 'center' }]}>سياسة الخصوصية</Text>
        </Pressable>
        <Text style={[ui.muted, { textAlign: 'center' }]}>{PRIVACY_URL}</Text>
      </View>
      {loading ? <ActivityIndicator color={C.gold400} /> : null}
    </ScrollView>
  );
}
