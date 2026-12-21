import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { fetchRows, patchRow, removeRow, requireAdmin, showError, statusColor } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';

/**
 * طلبات العملاء — port of web AdminRequests.
 * Tables: requests, contact_messages.
 */
const REQUEST_STATUS = [
  { key: 'pending', label: 'قيد الانتظار' },
  { key: 'contacted', label: 'تم التواصل' },
  { key: 'linked', label: 'مرتبط' },
  { key: 'closed', label: 'مغلق' },
  { key: 'rejected', label: 'مرفوض' },
];
const MSG_STATUS = [
  { key: 'new', label: 'جديد' },
  { key: 'read', label: 'مقروء' },
  { key: 'replied', label: 'تم الرد' },
  { key: 'archived', label: 'مؤرشف' },
];

export default function RequestsScreen() {
  const [tab, setTab] = useState('requests');
  const [rows, setRows] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const [a, b] = await Promise.all([
        fetchRows('requests', { limit: 500 }),
        fetchRows('contact_messages', { limit: 500 }),
      ]);
      setRows(a); setMessages(b); setLoadError('');
    } catch (e) { setLoadError(String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  useLiveRefresh(load, ['requests', 'contact_messages']);

  async function setRowStatus(row, next) {
    setBusy(true);
    try { await patchRow('requests', row.id, { status: next }); await load(); }
    catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function addNote(row) {
    if (!note.trim()) { Alert.alert('تنبيه', 'اكتب الملاحظة أولاً'); return; }
    setBusy(true);
    try {
      const list = Array.isArray(row.notes) ? row.notes : [];
      await patchRow('requests', row.id, { notes: [...list, { note: note.trim(), at: new Date().toISOString() }] });
      setNote('');
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function remove(row) {
    Alert.alert('حذف الطلب', `حذف «${row.title || row.id}» نهائياً؟`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف', style: 'destructive',
        onPress: async () => { try { await removeRow('requests', row.id); await load(); } catch (e) { showError(e); } },
      },
    ]);
  }

  async function setMessageStatus(row, next) {
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { error } = await sb.from('contact_messages').update({ status: next, updated_at: new Date().toISOString() }).eq('id', row.id);
      if (error) throw error;
      await load();
    } catch (e) { showError(e); }
  }

  const term = q.trim();
  const filtered = rows.filter((r) => {
    if (status !== 'all' && r.status !== status) return false;
    if (!term) return true;
    return [r.title, r.phone, r.contact_name, r.description, r.city, r.email].filter(Boolean).some((v) => String(v).includes(term));
  });

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>طلبات العملاء</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>requests · contact_messages</Text>
        </View>
        <Pressable onPress={load} style={ui.smallBtn} accessibilityRole="button">
          <Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text>
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 12 }}>
        <Pressable onPress={() => setTab('requests')} style={[tab === 'requests' ? ui.btnGold : ui.btnGhost, { flex: 1 }]}>
          <Text style={tab === 'requests' ? ui.btnGoldText : ui.btnGhostText}>الطلبات ({rows.length})</Text>
        </Pressable>
        <Pressable onPress={() => setTab('messages')} style={[tab === 'messages' ? ui.btnGold : ui.btnGhost, { flex: 1 }]}>
          <Text style={tab === 'messages' ? ui.btnGoldText : ui.btnGhostText}>رسائل التواصل ({messages.length})</Text>
        </Pressable>
      </View>

      <ErrorState message={loadError} onRetry={load} />

      {loading && rows.length === 0 ? <ActivityIndicator color={C.gold400} /> : null}

      {tab === 'requests' ? (
        <View>
          <View style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, backgroundColor: C.inputBg, paddingHorizontal: 12, marginBottom: 10 }}>
              <Icon name="Search" size={16} color={C.textMuted} />
              <TextInput style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }} placeholder="العنوان / الهاتف / الاسم" placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {[{ key: 'all', label: 'الكل' }, ...REQUEST_STATUS].map((o) => (
                <Pressable key={o.key} onPress={() => setStatus(o.key)} style={[ui.chip, status === o.key ? { borderColor: C.gold500 } : null]}>
                  <Text style={ui.chipText}>{o.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          {filtered.length === 0 ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد طلبات مطابقة.</Text></View> : null}
          {filtered.map((row) => {
            const open = expandedId === row.id;
            return (
              <View key={row.id} style={ui.card}>
                <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ flex: 1, color: C.textTitle, fontSize: 14, fontWeight: '800', textAlign: 'right' }}>{row.title || 'طلب'}</Text>
                  <View style={[ui.chip, { borderColor: statusColor(row.status) }]}><Text style={[ui.chipText, { color: statusColor(row.status) }]}>{REQUEST_STATUS.find((s) => s.key === row.status)?.label || row.status}</Text></View>
                </View>
                <Text style={[ui.muted, { marginTop: 4 }]}>{row.category || '-'} • {row.city || '-'} • {row.contact_name || '-'} • {row.phone || '-'}</Text>
                <Text style={[ui.muted, { marginTop: 2 }]}>{row.created_at ? new Date(row.created_at).toLocaleString() : ''}</Text>
                <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {REQUEST_STATUS.filter((s) => s.key !== row.status).map((s) => (
                    <Pressable key={s.key} onPress={() => setRowStatus(row, s.key)} disabled={busy} style={ui.smallBtn}>
                      <Text style={ui.smallBtnText}>{s.label}</Text>
                    </Pressable>
                  ))}
                  <Pressable onPress={() => setExpandedId(open ? null : row.id)} style={ui.smallBtn}>
                    <Text style={ui.smallBtnText}>{open ? 'إغلاق' : 'التفاصيل والملاحظات'}</Text>
                  </Pressable>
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
          })}
        </View>
      ) : (
        <View>
          {messages.length === 0 ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد رسائل تواصل.</Text></View> : null}
          {messages.map((m) => (
            <View key={m.id} style={ui.card}>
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
          ))}
        </View>
      )}
    </ScrollView>
  );
}
