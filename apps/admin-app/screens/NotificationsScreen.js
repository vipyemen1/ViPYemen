import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { fetchRows, insertRow, removeRow, showError } from '../lib/adminApi';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { getCached, hydrateCache, cachedFetch } from '../lib/cache';

const NOTIF_CACHE = 'notifications:list';

/**
 * الإشعارات — port of web AdminNotifications.
 * Table: notifications. Full form (title, message, category, target type),
 * search, expand details, delete.
 */
const CATEGORIES = ['general', 'system', 'jobs', 'real_estate', 'emarket', 'software'];
const TARGETS = ['all', 'users', 'admins', 'subscribed'];

export default function NotificationsScreen() {
  const [items, setItems] = useState(() => getCached(NOTIF_CACHE)?.data || []);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [draft, setDraft] = useState({ title: '', message: '', category: 'general', target_type: 'all' });
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  async function load(force = false) {
    if (!getCached(NOTIF_CACHE)) setLoading(true);
    try {
      const data = await cachedFetch(NOTIF_CACHE, () => fetchRows('notifications', { limit: 200 }), { ttl: 20000, force });
      setItems(data || []); setLoadError('');
    }
    catch (e) { setLoadError(String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => {
    hydrateCache(NOTIF_CACHE).then((c) => { if (c?.data?.length) setItems(c.data); load(false); });
  }, []);
  useLiveRefresh(() => load(false), ['notifications']);

  async function send() {
    if (!draft.title.trim()) { Alert.alert('تنبيه', 'العنوان مطلوب'); return; }
    if (!draft.message.trim()) { Alert.alert('تنبيه', 'النص مطلوب'); return; }
    setBusy(true);
    try {
      await insertRow('notifications', {
        title: draft.title.trim(), message: draft.message.trim(),
        category: draft.category || 'general', target_type: draft.target_type || 'all', status: 'sent',
      });
      setDraft({ title: '', message: '', category: 'general', target_type: 'all' });
      await load(true);
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function remove(row) {
    Alert.alert('حذف الإشعار', `حذف «${row.title}»؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('notifications', row.id); await load(); } catch (e) { showError(e); } } },
    ]);
  }

  const term = q.trim();
  const filtered = items.filter((n) => !term || [n.title, n.message, n.category].filter(Boolean).some((v) => String(v).includes(term)));

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>الإشعارات</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>notifications · {filtered.length}</Text>
        </View>
        <Pressable onPress={() => load(true)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
      </View>

      <ErrorState message={loadError} onRetry={load} />

      <View style={ui.card}>
        <Text style={ui.h2}>إرسال إشعار</Text>
        <Text style={ui.label}>العنوان *</Text>
        <TextInput style={ui.input} value={draft.title} onChangeText={(v) => setDraft((d) => ({ ...d, title: v }))} />
        <Text style={ui.label}>النص *</Text>
        <TextInput style={[ui.input, ui.inputMultiline]} multiline value={draft.message} onChangeText={(v) => setDraft((d) => ({ ...d, message: v }))} />
        <Text style={ui.label}>التصنيف</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 10 }}>
          {CATEGORIES.map((c) => (
            <Pressable key={c} onPress={() => setDraft((d) => ({ ...d, category: c }))} style={[ui.chip, draft.category === c ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{c}</Text></Pressable>
          ))}
        </ScrollView>
        <Text style={ui.label}>الجمهور</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 10 }}>
          {TARGETS.map((t) => (
            <Pressable key={t} onPress={() => setDraft((d) => ({ ...d, target_type: t }))} style={[ui.chip, draft.target_type === t ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{t}</Text></Pressable>
          ))}
        </ScrollView>
        <Pressable onPress={send} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>{busy ? '...' : 'إرسال الإشعار'}</Text></Pressable>
      </View>

      <View style={ui.card}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, backgroundColor: C.inputBg, paddingHorizontal: 12 }}>
          <Icon name="Search" size={16} color={C.textMuted} />
          <TextInput style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }} placeholder="بحث" placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
        </View>
      </View>

      {loading && items.length === 0 ? <ActivityIndicator color={C.gold400} /> : null}
      {filtered.map((n) => {
        const open = openId === n.id;
        return (
          <View key={n.id} style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ flex: 1, color: C.textTitle, fontWeight: '800', textAlign: 'right' }}>{n.title}</Text>
              <View style={ui.chip}><Text style={ui.chipText}>{n.category || 'general'}</Text></View>
            </View>
            <Text style={[ui.muted, { marginTop: 4 }]}>{n.target_type || 'all'} • {n.status || '-'} • {n.created_at ? new Date(n.created_at).toLocaleString() : ''}</Text>
            <Text style={[ui.body, { marginTop: 4 }]} numberOfLines={open ? undefined : 2}>{n.message}</Text>
            <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 8 }}>
              <Pressable onPress={() => setOpenId(open ? null : n.id)} style={ui.smallBtn}><Text style={ui.smallBtnText}>{open ? 'إغلاق' : 'التفاصيل'}</Text></Pressable>
              <Pressable onPress={() => remove(n)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
            </View>
          </View>
        );
      })}
      {filtered.length === 0 && !loading ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد إشعارات.</Text></View> : null}
    </ScrollView>
  );
}
