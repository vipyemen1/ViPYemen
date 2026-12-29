import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { insertRow, patchRow, removeRow, requireAdmin, showError, statusColor } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { useCachedQuery, usePagedList } from '../lib/useQuery';

const CAMPAIGN_STATUS = [
  { key: 'draft', label: 'مسودة' }, { key: 'scheduled', label: 'مجدولة' }, { key: 'sending', label: 'قيد الإرسال' },
  { key: 'paused', label: 'متوقفة مؤقتاً' }, { key: 'stopped', label: 'موقوفة' }, { key: 'sent', label: 'أُرسلت' },
];
const SUB_STATUS = [
  { key: 'subscribed', label: 'مشترك' }, { key: 'unsubscribed', label: 'ألغى الاشتراك' }, { key: 'bounced', label: 'مرتجع' },
];
const NOT_CONFIGURED = 'NOT_CONFIGURED: لا يوجد مزوّد بريد على الخادم. أضف RESEND_API_KEY و SMTP في Supabase. راجع docs/integrations-setup.md';
const PAGE_SIZE = 25;
function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay]);
  return v;
}

async function fetchCounts() {
  const sb = getSupabase();
  const one = (table, apply) => { let q = sb.from(table).select('id', { count: 'exact', head: true }); q = apply ? apply(q) : q; return q.then(({ count }) => count || 0).catch(() => 0); };
  const [campaigns, subs, subscribed] = await Promise.all([
    one('email_campaigns'), one('email_subscribers'), one('email_subscribers', (q) => q.eq('status', 'subscribed')),
  ]);
  return { campaigns, subs, subscribed };
}

