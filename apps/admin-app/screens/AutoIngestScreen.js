import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { ErrorState } from '../lib/StatusNotice';
import { fetchRows, insertRow, patchRow, removeRow, requireAdmin, showError, statusColor, nowIso } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { ui, C } from '../lib/ui';
import { useLiveRefresh } from '../lib/useLive';
import { listingQualityMissing, isQualityOverridden } from '../lib/listingQuality';
import { setAppConfig } from '../lib/appConfig';

/**
 * المصادر وإخفاء الهوية — port of web AdminSources.
 * Tables: ingest_sources, ingest_logs, ingest_blocklist, app_config (anonymity), listings.
 */
const EMPTY = { name: '', url: '', category: 'jobs', type: 'rss', is_active: true };

export default function AutoIngestScreen() {
  const [sources, setSources] = useState([]);
  const [logs, setLogs] = useState([]);
  const [pending, setPending] = useState([]);
  const [rejected, setRejected] = useState([]);
  const [blocklist, setBlocklist] = useState([]);
  const [anonymity, setAnonymity] = useState(null);
  const [anonDraft, setAnonDraft] = useState({ enabled: true, hide_source_name: true, hide_source_url: true, display_label: 'مصدر موثوق' });
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);
  const [kw, setKw] = useState('');
  const [draft, setDraft] = useState(EMPTY);
  const [editId, setEditId] = useState(null);
  const [attachTo, setAttachTo] = useState(null);
  const [attachQuery, setAttachQuery] = useState('');
  const [attachResults, setAttachResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [telegram, setTelegram] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const [s, l, p, r, b, cfg, tg] = await Promise.all([
        fetchRows('ingest_sources', { limit: 200 }),
        sb.from('ingest_logs').select('*,ingest_sources(name)').order('run_at', { ascending: false }).limit(30),
        fetchRows('listings', { limit: 100, filters: [{ col: 'status', val: 'pending_review' }] }),
        fetchRows('listings', { limit: 100, order: 'updated_at', filters: [{ col: 'status', val: 'rejected' }] }),
        fetchRows('ingest_blocklist', { order: 'keyword', limit: 200 }),
        sb.from('app_config').select('value').eq('key', 'anonymity').maybeSingle(),
        sb.functions.invoke('telegram-admin', { body: { action: 'getChannelHealth' } }).catch(() => ({ data: null })),
      ]);
      setSources(s);
      setLogs(l.data || []);
      setPending(p);
      setRejected(r);
      setBlocklist(b);
      const anon = cfg.data?.value || null;
      setAnonymity(anon);
      if (anon) setAnonDraft({
        enabled: anon.enabled !== false,
        hide_source_name: anon.hide_source_name !== false,
        hide_source_url: anon.hide_source_url !== false,
        display_label: anon.display_label || 'مصدر موثوق',
      });
      setTelegram(tg?.data || null);
      setLoadError('');
    } catch (e) { setLoadError(String(e?.message || e)); showError(e); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  useLiveRefresh(load, ['listings', 'ingest_sources', 'ingest_logs', 'ingest_blocklist'], { pollMs: 45000 });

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

  async function saveAnonymity() {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const value = { ...anonDraft, display_label: String(anonDraft.display_label || '').trim() || 'مصدر موثوق', updated_at: nowIso() };
      const { error } = await setAppConfig(sb, 'anonymity', value);
      if (error) throw error;
      setAnonymity(value);
      Alert.alert('تم', 'حُفظ إعداد إخفاء الهوية في app_config/anonymity.');
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function syncNow() {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('auto-ingest', { body: { action: 'sync' } });
      if (error) throw error;
      if (data?.ok === false) throw new Error(data.error || 'فشل التشغيل');
      const t = data?.totals || {};
      Alert.alert('تم التشغيل', `مصادر: ${data?.sources ?? 0}\nجديد (إجمالي): ${t.inserted ?? 0} — منشور: ${t.published ?? 0} · مراجعة: ${t.pending ?? 0} · مرفوض: ${t.rejected ?? 0} · مكرر: ${t.skipped_duplicate ?? 0} · محظور: ${t.blocked ?? 0}\nتيليجرام: ${t.telegram_posted ?? 0} (أخطاء ${t.telegram_errors ?? 0})`);
      await load();
    } catch (e) { Alert.alert('تعذر التشغيل', String(e?.message || e)); } finally { setBusy(false); }
  }

  async function review(row, decision, override = false) {
    if (decision === 'approve' && !override && !isQualityOverridden(row)) {
      const missing = listingQualityMissing(row);
      if (missing.length > 0) {
        Alert.alert(
          'لا يمكن قبول ونشر إعلان ناقص',
          `الحقول الناقصة:\n• ${missing.join('\n• ')}`,
          [
            { text: 'إلغاء', style: 'cancel' },
            { text: 'استثناء صريح ونشر', style: 'destructive', onPress: () => review(row, 'approve', true) },
          ]
        );
        return;
      }
    }
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      if (decision === 'delete') {
        const { error } = await sb.from('listings').delete().eq('id', row.id);
        if (error) throw error;
      } else if (decision === 'reject') {
        const { error } = await sb.from('listings').update({ status: 'rejected', updated_at: nowIso() }).eq('id', row.id);
        if (error) throw error;
      } else {
        const days = row.category === 'jobs' ? 30 : row.category === 'real_estate' ? 45 : 21;
        const qPatch = override ? { quality_override: true, quality_override_reason: 'استثناء صريح من الأدمن عبر تطبيق الإدارة' } : {};
        const { error } = await sb.from('listings').update({
          status: 'active', published_at: nowIso(), updated_at: nowIso(),
          expires_at: new Date(Date.now() + days * 86400000).toISOString(), platform_visible_days: days, ...qPatch,
        }).eq('id', row.id);
        if (error) throw error;
        const { data: tg } = await sb.functions.invoke('telegram-admin', { body: { action: 'publishListing', listingId: row.id } });
        try {
          // The DB trigger writes this notification; insert only if it is absent.
          const { data: existingNotif } = await sb.from('notifications').select('id')
            .contains('payload', { listing_id: row.id, kind: 'listing_published' }).limit(1);
          if (!Array.isArray(existingNotif) || existingNotif.length === 0) {
            await sb.from('notifications').insert({ title: 'تم نشر إعلانك', message: `تم قبول ونشر «${row.title || 'إعلانك'}» على منصة ViP Yemen.`, category: row.category || 'general', target_type: 'all', status: 'sent', payload: { listing_id: row.id, kind: 'listing_published' } });
          }
        } catch { /* notification must not break publishing */ }
        Alert.alert('نُشر الإعلان', tg?.ok ? `أُرسل إلى تيليجرام (رسالة ${tg.message_id}).` : `نُشر. تيليجرام: ${tg?.error || 'لم يُرسل'}`);
      }
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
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

      <ErrorState message={loadError} onRetry={load} />

      <View style={ui.card}>
        <Text style={ui.h2}>إخفاء الهوية</Text>
        <Text style={[ui.body, { marginTop: 4 }]}>الحالة: {anonymity ? 'مضبوط في app_config/anonymity' : 'غير مضبوط في app_config/anonymity'}</Text>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
          <Text style={[ui.body, { flex: 1 }]}>تفعيل إخفاء الهوية</Text>
          <Switch value={!!anonDraft.enabled} onValueChange={(v) => setAnonDraft((d) => ({ ...d, enabled: v }))} />
        </View>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
          <Text style={[ui.body, { flex: 1 }]}>إخفاء اسم المصدر عن المستخدم</Text>
          <Switch value={!!anonDraft.hide_source_name} onValueChange={(v) => setAnonDraft((d) => ({ ...d, hide_source_name: v }))} />
        </View>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
          <Text style={[ui.body, { flex: 1 }]}>إخفاء رابط المصدر عن المستخدم</Text>
          <Switch value={!!anonDraft.hide_source_url} onValueChange={(v) => setAnonDraft((d) => ({ ...d, hide_source_url: v }))} />
        </View>
        <Text style={[ui.label, { marginTop: 10 }]}>الاسم البديل الظاهر للمستخدم</Text>
        <TextInput style={ui.input} value={anonDraft.display_label} onChangeText={(v) => setAnonDraft((d) => ({ ...d, display_label: v }))} placeholder="مصدر موثوق" placeholderTextColor={C.textMuted} />
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          <Pressable onPress={saveAnonymity} disabled={busy} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>حفظ إعداد إخفاء الهوية</Text></Pressable>
          <Pressable onPress={syncNow} disabled={busy} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>تشغيل السحب يدوياً</Text></Pressable>
        </View>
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

      <View style={ui.card}>
        <Text style={ui.h2}>حالة تيليجرام</Text>
        {telegram ? (
          telegram.ok === false ? (
            <Text style={[ui.muted, { color: C.danger, marginTop: 4 }]}>خطأ: {telegram.error || 'TELEGRAM_ERROR'}</Text>
          ) : (
            <>
              <Text style={[ui.muted, { marginTop: 4 }]}>القناة: {telegram.title || telegram.username || telegram.channel_id || '-'} ({telegram.channel_id || '-'})</Text>
              <Text style={[ui.muted, { marginTop: 2 }]}>البوت مشرف؟ {telegram.is_admin ? 'نعم' : 'لا'} ({telegram.bot_status || 'unknown'})</Text>
              <Text style={[ui.muted, { marginTop: 2 }]}>آخر رسالة ناجحة: {telegram.last_success ? `#${telegram.last_success.message_id} — ${telegram.last_success.at}` : '-'}</Text>
              <Text style={[ui.muted, { marginTop: 2, color: C.danger }]}>آخر خطأ: {telegram.last_error?.text || '-'}</Text>
            </>
          )
        ) : <Text style={ui.muted}>اضغط تحديث لفحص القناة.</Text>}
      </View>

      <Text style={[ui.h2, { marginTop: 8 }]}>مراجعة المعلّق ({pending.length})</Text>
      {pending.length === 0 ? <Text style={ui.muted}>لا يوجد.</Text> : pending.map((p) => (
        <View key={p.id} style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{p.title}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{p.category} • {p.city || '-'} • {p.source_name || '-'}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{p.source_url || ''}</Text>
          {(() => {
            const missing = listingQualityMissing(p);
            return missing.length > 0 ? (
              <Text style={{ color: C.danger, fontSize: 11, fontWeight: '800', marginTop: 4 }}>ناقص للنشر: {missing.join(' · ')}</Text>
            ) : <Text style={{ color: C.success, fontSize: 11, fontWeight: '700', marginTop: 4 }}>مكتمل الحقول الأساسية</Text>;
          })()}
          <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 8 }}>
            <Pressable onPress={() => review(p, 'approve')} style={ui.successBtn}><Text style={ui.successBtnText}>قبول ونشر</Text></Pressable>
            <Pressable onPress={() => review(p, 'reject')} style={ui.warnBtn}><Text style={ui.warnBtnText}>رفض</Text></Pressable>
            <Pressable onPress={() => review(p, 'delete')} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      ))}

      <Text style={[ui.h2, { marginTop: 8 }]}>قائمة المرفوضات ({rejected.length})</Text>
      {rejected.length === 0 ? <Text style={ui.muted}>لا يوجد.</Text> : rejected.map((p) => (
        <View key={p.id} style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{p.title || '(بلا عنوان)'}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{p.category} • {p.source_name || '-'} • {p.created_at ? new Date(p.created_at).toLocaleString() : ''}</Text>
          <Text style={{ color: C.danger, fontSize: 11, fontWeight: '800', marginTop: 4 }}>سبب الرفض: {p.admin_note || 'غير مسجل'}</Text>
          {p.source_url ? <Text style={[ui.muted, { marginTop: 2 }]}>{p.source_url}</Text> : null}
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
          <Text style={[ui.muted, { marginTop: 2 }]}>fetched={l.fetched} · جديد={l.inserted} · منشور={l.published ?? 0} · مراجعة={l.pending ?? 0} · مرفوض={l.rejected ?? 0} · مكرر={l.skipped_duplicate} · محظور={l.blocked}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{l.error || 'ok'} • {l.run_at ? new Date(l.run_at).toLocaleString() : ''}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
