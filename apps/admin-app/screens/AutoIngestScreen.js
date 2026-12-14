import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, Alert, TextInput } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { checkIsAdmin } from '../lib/adminGuard';
import { ui, C } from '../lib/ui';

export default function AutoIngestScreen() {
  const [sources, setSources] = useState([]);
  const [logs, setLogs] = useState([]);
  const [pending, setPending] = useState([]);
  const [blocklist, setBlocklist] = useState([]);
  const [kw, setKw] = useState('');

  async function load() {
    const sb = getSupabase();
    const [s, l, p, b] = await Promise.all([
      sb.from('ingest_sources').select('*').order('created_at', { ascending: false }).limit(50),
      sb.from('ingest_logs').select('*,ingest_sources(name)').order('run_at', { ascending: false }).limit(30),
      sb.from('listings').select('*').eq('status', 'pending_review').order('created_at', { ascending: false }).limit(30),
      sb.from('ingest_blocklist').select('*').order('keyword', { ascending: true }).limit(100),
    ]);
    setSources(s.data || []); setLogs(l.data || []); setPending(p.data || []); setBlocklist(b.data || []);
  }
  useEffect(() => { load().catch(() => {}); }, []);

  async function guard() { const r = await checkIsAdmin(); if (!r.ok) throw new Error(r.error || 'NOT_ADMIN'); return r; }

  async function toggleSource(src) {
    try {
      await guard(); const sb = getSupabase();
      const { error } = await sb.from('ingest_sources').update({ is_active: !src.is_active }).eq('id', src.id);
      if (error) throw error; await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }
  async function runNow() {
    try {
      await guard();
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('auto-ingest', { body: { manual: true } });
      if (error) throw error;
      Alert.alert('تم التشغيل', JSON.stringify(data).slice(0, 300));
      await load();
    } catch (e) { Alert.alert('تعذر التشغيل', String(e?.message || e)); }
  }
  async function review(id, status) {
    try {
      await guard(); const sb = getSupabase();
      const { error } = await sb.from('listings').update({ status }).eq('id', id);
      if (error) throw error; await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }
  async function addBlocked() {
    const k = kw.trim(); if (!k) return;
    try {
      await guard(); const sb = getSupabase();
      const { error } = await sb.from('ingest_blocklist').insert({ keyword: k, reason: 'manual' });
      if (error) throw error; setKw(''); await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }
  async function removeBlocked(keyword) {
    try {
      await guard(); const sb = getSupabase();
      const { error } = await sb.from('ingest_blocklist').delete().eq('keyword', keyword);
      if (error) throw error; await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Text style={ui.title}>المصادر وإخفاء الهوية</Text>
      <Text style={[ui.muted, { marginTop: 4, marginBottom: 10 }]}>ممنوع Facebook/WhatsApp/Google Play/App Store/Linktree. السحب RSS/Sitemap فقط.</Text>
      <Pressable onPress={runNow} style={ui.btnGold}><Text style={ui.btnGoldText}>تشغيل يدوي الآن</Text></Pressable>
      <View style={{ height: 12 }} />
      {sources.map((s) => (
        <View key={s.id} style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700' }}>{s.name} ({s.category})</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{s.url}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>الحالة: {s.is_active ? 'نشط' : 'متوقف'} | آخر تشغيل: {s.last_run_at ? new Date(s.last_run_at).toLocaleString() : '-'} | fail={s.fail_count}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>آخر نتيجة: {s.last_status || '-'}</Text>
          <Pressable onPress={() => toggleSource(s)} style={[s.is_active ? ui.dangerBtn : ui.successBtn, { alignSelf: 'flex-end', marginTop: 8 }]}>
            <Text style={s.is_active ? ui.dangerBtnText : ui.successBtnText}>{s.is_active ? 'إيقاف' : 'تفعيل'}</Text>
          </Pressable>
        </View>
      ))}

      <Text style={[ui.title, { fontSize: 18, marginTop: 12, marginBottom: 8 }]}>مراجعة المعلّق (pending_review)</Text>
      {pending.length === 0 ? <Text style={ui.muted}>لا يوجد.</Text> : pending.map((p) => (
        <View key={p.id} style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700' }}>{p.title}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{p.category} | {p.city || '-'} | {p.source_name || '-'}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{p.source_url || ''}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Pressable onPress={() => review(p.id, 'active')} style={ui.successBtn}><Text style={ui.successBtnText}>قبول</Text></Pressable>
            <Pressable onPress={() => review(p.id, 'blocked')} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حظر</Text></Pressable>
          </View>
        </View>
      ))}

      <Text style={[ui.title, { fontSize: 18, marginTop: 12, marginBottom: 8 }]}>المحظورات</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput style={[ui.input, { flex: 1 }]} value={kw} onChangeText={setKw} placeholder="كلمة محظورة" placeholderTextColor={C.textMuted} />
        <Pressable onPress={addBlocked} style={[ui.smallBtn, { alignSelf: 'flex-start', paddingVertical: 12 }]}><Text style={ui.smallBtnText}>إضافة</Text></Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {blocklist.map((b) => (
          <Pressable key={b.keyword} onPress={() => removeBlocked(b.keyword)} style={ui.chip}>
            <Text style={ui.chipText}>{b.keyword} ✕</Text>
          </Pressable>
        ))}
      </View>

      <Text style={[ui.title, { fontSize: 18, marginTop: 12, marginBottom: 8 }]}>سجل التشغيل</Text>
      {logs.map((l) => (
        <View key={l.id} style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700' }}>{l.ingest_sources?.name || l.source_id}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>fetched={l.fetched} inserted={l.inserted} skipped={l.skipped_duplicate} blocked={l.blocked}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{l.error || 'ok'} • {l.run_at ? new Date(l.run_at).toLocaleString() : ''}</Text>
        </View>
      ))}
      <Pressable onPress={load} style={[ui.btnGhost, { marginTop: 10 }]}><Text style={ui.btnGhostText}>تحديث</Text></Pressable>
    </ScrollView>
  );
}
