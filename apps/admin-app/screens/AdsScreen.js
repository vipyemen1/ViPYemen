import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { fetchRows, insertRow, patchRow, removeRow, showError, statusColor } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { getCached, hydrateCache, cachedFetch } from '../lib/cache';

const ADS_CACHE = 'ads:list';

/**
 * الإعلانات الترويجية — port of web AdminAds.
 * Table: ads. Create, edit (full modal), status, priority, schedule, delete,
 * and Telegram repush through the telegram-admin edge function.
 */
const STATUS = ['draft', 'active', 'paused', 'archived'];
const EMPTY = { title: '', message: '', image_url: '', link: '', priority: '1', starts_at: '', ends_at: '', status: 'active' };

export default function AdsScreen() {
  const [items, setItems] = useState(() => getCached(ADS_CACHE)?.data || []);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [draft, setDraft] = useState(EMPTY);
  const [editId, setEditId] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  async function load(force = false) {
    if (!getCached(ADS_CACHE)) setLoading(true);
    try {
      const data = await cachedFetch(ADS_CACHE, () => fetchRows('ads', { limit: 200 }), { ttl: 20000, force });
      setItems(data || []); setLoadError('');
    }
    catch (e) { setLoadError(String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => {
    hydrateCache(ADS_CACHE).then((c) => { if (c?.data?.length) setItems(c.data); load(false); });
  }, []);
  useLiveRefresh(() => load(false), ['ads']);

  function openEdit(row) {
    setEditId(row.id);
    setOpenId(row.id);
    setDraft({
      title: row.title || '', message: row.message || '', image_url: row.image_url || '', link: row.link || '',
      priority: String(row.priority ?? 1), starts_at: row.starts_at || '', ends_at: row.ends_at || '', status: row.status || 'active',
    });
  }

  function reset() { setEditId(null); setDraft(EMPTY); setOpenId(null); }

  async function save() {
    if (!draft.title.trim()) { Alert.alert('تنبيه', 'العنوان مطلوب'); return; }
    setBusy(true);
    try {
      const payload = {
        title: draft.title.trim(), message: draft.message.trim(), image_url: draft.image_url.trim() || null,
        link: draft.link.trim() || null, priority: Number(draft.priority) || 1,
        starts_at: draft.starts_at || null, ends_at: draft.ends_at || null, status: draft.status || 'active',
      };
      if (editId) await patchRow('ads', editId, payload);
      else await insertRow('ads', payload);
      reset();
      await load(true);
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function setStatus(row, status) {
    try { await patchRow('ads', row.id, { status }); await load(); }
    catch (e) { showError(e); }
  }

  async function repush(row) {
    try {
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('telegram-admin', { body: { action: 'channelPush.repush', text: `${row.title || ''}\n${row.message || ''}`.trim() || undefined } });
      if (error) throw new Error(error.message);
      if (data?.ok === false) throw new Error(String(data.error));
      Alert.alert('تم', 'أُضيف الإعلان لطابور النشر في تلغرام.');
    } catch (e) {
      Alert.alert('تلغرام غير مهيأ', `TELEGRAM: ${String(e?.message || e)}\nانشر الدالة: supabase functions deploy telegram-admin`);
    }
  }

  async function remove(row) {
    Alert.alert('حذف الإعلان', `حذف «${row.title}»؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('ads', row.id); await load(); } catch (e) { showError(e); } } },
    ]);
  }

  const term = q.trim();
  const filtered = items.filter((a) => {
    if (filter !== 'all' && a.status !== filter) return false;
    if (!term) return true;
    return [a.title, a.message, a.link].filter(Boolean).some((v) => String(v).includes(term));
  });

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>الإعلانات الترويجية</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>ads · {filtered.length}</Text>
        </View>
        <Pressable onPress={() => load(true)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
      </View>

      <ErrorState message={loadError} onRetry={load} />

      <View style={ui.card}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, backgroundColor: C.inputBg, paddingHorizontal: 12 }}>
          <Icon name="Search" size={16} color={C.textMuted} />
          <TextInput style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }} placeholder="بحث" placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 10 }}>
          {['all', ...STATUS].map((s) => (
            <Pressable key={s} onPress={() => setFilter(s)} style={[ui.chip, filter === s ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{s === 'all' ? 'الكل' : s}</Text></Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>{editId ? 'تعديل إعلان' : 'إعلان جديد'}</Text>
        <Text style={ui.label}>العنوان</Text>
        <TextInput style={ui.input} value={draft.title} onChangeText={(v) => setDraft((d) => ({ ...d, title: v }))} />
        <Text style={ui.label}>النص</Text>
        <TextInput style={[ui.input, ui.inputMultiline]} multiline value={draft.message} onChangeText={(v) => setDraft((d) => ({ ...d, message: v }))} />
        <Text style={ui.label}>رابط الصورة</Text>
        <TextInput style={ui.input} value={draft.image_url} onChangeText={(v) => setDraft((d) => ({ ...d, image_url: v }))} />
        <Text style={ui.label}>رابط عند الضغط</Text>
        <TextInput style={ui.input} value={draft.link} onChangeText={(v) => setDraft((d) => ({ ...d, link: v }))} />
        <Text style={ui.label}>الأولوية</Text>
        <TextInput style={ui.input} keyboardType="numeric" value={draft.priority} onChangeText={(v) => setDraft((d) => ({ ...d, priority: v }))} />
        <Text style={ui.label}>يبدأ (ISO اختياري)</Text>
        <TextInput style={ui.input} value={draft.starts_at} onChangeText={(v) => setDraft((d) => ({ ...d, starts_at: v }))} placeholder="2026-12-20T10:00:00Z" placeholderTextColor={C.textMuted} />
        <Text style={ui.label}>ينتهي (ISO اختياري)</Text>
        <TextInput style={ui.input} value={draft.ends_at} onChangeText={(v) => setDraft((d) => ({ ...d, ends_at: v }))} placeholder="2027-01-20T10:00:00Z" placeholderTextColor={C.textMuted} />
        <Text style={ui.label}>الحالة</Text>
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          {STATUS.map((s) => (
            <Pressable key={s} onPress={() => setDraft((d) => ({ ...d, status: s }))} style={[ui.chip, draft.status === s ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{s}</Text></Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          <Pressable onPress={save} disabled={busy} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>{editId ? 'حفظ' : 'نشر إعلان'}</Text></Pressable>
          {editId ? <Pressable onPress={reset} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>إلغاء</Text></Pressable> : null}
        </View>
      </View>

      {loading && items.length === 0 ? <ActivityIndicator color={C.gold400} /> : null}
      {filtered.map((row) => (
        <View key={row.id} style={ui.card}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1, color: C.textTitle, fontWeight: '800', textAlign: 'right' }}>{row.title}</Text>
            <View style={[ui.chip, { borderColor: statusColor(row.status) }]}><Text style={[ui.chipText, { color: statusColor(row.status) }]}>{row.status}</Text></View>
          </View>
          <Text style={[ui.muted, { marginTop: 4 }]}>أولوية {row.priority ?? 1} • {row.starts_at ? new Date(row.starts_at).toLocaleString() : 'بدون بداية'} → {row.ends_at ? new Date(row.ends_at).toLocaleString() : 'بدون نهاية'}</Text>
          {row.message ? <Text style={[ui.body, { marginTop: 6 }]} numberOfLines={openId === row.id ? undefined : 2}>{row.message}</Text> : null}
          {row.link ? <Text style={[ui.muted, { marginTop: 4 }]}>{row.link}</Text> : null}
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {row.status !== 'active' && <Pressable onPress={() => setStatus(row, 'active')} style={ui.successBtn}><Text style={ui.successBtnText}>تفعيل</Text></Pressable>}
            {row.status === 'active' && <Pressable onPress={() => setStatus(row, 'paused')} style={ui.warnBtn}><Text style={ui.warnBtnText}>إيقاف</Text></Pressable>}
            <Pressable onPress={() => setStatus(row, 'archived')} style={ui.smallBtn}><Text style={ui.smallBtnText}>أرشفة</Text></Pressable>
            <Pressable onPress={() => (openId === row.id ? reset() : openEdit(row))} style={ui.smallBtn}><Text style={ui.smallBtnText}>{openId === row.id ? 'إغلاق' : 'تعديل'}</Text></Pressable>
            <Pressable onPress={() => repush(row)} style={ui.smallBtn}><Text style={ui.smallBtnText}>نشر تلغرام</Text></Pressable>
            <Pressable onPress={() => remove(row)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      ))}
      {filtered.length === 0 && !loading ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد إعلانات.</Text></View> : null}
    </ScrollView>
  );
}
