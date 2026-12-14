import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { ui, C } from '../lib/ui';

export default function UsersScreen() {
  const [items, setItems] = useState([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const { data, error } = await sb.from('profiles').select('id,email,name,phone,role,status,created_at').order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      setItems(data || []);
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function setRole(id, role) { try { const sb = getSupabase(); const { error } = await sb.from('profiles').update({ role }).eq('id', id); if (error) throw error; await load(); } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } }
  async function setStatus(id, status) { try { const sb = getSupabase(); const { error } = await sb.from('profiles').update({ status }).eq('id', id); if (error) throw error; await load(); } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } }

  const filtered = items.filter((u) => !q || (u.name || '').includes(q) || (u.email || '').includes(q) || (u.phone || '').includes(q));
  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <Text style={ui.title}>المستخدمون</Text>
      <Text style={[ui.muted, { marginTop: 4, marginBottom: 12 }]}>إدارة profiles (role/status) عبر Supabase. profiles بلا عمود is_admin — الدور من role فقط.</Text>
      <View style={ui.card}>
        <View style={ui.rowBetween}>
          <Text style={ui.h2}>القائمة ({filtered.length})</Text>
          <Pressable onPress={load}><Text style={ui.gold}>{loading ? '...' : 'تحديث'}</Text></Pressable>
        </View>
        <TextInput style={ui.input} placeholder="بحث بالاسم/البريد/الهاتف" placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
        {filtered.map((u) => (
          <View key={u.id} style={ui.row}>
            <Text style={{ fontWeight: '700', color: C.textTitle }}>{u.name || u.email || u.id}</Text>
            <Text style={ui.muted}>{u.email || '-'} • {u.phone || '-'}</Text>
            <Text style={[ui.body, { marginTop: 2 }]}>الدور: {u.role} • الحالة: {u.status}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <Pressable onPress={() => setRole(u.id, u.role === 'admin' ? 'user' : 'admin')} style={ui.smallBtn}><Text style={ui.smallBtnText}>{u.role === 'admin' ? 'جعله مستخدم' : 'جعله أدمن'}</Text></Pressable>
              <Pressable onPress={() => setStatus(u.id, u.status === 'active' ? 'blocked' : 'active')} style={u.status === 'active' ? ui.dangerBtn : ui.successBtn}><Text style={u.status === 'active' ? ui.dangerBtnText : ui.successBtnText}>{u.status === 'active' ? 'حظر' : 'تفعيل'}</Text></Pressable>
            </View>
          </View>
        ))}
        {filtered.length === 0 && <Text style={[ui.muted, { marginTop: 8 }]}>لا يوجد مستخدمون أو لا تملك صلاحية القراءة.</Text>}
      </View>
    </ScrollView>
  );
}
