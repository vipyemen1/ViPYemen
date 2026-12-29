import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, FlatList, Pressable, TextInput, Alert, ActivityIndicator } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { checkIsAdmin } from '../lib/adminGuard';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { useCachedQuery, usePagedList } from '../lib/useQuery';

/**
 * Clients — followups ledger with server-side pagination/search, cached counts
 * and FlatList virtualization.
 */
const STATUS_FILTERS = [
  { key: 'all', label: 'كل العملاء', icon: 'Users2', color: C.goldText },
  { key: 'pending', label: 'لم تتم بعد', icon: 'Clock', color: C.warning },
  { key: 'contacted', label: 'تم التواصل', icon: 'Phone', color: C.sky },
  { key: 'resolved', label: 'تم الإنجاز', icon: 'CheckCircle2', color: C.success },
  { key: 'unreachable', label: 'لم يُستجب', icon: 'XCircle', color: C.danger },
];
const CATEGORY_LABELS = { jobs: 'توظيف', real_estate: 'عقارات', emarket: 'تسويق إلكتروني', e_marketing: 'تسويق إلكتروني', software: 'برمجيات' };
const SOURCE_LABELS = { submission: 'طلب عبر المنصة', manual: 'إدخال يدوي', whatsapp: 'واتساب' };
const PAGE_SIZE = 25;

function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay]);
  return v;
}

async function fetchCounts() {
  const sb = getSupabase();
  const one = (apply) => {
    let q = sb.from('followups').select('id', { count: 'exact', head: true });
    q = apply(q);
    return q.then(({ count }) => count || 0).catch(() => 0);
  };
  const [all, pending, contacted, resolved, unreachable] = await Promise.all([
    one((q) => q), one((q) => q.eq('status', 'pending')), one((q) => q.eq('status', 'contacted')),
    one((q) => q.eq('status', 'resolved')), one((q) => q.eq('status', 'unreachable')),
  ]);
  return { all, pending, contacted, resolved, unreachable };
}

