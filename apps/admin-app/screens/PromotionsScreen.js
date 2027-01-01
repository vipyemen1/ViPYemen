import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { fetchRows, insertRow, patchRow, removeRow, requireAdmin, showError, statusColor } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { getCached, hydrateCache, cachedFetch } from '../lib/cache';
import { LazyThumb } from '../lib/thumbs';
import { usePagedList } from '../lib/useQuery';
import {
  CATEGORY_OPTIONS, STATUS_OPTIONS, CURRENCY_OPTIONS, CATEGORY_LABELS, STATUS_LABELS, CURRENCY_LABELS,
  normalizeCategory, normalizeStatus, normalizeCurrency, translateListingError, listingErrorMessage, validateListingEnums,
} from '../lib/listingConstraints';

const PROMO_CACHE = 'promotions:all';
function useDebouncedValue(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay]);
  return v;
}

/**
 * إدارة الإعلانات والعروض — port of web AdminPromotions.
 * Tables: promotion_publishers, promotion_verifications, promotion_replies,
 *         offers, ads, contact_messages.
 */
const TABS = [
  { key: 'control', label: 'التحكم الكامل' },
  { key: 'publishers', label: 'الناشرون' },
  { key: 'verifications', label: 'التحققات' },
  { key: 'board', label: 'العروض والإعلانات' },
  { key: 'replies', label: 'الردود' },
];

