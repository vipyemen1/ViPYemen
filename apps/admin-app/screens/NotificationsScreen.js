import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { insertRow, removeRow, showError } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { usePagedList } from '../lib/useQuery';

/**
 * الإشعارات — server-side pagination + search.
 */
const CATEGORIES = ['general', 'system', 'jobs', 'real_estate', 'emarket', 'software'];
const TARGETS = ['all', 'users', 'admins', 'subscribed'];

export default function NotificationsScreen() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const [openId, setOpenId] = useState(null);
  const [draft, setDraft] = useState({ title: '', message: '', category: 'general', target_type: 'all' });
  const [busy, setBusy] = useState(false);

  const fetchPage = useCallback(async ({ offset, limit }) => {
    const sb = getSupabase();
    const safe = term.replace(/[%,()]/g, ' ').trim();
    let query = sb.from('notifications').select('*', { count: 'exact' })
      .order('created_at', { ascending: false }).order('id', { ascending: false });
    if (safe) query = query.or(`title.ilike.%${safe}%,message.ilike.%${safe}%,category.ilike.%${safe}%`);
    const { data, error, count } = await query.range(offset, offset + limit - 1);
    if (error) throw error;
    return { items: data || [], total: count ?? (data || []).length };
  }, [term]);
  const listKey = useMemo(() => `notifications:list:${term}`, [term]);
  const { items, total, loading, refreshing, loadingMore, error, reload, loadMore } = usePagedList(listKey, fetchPage, { pageSize: 25, screen: 'notifications' });
  useLiveRefresh(() => reload(), ['notifications']);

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
      await reload();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function remove(row) {
    Alert.alert('حذف الإشعار', `حذف «${row.title}»؟`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: async () => { try { await removeRow('notifications', row.id); await reload(); } catch (e) { showError(e); } } },
    ]);
  }

  const renderItem = useCallback(({ item: n }) => {
    const open = openId === n.id;
    return (
      <View style={ui.card}>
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
  }, [openId]);

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={ui.content}
      data={items}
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
              <Text style={ui.title}>الإشعارات</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>notifications · {items.length}{total > items.length ? ` من ${total}` : ''}</Text>
            </View>
            <Pressable onPress={reload} style={ui.smallBtn}><Text style={ui.smallBtnText}>{refreshing ? '...' : 'تحديث'}</Text></Pressable>
          </View>
          <ErrorState message={error} onRetry={reload} />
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
              <TextInput style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }} placeholder="بحث على الخادم" placeholderTextColor={C.textMuted} value={q} onChangeText={setQ} />
            </View>
          </View>
          {loading ? <ActivityIndicator color={C.gold400} /> : null}
        </>
      )}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={C.gold400} /> : (items.length < total ? (
        <Pressable onPress={loadMore} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]}><Text style={ui.smallBtnText}>تحميل المزيد ({Math.max(0, total - items.length)} متبقي)</Text></Pressable>
      ) : (!loading && items.length === 0 ? <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد إشعارات.</Text></View> : null))}
    />
  );
}
