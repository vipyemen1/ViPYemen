import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { fetchRows, insertRow, patchRow, removeRow, showError, statusColor } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { getCached, hydrateCache, cachedFetch } from '../lib/cache';

const OFFERS_CACHE = 'offers:list';

/**
 * العروض — port of web AdminOffers.
 * Table: offers. Create, full edit, publish/archive, featured toggle, delete,
 * Telegram repush through the telegram-admin edge function.
 */
const STATUS = ['draft', 'published', 'archived'];
const EMPTY = { title: '', description: '', image_url: '', video_url: '', original_price: '', offer_price: '', discount_percent: '', is_featured: false, status: 'published' };

export default function OffersScreen() {
  const [items, setItems] = useState(() => getCached(OFFERS_CACHE)?.data || []);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [draft, setDraft] = useState(EMPTY);
  const [editId, setEditId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  async function load(force = false) {
    if (!getCached(OFFERS_CACHE)) setLoading(true);
    try {
      const data = await cachedFetch(OFFERS_CACHE, () => fetchRows('offers', { limit: 200 }), { ttl: 20000, force });
      setItems(data || []); setLoadError('');
    }
    catch (e) { setLoadError(String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => {
    hydrateCache(OFFERS_CACHE).then((c) => { if (c?.data?.length) setItems(c.data); load(false); });
  }, []);
  useLiveRefresh(() => load(false), ['offers']);

  function openEdit(row) {
    setEditId(row.id);
    setDraft({
      title: row.title || '', description: row.description || '', image_url: row.image_url || '', video_url: row.video_url || '',
      original_price: row.original_price != null ? String(row.original_price) : '',
      offer_price: row.offer_price != null ? String(row.offer_price) : '',
      discount_percent: row.discount_percent != null ? String(row.discount_percent) : '',
      is_featured: !!row.is_featured, status: row.status || 'published',
    });
  }
  function reset() { setEditId(null); setDraft(EMPTY); }

  async function save() {
    if (!draft.title.trim()) { Alert.alert('تنبيه', 'العنوان مطلوب'); return; }
    setBusy(true);
    try {
      const payload = {
        title: draft.title.trim(), description: draft.description.trim(),
        image_url: draft.image_url.trim() || null, video_url: draft.video_url.trim() || null,
        original_price: draft.original_price ? Number(draft.original_price) : null,
        offer_price: draft.offer_price ? Number(draft.offer_price) : null,
        discount_percent: draft.discount_percent ? Number(draft.discount_percent) : null,
        is_featured: !!draft.is_featured, status: draft.status || 'published',
      };
      if (editId) await patchRow('offers', editId, payload);
      else await insertRow('offers', payload);
      reset();
      await load(true);
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function setStatus(row, status) {
    try { await patchRow('offers', row.id, { status }); await load(); }
    catch (e) { showError(e); }
  }
  async function toggleFeatured(row) {
    try { await patchRow('offers', row.id, { is_featured: !row.is_featured }); await load(); }
    catch (e) { showError(e); }
  }

  async function repush(row) {
    try {
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('telegram-admin', { body: { action: 'channelPush.repush', text: `${row.title || ''}\n${row.description || ''}`.trim() || undefined } });
      if (error) throw new Error(error.message);
      if (data?.ok === false) throw new Error(String(data.error));
      Alert.alert('تم', 'أُضيف العرض لطابور النشر في تلغرام.');
    } catch (e) {
      Alert.alert('تلغرام غير مهيأ', `TELEGRAM: ${String(e?.message || e)}\nانشر الدالة: supabase functions deploy telegram-admin`);
    }
  }

  async function remove(row) {
    Alert.alert('حذف العرض', `حذف «${row.title}»؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('offers', row.id); await load(); } catch (e) { showError(e); } } },
    ]);
  }

  const term = q.trim();
  const filtered = items.filter((o) => {
    if (filter !== 'all' && o.status !== filter) return false;
    if (!term) return true;
    return [o.title, o.description].filter(Boolean).some((v) => String(v).includes(term));
  });

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>العروض</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>offers · {filtered.length}</Text>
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
        <Text style={ui.h2}>{editId ? 'تعديل عرض' : 'إنشاء عرض ترويجي'}</Text>
        <Text style={ui.label}>العنوان *</Text>
        <TextInput style={ui.input} value={draft.title} onChangeText={(v) => setDraft((d) => ({ ...d, title: v }))} />
        <Text style={ui.label}>الوصف</Text>
        <TextInput style={[ui.input, ui.inputMultiline]} multiline value={draft.description} onChangeText={(v) => setDraft((d) => ({ ...d, description: v }))} />
        <Text style={ui.label}>رابط الصورة</Text>
        <TextInput style={ui.input} value={draft.image_url} onChangeText={(v) => setDraft((d) => ({ ...d, image_url: v }))} />
        <Text style={ui.label}>رابط الفيديو</Text>
        <TextInput style={ui.input} value={draft.video_url} onChangeText={(v) => setDraft((d) => ({ ...d, video_url: v }))} />
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={ui.label}>السعر الأصلي</Text>
            <TextInput style={ui.input} keyboardType="numeric" value={draft.original_price} onChangeText={(v) => setDraft((d) => ({ ...d, original_price: v }))} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={ui.label}>سعر العرض</Text>
            <TextInput style={ui.input} keyboardType="numeric" value={draft.offer_price} onChangeText={(v) => setDraft((d) => ({ ...d, offer_price: v }))} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={ui.label}>نسبة الخصم</Text>
            <TextInput style={ui.input} keyboardType="numeric" value={draft.discount_percent} onChangeText={(v) => setDraft((d) => ({ ...d, discount_percent: v }))} />
          </View>
        </View>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', marginBottom: 10, gap: 8 }}>
          <Switch value={!!draft.is_featured} onValueChange={(v) => setDraft((d) => ({ ...d, is_featured: v }))} />
          <Text style={{ color: C.textLabel, fontSize: 12, fontWeight: '700' }}>عرض مميز</Text>
        </View>
        <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 10 }}>
          {STATUS.map((s) => (
            <Pressable key={s} onPress={() => setDraft((d) => ({ ...d, status: s }))} style={[ui.chip, draft.status === s ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{s}</Text></Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          <Pressable onPress={save} disabled={busy} style={[ui.btnGold, { flex: 1 }]}><Text style={ui.btnGoldText}>{editId ? 'حفظ' : 'نشر العرض'}</Text></Pressable>
          {editId ? <Pressable onPress={reset} style={[ui.btnGhost, { flex: 1 }]}><Text style={ui.btnGhostText}>إلغاء</Text></Pressable> : null}
        </View>
      </View>

      {loading && items.length === 0 ? <ActivityIndicator color={C.gold400} /> : null}
      {filtered.map((row) => (
        <View key={row.id} style={ui.card}>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
              <Text style={{ color: C.textTitle, fontWeight: '800', textAlign: 'right' }}>{row.title}</Text>
              {row.is_featured ? <Icon name="Crown" size={14} color={C.goldText} /> : null}
            </View>
            <View style={[ui.chip, { borderColor: statusColor(row.status) }]}><Text style={[ui.chipText, { color: statusColor(row.status) }]}>{row.status}</Text></View>
          </View>
          <Text style={[ui.muted, { marginTop: 4 }]}>{row.offer_price ?? '-'} / {row.original_price ?? '-'} {row.discount_percent != null ? `• خصم ${row.discount_percent}%` : ''}</Text>
          {row.description ? <Text style={[ui.body, { marginTop: 6 }]} numberOfLines={3}>{row.description}</Text> : null}
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {row.status !== 'published' && <Pressable onPress={() => setStatus(row, 'published')} style={ui.successBtn}><Text style={ui.successBtnText}>نشر</Text></Pressable>}
            {row.status === 'published' && <Pressable onPress={() => setStatus(row, 'archived')} style={ui.warnBtn}><Text style={ui.warnBtnText}>أرشفة</Text></Pressable>}
            <Pressable onPress={() => toggleFeatured(row)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{row.is_featured ? 'إزالة التمييز' : 'تمييز'}</Text></Pressable>
            <Pressable onPress={() => openEdit(row)} style={ui.smallBtn}><Text style={ui.smallBtnText}>تعديل</Text></Pressable>
            <Pressable onPress={() => repush(row)} style={ui.smallBtn}><Text style={ui.smallBtnText}>نشر تلغرام</Text></Pressable>
            <Pressable onPress={() => remove(row)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      ))}
      {filtered.length === 0 && !loading ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد عروض.</Text></View> : null}
    </ScrollView>
  );
}
