import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert, Switch } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';

export default function OffersScreen() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState({ title: '', description: '', image_url: '', original_price: '', offer_price: '', is_featured: false });

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const { data, error } = await sb.from('offers').select('*').order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      setItems(data || []);
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function create() {
    if (!draft.title.trim()) return Alert.alert('تنبيه', 'العنوان مطلوب');
    try {
      const sb = getSupabase();
      const { error } = await sb.from('offers').insert({
        title: draft.title.trim(), description: draft.description.trim(), image_url: draft.image_url || null,
        original_price: draft.original_price ? Number(draft.original_price) : null,
        offer_price: draft.offer_price ? Number(draft.offer_price) : null,
        is_featured: !!draft.is_featured, status: 'published', starts_at: new Date().toISOString(),
      });
      if (error) throw error;
      setDraft({ title: '', description: '', image_url: '', original_price: '', offer_price: '', is_featured: false });
      await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }
  async function setStatus(id, status) { try { const sb = getSupabase(); const { error } = await sb.from('offers').update({ status }).eq('id', id); if (error) throw error; await load(); } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } }
  async function remove(id) { try { const sb = getSupabase(); const { error } = await sb.from('offers').delete().eq('id', id); if (error) throw error; await load(); } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } }

  const filtered = items.filter((i) => !q || (i.title || '').includes(q) || (i.description || '').includes(q));
  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <Text style={ui.title}>العروض</Text>
      <Text style={[ui.muted, { marginTop: 4, marginBottom: 12 }]}>مصدر البيانات: Supabase (offers) — يظهر فوراً للمستخدمين.</Text>
      <View style={ui.card}>
        <Text style={ui.h2}>إنشاء عرض ترويجي</Text>
        <TextInput style={ui.input} placeholder="عنوان العرض *" placeholderTextColor={C.textMuted} value={draft.title} onChangeText={(v) => setDraft((d) => ({ ...d, title: v }))} />
        <TextInput style={[ui.input, ui.inputMultiline]} multiline placeholder="وصف العرض *" placeholderTextColor={C.textMuted} value={draft.description} onChangeText={(v) => setDraft((d) => ({ ...d, description: v }))} />
        <TextInput style={ui.input} placeholder="رابط الصورة" placeholderTextColor={C.textMuted} value={draft.image_url} onChangeText={(v) => setDraft((d) => ({ ...d, image_url: v }))} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="السعر الأصلي" placeholderTextColor={C.textMuted} keyboardType="numeric" value={draft.original_price} onChangeText={(v) => setDraft((d) => ({ ...d, original_price: v }))} />
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="سعر العرض" placeholderTextColor={C.textMuted} keyboardType="numeric" value={draft.offer_price} onChangeText={(v) => setDraft((d) => ({ ...d, offer_price: v }))} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 }}>
          <Switch value={draft.is_featured} onValueChange={(v) => setDraft((d) => ({ ...d, is_featured: v }))} />
          <Text style={{ color: C.textLabel, fontSize: 12, fontWeight: '700' }}>عرض مميز</Text>
        </View>
        <Pressable onPress={create} style={ui.btnGold}><Text style={ui.btnGoldText}>نشر العرض</Text></Pressable>
      </View>
      <View style={ui.card}>
        <View style={ui.rowBetween}>
          <Text style={ui.h2}>العروض ({filtered.length})</Text>
          <Pressable onPress={load}><Text style={ui.gold}>{loading ? '...' : 'تحديث'}</Text></Pressable>
        </View>
        <TextInput style={ui.input} placeholder="بحث..." placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
        {filtered.map((item) => (
          <View key={item.id} style={ui.row}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
              <Text style={{ fontWeight: '700', color: C.textTitle, textAlign: 'right' }}>{item.title}</Text>
              {item.is_featured ? <Icon name="Crown" size={14} color={C.goldText} /> : null}
            </View>
            <Text style={[ui.muted, { marginTop: 2 }]}>{item.status} • {item.offer_price ?? '-'} / {item.original_price ?? '-'}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Pressable onPress={() => setStatus(item.id, item.status === 'published' ? 'archived' : 'published')} style={ui.smallBtn}><Text style={ui.smallBtnText}>{item.status === 'published' ? 'أرشفة' : 'نشر'}</Text></Pressable>
              <Pressable onPress={() => remove(item.id)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
            </View>
          </View>
        ))}
        {filtered.length === 0 && <Text style={[ui.muted, { marginTop: 8 }]}>لا توجد عروض.</Text>}
      </View>
    </ScrollView>
  );
}
