import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { ui, C } from '../lib/ui';

export default function AdsScreen() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState({ title: '', message: '', image_url: '', link: '' });

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const { data, error } = await sb.from('ads').select('*').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      setItems(data || []);
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function create() {
    if (!draft.title.trim()) return Alert.alert('تنبيه', 'العنوان مطلوب');
    try {
      const sb = getSupabase();
      const { error } = await sb.from('ads').insert({ title: draft.title.trim(), message: draft.message.trim(), image_url: draft.image_url || null, link: draft.link || null, status: 'active', starts_at: new Date().toISOString() });
      if (error) throw error;
      setDraft({ title: '', message: '', image_url: '', link: '' });
      await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }
  async function setStatus(id, status) { try { const sb = getSupabase(); const { error } = await sb.from('ads').update({ status }).eq('id', id); if (error) throw error; await load(); } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } }
  async function remove(id) { try { const sb = getSupabase(); const { error } = await sb.from('ads').delete().eq('id', id); if (error) throw error; await load(); } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } }

  const filtered = items.filter((i) => !q || (i.title || '').includes(q) || (i.message || '').includes(q));
  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <Text style={ui.title}>الإعلانات الترويجية</Text>
      <Text style={[ui.muted, { marginTop: 4, marginBottom: 12 }]}>مصدر البيانات: Supabase (ads) — النشر يظهر فوراً للمستخدمين.</Text>
      <View style={ui.card}>
        <Text style={ui.h2}>إعلان جديد</Text>
        <TextInput style={ui.input} placeholder="العنوان" placeholderTextColor={C.textMuted} value={draft.title} onChangeText={(v) => setDraft((d) => ({ ...d, title: v }))} />
        <TextInput style={[ui.input, ui.inputMultiline]} multiline placeholder="النص" placeholderTextColor={C.textMuted} value={draft.message} onChangeText={(v) => setDraft((d) => ({ ...d, message: v }))} />
        <TextInput style={ui.input} placeholder="رابط الصورة" placeholderTextColor={C.textMuted} value={draft.image_url} onChangeText={(v) => setDraft((d) => ({ ...d, image_url: v }))} />
        <TextInput style={ui.input} placeholder="رابط" placeholderTextColor={C.textMuted} value={draft.link} onChangeText={(v) => setDraft((d) => ({ ...d, link: v }))} />
        <Pressable onPress={create} style={ui.btnGold}><Text style={ui.btnGoldText}>نشر إعلان</Text></Pressable>
      </View>
      <View style={ui.card}>
        <View style={ui.rowBetween}>
          <Text style={ui.h2}>القائمة ({filtered.length})</Text>
          <Pressable onPress={load}><Text style={ui.gold}>{loading ? '...' : 'تحديث'}</Text></Pressable>
        </View>
        <TextInput style={ui.input} placeholder="بحث..." placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
        {filtered.map((item) => (
          <View key={item.id} style={ui.row}>
            <Text style={{ fontWeight: '700', color: C.textTitle }}>{item.title}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{item.status} • {item.starts_at ? new Date(item.starts_at).toLocaleDateString() : ''}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Pressable onPress={() => setStatus(item.id, item.status === 'active' ? 'paused' : 'active')} style={ui.smallBtn}><Text style={ui.smallBtnText}>{item.status === 'active' ? 'إيقاف' : 'تفعيل'}</Text></Pressable>
              <Pressable onPress={() => setStatus(item.id, 'archived')} style={ui.warnBtn}><Text style={ui.warnBtnText}>أرشفة</Text></Pressable>
              <Pressable onPress={() => remove(item.id)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
            </View>
          </View>
        ))}
        {filtered.length === 0 && <Text style={[ui.muted, { marginTop: 8 }]}>لا توجد إعلانات.</Text>}
      </View>
    </ScrollView>
  );
}
