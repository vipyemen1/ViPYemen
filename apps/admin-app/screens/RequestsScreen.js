import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { patchRow, removeRow, requireAdmin, showError, statusColor } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { useCachedQuery, usePagedList } from '../lib/useQuery';

const REQUEST_STATUS = [
  { key: 'pending', label: 'قيد الانتظار' }, { key: 'contacted', label: 'تم التواصل' },
  { key: 'linked', label: 'مرتبط' }, { key: 'closed', label: 'مغلق' }, { key: 'rejected', label: 'مرفوض' },
];
const MSG_STATUS = [
  { key: 'new', label: 'جديد' }, { key: 'read', label: 'مقروء' },
  { key: 'replied', label: 'تم الرد' }, { key: 'archived', label: 'مؤرشف' },
];
const PAGE_SIZE = 25;
function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay]);
  return v;
}
async function fetchCounts() {
  const sb = getSupabase();
  const count = (table) => sb.from(table).select('id', { count: 'exact', head: true }).then(({ count: n }) => n || 0).catch(() => 0);
  const [requests, messages] = await Promise.all([count('requests'), count('contact_messages')]);
  return { requests, messages };
}

export default function RequestsScreen() {
  const [tab, setTab] = useState('requests');
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const [status, setStatus] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const key = useMemo(() => `requests:${tab}:${status}:${term}`, [tab, status, term]);
  const fetchPage = useCallback(async ({ offset, limit }) => {
    const sb = getSupabase();
    const table = tab === 'requests' ? 'requests' : 'contact_messages';
    const cols = tab === 'requests' ? 'title,phone,contact_name,description,city,email,status' : 'subject,name,phone,email,message,status';
    let query = sb.from(table).select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false });
    if (tab === 'requests' && status !== 'all') query = query.eq('status', status);
    if (term) {
      const safe = term.replace(/[%,()]/g, ' ').trim();
      if (safe) query = query.or(cols.split(',').map((c) => `${c}.ilike.%${safe}%`).join(','));
    }
    const { data, error, count } = await query.range(offset, offset + limit - 1);
    if (error) throw error;
    return { items: data || [], total: count ?? (data || []).length };
  }, [tab, status, term]);
  const list = usePagedList(key, fetchPage, { pageSize: PAGE_SIZE, screen: 'requests' });
  const { items: rows, total, loading, refreshing, loadingMore, error: loadError, reload, setItems, loadMore } = list;
  const countsQuery = useCachedQuery('requests:counts', fetchCounts, { ttl: 30000 });
  const counts = countsQuery.data || { requests: 0, messages: 0 };

  useLiveRefresh(() => { reload(); countsQuery.reload(); }, ['requests', 'contact_messages'], { pollMs: 120000 });

  async function setRowStatus(row, next) {
    setBusy(true);
    try {
      await patchRow('requests', row.id, { status: next });
      setItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, status: next } : x)));
      reload();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }
  async function addNote(row) {
    if (!note.trim()) { Alert.alert('تنبيه', 'اكتب الملاحظة أولاً'); return; }
    setBusy(true);
    try {
      const listNotes = Array.isArray(row.notes) ? row.notes : [];
      const next = [...listNotes, { note: note.trim(), at: new Date().toISOString() }];
      await patchRow('requests', row.id, { notes: next });
      setItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, notes: next } : x)));
      setNote('');
    } catch (e) { showError(e); } finally { setBusy(false); }
  }
  function remove(row) {
    Alert.alert('حذف الطلب', `حذف «${row.title || row.id}» نهائياً؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('requests', row.id); setItems((prev) => prev.filter((x) => x.id !== row.id)); reload(); } catch (e) { showError(e); } } },
    ]);
  }
  async function setMessageStatus(row, next) {
    try {
      await requireAdmin();
      const { error } = await getSupabase().from('contact_messages').update({ status: next, updated_at: new Date().toISOString() }).eq('id', row.id);
      if (error) throw error;
      setItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, status: next } : x)));
    } catch (e) { showError(e); }
  }

  const renderItem = useCallback(({ item: row }) => {
    if (tab === 'messages') {
      const m = row;
      return (
        <View style={ui.card}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1, color: C.textTitle, fontWeight: '800', textAlign: 'right' }}>{m.subject || m.name || 'رسالة'}</Text>
            <View style={[ui.chip, { borderColor: statusColor(m.status) }]}><Text style={[ui.chipText, { color: statusColor(m.status) }]}>{MSG_STATUS.find((s) => s.key === m.status)?.label || m.status}</Text></View>
          </View>
          <Text style={[ui.muted, { marginTop: 4 }]}>{m.name || '-'} • {m.phone || '-'} • {m.email || '-'}</Text>
          <Text style={[ui.body, { marginTop: 6 }]}>{m.message}</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>{m.created_at ? new Date(m.created_at).toLocaleString() : ''}</Text>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {MSG_STATUS.filter((s) => s.key !== m.status).map((s) => (
              <Pressable key={s.key} onPress={() => setMessageStatus(m, s.key)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{s.label}</Text></Pressable>
            ))}
          </View>
        </View>
      );
    }
    const open = expandedId === row.id;
    return (
      <View style={ui.card}>
        <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ flex: 1, color: C.textTitle, fontSize: 14, fontWeight: '800', textAlign: 'right' }}>{row.title || 'طلب'}</Text>
          <View style={[ui.chip, { borderColor: statusColor(row.status) }]}><Text style={[ui.chipText, { color: statusColor(row.status) }]}>{REQUEST_STATUS.find((s) => s.key === row.status)?.label || row.status}</Text></View>
        </View>
        <Text style={[ui.muted, { marginTop: 4 }]}>{row.category || '-'} • {row.city || '-'} • {row.contact_name || '-'} • {row.phone || '-'}</Text>
        <Text style={[ui.muted, { marginTop: 2 }]}>{row.created_at ? new Date(row.created_at).toLocaleString() : ''}</Text>
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {REQUEST_STATUS.filter((s) => s.key !== row.status).map((s) => (
            <Pressable key={s.key} onPress={() => setRowStatus(row, s.key)} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>{s.label}</Text></Pressable>
          ))}
          <Pressable onPress={() => setExpandedId(open ? null : row.id)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{open ? 'إغلاق' : 'التفاصيل والملاحظات'}</Text></Pressable>
          <Pressable onPress={() => remove(row)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
        </View>
        {open ? (
          <View style={{ marginTop: 10, borderTopWidth: 1, borderColor: C.divider, paddingTop: 10 }}>
            <Text style={ui.body}>الوصف: {row.description || '-'}</Text>
            <Text style={[ui.body, { marginTop: 4 }]}>البريد: {row.email || '-'} • المدينة: {row.city || '-'}</Text>
            <Text style={[ui.body, { marginTop: 4 }]}>ملاحظة الإدارة: {row.admin_note || '-'}</Text>
            {(Array.isArray(row.notes) ? row.notes : []).map((n, i) => (
              <Text key={i} style={[ui.muted, { marginTop: 4 }]}>• {n.note} — {n.at ? new Date(n.at).toLocaleString() : ''}</Text>
            ))}
            <Text style={[ui.label, { marginTop: 10 }]}>إضافة ملاحظة</Text>
            <TextInput style={[ui.input, ui.inputMultiline]} multiline value={note} onChangeText={setNote} placeholder="ملاحظة داخلية" placeholderTextColor={C.textMuted} />
            <Pressable onPress={() => addNote(row)} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>حفظ الملاحظة</Text></Pressable>
          </View>
        ) : null}
      </View>
    );
  }, [tab, expandedId, note, busy]);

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
              <Text style={ui.title}>طلبات العملاء</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>requests · contact_messages — {rows.length}{total > rows.length ? ` من ${total}` : ''}</Text>
            </View>
            <Pressable onPress={() => { reload(); countsQuery.reload(); }} style={ui.smallBtn} accessibilityRole="button">
              <Text style={ui.smallBtnText}>{refreshing ? '...' : 'تحديث'}</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 12 }}>
            <Pressable onPress={() => setTab('requests')} style={[tab === 'requests' ? ui.btnGold : ui.btnGhost, { flex: 1 }]}>
              <Text style={tab === 'requests' ? ui.btnGoldText : ui.btnGhostText}>الطلبات ({counts.requests})</Text>
            </Pressable>
            <Pressable onPress={() => setTab('messages')} style={[tab === 'messages' ? ui.btnGold : ui.btnGhost, { flex: 1 }]}>
              <Text style={tab === 'messages' ? ui.btnGoldText : ui.btnGhostText}>رسائل التواصل ({counts.messages})</Text>
            </Pressable>
          </View>
          <ErrorState message={loadError} onRetry={() => reload()} />
          {loadError && rows.length > 0 ? <View style={ui.card}><Text style={{ color: C.warning, fontSize: 12, fontWeight: '700', textAlign: 'right' }}>لا يوجد اتصال — تُعرض بيانات محفوظة. سيُحدَّث تلقائياً عند عودة الشبكة.</Text></View> : null}
          {tab === 'requests' ? (
            <View style={ui.card}>
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, backgroundColor: C.inputBg, paddingHorizontal: 12, marginBottom: 10 }}>
                <Icon name="Search" size={16} color={C.textMuted} />
                <TextInput style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }} placeholder="العنوان / الهاتف / الاسم (بحث في الخادم)" placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
              </View>
              {[{ key: 'all', label: 'الكل' }, ...REQUEST_STATUS].map((o) => (
                <Pressable key={o.key} onPress={() => setStatus(o.key)} style={[ui.chip, { marginBottom: 6 }, status === o.key ? { borderColor: C.gold500 } : null]}>
                  <Text style={ui.chipText}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {loading && rows.length === 0 ? <ActivityIndicator color={C.gold400} /> : null}
          {!loading && rows.length === 0 ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد عناصر مطابقة.</Text></View> : null}
        </View>
      )}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={C.gold400} style={{ marginTop: 12 }} /> : (rows.length < total ? (
        <Pressable onPress={loadMore} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]}><Text style={ui.smallBtnText}>تحميل المزيد ({Math.max(0, total - rows.length)} متبقي)</Text></Pressable>
      ) : null)}
    />
  );
}