export default function EmailCampaignsScreen() {
  const [tab, setTab] = useState('campaigns');
  const [draft, setDraft] = useState({ subject: '', body: '', target: 'all', status: 'draft', scheduled_at: '' });
  const [editId, setEditId] = useState(null);
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const [busy, setBusy] = useState(false);

  const key = useMemo(() => `emailcamp:${tab}:${term}`, [tab, term]);
  const fetchPage = useCallback(async ({ offset, limit }) => {
    const sb = getSupabase();
    const table = tab === 'campaigns' ? 'email_campaigns' : 'email_subscribers';
    let query = sb.from(table).select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false });
    if (term) {
      const safe = term.replace(/[%,()]/g, ' ').trim();
      if (safe && tab === 'campaigns') query = query.or(`subject.ilike.%${safe}%,body.ilike.%${safe}%`);
      if (safe && tab === 'subs') query = query.or(`email.ilike.%${safe}%,name.ilike.%${safe}%`);
    }
    const { data, error, count } = await query.range(offset, offset + limit - 1);
    if (error) throw error;
    return { items: data || [], total: count ?? (data || []).length };
  }, [tab, term]);
  const list = usePagedList(key, fetchPage, { pageSize: PAGE_SIZE, screen: 'email_campaigns' });
  const { items: rows, total, loading, refreshing, loadingMore, error: loadError, reload, setItems, loadMore } = list;
  const countsQuery = useCachedQuery('emailcamp:counts', fetchCounts, { ttl: 30000 });
  const counts = countsQuery.data || { campaigns: 0, subs: 0, subscribed: 0 };

  useLiveRefresh(() => { reload(); countsQuery.reload(); }, ['email_campaigns', 'email_subscribers'], { pollMs: 120000 });

  function openEdit(row) {
    setEditId(row.id);
    setDraft({ subject: row.subject || '', body: row.body || '', target: row.target || 'all', status: row.status || 'draft', scheduled_at: row.scheduled_at || '' });
  }
  async function save() {
    if (!draft.subject.trim()) { Alert.alert('تنبيه', 'الموضوع مطلوب'); return; }
    setBusy(true);
    try {
      await requireAdmin();
      const payload = { subject: draft.subject.trim(), body: draft.body.trim(), target: draft.target || 'all', status: draft.status || 'draft', scheduled_at: draft.scheduled_at || null };
      if (editId) await patchRow('email_campaigns', editId, payload);
      else await insertRow('email_campaigns', payload);
      setDraft({ subject: '', body: '', target: 'all', status: 'draft', scheduled_at: '' });
      setEditId(null);
      reload(); countsQuery.reload();
      if (tab !== 'campaigns') setTab('campaigns');
    } catch (e) { showError(e); } finally { setBusy(false); }
  }
  async function setStatus(row, next) {
    try { await patchRow('email_campaigns', row.id, { status: next }); setItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, status: next } : x))); }
    catch (e) { showError(e); }
  }
  function remove(row) {
    Alert.alert('حذف الحملة', `حذف «${row.subject}»؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('email_campaigns', row.id); setItems((prev) => prev.filter((x) => x.id !== row.id)); reload(); countsQuery.reload(); } catch (e) { showError(e); } } },
    ]);
  }
  function startCampaign() { Alert.alert('غير مهيأ', NOT_CONFIGURED); }
  async function setSubStatus(row, next) {
    try { await requireAdmin(); await patchRow('email_subscribers', row.id, { status: next }); setItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, status: next } : x))); countsQuery.reload(); }
    catch (e) { showError(e); }
  }
  function removeSub(row) {
    Alert.alert('حذف المشترك', `حذف ${row.email}؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('email_subscribers', row.id); setItems((prev) => prev.filter((x) => x.id !== row.id)); reload(); countsQuery.reload(); } catch (e) { showError(e); } } },
    ]);
  }

  const renderItem = useCallback(({ item: row }) => {
    if (tab === 'subs') {
      return (
        <View style={ui.card}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1, color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{row.email}</Text>
            <View style={[ui.chip, { borderColor: statusColor(row.status) }]}><Text style={[ui.chipText, { color: statusColor(row.status) }]}>{SUB_STATUS.find((s) => s.key === row.status)?.label || row.status}</Text></View>
          </View>
          <Text style={[ui.muted, { marginTop: 4 }]}>{row.name || '-'} • {row.created_at ? new Date(row.created_at).toLocaleString() : ''}</Text>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {SUB_STATUS.filter((s) => s.key !== row.status).map((s) => (
              <Pressable key={s.key} onPress={() => setSubStatus(row, s.key)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{s.label}</Text></Pressable>
            ))}
            <Pressable onPress={() => removeSub(row)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      );
    }
    return (
      <View style={ui.card}>
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ flex: 1, color: C.textTitle, fontWeight: '800', textAlign: 'right' }}>{row.subject || 'حملة'}</Text>
          <View style={[ui.chip, { borderColor: statusColor(row.status) }]}><Text style={[ui.chipText, { color: statusColor(row.status) }]}>{CAMPAIGN_STATUS.find((s) => s.key === row.status)?.label || row.status}</Text></View>
        </View>
        <Text style={[ui.muted, { marginTop: 4 }]}>الهدف: {row.target || 'all'} • أُرسل: {row.sent_count || 0} • فشل: {row.failed_count || 0}</Text>
        <Text style={[ui.muted, { marginTop: 2 }]}>{row.scheduled_at ? `مجدولة: ${new Date(row.scheduled_at).toLocaleString()}` : ''} {row.created_at ? new Date(row.created_at).toLocaleString() : ''}</Text>
        {row.body ? <Text style={[ui.body, { marginTop: 6 }]} numberOfLines={4}>{row.body}</Text> : null}
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {CAMPAIGN_STATUS.filter((s) => s.key !== row.status && ['draft', 'scheduled', 'paused', 'stopped'].includes(s.key)).map((s) => (
            <Pressable key={s.key} onPress={() => setStatus(row, s.key)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{s.label}</Text></Pressable>
          ))}
          <Pressable onPress={() => openEdit(row)} style={ui.smallBtn}><Text style={ui.smallBtnText}>تعديل</Text></Pressable>
          <Pressable onPress={startCampaign} style={ui.warnBtn}><Text style={ui.warnBtnText}>إرسال</Text></Pressable>
          <Pressable onPress={() => remove(row)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
        </View>
      </View>
    );
  }, [tab]);

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={ui.content}
      data={rows}
      keyExtractor={(row) => String(row.id)}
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
              <Text style={ui.title}>الحملات البريدية</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>email_campaigns · email_subscribers — المشتركون: {counts.subscribed}</Text>
            </View>
            <Pressable onPress={() => { reload(); countsQuery.reload(); }} style={ui.smallBtn}><Text style={ui.smallBtnText}>{refreshing ? '...' : 'تحديث'}</Text></Pressable>
          </View>
          <ErrorState message={loadError} onRetry={() => reload()} />
          {loadError && rows.length > 0 ? <View style={ui.card}><Text style={{ color: C.warning, fontSize: 12, fontWeight: '700', textAlign: 'right' }}>لا يوجد اتصال — تُعرض بيانات محفوظة. سيُحدَّث تلقائياً عند عودة الشبكة.</Text></View> : null}
          <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 12 }}>
            <Pressable onPress={() => setTab('campaigns')} style={[tab === 'campaigns' ? ui.btnGold : ui.btnGhost, { flex: 1 }]}>
              <Text style={tab === 'campaigns' ? ui.btnGoldText : ui.btnGhostText}>الحملات ({counts.campaigns})</Text>
            </Pressable>
            <Pressable onPress={() => setTab('subs')} style={[tab === 'subs' ? ui.btnGold : ui.btnGhost, { flex: 1 }]}>
              <Text style={tab === 'subs' ? ui.btnGoldText : ui.btnGhostText}>المشتركون ({counts.subs})</Text>
            </Pressable>
          </View>
          <View style={ui.card}>
            <Text style={[ui.muted, { marginBottom: 8 }]}>مزوّد البريد غير مهيأ. يمكن حفظ الحملات وجدولتها، أما الإرسال فيتطلب RESEND_API_KEY على الخادم.</Text>
            <Pressable onPress={startCampaign} style={ui.btnGhost}><Text style={ui.btnGhostText}>اختبار مزوّد البريد</Text></Pressable>
          </View>
          {tab === 'campaigns' ? (
            <View style={ui.card}>
              <Text style={ui.h2}>{editId ? 'تعديل حملة' : 'حملة جديدة'}</Text>
              <Text style={ui.label}>الموضوع *</Text>
              <TextInput style={ui.input} value={draft.subject} onChangeText={(v) => setDraft((d) => ({ ...d, subject: v }))} />
              <Text style={ui.label}>النص</Text>
              <TextInput style={[ui.input, ui.inputMultiline]} multiline value={draft.body} onChangeText={(v) => setDraft((d) => ({ ...d, body: v }))} />
              <Text style={ui.label}>الفئة المستهدفة (all / subscribed / category)</Text>
              <TextInput style={ui.input} value={draft.target} onChangeText={(v) => setDraft((d) => ({ ...d, target: v }))} />
              <Text style={ui.label}>موعد الجدولة (ISO اختياري)</Text>
              <TextInput style={ui.input} value={draft.scheduled_at} onChangeText={(v) => setDraft((d) => ({ ...d, scheduled_at: v }))} placeholder="2026-12-20T10:00:00Z" placeholderTextColor={C.textMuted} />
              <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                <Pressable onPress={save} disabled={busy} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>{editId ? 'حفظ' : 'إنشاء'}</Text></Pressable>
                {editId ? <Pressable onPress={() => { setEditId(null); setDraft({ subject: '', body: '', target: 'all', status: 'draft', scheduled_at: '' }); }} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>إلغاء</Text></Pressable> : null}
              </View>
            </View>
          ) : (
            <View style={ui.card}>
              <TextInput style={ui.input} placeholder="بحث بالبريد أو الاسم (في الخادم)" placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
            </View>
          )}
          {loading && rows.length === 0 ? <ActivityIndicator color={C.gold400} /> : null}
          {!loading && rows.length === 0 ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد عناصر.</Text></View> : null}
        </View>
      )}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={C.gold400} style={{ marginTop: 12 }} /> : (rows.length < total ? (
        <Pressable onPress={loadMore} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]}><Text style={ui.smallBtnText}>تحميل المزيد ({Math.max(0, total - rows.length)} متبقي)</Text></Pressable>
      ) : null)}
    />
  );
}
