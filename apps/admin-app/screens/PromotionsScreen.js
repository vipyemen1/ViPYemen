import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { fetchRows, insertRow, patchRow, removeRow, requireAdmin, showError, statusColor } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';

/**
 * إدارة الإعلانات والعروض — port of web AdminPromotions.
 * Tables: promotion_publishers, promotion_verifications, promotion_replies,
 *         offers, ads, contact_messages.
 */
const TABS = [
  { key: 'publishers', label: 'الناشرون' },
  { key: 'verifications', label: 'التحققات' },
  { key: 'board', label: 'العروض والإعلانات' },
  { key: 'replies', label: 'الردود' },
];

export default function PromotionsScreen() {
  const [tab, setTab] = useState('publishers');
  const [publishers, setPublishers] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [offers, setOffers] = useState([]);
  const [ads, setAds] = useState([]);
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState({ name: '', activity: 'offers', phones: '', email: '', address: '', location: '', notes: '' });
  const [editId, setEditId] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [p, v, o, a, r] = await Promise.all([
        fetchRows('promotion_publishers', { limit: 500 }),
        fetchRows('promotion_verifications', { limit: 500 }),
        fetchRows('offers', { limit: 300 }),
        fetchRows('ads', { limit: 300 }),
        fetchRows('promotion_replies', { limit: 300 }),
      ]);
      setPublishers(p); setVerifications(v); setOffers(o); setAds(a); setReplies(r);
    } catch (e) { showError(e); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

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
      await load();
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
      await load();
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
      await load();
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
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  const term = q.trim();
  const filteredPublishers = publishers.filter((p) => !term || [p.name, p.email, p.address, (p.phones || []).join(' ')].filter(Boolean).some((v) => String(v).includes(term)));

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>إدارة الإعلانات والعروض</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>الناشرون {publishers.length} • التحققات {verifications.length} • العروض {offers.length} • الإعلانات {ads.length}</Text>
        </View>
        <Pressable onPress={load} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 12 }}>
        {TABS.map((t) => (
          <Pressable key={t.key} onPress={() => setTab(t.key)} style={[ui.chip, tab === t.key ? { borderColor: C.gold500, backgroundColor: C.goldSoft } : null]}>
            <Text style={ui.chipText}>{t.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {loading ? <ActivityIndicator color={C.gold400} /> : null}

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
          {filteredPublishers.map((row) => (
            <View key={row.id} style={ui.card}>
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
          ))}
        </View>
      ) : null}

      {tab === 'verifications' ? (
        <View>
          <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 12 }}>
            <Pressable onPress={addVerification} disabled={busy} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>تحقق جديد</Text></Pressable>
            <Pressable onPress={sweep} disabled={busy} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>تحديث القديم (48 ساعة)</Text></Pressable>
          </View>
          {verifications.length === 0 ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد تحققات.</Text></View> : null}
          {verifications.map((row) => {
            const pub = publishers.find((p) => p.id === row.publisher_id);
            return (
              <View key={row.id} style={ui.card}>
                <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ flex: 1, color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{pub?.name || 'تحقق'}</Text>
                  <View style={[ui.chip, { borderColor: statusColor(row.result) }]}><Text style={[ui.chipText, { color: statusColor(row.result) }]}>{row.result}</Text></View>
                </View>
                <Text style={[ui.muted, { marginTop: 4 }]}>{row.kind} • {row.created_at ? new Date(row.created_at).toLocaleString() : ''}</Text>
                <Text style={[ui.muted, { marginTop: 2 }]}>{row.forwarded_at ? `أُعيد إرساله: ${new Date(row.forwarded_at).toLocaleString()}` : 'لم يُعد إرساله'}</Text>
                {row.note ? <Text style={[ui.body, { marginTop: 4 }]}>{row.note}</Text> : null}
                <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {['confirmed', 'rejected', 'no_answer', 'pending'].filter((r) => r !== row.result).map((r) => (
                    <Pressable key={r} onPress={() => setVerification(row, { result: r })} style={ui.smallBtn}><Text style={ui.smallBtnText}>{r}</Text></Pressable>
                  ))}
                  {!row.forwarded_at ? <Pressable onPress={() => setVerification(row, { forwarded_at: new Date().toISOString() })} style={ui.warnBtn}><Text style={ui.warnBtnText}>إعادة إرسال</Text></Pressable> : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {tab === 'board' ? (
        <View>
          <Text style={[ui.h2, { marginBottom: 6 }]}>العروض</Text>
          {offers.map((row) => (
            <View key={row.id} style={ui.card}>
              <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ flex: 1, color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{row.title}</Text>
                <View style={[ui.chip, { borderColor: statusColor(row.status) }]}><Text style={[ui.chipText, { color: statusColor(row.status) }]}>{row.status}</Text></View>
              </View>
              <Text style={[ui.muted, { marginTop: 4 }]}>{row.offer_price ?? '-'} / {row.original_price ?? '-'} • {row.is_featured ? 'مميز' : 'عادي'}</Text>
              <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {['published', 'archived'].filter((s) => s !== row.status).map((s) => (
                  <Pressable key={s} onPress={() => setItemStatus('offers', row, s)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{s === 'published' ? 'نشر' : 'أرشفة'}</Text></Pressable>
                ))}
                <Pressable onPress={() => setItemStatus('offers', row, row.is_featured ? false : true)} style={ui.warnBtn}>
                  <Text style={ui.warnBtnText}>{row.is_featured ? 'إزالة التمييز' : 'تمييز'}</Text>
                </Pressable>
              </View>
            </View>
          ))}
          <Text style={[ui.h2, { marginTop: 12, marginBottom: 6 }]}>الإعلانات الترويجية</Text>
          {ads.map((row) => (
            <View key={row.id} style={ui.card}>
              <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ flex: 1, color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{row.title}</Text>
                <View style={[ui.chip, { borderColor: statusColor(row.status) }]}><Text style={[ui.chipText, { color: statusColor(row.status) }]}>{row.status}</Text></View>
              </View>
              <Text style={[ui.muted, { marginTop: 4 }]}>{row.message || '-'}</Text>
              <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {['active', 'paused', 'archived'].filter((s) => s !== row.status).map((s) => (
                  <Pressable key={s} onPress={() => setItemStatus('ads', row, s)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{s}</Text></Pressable>
                ))}
              </View>
            </View>
          ))}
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
          {replies.map((row) => {
            const pub = publishers.find((p) => p.id === row.publisher_id);
            return (
              <View key={row.id} style={ui.card}>
                <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{pub?.name || 'ناشر'}</Text>
                <Text style={[ui.muted, { marginTop: 4 }]}>{row.channel} • {row.created_at ? new Date(row.created_at).toLocaleString() : ''}</Text>
                <Text style={[ui.body, { marginTop: 6 }]}>{row.message}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </ScrollView>
  );
}
