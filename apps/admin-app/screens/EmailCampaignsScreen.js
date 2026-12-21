import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { fetchRows, insertRow, patchRow, removeRow, requireAdmin, showError, statusColor } from '../lib/adminApi';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';

/**
 * الحملات البريدية — port of web EmailCampaigns.
 * Tables: email_campaigns, email_subscribers.
 * Sending needs a server email provider, so it returns an explicit error.
 */
const CAMPAIGN_STATUS = [
  { key: 'draft', label: 'مسودة' },
  { key: 'scheduled', label: 'مجدولة' },
  { key: 'sending', label: 'قيد الإرسال' },
  { key: 'paused', label: 'متوقفة مؤقتاً' },
  { key: 'stopped', label: 'موقوفة' },
  { key: 'sent', label: 'أُرسلت' },
];
const SUB_STATUS = [
  { key: 'subscribed', label: 'مشترك' },
  { key: 'unsubscribed', label: 'ألغى الاشتراك' },
  { key: 'bounced', label: 'مرتجع' },
];

const NOT_CONFIGURED = 'NOT_CONFIGURED: لا يوجد مزوّد بريد على الخادم. أضف RESEND_API_KEY و SMTP في Supabase. راجع docs/integrations-setup.md';

export default function EmailCampaignsScreen() {
  const [tab, setTab] = useState('campaigns');
  const [campaigns, setCampaigns] = useState([]);
  const [subs, setSubs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState({ subject: '', body: '', target: 'all', status: 'draft', scheduled_at: '' });
  const [editId, setEditId] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const [a, b] = await Promise.all([
        fetchRows('email_campaigns', { limit: 300 }),
        fetchRows('email_subscribers', { limit: 500 }),
      ]);
      setCampaigns(a); setSubs(b); setLoadError('');
    } catch (e) { setLoadError(String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  useLiveRefresh(load, ['email_campaigns', 'email_subscribers'], { pollMs: 45000 });

  function openEdit(row) {
    setEditId(row.id);
    setDraft({
      subject: row.subject || '', body: row.body || '', target: row.target || 'all',
      status: row.status || 'draft', scheduled_at: row.scheduled_at || '',
    });
  }

  async function save() {
    if (!draft.subject.trim()) { Alert.alert('تنبيه', 'الموضوع مطلوب'); return; }
    setBusy(true);
    try {
      await requireAdmin();
      const payload = {
        subject: draft.subject.trim(), body: draft.body.trim(), target: draft.target || 'all',
        status: draft.status || 'draft', scheduled_at: draft.scheduled_at || null,
      };
      if (editId) await patchRow('email_campaigns', editId, payload);
      else await insertRow('email_campaigns', payload);
      setDraft({ subject: '', body: '', target: 'all', status: 'draft', scheduled_at: '' });
      setEditId(null);
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function setStatus(row, status) {
    try { await patchRow('email_campaigns', row.id, { status }); await load(); }
    catch (e) { showError(e); }
  }

  async function remove(row) {
    Alert.alert('حذف الحملة', `حذف «${row.subject}»؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('email_campaigns', row.id); await load(); } catch (e) { showError(e); } } },
    ]);
  }

  // Honest: no provider configured, so this never pretends to send.
  function startCampaign() {
    Alert.alert('غير مهيأ', NOT_CONFIGURED);
  }

  async function setSubStatus(row, status) {
    try {
      await requireAdmin();
      await patchRow('email_subscribers', row.id, { status });
      await load();
    } catch (e) { showError(e); }
  }

  async function removeSub(row) {
    Alert.alert('حذف المشترك', `حذف ${row.email}؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('email_subscribers', row.id); await load(); } catch (e) { showError(e); } } },
    ]);
  }

  const subscribed = subs.filter((s) => s.status === 'subscribed').length;
  const term = q.trim();
  const filteredSubs = subs.filter((s) => !term || [s.email, s.name].filter(Boolean).some((v) => String(v).includes(term)));

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>الحملات البريدية</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>email_campaigns · email_subscribers — المشتركون: {subscribed}</Text>
        </View>
        <Pressable onPress={load} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
      </View>

      <ErrorState message={loadError} onRetry={load} />

      <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 12 }}>
        <Pressable onPress={() => setTab('campaigns')} style={[tab === 'campaigns' ? ui.btnGold : ui.btnGhost, { flex: 1 }]}>
          <Text style={tab === 'campaigns' ? ui.btnGoldText : ui.btnGhostText}>الحملات ({campaigns.length})</Text>
        </Pressable>
        <Pressable onPress={() => setTab('subs')} style={[tab === 'subs' ? ui.btnGold : ui.btnGhost, { flex: 1 }]}>
          <Text style={tab === 'subs' ? ui.btnGoldText : ui.btnGhostText}>المشتركون ({subs.length})</Text>
        </Pressable>
      </View>

      <View style={ui.card}>
        <Text style={[ui.muted, { marginBottom: 8 }]}>مزوّد البريد غير مهيأ. يمكن حفظ الحملات وجدولتها، أما الإرسال فيتطلب RESEND_API_KEY على الخادم.</Text>
        <Pressable onPress={startCampaign} style={ui.btnGhost}><Text style={ui.btnGhostText}>اختبار مزوّد البريد</Text></Pressable>
      </View>

      {tab === 'campaigns' ? (
        <View>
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

          {loading && campaigns.length === 0 ? <ActivityIndicator color={C.gold400} /> : null}
          {campaigns.length === 0 && !loading ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد حملات.</Text></View> : null}
          {campaigns.map((row) => (
            <View key={row.id} style={ui.card}>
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
          ))}
        </View>
      ) : (
        <View>
          <View style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, backgroundColor: C.inputBg, paddingHorizontal: 12 }}>
              <TextInput style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }} placeholder="بحث بالبريد أو الاسم" placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
            </View>
          </View>
          {filteredSubs.map((row) => (
            <View key={row.id} style={ui.card}>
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
          ))}
        </View>
      )}
    </ScrollView>
  );
}