export default function ClientsScreen() {
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const term = useDebounced(search.trim());
  const [expandedId, setExpandedId] = useState(null);
  const [draft, setDraft] = useState({ reason: '', note: '' });
  const [busyId, setBusyId] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [manual, setManual] = useState({ full_name: '', phone: '', category: 'jobs', note: '' });

  const key = useMemo(() => `clients:${status}:${category}:${term}`, [status, category, term]);
  const fetchPage = useCallback(async ({ offset, limit }) => {
    const sb = getSupabase();
    let query = sb.from('followups').select('*', { count: 'exact' }).order('updated_at', { ascending: false }).order('id', { ascending: false });
    if (status !== 'all') query = query.eq('status', status);
    if (category !== 'all') {
      if (category === 'emarket') query = query.in('category', ['emarket', 'e_marketing']);
      else query = query.eq('category', category);
    }
    if (term) {
      const safe = term.replace(/[%,()]/g, ' ').trim();
      if (safe) query = query.or(`full_name.ilike.%${safe}%,phone.ilike.%${safe}%,last_submission_title.ilike.%${safe}%,address.ilike.%${safe}%,note.ilike.%${safe}%`);
    }
    const { data, error, count } = await query.range(offset, offset + limit - 1);
    if (error) throw error;
    return { items: data || [], total: count ?? (data || []).length };
  }, [status, category, term]);

  const list = usePagedList(key, fetchPage, { pageSize: PAGE_SIZE, screen: 'clients' });
  const { items: rows, total, loading, refreshing, loadingMore, error: loadError, reload, setItems, loadMore } = list;
  const countsQuery = useCachedQuery('clients:counts', fetchCounts, { ttl: 60000, screen: 'clients_counts' });

  useLiveRefresh(() => { reload(); countsQuery.reload(); }, ['followups'], { pollMs: 120000 });

  async function guard() {
    const r = await checkIsAdmin();
    if (!r.ok) throw new Error(r.error || 'ليس لديك صلاحية أدمن');
    return r.user;
  }

  function expand(row) {
    if (expandedId === row.id) { setExpandedId(null); return; }
    setExpandedId(row.id);
    setDraft({ reason: row.reason || '', note: row.note || '' });
  }

  async function saveStatus(row, nextStatus) {
    setBusyId(row.id);
    try {
      await guard();
      const patch = { status: nextStatus, reason: draft.reason.trim() || null, note: draft.note.trim() || null, updated_at: new Date().toISOString() };
      const { error } = await getSupabase().from('followups').update(patch).eq('id', row.id);
      if (error) throw error;
      setItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, ...patch } : x)));
      countsQuery.reload();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setBusyId(null); }
  }

  async function saveNote(row) {
    setBusyId(row.id);
    try {
      await guard();
      const patch = { note: draft.note.trim() || null, updated_at: new Date().toISOString() };
      const { error } = await getSupabase().from('followups').update(patch).eq('id', row.id);
      if (error) throw error;
      setItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, ...patch } : x)));
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setBusyId(null); }
  }

  async function remove(row) {
    Alert.alert('حذف العميل', `حذف «${row.full_name}» من دفتر العملاء؟`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف', style: 'destructive',
        onPress: async () => {
          setBusyId(row.id);
          try {
            await guard();
            const { error } = await getSupabase().from('followups').delete().eq('id', row.id);
            if (error) throw error;
            setItems((prev) => prev.filter((x) => x.id !== row.id));
            countsQuery.reload();
          } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setBusyId(null); }
        },
      },
    ]);
  }

  async function addManual() {
    if (!manual.full_name.trim() || !manual.phone.trim()) { Alert.alert('تنبيه', 'الاسم والهاتف مطلوبان'); return; }
    try {
      await guard();
      const { error } = await getSupabase().from('followups').insert({
        full_name: manual.full_name.trim(), phone: manual.phone.trim(),
        category: manual.category || null, source: 'manual', status: 'pending', note: manual.note.trim() || null,
      });
      if (error) throw error;
      setManual({ full_name: '', phone: '', category: 'jobs', note: '' });
      setShowAdd(false);
      reload();
      countsQuery.reload();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }

  const counts = countsQuery.data || { all: 0, pending: 0, contacted: 0, resolved: 0, unreachable: 0 };

  const renderItem = useCallback(({ item: row }) => {
    const open = expandedId === row.id;
    const busy = busyId === row.id;
    return (
      <View style={ui.card}>
        <Pressable onPress={() => expand(row)} accessibilityRole="button">
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <Text style={{ flex: 1, color: C.textTitle, fontSize: 14, fontWeight: '800', textAlign: 'right' }}>{row.full_name}</Text>
            <View style={ui.chip}><Text style={ui.chipText}>{(STATUS_FILTERS.find((s) => s.key === row.status) || {}).label || row.status}</Text></View>
          </View>
          <Text style={[ui.muted, { marginTop: 4 }]}>
            {row.phone} • {CATEGORY_LABELS[row.category] || row.category || 'بدون قسم'} • {SOURCE_LABELS[row.source] || row.source}
          </Text>
          <Text style={[ui.muted, { marginTop: 2 }]}>
            {row.last_submission_title || '-'} • عدد الطلبات: {row.submission_count ?? 0} • {row.updated_at ? new Date(row.updated_at).toLocaleString() : ''}
          </Text>
          {!!row.reason && <Text style={[ui.body, { marginTop: 4 }]}>السبب: {row.reason}</Text>}
          {!!row.note && !open && <Text style={[ui.body, { marginTop: 2 }]} numberOfLines={2}>ملاحظة: {row.note}</Text>}
        </Pressable>
        {open ? (
          <View style={{ marginTop: 10 }}>
            <Text style={ui.label}>السبب</Text>
            <TextInput style={ui.input} value={draft.reason} onChangeText={(v) => setDraft((d) => ({ ...d, reason: v }))} placeholder="سبب الحالة" placeholderTextColor={C.textMuted} />
            <Text style={ui.label}>ملاحظة</Text>
            <TextInput style={[ui.input, ui.inputMultiline]} multiline value={draft.note} onChangeText={(v) => setDraft((d) => ({ ...d, note: v }))} placeholder="ملاحظة المتابعة" placeholderTextColor={C.textMuted} />
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              <Pressable onPress={() => saveStatus(row, 'contacted')} disabled={busy} style={ui.smallBtn} accessibilityRole="button"><Text style={ui.smallBtnText}>تم التواصل</Text></Pressable>
              <Pressable onPress={() => saveStatus(row, 'resolved')} disabled={busy} style={ui.successBtn} accessibilityRole="button"><Text style={ui.successBtnText}>تم الإنجاز</Text></Pressable>
              <Pressable onPress={() => saveStatus(row, 'unreachable')} disabled={busy} style={ui.dangerBtn} accessibilityRole="button"><Text style={ui.dangerBtnText}>لم يُستجب</Text></Pressable>
              <Pressable onPress={() => saveStatus(row, 'pending')} disabled={busy} style={ui.warnBtn} accessibilityRole="button"><Text style={ui.warnBtnText}>إرجاع للمعلّق</Text></Pressable>
              <Pressable onPress={() => saveNote(row)} disabled={busy} style={ui.smallBtn} accessibilityRole="button"><Text style={ui.smallBtnText}>حفظ الملاحظة</Text></Pressable>
              <Pressable onPress={() => remove(row)} disabled={busy} style={ui.dangerBtn} accessibilityRole="button"><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
            </View>
          </View>
        ) : null}
      </View>
    );
  }, [expandedId, busyId, draft]);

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
              <Text style={ui.title}>بيانات العملاء</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>دفتر العملاء (followups) — {rows.length}{total > rows.length ? ` من ${total}` : ''}</Text>
            </View>
            <Pressable onPress={() => { reload(); countsQuery.reload(); }} style={ui.smallBtn} accessibilityRole="button">
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                <Icon name="RefreshCw" size={14} color={C.goldText} />
                <Text style={ui.smallBtnText}>{refreshing ? '...' : 'تحديث'}</Text>
              </View>
            </Pressable>
          </View>

          <ErrorState message={loadError} onRetry={() => reload()} />
          {loadError && rows.length > 0 ? <View style={ui.card}><Text style={{ color: C.warning, fontSize: 12, fontWeight: '700', textAlign: 'right' }}>لا يوجد اتصال — تُعرض بيانات محفوظة. سيُحدَّث تلقائياً عند عودة الشبكة.</Text></View> : null}

          <View style={ui.statGrid}>
            {STATUS_FILTERS.map((s) => (
              <Pressable
                key={s.key}
                onPress={() => setStatus(s.key)}
                style={[ui.statCard, { width: '31%', padding: 10, alignItems: 'center' }, status === s.key ? { borderColor: C.gold500, backgroundColor: C.goldSoft } : null]}
              >
                <Icon name={s.icon} size={16} color={s.color} />
                <Text style={{ color: s.color, fontSize: 18, fontWeight: '900', marginTop: 4 }}>{counts[s.key] ?? 0}</Text>
                <Text style={{ color: C.textBody, fontSize: 10, fontWeight: '600', textAlign: 'center' }}>{s.label}</Text>
              </Pressable>
            ))}
          </View>

          <View style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, backgroundColor: C.inputBg, paddingHorizontal: 12, marginBottom: 10 }}>
              <Icon name="Search" size={16} color={C.textMuted} />
              <TextInput
                style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }}
                placeholder="الاسم / الهاتف / الطلب..."
                placeholderTextColor={C.textMuted}
                value={search}
                onChangeText={setSearch}
              />
            </View>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              <Pressable onPress={() => setCategory('all')} style={[ui.chip, category === 'all' ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>كل الأقسام</Text></Pressable>
              {['jobs', 'real_estate', 'emarket', 'software'].map((k) => (
                <Pressable key={k} onPress={() => setCategory(k)} style={[ui.chip, category === k ? { borderColor: C.gold500 } : null]}>
                  <Text style={ui.chipText}>{CATEGORY_LABELS[k]}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => setShowAdd((v) => !v)} style={[ui.btnGhost, { marginTop: 12 }]} accessibilityRole="button">
              <Text style={ui.btnGhostText}>{showAdd ? 'إغلاق' : 'إضافة عميل يدوي'}</Text>
            </Pressable>
            {showAdd ? (
              <View style={{ marginTop: 10 }}>
                <Text style={ui.label}>الاسم *</Text>
                <TextInput style={ui.input} value={manual.full_name} onChangeText={(v) => setManual((m) => ({ ...m, full_name: v }))} />
                <Text style={ui.label}>الهاتف *</Text>
                <TextInput style={ui.input} keyboardType="phone-pad" value={manual.phone} onChangeText={(v) => setManual((m) => ({ ...m, phone: v }))} />
                <Text style={ui.label}>القسم</Text>
                <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  {['jobs', 'real_estate', 'emarket', 'software'].map((k) => (
                    <Pressable key={k} onPress={() => setManual((m) => ({ ...m, category: k }))} style={[ui.chip, manual.category === k ? { borderColor: C.gold500 } : null]}>
                      <Text style={ui.chipText}>{CATEGORY_LABELS[k]}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={ui.label}>ملاحظة</Text>
                <TextInput style={ui.input} value={manual.note} onChangeText={(v) => setManual((m) => ({ ...m, note: v }))} />
                <Pressable onPress={addManual} style={ui.btnGold} accessibilityRole="button"><Text style={ui.btnGoldText}>حفظ العميل</Text></Pressable>
              </View>
            ) : null}
          </View>

          {loading && rows.length === 0 ? <ActivityIndicator color={C.gold400} style={{ marginTop: 20 }} /> : null}
          {!loading && rows.length === 0 ? (
            <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا يوجد عملاء مطابقون.</Text></View>
          ) : null}
        </View>
      )}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={C.gold400} style={{ marginTop: 12 }} /> : (rows.length < total ? (
        <Pressable onPress={loadMore} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]} accessibilityRole="button">
          <Text style={ui.smallBtnText}>تحميل المزيد ({Math.max(0, total - rows.length)} متبقي)</Text>
        </Pressable>
      ) : null)}
    />
  );
}
