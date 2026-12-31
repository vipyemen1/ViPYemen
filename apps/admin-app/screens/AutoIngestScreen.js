import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Switch, Text, TextInput, View } from 'react-native';
import { insertRow, nowIso, patchRow, removeRow, requireAdmin, showError, statusColor } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { setAppConfig } from '../lib/appConfig';
import { useLiveRefresh } from '../lib/useLive';
import { usePagedList } from '../lib/useQuery';
import { cachedFetch } from '../lib/cache';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { listingQualityMissing, isQualityOverridden } from '../lib/listingQuality';

const EMPTY = { name: '', url: '', category: 'jobs', type: 'rss', is_active: true };
const TABS = [
  { key: 'sources', label: 'المصادر' },
  { key: 'pending', label: 'المعلّق' },
  { key: 'rejected', label: 'المرفوضات' },
  { key: 'blocklist', label: 'المحظورات' },
  { key: 'logs', label: 'سجل التشغيل' },
];
const PAGE_SIZE = 25;
function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay]);
  return v;
}

async function fetchMeta() {
  const sb = getSupabase();
  const [cfg, tg] = await Promise.all([
    sb.from('app_config').select('value').eq('key', 'anonymity').maybeSingle(),
    sb.functions.invoke('telegram-admin', { body: { action: 'getChannelHealth' } }).catch(() => ({ data: null })),
  ]);
  return { anonymity: cfg?.data?.value || null, telegram: tg?.data || null };
}