export default function PromotionsScreen() {
  const init = getCached(PROMO_CACHE)?.data || {};
  const [tab, setTab] = useState('publishers');
  const [publishers, setPublishers] = useState(init.publishers || []);
  const [boardKind, setBoardKind] = useState('offers');
  const [listLoading, setListLoading] = useState(false);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState({ name: '', activity: 'offers', phones: '', email: '', address: '', location: '', notes: '' });
  const [editId, setEditId] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyPull, setBusyPull] = useState(false);
  const [busyPublish, setBusyPublish] = useState(false);
  const [lastPullTime, setLastPullTime] = useState(null);
  const [pulledCount, setPulledCount] = useState(0);
  const [publishedCount, setPublishedCount] = useState(0);
  const [pullError, setPullError] = useState('');
  const [publishError, setPublishError] = useState('');
  const [lastMessageId, setLastMessageId] = useState(null);
  const [tgConfigError, setTgConfigError] = useState('');
  const [tgConfigOk, setTgConfigOk] = useState(false);
  const [loadError, setLoadError] = useState('');

  async function checkTelegramConfig() {
    try {
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('telegram-admin', { body: { action: 'getBotProfile' } });
      if (error) throw new Error(error.message || 'TG_CHECK_FAILED');
      if (data?.ok === false) throw new Error(String(data.error || 'TG_CHECK_FAILED'));
      setTgConfigOk(true); setTgConfigError('');
    } catch (e) {
      setTgConfigOk(false); setTgConfigError(String(e?.message || e));
    }
  }

  async function pullNow() {
    setBusyPull(true); setPullError('');
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('auto-ingest', { body: { action: 'sync' } });
      if (error) throw new Error(error.message || 'PULL_FAILED');
      if (data?.ok === false) throw new Error(String(data.error || 'PULL_FAILED'));
      const results = Array.isArray(data?.results) ? data.results : [];
      const pulled = results.reduce((n, r) => n + (Number(r?.inserted) || 0), 0);
      setPulledCount((prev) => prev + pulled);
      setLastPullTime(new Date().toISOString());
      const perSource = results.map((r) => `${r?.source || '?'}: fetched ${r?.fetched || 0}, pulled ${r?.inserted || 0}, dup ${r?.skipped_duplicate || 0}`).join('\n');
      Alert.alert('سحب الإعلانات', `مصادر: ${results.length} • Pulled: ${pulled}\n${perSource}`);
      await load(true);
    } catch (e) {
      const message = String(e?.message || e);
      setPullError(message);
      Alert.alert('خطأ في السحب', message);
    } finally { setBusyPull(false); }
  }

  async function publishToTelegramNow() {
    setBusyPublish(true); setPublishError('');
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('telegram-admin', { body: { action: 'publishManual', text: 'VIP Yemen - promotional sync - OK' } });
      if (error) throw new Error(error.message || 'PUBLISH_FAILED');
      if (data?.ok === false) throw new Error(String(data.error || 'PUBLISH_FAILED'));
      setPublishedCount((prev) => prev + 1);
      setLastMessageId(data?.message_id ?? null);
      Alert.alert('نشر في تلجرام', `message_id: ${data?.message_id ?? '-'} • chat_id: ${data?.chat_id ?? '-'}`);
    } catch (e) {
      const message = String(e?.message || e);
      setPublishError(message);
      Alert.alert('خطأ في النشر', message);
    } finally { setBusyPublish(false); }
  }

  const debTerm = useDebouncedValue(q.trim(), 300);
  const fetchPage = useCallback(async ({ offset, limit }) => {
    const sb = getSupabase();
    const safe = debTerm.replace(/[%,()]/g, ' ').trim();
    let table = 'promotion_publishers';
    if (tab === 'verifications') table = 'promotion_verifications';
    else if (tab === 'board') table = boardKind === 'ads' ? 'ads' : 'offers';
    else if (tab === 'replies') table = 'promotion_replies';
    if (tab === 'control') return { items: [], total: 0 };
    let query = sb.from(table).select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false });
    if (safe) {
      if (tab === 'publishers') query = query.or(`name.ilike.%${safe}%,email.ilike.%${safe}%,address.ilike.%${safe}%`);
      else if (tab === 'verifications') query = query.or(`result.ilike.%${safe}%,kind.ilike.%${safe}%`);
      else if (tab === 'board') query = boardKind === 'ads' ? query.or(`title.ilike.%${safe}%,message.ilike.%${safe}%`) : query.or(`title.ilike.%${safe}%,description.ilike.%${safe}%`);
      else if (tab === 'replies') query = query.ilike('message', `%${safe}%`);
    }
    const { data, error, count } = await query.range(offset, offset + limit - 1);
    if (error) throw error;
    return { items: data || [], total: count ?? (data || []).length };
  }, [tab, boardKind, debTerm]);
  const listKey = useMemo(() => `promotions:${tab}:${tab === 'board' ? boardKind : ''}:${debTerm}`, [tab, boardKind, debTerm]);
  const { items: rows, total: totalRows, loading: listRefreshing, loadingMore, error: listError, reload: reloadList, loadMore } = usePagedList(listKey, fetchPage, { pageSize: 20, screen: 'promotions' });

  async function load(force = false) {
    setListLoading(true);
    try {
      const p = await cachedFetch(PROMO_CACHE, () => fetchRows('promotion_publishers', { limit: 100 }), { ttl: 20000, force });
      setPublishers(p || []); setLoadError('');
      await reloadList();
    } catch (e) { setLoadError(String(e?.message || e)); } finally { setListLoading(false); }
  }
  useEffect(() => {
    hydrateCache(PROMO_CACHE).then((c) => { if (c?.data) setPublishers(c.data.publishers || c.data); });
    checkTelegramConfig();
  }, []);
  useLiveRefresh(() => { reloadList(); }, ['promotion_publishers', 'promotion_verifications', 'offers', 'ads']);

  function openEdit(row) {
    setEditId(row.id);
    setDraft({
      name: row.name || '', activity: row.activity || 'offers', phones: (row.phones || []).join(','),
      email: row.email || '', address: row.address || '', location: row.location || '', notes: row.notes || '',
    });
  }

  async function savePublisher() {
    if (!draft.name.trim()) { Alert.alert('تنبيه', 'اسم الناشر مطلوب'); return; }
    setBusy(true);
    try {
      const payload = {
        name: draft.name.trim(),
        activity: draft.activity || 'offers',
        phones: draft.phones.split(',').map((p) => p.trim()).filter(Boolean),
        email: draft.email.trim() || null,
        address: draft.address.trim() || null,
        location: draft.location.trim() || null,
        notes: draft.notes.trim() || null,
      };
      if (editId) await patchRow('promotion_publishers', editId, payload);
      else await insertRow('promotion_publishers', payload);
      setDraft({ name: '', activity: 'offers', phones: '', email: '', address: '', location: '', notes: '' });
      setEditId(null);
      await load(true);
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function removePublisher(row) {
    Alert.alert('حذف الناشر', `حذف «${row.name}»؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('promotion_publishers', row.id); await load(); } catch (e) { showError(e); } } },
    ]);
  }

  async function addVerification() {
    if (!publishers.length) { Alert.alert('تنبيه', 'أضف ناشراً أولاً'); return; }
    setBusy(true);
    try {
      await insertRow('promotion_verifications', { publisher_id: publishers[0].id, kind: 'offer', result: 'pending' });
      await load(true);
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function setVerification(row, patch) {
    try { await patchRow('promotion_verifications', row.id, patch); await load(); }
    catch (e) { showError(e); }
  }

  async function sweep() {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const cutoff = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
      const { data, error } = await sb.from('promotion_verifications').update({ result: 'no_answer' }).eq('result', 'pending').lt('created_at', cutoff).select('id');
      if (error) throw error;
      Alert.alert('تم', `تم تحديث ${(data || []).length} تحقق قديم.`);
      await load(true);
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function setItemStatus(table, row, status) {
    try { await patchRow(table, row.id, { status }); await load(); }
    catch (e) { showError(e); }
  }

  async function sendReply() {
    if (!replyTo || !replyText.trim()) { Alert.alert('تنبيه', 'اكتب نص الرد'); return; }
    setBusy(true);
    try {
      await insertRow('promotion_replies', { publisher_id: replyTo.id, channel: 'whatsapp', message: replyText.trim() });
      setReplyTo(null); setReplyText('');
      await load(true);
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  const loading = listLoading || listRefreshing;
  const renderItem = useCallback(({ item: row }) => {
    if (tab === 'publishers') {
      return (
        <View style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '800', textAlign: 'right' }}>{row.name}</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>{row.activity} • {(row.phones || []).join(' / ') || '-'} • {row.email || '-'}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{row.address || '-'} {row.location ? `• ${row.location}` : ''}</Text>
          {row.notes ? <Text style={[ui.body, { marginTop: 4 }]}>{row.notes}</Text> : null}
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <Pressable onPress={() => openEdit(row)} style={ui.smallBtn}><Text style={ui.smallBtnText}>تعديل</Text></Pressable>
            <Pressable onPress={() => { setReplyTo(row); setTab('replies'); }} style={ui.smallBtn}><Text style={ui.smallBtnText}>رد</Text></Pressable>
            <Pressable onPress={() => removePublisher(row)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      );
    }
    if (tab === 'verifications') {
      const pub = publishers.find((p) => p.id === row.publisher_id);
      return (
        <View style={ui.card}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1, color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{pub?.name || 'تحقق'}</Text>
            <View style={[ui.chip, { borderColor: statusColor(row.result) }]}><Text style={[ui.chipText, { color: statusColor(row.result) }]}>{row.result}</Text></View>
          </View>
          <Text style={[ui.muted, { marginTop: 4 }]}>{row.kind} • {row.created_at ? new Date(row.created_at).toLocaleString() : ''}</Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>{row.forwarded_at ? `أُعيد إرساله: ${new Date(row.forwarded_at).toLocaleString()}` : 'لم يُعد إرساله'}</Text>
          {row.note ? <Text style={[ui.body, { marginTop: 4 }]}>{row.note}</Text> : null}
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {['confirmed', 'rejected', 'no_answer', 'pending'].map((r) => r === row.result ? null : (
              <Pressable key={r} onPress={() => setVerification(row, { result: r })} style={ui.smallBtn}><Text style={ui.smallBtnText}>{r}</Text></Pressable>
            ))}
            {!row.forwarded_at ? <Pressable onPress={() => setVerification(row, { forwarded_at: new Date().toISOString() })} style={ui.warnBtn}><Text style={ui.warnBtnText}>إعادة إرسال</Text></Pressable> : null}
          </View>
        </View>
      );
    }
    if (tab === 'board') {
      if (boardKind === 'ads') {
        return (
          <View style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ flex: 1, color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{row.title}</Text>
              <View style={[ui.chip, { borderColor: statusColor(row.status) }]}><Text style={[ui.chipText, { color: statusColor(row.status) }]}>{row.status}</Text></View>
            </View>
            <Text style={[ui.muted, { marginTop: 4 }]}>{row.message || '-'}</Text>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {['active', 'paused', 'archived'].map((s) => s === row.status ? null : (
                <Pressable key={s} onPress={() => setItemStatus('ads', row, s)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{s}</Text></Pressable>
              ))}
            </View>
          </View>
        );
      }
      return (
        <View style={ui.card}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1, color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{row.title}</Text>
            <View style={[ui.chip, { borderColor: statusColor(row.status) }]}><Text style={[ui.chipText, { color: statusColor(row.status) }]}>{row.status}</Text></View>
          </View>
          <Text style={[ui.muted, { marginTop: 4 }]}>{row.offer_price ?? '-'} / {row.original_price ?? '-'} • {row.is_featured ? 'مميز' : 'عادي'}</Text>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {['published', 'archived'].map((s) => s === row.status ? null : (
              <Pressable key={s} onPress={() => setItemStatus('offers', row, s)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{s === 'published' ? 'نشر' : 'أرشفة'}</Text></Pressable>
            ))}
            <Pressable onPress={() => setItemStatus('offers', row, row.is_featured ? false : true)} style={ui.warnBtn}>
              <Text style={ui.warnBtnText}>{row.is_featured ? 'إزالة التمييز' : 'تمييز'}</Text>
            </Pressable>
          </View>
        </View>
      );
    }
    const pub = publishers.find((p) => p.id === row.publisher_id);
    return (
      <View style={ui.card}>
        <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{pub?.name || 'ناشر'}</Text>
        <Text style={[ui.muted, { marginTop: 4 }]}>{row.channel} • {row.created_at ? new Date(row.created_at).toLocaleString() : ''}</Text>
        <Text style={[ui.body, { marginTop: 6 }]}>{row.message}</Text>
      </View>
    );
  }, [tab, boardKind, publishers]);

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={ui.content}
      data={tab === 'control' ? [] : rows}
      keyExtractor={(item) => String(item.id)}
      renderItem={renderItem}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      removeClippedSubviews
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={(
        <>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>إدارة الإعلانات والعروض</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>النتائج {rows.length}{totalRows > rows.length ? ` من ${totalRows}` : ''} • الناشرون {publishers.length}</Text>
        </View>
        <Pressable onPress={() => load(true)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
      </View>

      <ErrorState message={loadError || listError} onRetry={load} />

      <View style={ui.card}>
        <Text style={ui.h2}>سحب الإعلانات من المواقع المدمجة + نشر تلغرام</Text>
        <Text style={[ui.muted, { marginBottom: 8 }]}>آخر سحب: {lastPullTime ? new Date(lastPullTime).toLocaleString() : 'لم يتم'} • Pulled: {pulledCount} • Published: {publishedCount} {lastMessageId ? `• message_id: ${lastMessageId}` : ''}</Text>
        {pullError ? <Text style={[ui.error, { marginBottom: 6 }]}>{pullError}</Text> : null}
        {publishError ? <Text style={[ui.error, { marginBottom: 6 }]}>{publishError}</Text> : null}
        {tgConfigError ? <Text style={[ui.error, { marginBottom: 6 }]}>تلغرام: {tgConfigError}</Text> : null}
        {tgConfigOk ? <Text style={[ui.muted, { marginBottom: 6 }]}>تلغرام: تم التحقق من البوت والقناة</Text> : null}
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
          <Pressable onPress={pullNow} disabled={busyPull} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>{busyPull ? '...' : 'سحب الآن'}</Text></Pressable>
          <Pressable onPress={publishToTelegramNow} disabled={busyPublish} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>{busyPublish ? '...' : 'نشر في تلجرام الآن'}</Text></Pressable>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 12 }}>
        {TABS.map((t) => (
          <Pressable key={t.key} onPress={() => setTab(t.key)} style={[ui.chip, tab === t.key ? { borderColor: C.gold500, backgroundColor: C.goldSoft } : null]}>
            <Text style={ui.chipText}>{t.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {loading ? <ActivityIndicator color={C.gold400} /> : null}
      {tab !== 'control' ? (
        <View style={ui.card}>
          <TextInput style={ui.input} value={q} onChangeText={setQ} placeholder="بحث على الخادم" placeholderTextColor={C.textMuted} />
        </View>
      ) : null}

      {tab === 'control' ? <ListingsControl /> : null}

      {tab === 'publishers' ? (
        <View>
          <View style={ui.card}>
            <Text style={ui.h2}>{editId ? 'تعديل ناشر' : 'ناشر جديد'}</Text>
            <Text style={ui.label}>الاسم *</Text>
            <TextInput style={ui.input} value={draft.name} onChangeText={(v) => setDraft((d) => ({ ...d, name: v }))} />
            <Text style={ui.label}>النشاط (offers / ads / both)</Text>
            <TextInput style={ui.input} value={draft.activity} onChangeText={(v) => setDraft((d) => ({ ...d, activity: v }))} />
            <Text style={ui.label}>أرقام الهاتف (مفصولة بفاصلة)</Text>
            <TextInput style={ui.input} value={draft.phones} onChangeText={(v) => setDraft((d) => ({ ...d, phones: v }))} />
            <Text style={ui.label}>البريد</Text>
            <TextInput style={ui.input} keyboardType="email-address" value={draft.email} onChangeText={(v) => setDraft((d) => ({ ...d, email: v }))} />
            <Text style={ui.label}>العنوان</Text>
            <TextInput style={ui.input} value={draft.address} onChangeText={(v) => setDraft((d) => ({ ...d, address: v }))} />
            <Text style={ui.label}>الموقع</Text>
            <TextInput style={ui.input} value={draft.location} onChangeText={(v) => setDraft((d) => ({ ...d, location: v }))} />
            <Text style={ui.label}>ملاحظات</Text>
            <TextInput style={[ui.input, ui.inputMultiline]} multiline value={draft.notes} onChangeText={(v) => setDraft((d) => ({ ...d, notes: v }))} />
            <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
              <Pressable onPress={savePublisher} disabled={busy} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>{editId ? 'حفظ' : 'إضافة'}</Text></Pressable>
              {editId ? <Pressable onPress={() => { setEditId(null); setDraft({ name: '', activity: 'offers', phones: '', email: '', address: '', location: '', notes: '' }); }} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>إلغاء</Text></Pressable> : null}
            </View>
          </View>
          <View style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, backgroundColor: C.inputBg, paddingHorizontal: 12 }}>
              <Icon name="Search" size={16} color={C.textMuted} />
              <TextInput style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }} placeholder="بحث بالاسم / الهاتف / البريد" placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
            </View>
          </View>
          {!loading && rows.length === 0 ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا يوجد ناشرون.</Text></View> : null}
        </View>
      ) : null}

      {tab === 'verifications' ? (
        <View>
          <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 12 }}>
            <Pressable onPress={addVerification} disabled={busy} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>تحقق جديد</Text></Pressable>
            <Pressable onPress={sweep} disabled={busy} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>تحديث القديم (48 ساعة)</Text></Pressable>
          </View>
          {!loading && rows.length === 0 ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد تحققات.</Text></View> : null}
        </View>
      ) : null}

      {tab === 'board' ? (
        <View>
          <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 8 }}>
            {[['offers', 'العروض'], ['ads', 'الإعلانات']].map(([k, label]) => (
              <Pressable key={k} onPress={() => setBoardKind(k)} style={[ui.chip, boardKind === k ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{label}</Text></Pressable>
            ))}
          </View>
          {!loading && rows.length === 0 ? <Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد عناصر.</Text> : null}
        </View>
      ) : null}

      {tab === 'replies' ? (
        <View>
          <View style={ui.card}>
            <Text style={ui.h2}>إرسال رد</Text>
            <Text style={ui.label}>الناشر</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 10 }}>
              {publishers.map((p) => (
                <Pressable key={p.id} onPress={() => setReplyTo(p)} style={[ui.chip, replyTo?.id === p.id ? { borderColor: C.gold500 } : null]}>
                  <Text style={ui.chipText}>{p.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Text style={ui.label}>نص الرد</Text>
            <TextInput style={[ui.input, ui.inputMultiline]} multiline value={replyText} onChangeText={setReplyText} placeholder="يُخزَّن في promotion_replies (قناة واتساب)" placeholderTextColor={C.textMuted} />
            <Pressable onPress={sendReply} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>حفظ الرد</Text></Pressable>
          </View>
          {!loading && rows.length === 0 ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد ردود.</Text></View> : null}
        </View>
      ) : null}
        </>
      )}
      ListFooterComponent={tab !== 'control' && loadingMore ? <ActivityIndicator color={C.gold400} /> : (tab !== 'control' && rows.length < totalRows ? (
        <Pressable onPress={loadMore} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]}><Text style={ui.smallBtnText}>تحميل المزيد ({Math.max(0, totalRows - rows.length)} متبقي)</Text></Pressable>
      ) : null)}
    />
  );
}


// خيارات القسم والحالة تأتي من عقد قيود public.listings: القيمة المرسلة رمز الجدول، والعرض عربي.
const CAT_OPTIONS = [{ key: 'all', label: 'كل الأقسام' }, ...CATEGORY_OPTIONS.map((o) => ({ key: o.value, label: o.label }))];
const ST_OPTIONS = [{ key: 'all', label: 'كل الحالات' }, ...STATUS_OPTIONS.map((o) => ({ key: o.value, label: o.label }))];
const CAT_AR = CATEGORY_LABELS;
const STATUS_AR = STATUS_LABELS;
const CURRENCY_AR = CURRENCY_LABELS;
const normCat = normalizeCategory;
// مفاتيح app_config/commission_rates القديمة مستقلة عن قيد listings.category.
const COMMISSION_KEYS = ['realestate', 'jobs', 'market', 'emarket'];
const COMMISSION_AR = { realestate: 'العقاري', jobs: 'التوظيف', market: 'السوق', emarket: 'التسويق الإلكتروني' };
const commissionKey = (cat) => {
  const c = normalizeCategory(cat);
  return c === 'real_estate' ? 'realestate' : c === 'e_marketing' ? 'emarket' : c;
};
const imagesOf = (l) => {
  const f = l?.fields || {};
  if (Array.isArray(f.images) && f.images.length) return f.images.filter(Boolean);
  if (l?.image_url) return [l.image_url];
  if (f.imageUrl) return [f.imageUrl];
  return [];
};

// Turn a save error into a clear Arabic reason. The original technical text is
// kept at the end so the admin (and support) can see what the server refused.
function saveErrorText(e) {
  const raw = String(e?.message || e || '').trim();
  if (/row-level security|violates row-level|permission denied|not authorized|policy/i.test(raw)) {
    return `رفضت قاعدة البيانات تعديل الإعلان (صلاحية RLS). تأكد أن حسابك مشرف نشط ثم أعد المحاولة. التفصيل: ${raw || 'RLS'}`;
  }
  if (/jwt|token|session|unauthorized|401/i.test(raw)) {
    return `انتهت جلسة الدخول أو أنها غير صالحة. سجّل الخروج ثم ادخل من جديد وأعد المحاولة. التفصيل: ${raw || '401'}`;
  }
  if (/انتهت مهلة|تعذر الاتصال|Network request failed|fetch/i.test(raw)) {
    return raw || 'تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.';
  }
  if (/لم يُحدَّث أي صف/.test(raw)) return raw;
  return `تعذر حفظ التعديلات: ${raw || 'خطأ غير معروف من الخادم'}`;
}

function ListingsControl() {
  const [sub, setSub] = useState('list');
  const [rows, setRows] = useState([]);
  const [logs, setLogs] = useState([]);
  const [rates, setRates] = useState({ realestate: { type: 'percent', value: 0 }, jobs: { type: 'percent', value: 0 }, market: { type: 'percent', value: 0 }, emarket: { type: 'percent', value: 0 } });
  const [cat, setCat] = useState('all');
  const [st, setSt] = useState('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [images, setImages] = useState([]);
  const [imgUrl, setImgUrl] = useState('');
  const [replaceIdx, setReplaceIdx] = useState(null);
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState({ kind: '', text: '' });
  const [rejectId, setRejectId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [ovId, setOvId] = useState(null);
  const [ovType, setOvType] = useState('percent');
  const [ovValue, setOvValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(null);
  const [editStatus, setEditStatus] = useState({ kind: '', text: '' });
  const [msg, setMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [pageLimit, setPageLimit] = useState(40);
  const [totalRows, setTotalRows] = useState(0);
  const debSearch = useDebouncedValue(search, 300);

  async function loadAll(limit = pageLimit) {
    setLoading(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      let lq = sb.from('listings').select('*', { count: 'exact' }).order('updated_at', { ascending: false }).order('id', { ascending: false });
      if (st !== 'all') lq = lq.eq('status', normalizeStatus(st));
      if (cat !== 'all') lq = lq.eq('category', normalizeCategory(cat));
      const safeTerm = String(debSearch || '').trim().replace(/[%,()]/g, ' ');
      if (safeTerm) {
        lq = lq.or(`title.ilike.%${safeTerm}%,description.ilike.%${safeTerm}%,city.ilike.%${safeTerm}%,contact_name.ilike.%${safeTerm}%,contact_phone.ilike.%${safeTerm}%,contact_whatsapp.ilike.%${safeTerm}%`);
      }
      const [ls, cfg, lg] = await Promise.all([
        lq.range(0, Math.max(1, limit) - 1),
        sb.from('app_config').select('value').eq('key', 'commission_rates').maybeSingle(),
        sb.from('admin_audit_logs').select('*').order('created_at', { ascending: false }).limit(100),
      ]);
      if (ls.error) throw ls.error;
      setRows(ls.data || []);
      setTotalRows(ls.count ?? (ls.data || []).length);
      if (cfg?.data?.value && typeof cfg.data.value === 'object') {
        setRates({ realestate: { type: 'percent', value: 0 }, jobs: { type: 'percent', value: 0 }, market: { type: 'percent', value: 0 }, emarket: { type: 'percent', value: 0 }, ...cfg.data.value });
      }
      setLogs(lg?.data || []);
      setMsg('');
    } catch (e) { setMsg(String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => {
    const next = 40;
    setPageLimit(next);
    loadAll(next);
  }, [cat, st, debSearch]);

  async function audit(action, id, details) {
    try { await getSupabase().rpc('admin_audit', { p_action: action, p_entity_type: 'listing', p_entity_id: String(id || ''), p_details: details || {} }); } catch (_) { /* best effort */ }
  }
  async function notify(row, title, message) {
    try {
      await getSupabase().from('notifications').insert({ title, message, category: 'listing', target_type: row?.user_id ? 'user' : 'all', target_user_id: row?.user_id || null, payload: { listing_id: row?.id || null, kind: 'listing_update' } });
    } catch (_) { /* best effort */ }
  }

  function openEdit(l) {
    setEditing(l);
    setEditStatus({ kind: '', text: '' });
    setAiStatus({ kind: '', text: '' });
    setAiText('');
    setMsg('');
    setImages(imagesOf(l));
    setImgUrl(''); setReplaceIdx(null);
    setForm({
      title: l.title || '', description: l.description || '', price: l.price != null ? String(l.price) : '',       currency: normalizeCurrency(l.currency),
      // العنوان في الجدول الفعلي عمود city، لذلك نقرأ ونكتب فيه فقط.
      city: l.city || l.fields?.address || '', contact_name: l.contact_name || '',
      contact_phone: l.contact_phone || '', contact_whatsapp: l.contact_whatsapp || '',
      contact_email: l.contact_email || '', category: normalizeCategory(l.category), featured: !!l.fields?.featured, pinned: !!l.fields?.pinned,
    });
  }

  function addImage() {
    const u = imgUrl.trim();
    if (!u) return;
    if (replaceIdx != null) { setImages((p) => p.map((x, i) => i === replaceIdx ? u : x)); setReplaceIdx(null); }
    else setImages((p) => [...p, u]);
    setImgUrl('');
  }

  async function extractWithAi() {
    if (aiBusy) return;
    const text = aiText.trim();
    if (!text) {
      const err = 'الصق نص الإعلان في المربع أولاً ثم اضغط استخراج.';
      setAiStatus({ kind: 'error', text: err }); Alert.alert('تنبيه', err); return;
    }
    setAiBusy(true);
    setAiStatus({ kind: '', text: '' });
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('ai-extract-listing', { body: { text } });
      if (error) {
        let detail = '';
        try {
          const payload = await error.context?.json?.();
          detail = String(payload?.error || '');
        } catch { /* body may be empty, use error.message */ }
        throw new Error(detail || error.message || 'تعذر الاتصال بخدمة الاستخراج.');
      }
      if (data?.ok === false) throw new Error(String(data?.error || 'تعذر الاستخراج.'));
      const f = data?.fields || {};
      setForm((cur) => cur ? {
        ...cur,
        title: f.title || cur.title,
        description: f.description || cur.description,
        price: f.price != null ? String(f.price) : cur.price,
        currency: f.currency ? normalizeCurrency(f.currency) : cur.currency,
        // العنوان المستخرج من Poe يُحفظ في city لأن الجدول لا يحتوي عمود address.
        city: f.address || f.city || cur.city,
        contact_name: f.contact_name || cur.contact_name,
        contact_email: f.contact_email || cur.contact_email,
        category: f.category ? normalizeCategory(f.category) : cur.category,
      } : cur);
      const removed = Number(data?.meta?.phones_removed) || 0;
      const ok = `تم استخراج الحقول من النص. راجعها وعدّل ما يلزم ثم احفظ يدوياً.${removed ? ` حُذف ${removed} رقم هاتف قبل الإرسال.` : ''} الهاتف لا يُرسل إلى Poe؛ املأه يدوياً.`;
      setAiStatus({ kind: 'ok', text: ok });
      Alert.alert('تم الاستخراج', ok);
    } catch (e) {
      const raw = String(e?.message || e || 'تعذر الاستخراج.');
      let msg = raw;
      if (/feature_disabled|متوقف حالياً/i.test(raw)) msg = 'استخراج بيانات الإعلان متوقف حالياً من إعدادات الأدمن. يمكنك الإدخال يدوياً.';
      else if (/daily_limit|الحد اليومي/i.test(raw)) msg = raw;
      else if (/forbidden|مشرف/i.test(raw)) msg = 'هذه الميزة متاحة لحساب مشرف نشط فقط.';
      else if (/unauthorized|جلسة/i.test(raw)) msg = 'جلسة الدخول غير صالحة. سجّل الخروج ثم ادخل من جديد.';
      else if (/Failed to send|Failed to fetch|Network request failed/i.test(raw)) msg = 'تعذر الاتصال بخدمة الاستخراج. تحقق من الشبكة ثم أعد المحاولة، أو أدخل الحقول يدوياً.';
      setAiStatus({ kind: 'error', text: msg });
      Alert.alert('تعذر الاستخراج', msg);
    } finally { setAiBusy(false); }
  }

  async function saveEdit(republish) {
    if (saving) return;
    if (!editing || !form) {
      const text = 'لا يوجد إعلان مفتوح للتعديل. أغلق النموذج وافتح الإعلان مرة أخرى.';
      setEditStatus({ kind: 'error', text }); Alert.alert('تعذر الحفظ', text); return;
    }
    setMsg('');
    if (!form.title.trim()) {
      const text = 'العنوان مطلوب. اكتب عنوان الإعلان ثم اضغط حفظ مرة أخرى.';
      setEditStatus({ kind: 'error', text }); Alert.alert('تعذر الحفظ', text); return;
    }
    setSaving(republish ? 'republish' : 'save');
    setEditStatus({ kind: '', text: '' });
    try {
      await requireAdmin();
      const sb = getSupabase();
      const now = new Date().toISOString();
      const nextFields = { ...(editing.fields || {}), featured: !!form.featured, pinned: !!form.pinned, images, imageUrl: images[0] || null };
      // أعمدة listings الفعلية فقط (تحقق حي 2026-12-31): لا address ولا location ولا phone ولا whatsapp.
      // نرسل رموز الجدول فقط بعد التطبيع؛ لا نرسل أسماء العرض العربية ولا القيم القديمة realestate/emarket/market.
      const category = normalizeCategory(form.category);
      const status = republish ? normalizeStatus('active') : undefined;
      const patch = {
        title: form.title.trim(), description: form.description || '', price: form.price === '' ? null : Number(form.price),
        currency: normalizeCurrency(form.currency), city: String(form.city || '').trim(),
        contact_name: form.contact_name || '', contact_phone: form.contact_phone || '',
        contact_whatsapp: form.contact_whatsapp || '', contact_email: form.contact_email || '',
        category, image_url: images[0] || null, fields: nextFields, updated_at: now,
      };
      if (republish) { patch.status = status; patch.admin_note = null; nextFields.paused = false; nextFields.republishedAt = now; nextFields.approvedAt = now; patch.expires_at = new Date(Date.now() + 30 * 86400000).toISOString(); }
      const enumError = validateListingEnums(patch);
      if (enumError) throw new Error(enumError);
      const { data: updatedRow, error } = await sb.from('listings').update(patch).eq('id', editing.id).select('id').maybeSingle();
      if (error) throw new Error(listingErrorMessage(error, patch));
      if (!updatedRow) throw new Error('لم يُحدَّث أي صف. قد تكون صلاحية التعديل مرفوضة من سياسة RLS أو الإعلان غير موجود.');
      await audit(republish ? 'listing.republish' : 'listing.update', editing.id, { title: patch.title, republish: !!republish, images: images.length });
      await notify(editing, republish ? 'تمت إعادة نشر إعلانك' : 'تم تعديل إعلانك', `${republish ? 'تمت إعادة نشر' : 'تم تحديث'} إعلان «${patch.title}» من الإدارة.`);
      setEditing(null); setForm(null);
      const okText = republish ? 'تم الحفظ وإعادة النشر فوراً.' : 'تم حفظ التعديلات.';
      setEditStatus({ kind: 'ok', text: okText });
      setMsg(okText);
      Alert.alert('تم', okText);
      await loadAll();
    } catch (e) {
      const currentPatch = form ? {
        category: normalizeCategory(form.category), currency: normalizeCurrency(form.currency), status: republish ? 'active' : undefined,
      } : {};
      const text = translateListingError(e, currentPatch) || saveErrorText(e);
      setEditStatus({ kind: 'error', text });
      setMsg(text);
      Alert.alert('تعذر الحفظ', text);
    } finally { setSaving(null); }
  }

  async function act(row, action, extra) {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const now = new Date().toISOString();
      const oldFields = row.fields || {};
      const reason = String(extra?.reason || '').trim();
      if (action === 'delete') {
        const { error } = await sb.from('listings').delete().eq('id', row.id);
        if (error) throw error;
        await audit('listing.delete', row.id, { title: row.title });
      } else if (action === 'reject') {
        if (!reason) throw new Error('سبب الرفض مطلوب');
        const { error } = await sb.from('listings').update({ status: 'rejected', admin_note: reason, fields: { ...oldFields, paused: false, rejectedAt: now }, updated_at: now }).eq('id', row.id);
        if (error) throw error;
        await audit('listing.reject', row.id, { title: row.title, reason });
        await notify(row, 'تم رفض إعلانك', `تم رفض إعلان «${row.title}». السبب: ${reason}`);
      } else if (action === 'pause') {
        const { error } = await sb.from('listings').update({ status: 'archived', fields: { ...oldFields, paused: true, pausedAt: now }, updated_at: now }).eq('id', row.id);
        if (error) throw error;
        await audit('listing.pause', row.id, { title: row.title });
        await notify(row, 'تم إيقاف إعلانك مؤقتاً', `تم إيقاف إعلان «${row.title}» مؤقتاً من الإدارة.`);
      } else if (action === 'approve' || action === 'republish') {
        const next = { ...oldFields, paused: false, approvedAt: now }; if (action === 'republish') next.republishedAt = now;
        const { error } = await sb.from('listings').update({ status: 'active', admin_note: null, expires_at: new Date(Date.now() + 30 * 86400000).toISOString(), fields: next, updated_at: now }).eq('id', row.id);
        if (error) throw error;
        await audit(action === 'approve' ? 'listing.approve' : 'listing.republish', row.id, { title: row.title });
        await notify(row, action === 'approve' ? 'تم اعتماد إعلانك' : 'تمت إعادة نشر إعلانك', `${action === 'approve' ? 'تم اعتماد ونشر' : 'تمت إعادة نشر'} إعلان «${row.title}».`);
      } else if (['feature', 'unfeature', 'pin', 'unpin'].includes(action)) {
        const key = action.includes('feature') ? 'featured' : 'pinned';
        const on = action === 'feature' || action === 'pin';
        const { error } = await sb.from('listings').update({ fields: { ...oldFields, [key]: on, [`${key}At`]: on ? now : null }, updated_at: now }).eq('id', row.id);
        if (error) throw error;
        await audit(`listing.${action}`, row.id, { title: row.title });
        await notify(row, action === 'feature' || action === 'pin' ? 'تم تمييز إعلانك' : 'تم تحديث خصائص إعلانك', `${action === 'feature' ? 'تم تمييز' : action === 'pin' ? 'تم تثبيت' : action === 'unfeature' ? 'أُلغي تمييز' : 'أُلغي تثبيت'} إعلان «${row.title}».`);
      }
      setMsg('تم تنفيذ الإجراء.');
      await loadAll();
    } catch (e) {
      const actionStatus = action === 'pause' ? 'archived' : (action === 'approve' || action === 'republish') ? 'active' : action === 'reject' ? 'rejected' : undefined;
      setMsg(listingErrorMessage(e, { status: actionStatus, category: row?.category }));
    } finally { setBusy(false); }
  }

  async function saveRates() {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const clean = {};
      ['realestate', 'jobs', 'market', 'emarket'].forEach((k) => { clean[k] = { type: rates[k]?.type === 'amount' ? 'amount' : 'percent', value: Math.max(0, Number(rates[k]?.value) || 0) }; });
      const { error } = await sb.from('app_config').upsert({ key: 'commission_rates', value: clean, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      if (error) throw error;
      await audit('commission.config', 'global', { rates: clean });
      setRates(clean); setMsg('تم حفظ إعدادات العمولات.');
    } catch (e) { setMsg(String(e?.message || e)); } finally { setBusy(false); }
  }

  async function saveOverride(row) {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const fields = { ...(row.fields || {}) };
      if (ovValue === '' || ovValue == null) delete fields.commissionOverride;
      else fields.commissionOverride = { type: ovType === 'amount' ? 'amount' : 'percent', value: Math.max(0, Number(ovValue) || 0) };
      const { error } = await sb.from('listings').update({ fields, updated_at: new Date().toISOString() }).eq('id', row.id);
      if (error) throw error;
      await audit('commission.override', row.id, { title: row.title, override: fields.commissionOverride || null });
      setOvId(null); setOvValue(''); setMsg('تم حفظ تجاوز العمولة.');
      await loadAll();
    } catch (e) { setMsg(String(e?.message || e)); } finally { setBusy(false); }
  }

  async function collect(row, due, collected) {
    const amount = Math.max(0, Number((due - collected).toFixed(2)));
    if (!(amount > 0)) { setMsg('لا يوجد مبلغ مستحق للتحصيل.'); return; }
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const now = new Date().toISOString();
      const fields = { ...(row.fields || {}), commissionStatus: 'collected', commissionCollected: (Number(row.fields?.commissionCollected || 0) || 0) + amount, commissionCollectedAt: now };
      const { error } = await sb.from('listings').update({ fields, updated_at: now }).eq('id', row.id);
      if (error) throw error;
      try { await sb.from('finance_entries').insert({ type: 'income', category: 'commission', amount, currency: row.currency || 'USD', description: `عمولة إعلان: ${row.title || row.id}`, meta: { listing_id: row.id } }); } catch (_) { /* ledger mirror best effort */ }
      await audit('commission.collect', row.id, { title: row.title, amount });
      await notify(row, 'تحصيل عمولة المنصة', `تم تسجيل عمولة بمبلغ ${amount} على إعلان «${row.title}».`);
      setMsg('تم تسجيل التحصيل في التقرير.'); await loadAll();
    } catch (e) { setMsg(String(e?.message || e)); } finally { setBusy(false); }
  }

  const commissionRows = rows.map((l) => {
    const c = commissionKey(l.category);
    const base = rates[c] || { type: 'percent', value: 0 };
    const ov = l.fields?.commissionOverride;
    const eff = ov && ov.value !== undefined ? ov : base;
    const price = Number(l.price || 0) || 0;
    const due = eff.type === 'amount' || eff.type === 'fixed' ? Number(eff.value || 0) : Math.round(price * (Number(eff.value) || 0)) / 100;
    const collected = Number(l.fields?.commissionCollected || 0) || 0;
    return { row: l, due, collected, eff, override: !!ov };
  });
  const totals = commissionRows.reduce((a, r) => ({ due: a.due + (r.row.status === 'rejected' ? 0 : r.due), collected: a.collected + r.collected }), { due: 0, collected: 0 });

  return (
    <View>
      <View style={[ui.card, { gap: 8 }]}>
        <Text style={ui.h2}>التحكم الكامل بالإعلانات والعروض</Text>
        <Text style={ui.muted}>قائمة موحدة لكل الأقسام: العقاري، التوظيف، السوق والتسويق الإلكتروني. تعديل كامل، نشر فوري، عمولات، وسجل تدقيق.</Text>
        {msg ? <Text style={msg.startsWith('تم') ? ui.ok : ui.error}>{msg}</Text> : null}
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
          {[['list', `الإعلانات (${rows.length}${totalRows > rows.length ? ` من ${totalRows}` : ''})`], ['comm', 'العمولات'], ['audit', 'سجل التدقيق']].map(([k, label]) => (
            <Pressable key={k} onPress={() => setSub(k)} style={[ui.chip, sub === k ? { borderColor: C.gold500, backgroundColor: C.goldSoft } : null]}>
              <Text style={ui.chipText}>{label}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => loadAll(pageLimit)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
        </View>
      </View>

      {sub === 'list' ? (
        <View>
          <View style={ui.card}>
            <Text style={ui.label}>بحث</Text>
            <TextInput style={ui.input} value={search} onChangeText={setSearch} placeholder="العنوان، المدينة، التواصل…" placeholderTextColor={C.textMuted} />
            <Text style={ui.label}>القسم</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {CAT_OPTIONS.map((c) => <Pressable key={c.key} onPress={() => setCat(c.key)} style={[ui.chip, cat === c.key ? { borderColor: C.gold500, backgroundColor: C.goldSoft } : null]}><Text style={ui.chipText}>{c.label}</Text></Pressable>)}
            </ScrollView>
            <Text style={ui.label}>الحالة</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {ST_OPTIONS.map((s) => <Pressable key={s.key} onPress={() => setSt(s.key)} style={[ui.chip, st === s.key ? { borderColor: C.gold500, backgroundColor: C.goldSoft } : null]}><Text style={ui.chipText}>{s.label}</Text></Pressable>)}
            </ScrollView>
          </View>

          {editing && form ? (
            <View style={ui.card}>
              <Text style={ui.h2}>تعديل الإعلان</Text>
              {editStatus.text ? (
                <View style={{ borderWidth: 1, borderColor: editStatus.kind === 'ok' ? C.success : C.danger, borderRadius: 10, padding: 10, marginBottom: 10 }}>
                  <Text style={editStatus.kind === 'ok' ? ui.ok : ui.error}>{editStatus.text}</Text>
                </View>
              ) : null}
              {saving ? (
                <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <ActivityIndicator color={C.gold400} size="small" />
                  <Text style={ui.muted}>{saving === 'republish' ? 'جارٍ حفظ التعديلات وإعادة النشر…' : 'جارٍ حفظ التعديلات…'}</Text>
                </View>
              ) : null}
              <View style={{ borderWidth: 1, borderColor: C.cardBorder, borderRadius: 12, padding: 10, marginBottom: 12 }}>
                <Text style={ui.label}>استخراج الحقول من نص إعلان (Poe)</Text>
                <TextInput
                  style={[ui.input, ui.inputMultiline]}
                  multiline
                  value={aiText}
                  onChangeText={setAiText}
                  placeholder="الصق نص الإعلان أو الملصق هنا…"
                  placeholderTextColor={C.textMuted}
                />
                <Text style={[ui.muted, { marginBottom: 8 }]}>تُحذف أرقام الهواتف من النص قبل إرساله. النتيجة تملأ النموذج فقط ولا تُحفظ ولا تُنشر تلقائياً.</Text>
                {aiStatus.text ? (
                  <View style={{ borderWidth: 1, borderColor: aiStatus.kind === 'ok' ? C.success : C.danger, borderRadius: 10, padding: 8, marginBottom: 8 }}>
                    <Text style={aiStatus.kind === 'ok' ? ui.ok : ui.error}>{aiStatus.text}</Text>
                  </View>
                ) : null}
                <Pressable disabled={aiBusy} onPress={extractWithAi} style={[ui.btnGhost, aiBusy ? { opacity: 0.7 } : null]}>
                  {aiBusy ? (
                    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                      <ActivityIndicator color={C.gold400} size="small" />
                      <Text style={ui.btnGhostText}>جارٍ الاستخراج…</Text>
                    </View>
                  ) : <Text style={ui.btnGhostText}>استخراج الحقول بالذكاء الاصطناعي</Text>}
                </Pressable>
              </View>
              <Text style={ui.label}>العنوان *</Text>
              <TextInput style={ui.input} value={form.title} onChangeText={(v) => setForm((f) => ({ ...f, title: v }))} />
              <Text style={ui.label}>الوصف</Text>
              <TextInput style={[ui.input, ui.inputMultiline]} multiline value={form.description} onChangeText={(v) => setForm((f) => ({ ...f, description: v }))} />
              <Text style={ui.label}>السعر</Text>
              <TextInput style={ui.input} keyboardType="numeric" value={form.price} onChangeText={(v) => setForm((f) => ({ ...f, price: v }))} />
              <Text style={ui.label}>العملة</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {Array.from(new Set([...CURRENCY_OPTIONS.map((o) => o.value), String(form.currency || '')].filter(Boolean))).map((code) => (
                  <Pressable key={code} onPress={() => setForm((f) => ({ ...f, currency: code }))} style={[ui.chip, form.currency === code ? { borderColor: C.gold500, backgroundColor: C.goldSoft } : null]}>
                    <Text style={ui.chipText}>{CURRENCY_AR[code] ? `${code} — ${CURRENCY_AR[code]}` : code}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Text style={ui.label}>المدينة / العنوان</Text>
              <TextInput style={ui.input} value={form.city} onChangeText={(v) => setForm((f) => ({ ...f, city: v }))} />
              <Text style={ui.label}>اسم جهة التواصل</Text>
              <TextInput style={ui.input} value={form.contact_name} onChangeText={(v) => setForm((f) => ({ ...f, contact_name: v }))} />
              <Text style={ui.label}>هاتف التواصل</Text>
              <TextInput style={ui.input} keyboardType="phone-pad" value={form.contact_phone} onChangeText={(v) => setForm((f) => ({ ...f, contact_phone: v }))} />
              <Text style={ui.label}>واتساب</Text>
              <TextInput style={ui.input} keyboardType="phone-pad" value={form.contact_whatsapp} onChangeText={(v) => setForm((f) => ({ ...f, contact_whatsapp: v }))} />
              <Text style={ui.label}>البريد</Text>
              <TextInput style={ui.input} keyboardType="email-address" value={form.contact_email} onChangeText={(v) => setForm((f) => ({ ...f, contact_email: v }))} />
              <Text style={ui.label}>القسم</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {CAT_OPTIONS.filter((c) => c.key !== 'all').map((c) => <Pressable key={c.key} onPress={() => setForm((f) => ({ ...f, category: c.key }))} style={[ui.chip, form.category === c.key ? { borderColor: C.gold500, backgroundColor: C.goldSoft } : null]}><Text style={ui.chipText}>{c.label}</Text></Pressable>)}
              </ScrollView>
              <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 8 }}>
                <Pressable onPress={() => setForm((f) => ({ ...f, featured: !f.featured }))} style={[ui.chip, form.featured ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{form.featured ? '✓ مميز' : 'تمييز'}</Text></Pressable>
                <Pressable onPress={() => setForm((f) => ({ ...f, pinned: !f.pinned }))} style={[ui.chip, form.pinned ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{form.pinned ? '✓ مثبت' : 'تثبيت'}</Text></Pressable>
              </View>
              <Text style={[ui.label, { marginTop: 10 }]}>الصور ({images.length}) — إضافة / استبدال / حذف / ترتيب</Text>
              <View style={{ flexDirection: 'row-reverse', gap: 6 }}>
                <TextInput style={[ui.input, { flex: 1 }]} value={imgUrl} onChangeText={setImgUrl} placeholder={replaceIdx != null ? 'رابط الصورة البديلة' : 'رابط صورة جديدة https://…'} placeholderTextColor={C.textMuted} autoCapitalize="none" />
                <Pressable onPress={addImage} style={ui.smallBtn}><Text style={ui.smallBtnText}>{replaceIdx != null ? 'استبدال' : 'إضافة'}</Text></Pressable>
              </View>
              {images.map((u, i) => (
                <View key={`${u}-${i}`} style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6, marginTop: 6, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 6 }}>
                  <LazyThumb uri={u} width={96} style={{ width: 56, height: 42 }} />
                  <Text style={[ui.muted, { flex: 1 }]} numberOfLines={1}>{i + 1}. {u}</Text>
                  <Pressable disabled={i === 0} onPress={() => setImages((p) => { const n = [...p]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} style={ui.smallBtn}><Text style={ui.smallBtnText}>↑</Text></Pressable>
                  <Pressable disabled={i === images.length - 1} onPress={() => setImages((p) => { const n = [...p]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })} style={ui.smallBtn}><Text style={ui.smallBtnText}>↓</Text></Pressable>
                  <Pressable onPress={() => { setReplaceIdx(i); setImgUrl(''); }} style={ui.warnBtn}><Text style={ui.warnBtnText}>استبدال</Text></Pressable>
                  <Pressable onPress={() => setImages((p) => p.filter((_, j) => j !== i))} style={ui.smallBtn}><Text style={ui.smallBtnText}>حذف</Text></Pressable>
                </View>
              ))}
              <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 10 }}>
                <Pressable disabled={!!saving || busy} onPress={() => saveEdit(false)} style={[ui.btnGold, { flex: 1 }, saving ? { opacity: 0.7 } : null]}>
                  {saving === 'save' ? (
                    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                      <ActivityIndicator color={C.onGold} size="small" />
                      <Text style={ui.btnGoldText}>جارٍ الحفظ…</Text>
                    </View>
                  ) : <Text style={ui.btnGoldText}>حفظ</Text>}
                </Pressable>
                <Pressable disabled={!!saving || busy} onPress={() => saveEdit(true)} style={[ui.btnGold, { flex: 1 }, saving ? { opacity: 0.7 } : null]}>
                  {saving === 'republish' ? (
                    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                      <ActivityIndicator color={C.onGold} size="small" />
                      <Text style={ui.btnGoldText}>جارٍ الحفظ والنشر…</Text>
                    </View>
                  ) : <Text style={ui.btnGoldText}>حفظ وإعادة نشر</Text>}
                </Pressable>
                <Pressable disabled={!!saving || aiBusy} onPress={() => { setEditing(null); setForm(null); setEditStatus({ kind: '', text: '' }); setAiStatus({ kind: '', text: '' }); setAiText(''); }} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>إلغاء</Text></Pressable>
              </View>
            </View>
          ) : null}

          {rows.map((l) => {
            const imgs = imagesOf(l);
            const paused = l.fields?.paused || l.status === 'archived';
            return (
              <View key={l.id} style={ui.card}>
                <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ flex: 1, color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{l.title}</Text>
                  <View style={[ui.chip, { borderColor: statusColor(l.status) }]}><Text style={[ui.chipText, { color: statusColor(l.status) }]}>{STATUS_AR[l.status] || l.status}</Text></View>
                </View>
                <Text style={[ui.muted, { marginTop: 4 }]}>{CAT_AR[normCat(l.category)] || l.category} • {l.price != null ? `${l.price} ${l.currency || ''}` : 'بدون سعر'} • {l.city || '—'} • {imgs.length} صورة{paused ? ' • موقوف مؤقتاً' : ''}{l.fields?.featured ? ' • مميز' : ''}{l.fields?.pinned ? ' • مثبت' : ''}</Text>
                {l.admin_note ? <Text style={[ui.muted, { marginTop: 4 }]}>سبب الرفض: {l.admin_note}</Text> : null}
                <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  <Pressable onPress={() => openEdit(l)} style={ui.smallBtn}><Text style={ui.smallBtnText}>فتح وتعديل كامل</Text></Pressable>
                  {l.status !== 'active' ? <Pressable disabled={busy} onPress={() => act(l, 'approve')} style={ui.smallBtn}><Text style={ui.smallBtnText}>اعتماد ونشر</Text></Pressable> : <Pressable disabled={busy} onPress={() => act(l, 'republish')} style={ui.smallBtn}><Text style={ui.smallBtnText}>إعادة نشر</Text></Pressable>}
                  {!paused ? <Pressable disabled={busy} onPress={() => act(l, 'pause')} style={ui.warnBtn}><Text style={ui.warnBtnText}>إيقاف مؤقت</Text></Pressable> : <Pressable disabled={busy} onPress={() => act(l, 'republish')} style={ui.smallBtn}><Text style={ui.smallBtnText}>إلغاء الإيقاف</Text></Pressable>}
                  <Pressable disabled={busy} onPress={() => act(l, l.fields?.featured ? 'unfeature' : 'feature')} style={ui.smallBtn}><Text style={ui.smallBtnText}>{l.fields?.featured ? 'إلغاء التمييز' : 'تمييز'}</Text></Pressable>
                  <Pressable disabled={busy} onPress={() => act(l, l.fields?.pinned ? 'unpin' : 'pin')} style={ui.smallBtn}><Text style={ui.smallBtnText}>{l.fields?.pinned ? 'إلغاء التثبيت' : 'تثبيت'}</Text></Pressable>
                  <Pressable disabled={busy} onPress={() => { setRejectId(rejectId === l.id ? null : l.id); setRejectReason(''); }} style={ui.warnBtn}><Text style={ui.warnBtnText}>رفض مع سبب</Text></Pressable>
                  <Pressable disabled={busy} onPress={() => Alert.alert('حذف الإعلان', `حذف «${l.title}» نهائياً؟`, [{ text: 'إلغاء', style: 'cancel' }, { text: 'حذف', style: 'destructive', onPress: () => act(l, 'delete') }])} style={ui.smallBtn}><Text style={ui.smallBtnText}>حذف</Text></Pressable>
                </View>
                {rejectId === l.id ? (
                  <View style={{ marginTop: 8 }}>
                    <TextInput style={ui.input} value={rejectReason} onChangeText={setRejectReason} placeholder="سبب الرفض (سيصل إلى المعلن)" placeholderTextColor={C.textMuted} />
                    <Pressable disabled={busy} onPress={() => { if (!rejectReason.trim()) { setMsg('سبب الرفض مطلوب'); return; } const reason = rejectReason; setRejectId(null); act(l, 'reject', { reason }); }} style={ui.warnBtn}><Text style={ui.warnBtnText}>تأكيد الرفض وإشعار المعلن</Text></Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
          {rows.length === 0 && !loading ? <Text style={[ui.muted, { textAlign: 'center', marginTop: 10 }]}>لا توجد إعلانات مطابقة.</Text> : null}
          {rows.length < totalRows ? (
            <Pressable disabled={loading} onPress={() => { const next = pageLimit + 40; setPageLimit(next); loadAll(next); }} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]}>
              <Text style={ui.smallBtnText}>{loading ? '...' : `تحميل المزيد (${Math.max(0, totalRows - rows.length)} متبقي)`}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {sub === 'comm' ? (
        <View>
          <View style={ui.card}>
            <Text style={ui.h2}>عمولة المنصة لكل قسم</Text>
            {COMMISSION_KEYS.map((k) => (
              <View key={k} style={{ marginTop: 8 }}>
                <Text style={ui.label}>{COMMISSION_AR[k]}</Text>
                <View style={{ flexDirection: 'row-reverse', gap: 6 }}>
                  <Pressable onPress={() => setRates((r) => ({ ...r, [k]: { type: (r[k]?.type === 'amount' ? 'percent' : 'amount'), value: r[k]?.value || 0 } }))} style={ui.smallBtn}><Text style={ui.smallBtnText}>{rates[k]?.type === 'amount' ? 'مبلغ ثابت' : 'نسبة %'}</Text></Pressable>
                  <TextInput style={[ui.input, { flex: 1 }]} keyboardType="numeric" value={String(rates[k]?.value ?? 0)} onChangeText={(v) => setRates((r) => ({ ...r, [k]: { type: r[k]?.type || 'percent', value: v } }))} />
                </View>
              </View>
            ))}
            <Pressable disabled={busy} onPress={saveRates} style={[ui.btnGold, { marginTop: 10 }]}><Text style={ui.btnGoldText}>حفظ إعدادات العمولات</Text></Pressable>
            <Text style={[ui.muted, { marginTop: 8 }]}>مستحق: {totals.due.toLocaleString()} • محصل: {totals.collected.toLocaleString()} • متبقي: {Math.max(0, totals.due - totals.collected).toLocaleString()}</Text>
          </View>
          {commissionRows.map(({ row, due, collected, eff, override }) => (
            <View key={row.id} style={ui.card}>
              <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{row.title}</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>{CAT_AR[normCat(row.category)]} • {row.price ?? '—'} {row.currency || ''} • العمولة: {eff?.value ?? 0} {eff?.type === 'amount' || eff?.type === 'fixed' ? '(مبلغ)' : '%'}{override ? ' • تجاوز خاص' : ''} • مستحق {due} • محصل {collected}</Text>
              <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                <Pressable disabled={busy} onPress={() => { if (ovId === row.id) { setOvId(null); return; } setOvId(row.id); setOvType(override ? (eff?.type || 'percent') : 'percent'); setOvValue(override ? String(eff?.value ?? 0) : ''); }} style={ui.smallBtn}><Text style={ui.smallBtnText}>{override ? 'تعديل التجاوز' : 'تجاوزخاص'}</Text></Pressable>
                <Pressable disabled={busy} onPress={() => collect(row, due, collected)} style={ui.smallBtn}><Text style={ui.smallBtnText}>تحصيل المستحق</Text></Pressable>
              </View>
              {ovId === row.id ? (
                <View style={{ flexDirection: 'row-reverse', gap: 6, marginTop: 6 }}>
                  <Pressable onPress={() => setOvType((t) => t === 'amount' ? 'percent' : 'amount')} style={ui.smallBtn}><Text style={ui.smallBtnText}>{ovType === 'amount' ? 'مبلغ ثابت' : 'نسبة %'}</Text></Pressable>
                  <TextInput style={[ui.input, { flex: 1 }]} keyboardType="numeric" value={ovValue} onChangeText={setOvValue} placeholder="القيمة (فارغ = إزالة التجاوز)" placeholderTextColor={C.textMuted} />
                  <Pressable disabled={busy} onPress={() => saveOverride(row)} style={ui.smallBtn}><Text style={ui.smallBtnText}>حفظ</Text></Pressable>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {sub === 'audit' ? (
        <View>
          {logs.filter((r) => String(r.entity_type || '').includes('listing') || String(r.action || '').startsWith('listing.') || String(r.action || '').startsWith('commission.')).length === 0 ? <Text style={[ui.muted, { textAlign: 'center', marginTop: 10 }]}>لا يوجد سجل تدقيق بعد.</Text> : null}
          {logs.filter((r) => String(r.entity_type || '').includes('listing') || String(r.action || '').startsWith('listing.') || String(r.action || '').startsWith('commission.')).map((r) => (
            <View key={r.id} style={ui.card}>
              <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{r.action} • {r.actor_email || r.actor_id || '—'}</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>{r.created_at ? new Date(r.created_at).toLocaleString() : ''} • {r.entity_id || ''}</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>{JSON.stringify(r.details || {})}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
