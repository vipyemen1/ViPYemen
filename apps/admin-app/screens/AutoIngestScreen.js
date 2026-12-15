import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { fetchRows, insertRow, patchRow, removeRow, requireAdmin, showError, statusColor } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { ui, C } from '../lib/ui';

/**
 * المصادر وإخفاء الهوية — port of web AdminSources.
 * Tables: ingest_sources, ingest_logs, ingest_blocklist, app_config (anonymity), listings.
 */
const EMPTY = { name: '', url: '', category: 'jobs', type: 'rss', is_active: true };

export default function AutoIngestScreen() {
  const [sources, setSources] = useState([]);
  const [logs, setLogs] = useState([]);
  const [pending, setPending] = useState([]);
  const [blocklist, setBlocklist] = useState([]);
  const [anonymity, setAnonymity] = useState(null);
  const [loading, setLoading] = useState(false);
  const [kw, setKw] = useState('');
  const [draft, setDraft] = useState(EMPTY);
  const [editId, setEditId] = useState(null);
  const [attachTo, setAttachTo] = useState(null);
  const [attachQuery, setAttachQuery] = useState('');
  const [attachResults, setAttachResults] = useState([]);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const [s, l, p, b, cfg] = await Promise.all([
        fetchRows('ingest_sources', { limit: 200 }),
        sb.from('ingest_logs').select('*,ingest_sources(name)').order('run_at', { ascending: false }).limit(30),
        fetchRows('listings', { limit: 30, filters: [{ col: 'status', val: 'pending_review' }] }),
        fetchRows('ingest_blocklist', { order: 'keyword', limit: 200 }),
        sb.from('app_config').select('value').eq('key', 'anonymity').maybeSingle(),
      ]);
      setSources(s);
      setLogs(l.data || []);
      setPending(p);
      setBlocklist(b);
      setAnonymity(cfg.data?.value || null);
    } catch (e) { showError(e); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  function openEdit(row) {
    setEditId(row.id);
    setDraft({ name: row.name || '', url: row.url || '', category: row.category || 'jobs', type: row.type || 'rss', is_active: !!row.is_active });
  }
  function reset() { setEditId(null); setDraft(EMPTY); }

  async function saveSource() {
    if (!draft.name.trim() || !draft.url.trim()) { Alert.alert('تنبيه', 'الاسم والرابط مطلوبان'); return; }
    setBusy(true);
    try {
      const payload = { name: draft.name.trim(), url: draft.url.trim(), category: draft.category || 'jobs', type: draft.type || 'rss', is_active: !!draft.is_active };
      if (editId) await patchRow('ingest_sources', editId, payload);
      else await insertRow('ingest_sources', payload);
      reset();
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function toggleSource(row) {
    try { await patchRow('ingest_sources', row.id, { is_active: !row.is_active }); await load(); }
    catch (e) { showError(e); }
  }
  async function removeSource(row) {
    Alert.alert('حذف المصدر', `حذف «${row.name}»؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('ingest_sources', row.id); await load(); } catch (e) { showError(e); } } },
    ]);
  }

  async function syncNow() {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('auto-ingest', { body: { manual: true } });
      if (error) throw error;
      Alert.alert('تم التشغيل', JSON.stringify(data).slice(0, 300));
      await load();
    } catch (e) { Alert.alert('تعذر التشغيل', String(e?.message || e)); } finally { setBusy(false); }
  }

  async function review(id, status) {
    try { await patchRow('listings', id, { status }); await load(); }
    catch (e) { showError(e); }
  }

  async function addBlocked() {
    const k = kw.trim();
    if (!k) return;
    try { await insertRow('ingest_blocklist', { keyword: k, reason: 'manual' }); setKw(''); await load(); }
    catch (e) { showError(e); }
  }
  async function removeBlocked(keyword) {
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { error } = await sb.from('ingest_blocklist').delete().eq('keyword', keyword);
      if (error) throw error;
      await load();
    } catch (e) { showError(e); }
  }

  async function findSubmissions() {
    const q = attachQuery.trim();
    if (!q) return;
    try {
      const sb = getSupabase();
      const { data, error } = await sb.from('listings').select('id,title,category,status,contact_phone').or(`title.ilike.%${q}%,contact_phone.ilike.%${q}%`).limit(20);
      if (error) throw error;
      setAttachResults(data || []);
    } catch (e) { showError(e); }
  }
  async function attach(listing) {
    try { await patchRow('listings', listing.id, { source_url: attachTo?.url || null }); setAttachTo(null); setAttachResults([]); Alert.alert('تم', 'تم ربط رابط المصدر بالطلب.'); }
    catch (e) { showError(e); }
  }

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>المصادر وإخفاء الهوية</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>RSS/Sitemap فقط • {sources.length} مصدر</Text>
        </View>
        <Pressable onPress={load} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>إخفاء الهوية</Text>
        <Text style={[ui.body, { marginTop: 4 }]}>الحالة: {anonymity ? 'مهيأ' : 'غير مضبوط في app_config/anonymity'}</Text>
        {anonymity ? <Text style={[ui.muted, { marginTop: 4 }]}>{JSON.stringify(anonymity).slice(0, 300)}</Text> : null}
        <Pressable onPress={syncNow} disabled={busy} style={[ui.btnGold, { marginTop: 10 }]}><Text style={ui.btnGoldText}>تشغيل السحب يدوياً</Text></Pressable>
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>{editId ? 'تعديل مصدر' : 'إضافة مصدر'}</Text>
        <Text style={ui.label}>الاسم *</Text>
        <TextInput style={ui.input} value={draft.name} onChangeText={(v) => setDraft((d) => ({ ...d, name: v }))} />
        <Text style={ui.label}>الرابط *</Text>
        <TextInput style={ui.input} autoCapitalize="none" value={draft.url} onChangeText={(v) => setDraft((d) => ({ ...d, url: v }))} />
        <Text style={ui.label}>التصنيف (jobs / real_estate / emarket / software)</Text>
        <TextInput style={ui.input} value={draft.category} onChangeText={(v) => setDraft((d) => ({ ...d, category: v }))} />
        <Text style={ui.label}>النوع (rss / sitemap)</Text>
        <TextInput style={ui.input} value={draft.type} onChangeText={(v) => setDraft((d) => ({ ...d, type: v }))} />
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          <Pressable onPress={saveSource} disabled={busy} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>{editId ? 'حفظ' : 'إضافة'}</Text></Pressable>
          {editId ? <Pressable onPress={reset} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>إلغاء</Text></Pressable> : null}
        </View>
      </View>

      {loading && sources.length === 0 ? <ActivityIndicator color={C.gold400} /> : null}
      {sources.map((s) => (
        <View key={s.id} style={ui.card}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1, color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{s.name}</Text>
            <View style={[ui.chip, { borderColor: statusColor(s.is_active ? 'active' : 'paused') }]}><Text style={[ui.chipText, { color: statusColor(s.is_active ? 'active' : 'paused') }]}>{s.is_active ? 'نشط' : 'متوقف'}</Text></View>
          </View>
          <Text style={[ui.muted, { marginTop: 4 }]}>{s.category} • {s.type} • {s.url}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>آخر تشغيل: {s.last_run_at ? new Date(s.last_run_at).toLocaleString() : '-'} • فشل: {s.fail_count || 0} • {s.last_status || '-'}</Text>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <Pressable onPress={() => toggleSource(s)} style={s.is_active ? ui.warnBtn : ui.successBtn}><Text style={s.is_active ? ui.warnBtnText : ui.successBtnText}>{s.is_active ? 'إيقاف' : 'تفعيل'}</Text></Pressable>
            <Pressable onPress={() => openEdit(s)} style={ui.smallBtn}><Text style={ui.smallBtnText}>تعديل</Text></Pressable>
            <Pressable onPress={() => { setAttachTo(s); setAttachResults([]); }} style={ui.smallBtn}><Text style={ui.smallBtnText}>ربط بطلب</Text></Pressable>
            <Pressable onPress={() => removeSource(s)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      ))}

      {attachTo ? (
        <View style={ui.card}>
          <Text style={ui.h2}>ربط «{attachTo.name}» بطلب</Text>
          <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
            <TextInput style={[ui.input, { flex: 1 }]} placeholder="عنوان أو هاتف" placeholderTextColor={C.textMuted} value={attachQuery} onChangeText={setAttachQuery} />
            <Pressable onPress={findSubmissions} style={[ui.smallBtn, { alignSelf: 'flex-start', paddingVertical: 12 }]}><Text style={ui.smallBtnText}>بحث</Text></Pressable>
          </View>
          {attachResults.map((r) => (
            <Pressable key={r.id} onPress={() => attach(r)} style={ui.row}>
              <Text style={{ color: C.textTitle, fontWeight: '600', textAlign: 'right' }}>{r.title}</Text>
              <Text style={[ui.muted, { marginTop: 2 }]}>{r.category} • {r.status}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => setAttachTo(null)} style={[ui.btnGhost, { marginTop: 8 }]}><Text style={ui.btnGhostText}>إغلاق</Text></Pressable>
        </View>
      ) : null}

      <Text style={[ui.h2, { marginTop: 8 }]}>مراجعة المعلّق ({pending.length})</Text>
      {pending.length === 0 ? <Text style={ui.muted}>لا يوجد.</Text> : pending.map((p) => (
        <View key={p.id} style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{p.title}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{p.category} • {p.city || '-'} • {p.source_name || '-'}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{p.source_url || ''}</Text>
          <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 8 }}>
            <Pressable onPress={() => review(p.id, 'active')} style={ui.successBtn}><Text style={ui.successBtnText}>قبول</Text></Pressable>
            <Pressable onPress={() => review(p.id, 'blocked')} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حظر</Text></Pressable>
          </View>
        </View>
      ))}

      <Text style={[ui.h2, { marginTop: 8 }]}>المحظورات</Text>
      <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 10 }}>
        <TextInput style={[ui.input, { flex: 1 }]} value={kw} onChangeText={setKw} placeholder="كلمة محظورة" placeholderTextColor={C.textMuted} />
        <Pressable onPress={addBlocked} style={[ui.smallBtn, { alignSelf: 'flex-start', paddingVertical: 12 }]}><Text style={ui.smallBtnText}>إضافة</Text></Pressable>
      </View>
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
        {blocklist.map((b) => (
          <Pressable key={b.keyword} onPress={() => removeBlocked(b.keyword)} style={ui.chip}>
            <Text style={ui.chipText}>{b.keyword} ✕</Text>
          </Pressable>
        ))}
      </View>

      <Text style={[ui.h2, { marginTop: 12 }]}>سجل التشغيل</Text>
      {logs.map((l) => (
        <View key={l.id} style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{l.ingest_sources?.name || l.source_id}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>fetched={l.fetched} inserted={l.inserted} skipped={l.skipped_duplicate} blocked={l.blocked}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{l.error || 'ok'} • {l.run_at ? new Date(l.run_at).toLocaleString() : ''}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