export default function AutoIngestScreen() {
  const [tab, setTab] = useState('sources');
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const [anonymity, setAnonymity] = useState(null);
  const [anonDraft, setAnonDraft] = useState({ enabled: true, hide_source_name: true, hide_source_url: true, display_label: 'مصدر موثوق' });
  const [telegram, setTelegram] = useState(null);
  const [kw, setKw] = useState('');
  const [draft, setDraft] = useState(EMPTY);
  const [editId, setEditId] = useState(null);
  const [attachTo, setAttachTo] = useState(null);
  const [attachQuery, setAttachQuery] = useState('');
  const [attachResults, setAttachResults] = useState([]);
  const [busy, setBusy] = useState(false);

  const key = useMemo(() => `autoingest:${tab}:${term}`, [tab, term]);
  const fetchPage = useCallback(async ({ offset, limit }) => {
    const sb = getSupabase();
    const safe = term.replace(/[%,()]/g, ' ').trim();
    if (tab === 'sources') {
      let query = sb.from('ingest_sources').select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false });
      if (safe) query = query.or(`name.ilike.%${safe}%,url.ilike.%${safe}%,category.ilike.%${safe}%`);
      const { data, error, count } = await query.range(offset, offset + limit - 1);
      if (error) throw error;
      return { items: data || [], total: count ?? (data || []).length };
    }
    if (tab === 'pending' || tab === 'rejected') {
      let query = sb.from('listings').select('*', { count: 'exact' }).eq('status', tab === 'pending' ? 'pending_review' : 'rejected').order('created_at', { ascending: false }).order('id', { ascending: false });
      if (safe) query = query.or(`title.ilike.%${safe}%,city.ilike.%${safe}%,contact_phone.ilike.%${safe}%,contact_whatsapp.ilike.%${safe}%`);
      const { data, error, count } = await query.range(offset, offset + limit - 1);
      if (error) throw error;
      return { items: data || [], total: count ?? (data || []).length };
    }
    if (tab === 'blocklist') {
      let query = sb.from('ingest_blocklist').select('*', { count: 'exact' }).order('keyword', { ascending: true });
      if (safe) query = query.ilike('keyword', `%${safe}%`);
      const { data, error, count } = await query.range(offset, offset + limit - 1);
      if (error) throw error;
      return { items: data || [], total: count ?? (data || []).length };
    }
    let query = sb.from('ingest_logs').select('*,ingest_sources(name)', { count: 'exact' }).order('run_at', { ascending: false }).order('id', { ascending: false });
    if (safe) query = query.ilike('error', `%${safe}%`);
    const { data, error, count } = await query.range(offset, offset + limit - 1);
    if (error) throw error;
    return { items: data || [], total: count ?? (data || []).length };
  }, [tab, term]);
  const list = usePagedList(key, fetchPage, { pageSize: PAGE_SIZE, screen: 'auto_ingest' });
  const { items: rows, total, loading, refreshing, loadingMore, error: loadError, reload, setItems, loadMore } = list;

  useEffect(() => {
    cachedFetch('autoingest:meta', fetchMeta, { ttl: 60000 }).then((m) => {
      if (!m) return;
      setAnonymity(m.anonymity || null);
      setTelegram(m.telegram || null);
      if (m.anonymity) setAnonDraft({
        enabled: m.anonymity.enabled !== false,
        hide_source_name: m.anonymity.hide_source_name !== false,
        hide_source_url: m.anonymity.hide_source_url !== false,
        display_label: m.anonymity.display_label || 'مصدر موثوق',
      });
    }).catch(() => {});
  }, []);
  useLiveRefresh(() => reload(), ['listings', 'ingest_sources', 'ingest_logs', 'ingest_blocklist'], { pollMs: 90000 });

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
      reload();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }
  async function toggleSource(row) {
    try { await patchRow('ingest_sources', row.id, { is_active: !row.is_active }); setItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, is_active: !row.is_active } : x))); }
    catch (e) { showError(e); }
  }
  function removeSource(row) {
    Alert.alert('حذف المصدر', `حذف «${row.name}»؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('ingest_sources', row.id); setItems((prev) => prev.filter((x) => x.id !== row.id)); reload(); } catch (e) { showError(e); } } },
    ]);
  }

  async function saveAnonymity() {
    setBusy(true);
    try {
      await requireAdmin();
      const value = { ...anonDraft, display_label: String(anonDraft.display_label || '').trim() || 'مصدر موثوق', updated_at: nowIso() };
      const { error } = await setAppConfig(getSupabase(), 'anonymity', value);
      if (error) throw error;
      setAnonymity(value);
      Alert.alert('تم', 'حُفظ إعداد إخفاء الهوية في app_config/anonymity.');
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function syncNow() {
    setBusy(true);
    try {
      await requireAdmin();
      const { data, error } = await getSupabase().functions.invoke('auto-ingest', { body: { action: 'sync' } });
      if (error) throw error;
      if (data?.ok === false) throw new Error(data.error || 'فشل التشغيل');
      const t = data?.totals || {};
      Alert.alert('تم التشغيل', `مصادر: ${data?.sources ?? 0}\nجديد (إجمالي): ${t.inserted ?? 0} — منشور: ${t.published ?? 0} · مراجعة: ${t.pending ?? 0} · مرفوض: ${t.rejected ?? 0} · مكرر: ${t.skipped_duplicate ?? 0} · محظور: ${t.blocked ?? 0}\nتيليجرام: ${t.telegram_posted ?? 0} (أخطاء ${t.telegram_errors ?? 0})`);
      reload();
    } catch (e) { Alert.alert('تعذر التشغيل', String(e?.message || e)); } finally { setBusy(false); }
  }

  async function review(row, decision, override = false) {
    if (decision === 'approve' && !override && !isQualityOverridden(row)) {
      const missing = listingQualityMissing(row);
      if (missing.length > 0) {
        Alert.alert('لا يمكن قبول ونشر إعلان ناقص', `الحقول الناقصة:\n• ${missing.join('\n• ')}`, [
          { text: 'إلغاء', style: 'cancel' },
          { text: 'استثناء صريح ونشر', style: 'destructive', onPress: () => review(row, 'approve', true) },
        ]);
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
        setItems((prev) => prev.filter((x) => x.id !== row.id));
      } else if (decision === 'reject') {
        const { error } = await sb.from('listings').update({ status: 'rejected', updated_at: nowIso() }).eq('id', row.id);
        if (error) throw error;
        setItems((prev) => prev.filter((x) => x.id !== row.id));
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
          const { data: existingNotif } = await sb.from('notifications').select('id').contains('payload', { listing_id: row.id, kind: 'listing_published' }).limit(1);
          if (!Array.isArray(existingNotif) || existingNotif.length === 0) {
            await sb.from('notifications').insert({ title: 'تم نشر إعلانك', message: `تم قبول ونشر «${row.title || 'إعلانك'}» على منصة ViP Yemen.`, category: row.category || 'general', target_type: 'all', status: 'sent', payload: { listing_id: row.id, kind: 'listing_published' } });
          }
        } catch { /* notification must not break publishing */ }
        Alert.alert('نُشر الإعلان', tg?.ok ? `أُرسل إلى تيليجرام (رسالة ${tg.message_id}).` : `نُشر. تيليجرام: ${tg?.error || 'لم يُرسل'}`);
        setItems((prev) => prev.filter((x) => x.id !== row.id));
      }
      reload();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function addBlocked() {
    const k = kw.trim();
    if (!k) return;
    try { await insertRow('ingest_blocklist', { keyword: k, reason: 'manual' }); setKw(''); reload(); }
    catch (e) { showError(e); }
  }
  async function removeBlocked(keyword) {
    try {
      await requireAdmin();
      const { error } = await getSupabase().from('ingest_blocklist').delete().eq('keyword', keyword);
      if (error) throw error;
      setItems((prev) => prev.filter((x) => x.keyword !== keyword));
    } catch (e) { showError(e); }
  }
  async function findSubmissions() {
    const s = attachQuery.trim();
    if (!s) return;
    try {
      const safe = s.replace(/[%,()]/g, ' ').trim();
      const { data, error } = await getSupabase().from('listings').select('id,title,category,status,contact_phone,contact_whatsapp').or(`title.ilike.%${safe}%,contact_phone.ilike.%${safe}%,contact_whatsapp.ilike.%${safe}%`).limit(20);
      if (error) throw error;
      setAttachResults(data || []);
    } catch (e) { showError(e); }
  }
  async function attach(listing) {
    try { await patchRow('listings', listing.id, { source_url: attachTo?.url || null }); setAttachTo(null); setAttachResults([]); Alert.alert('تم', 'تم ربط رابط المصدر بالطلب.'); }
    catch (e) { showError(e); }
  }

  const renderItem = useCallback(({ item: row }) => {
    if (tab === 'sources') {
      return (
        <View style={ui.card}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1, color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{row.name}</Text>
            <View style={[ui.chip, { borderColor: statusColor(row.is_active ? 'active' : 'paused') }]}><Text style={[ui.chipText, { color: statusColor(row.is_active ? 'active' : 'paused') }]}>{row.is_active ? 'نشط' : 'متوقف'}</Text></View>
          </View>
          <Text style={[ui.muted, { marginTop: 4 }]}>{row.category} • {row.type} • {row.url}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>آخر تشغيل: {row.last_run_at ? new Date(row.last_run_at).toLocaleString() : '-'} • فشل: {row.fail_count || 0} • {row.last_status || '-'}</Text>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <Pressable onPress={() => toggleSource(row)} style={row.is_active ? ui.warnBtn : ui.successBtn}><Text style={row.is_active ? ui.warnBtnText : ui.successBtnText}>{row.is_active ? 'إيقاف' : 'تفعيل'}</Text></Pressable>
            <Pressable onPress={() => openEdit(row)} style={ui.smallBtn}><Text style={ui.smallBtnText}>تعديل</Text></Pressable>
            <Pressable onPress={() => { setAttachTo(row); setAttachResults([]); }} style={ui.smallBtn}><Text style={ui.smallBtnText}>ربط بطلب</Text></Pressable>
            <Pressable onPress={() => removeSource(row)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      );
    }
    if (tab === 'pending') {
      const missing = listingQualityMissing(row);
      return (
        <View style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{row.title}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{row.category} • {row.city || '-'} • {row.source_name || '-'}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{row.source_url || ''}</Text>
          {missing.length > 0 ? <Text style={{ color: C.danger, fontSize: 11, fontWeight: '800', marginTop: 4 }}>ناقص للنشر: {missing.join(' · ')}</Text> : <Text style={{ color: C.success, fontSize: 11, fontWeight: '700', marginTop: 4 }}>مكتمل الحقول الأساسية</Text>}
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <Pressable onPress={() => review(row, 'approve')} style={ui.successBtn}><Text style={ui.successBtnText}>قبول ونشر</Text></Pressable>
            <Pressable onPress={() => review(row, 'reject')} style={ui.warnBtn}><Text style={ui.warnBtnText}>رفض</Text></Pressable>
            <Pressable onPress={() => review(row, 'delete')} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      );
    }
    if (tab === 'rejected') {
      return (
        <View style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{row.title || '(بلا عنوان)'}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{row.category} • {row.source_name || '-'} • {row.created_at ? new Date(row.created_at).toLocaleString() : ''}</Text>
          <Text style={{ color: C.danger, fontSize: 11, fontWeight: '800', marginTop: 4 }}>سبب الرفض: {row.admin_note || 'غير مسجل'}</Text>
          {row.source_url ? <Text style={[ui.muted, { marginTop: 2 }]}>{row.source_url}</Text> : null}
        </View>
      );
    }
    if (tab === 'blocklist') {
      return (
        <Pressable onPress={() => removeBlocked(row.keyword)} style={[ui.card, { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }]}>
          <Text style={{ color: C.textTitle, fontWeight: '700' }}>{row.keyword}</Text>
          <Text style={ui.muted}>{row.reason || ''} ✕</Text>
        </Pressable>
      );
    }
    return (
      <View style={ui.card}>
        <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{row.ingest_sources?.name || row.source_id}</Text>
        <Text style={[ui.muted, { marginTop: 2 }]}>fetched={row.fetched} · جديد={row.inserted} · منشور={row.published ?? 0} · مراجعة={row.pending ?? 0} · مرفوض={row.rejected ?? 0} · مكرر={row.skipped_duplicate} · محظور={row.blocked}</Text>
        <Text style={[ui.muted, { marginTop: 2 }]}>{row.error || 'ok'} • {row.run_at ? new Date(row.run_at).toLocaleString() : ''}</Text>
      </View>
    );
  }, [tab]);

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={ui.content}
      data={rows}
      keyExtractor={(row) => String(row.id ?? row.keyword ?? `${row.run_at}-${row.source_id}`)}
      renderItem={renderItem}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      removeClippedSubviews
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={(
        <View>
          <View style={ui.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={ui.title}>المصادر وإخفاء الهوية</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>RSS/Sitemap فقط</Text>
            </View>
            <Pressable onPress={() => reload()} style={ui.smallBtn}><Text style={ui.smallBtnText}>{refreshing ? '...' : 'تحديث'}</Text></Pressable>
          </View>
          <ErrorState message={loadError} onRetry={() => reload()} />
          {loadError && rows.length > 0 ? <View style={ui.card}><Text style={{ color: C.warning, fontSize: 12, fontWeight: '700', textAlign: 'right' }}>لا يوجد اتصال — تُعرض بيانات محفوظة. سيُحدَّث تلقائياً عند عودة الشبكة.</Text></View> : null}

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
            <Text style={ui.h2}>حالة تيليجرام</Text>
            {!telegram ? <Text style={ui.muted}>اضغط تحديث لفحص القناة.</Text> : null}
            {telegram?.error ? <Text style={[ui.muted, { color: C.danger, marginTop: 4 }]}>خطأ: {telegram.error || 'TELEGRAM_ERROR'}</Text> : null}
            {telegram && !telegram.error ? (
              <>
                <Text style={[ui.muted, { marginTop: 4 }]}>القناة: {telegram.title || telegram.username || telegram.channel_id || '-'} ({telegram.channel_id || '-'})</Text>
                <Text style={[ui.muted, { marginTop: 2 }]}>البوت مشرف؟ {telegram.is_admin ? 'نعم' : 'لا'} ({telegram.bot_status || 'unknown'})</Text>
                <Text style={[ui.muted, { marginTop: 2 }]}>آخر رسالة ناجحة: {telegram.last_success ? `#${telegram.last_success.message_id} — ${telegram.last_success.at}` : '-'}</Text>
                <Text style={[ui.muted, { marginTop: 2, color: C.danger }]}>آخر خطأ: {telegram.last_error?.text || '-'}</Text>
              </>
            ) : null}
          </View>

          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            {TABS.map((t) => (
              <Pressable key={t.key} onPress={() => setTab(t.key)} style={[ui.chip, tab === t.key ? { borderColor: C.gold500, backgroundColor: C.goldSoft } : null]}>
                <Text style={ui.chipText}>{t.label}</Text>
              </Pressable>
            ))}
          </View>

          <View style={ui.card}>
            <TextInput style={ui.input} value={q} onChangeText={setQ} placeholder={tab === 'blocklist' ? 'بحث في الكلمات المحظورة (خادم)' : 'بحث على الخادم'} placeholderTextColor={C.textMuted} />
            {tab === 'sources' ? (
              <>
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
              </>
            ) : null}
            {tab === 'blocklist' ? (
              <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                <TextInput style={[ui.input, { flex: 1 }]} value={kw} onChangeText={setKw} placeholder="كلمة محظورة" placeholderTextColor={C.textMuted} />
                <Pressable onPress={addBlocked} style={[ui.smallBtn, { alignSelf: 'flex-start', paddingVertical: 12 }]}><Text style={ui.smallBtnText}>إضافة</Text></Pressable>
              </View>
            ) : null}
          </View>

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

          <View style={[ui.card, { paddingVertical: 10 }]}>
            <Text style={ui.h2}>{TABS.find((t) => t.key === tab)?.label} ({rows.length}{total > rows.length ? ` من ${total}` : ''})</Text>
          </View>
          {loading && rows.length === 0 ? <ActivityIndicator color={C.gold400} /> : null}
          {!loading && rows.length === 0 ? <View style={ui.card}><Text style={ui.muted}>لا يوجد.</Text></View> : null}
        </View>
      )}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={C.gold400} style={{ marginTop: 12 }} /> : (rows.length < total ? (
        <Pressable onPress={loadMore} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]}><Text style={ui.smallBtnText}>تحميل المزيد ({Math.max(0, total - rows.length)} متبقي)</Text></Pressable>
      ) : null)}
    />
  );
}
