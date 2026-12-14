import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { ui, C } from '../lib/ui';

export default function NotificationsScreen() {
  const [items, setItems] = useState([]);
  const [draft, setDraft] = useState({ title: '', message: '', category: 'general' });
  const [loading, setLoading] = useState(false);

  async function load() { setLoading(true); try { const sb = getSupabase(); const { data, error } = await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50); if (error) throw error; setItems(data || []); } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setLoading(false); } }
  useEffect(() => { load(); }, []);

  async function send() { if (!draft.title.trim()) return Alert.alert('تنبيه', 'العنوان مطلوب'); try { const sb = getSupabase(); const { error } = await sb.from('notifications').insert({ title: draft.title.trim(), message: draft.message.trim(), category: draft.category || 'general', target_type: 'all', status: 'sent' }); if (error) throw error; setDraft({ title: '', message: '', category: 'general' }); await load(); Alert.alert('تم', 'تم إرسال/حفظ الإشعار.'); } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } }
  async function remove(id) { try { const sb = getSupabase(); const { error } = await sb.from('notifications').delete().eq('id', id); if (error) throw error; await load(); } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } }

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <Text style={ui.title}>الإشعارات</Text>
      <Text style={[ui.muted, { marginTop: 4, marginBottom: 12 }]}>إرسال إشعارات محفوظة في Supabase (notifications).</Text>
      <View style={ui.card}>
        <Text style={ui.h2}>إرسال إشعار يدوي</Text>
        <TextInput style={ui.input} placeholder="عنوان الإشعار *" placeholderTextColor={C.textMuted} value={draft.title} onChangeText={(v) => setDraft((d) => ({ ...d, title: v }))} />
        <TextInput style={[ui.input, ui.inputMultiline]} multiline placeholder="نص الإشعار *" placeholderTextColor={C.textMuted} value={draft.message} onChangeText={(v) => setDraft((d) => ({ ...d, message: v }))} />
        <TextInput style={ui.input} placeholder="التصنيف (general/system/jobs/real_estate/emarket/software)" placeholderTextColor={C.textMuted} value={draft.category} onChangeText={(v) => setDraft((d) => ({ ...d, category: v }))} />
        <Pressable onPress={send} style={ui.btnGold}><Text style={ui.btnGoldText}>إرسال الإشعار</Text></Pressable>
      </View>
      <View style={ui.card}>
        <View style={ui.rowBetween}>
          <Text style={ui.h2}>سجل الإشعارات ({items.length})</Text>
          <Pressable onPress={load}><Text style={ui.gold}>{loading ? '...' : 'تحديث'}</Text></Pressable>
        </View>
        {items.map((n) => (
          <View key={n.id} style={ui.row}>
            <Text style={{ fontWeight: '700', color: C.textTitle }}>{n.title}</Text>
            <Text style={ui.muted}>{n.category} • {n.created_at ? new Date(n.created_at).toLocaleString() : ''}</Text>
            <Text style={[ui.body, { marginTop: 4 }]}>{n.message}</Text>
            <Pressable onPress={() => remove(n.id)} style={[ui.dangerBtn, { alignSelf: 'flex-end', marginTop: 8 }]}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        ))}
        {items.length === 0 && <Text style={[ui.muted, { marginTop: 8 }]}>لا توجد إشعارات.</Text>}
      </View>
    </ScrollView>
  );
}
