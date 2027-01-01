import { useEffect, useMemo, useState, memo, useCallback } from 'react';
import { View, Text, FlatList, Pressable, TextInput, Alert, ActivityIndicator } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { checkIsAdmin } from '../lib/adminGuard';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { usePagedList } from '../lib/useQuery';
import { LazyThumb } from '../lib/thumbs';
import { listingQualityMissing, isQualityOverridden } from '../lib/listingQuality';
import { CATEGORY_LABELS as CATEGORY_CODE_LABELS, STATUS_LABELS as STATUS_CODE_LABELS, normalizeStatus, listingErrorMessage } from '../lib/listingConstraints';

/**
 * Listings — port of web AdminSubmissions.
 * Server-side pagination + server-side search/status filter, virtualized
 * FlatList, cached first page and lazy thumbnails.
 */
const CATEGORY_LABELS = { ...CATEGORY_CODE_LABELS, emarket: 'السوق والتسويق الإلكتروني', software: 'برمجيات' };
const STATUS_LABELS = {
  ...STATUS_CODE_LABELS,
  pending_review: 'بانتظار المراجعة', archived: 'مؤرشف', sold: 'تم البيع', hired: 'تم التوظيف', vacant: 'شاغر',
};
const CATEGORY_VALUES = {
  jobs: ['jobs'],
  real_estate: ['real_estate'],
  e_marketing: ['e_marketing'],
  emarket: ['e_marketing'],
  software: ['software'],
};
const STATUS_FILTERS = [
  { key: 'all', label: 'الكل' },
  { key: 'pending_review', label: 'بانتظار المراجعة' },
  { key: 'active', label: 'منشور' },
  { key: 'blocked', label: 'محظور' },
  { key: 'rejected', label: 'مرفوض' },
  { key: 'archived', label: 'مؤرشف' },
];
const PAGE_SIZE = 25;

function statusColor(status) {
  if (status === 'active') return C.success;
  if (status === 'pending_review') return C.warning;
  if (status === 'archived') return C.textMuted;
  if (status === 'blocked') return C.danger;
  return C.sky;
}

function useDebounced(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), delay); return () => clearTimeout(t); }, [value, delay]);
  return v;
}

const ListingCard = memo(function ListingCard({ item, open, edit, busy, onToggle, onStatus, onPhone, onRemove, onEditChange, onSave }) {
  const missing = useMemo(() => listingQualityMissing(item), [item]);
  const image = item.image_url || item.fields?.imageUrl || (Array.isArray(item.fields?.images) ? item.fields.images[0] : null);
  return (
    <View style={ui.card}>
      <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        {image ? <LazyThumb uri={image} width={160} style={{ width: 64, height: 48 }} /> : null}
        <Text style={{ flex: 1, color: C.textTitle, fontSize: 14, fontWeight: '800', textAlign: 'right' }}>{item.title || 'إعلان'}</Text>
        <View style={ui.chip}><Text style={ui.chipText}>{STATUS_LABELS[item.status] || item.status}</Text></View>
      </View>
      <Text style={[ui.muted, { marginTop: 4 }]}>
        {CATEGORY_LABELS[item.category] || item.category || '-'} • {item.city || '-'} • {item.price != null ? `${item.price} ${item.currency || 'YER'}` : '-'}
      </Text>
      <Text style={[ui.muted, { marginTop: 2 }]}>
        {item.contact_name || '-'} • {item.contact_phone || '-'} • {item.created_at ? new Date(item.created_at).toLocaleString() : ''}
      </Text>
      {!!item.description && <Text style={[ui.body, { marginTop: 6 }]} numberOfLines={open ? undefined : 2}>{item.description}</Text>}
      {isQualityOverridden(item) ? (
        <Text style={{ color: C.warning, fontSize: 11, fontWeight: '700', marginTop: 4 }}>استثناء جودة صريح: {item.quality_override_reason || 'بدون سبب'}</Text>
      ) : missing.length > 0 ? (
        <Text style={{ color: C.danger, fontSize: 11, fontWeight: '800', marginTop: 4 }}>ناقص للنشر: {missing.join(' · ')}</Text>
      ) : null}
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        {item.status !== 'active' && (
          <Pressable onPress={() => onStatus(item, 'active')} disabled={busy} style={ui.successBtn} accessibilityRole="button">
            <Text style={ui.successBtnText}>قبول ونشر</Text>
          </Pressable>
        )}
        {item.status !== 'blocked' && (
          <Pressable onPress={() => onStatus(item, 'blocked')} disabled={busy} style={ui.dangerBtn} accessibilityRole="button">
            <Text style={ui.dangerBtnText}>رفض</Text>
          </Pressable>
        )}
        {item.status !== 'archived' && (
          <Pressable onPress={() => onStatus(item, 'archived')} disabled={busy} style={ui.warnBtn} accessibilityRole="button">
            <Text style={ui.warnBtnText}>أرشفة</Text>
          </Pressable>
        )}
        <Pressable onPress={() => onPhone(item)} disabled={busy} style={ui.smallBtn} accessibilityRole="button">
          <Text style={ui.smallBtnText}>{item.phone_verified ? 'رقم موثق ✓' : 'توثيق الرقم'}</Text>
        </Pressable>
        <Pressable onPress={() => onToggle(item)} style={ui.smallBtn} accessibilityRole="button">
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4 }}>
            <Icon name={open ? 'ChevronDown' : 'Pencil'} size={13} color={C.goldText} />
            <Text style={ui.smallBtnText}>{open ? 'إغلاق' : 'تعديل'}</Text>
          </View>
        </Pressable>
        <Pressable onPress={() => onRemove(item)} disabled={busy} style={ui.dangerBtn} accessibilityRole="button">
          <Text style={ui.dangerBtnText}>حذف</Text>
        </Pressable>
      </View>
      {open && edit ? (
        <View style={{ marginTop: 12, borderTopWidth: 1, borderColor: C.divider, paddingTop: 12 }}>
          <Text style={ui.label}>العنوان</Text>
          <TextInput style={ui.input} value={edit.title} onChangeText={(v) => onEditChange({ ...edit, title: v })} />
          <Text style={ui.label}>المدينة</Text>
          <TextInput style={ui.input} value={edit.city} onChangeText={(v) => onEditChange({ ...edit, city: v })} />
          <Text style={ui.label}>السعر</Text>
          <TextInput style={ui.input} keyboardType="numeric" value={edit.price} onChangeText={(v) => onEditChange({ ...edit, price: v })} />
          <Text style={ui.label}>اسم صاحب الإعلان</Text>
          <TextInput style={ui.input} value={edit.contact_name} onChangeText={(v) => onEditChange({ ...edit, contact_name: v })} />
          <Text style={ui.label}>رقم الهاتف</Text>
          <TextInput style={ui.input} keyboardType="phone-pad" value={edit.contact_phone} onChangeText={(v) => onEditChange({ ...edit, contact_phone: v })} />
          <Text style={ui.label}>ملاحظة الإدارة</Text>
          <TextInput style={[ui.input, ui.inputMultiline]} multiline value={edit.adminNote} onChangeText={(v) => onEditChange({ ...edit, adminNote: v })} />
          <Pressable onPress={onSave} disabled={busy} style={ui.btnGold} accessibilityRole="button">
            <Text style={ui.btnGoldText}>{busy ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

export default function ListingsScreen({ route }) {
  const params = route?.params || {};
  const category = params.category || 'all';
  const archived = !!params.archived;
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const key = useMemo(() => `listings:${archived ? 'archived' : 'active'}:${category}:${statusFilter}:${term}`, [archived, category, statusFilter, term]);
  const fetchPage = useCallback(async ({ offset, limit }) => {
    const sb = getSupabase();
    // Deterministic order (created_at, id) so pages never duplicate or skip rows.
    let query = sb.from('listings').select('*', { count: 'exact' }).eq('origin', 'user').order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + limit - 1);
    if (category !== 'all') {
      const values = CATEGORY_VALUES[category] || [category];
      query = values.length > 1 ? query.in('category', values) : query.eq('category', values[0]);
    }
    if (archived) query = query.eq('status', 'archived');
    if (statusFilter !== 'all') query = query.eq('status', statusFilter);
    if (term) {
      const safe = term.replace(/[%,()]/g, ' ').trim();
      if (safe) query = query.or(`title.ilike.%${safe}%,description.ilike.%${safe}%,contact_name.ilike.%${safe}%,contact_phone.ilike.%${safe}%,contact_whatsapp.ilike.%${safe}%,city.ilike.%${safe}%`);
    }
    const { data, error, count } = await query;
    if (error) throw error;
    return { items: data || [], total: count ?? (data || []).length };
  }, [category, archived, statusFilter, term]);

  const list = usePagedList(key, fetchPage, { pageSize: PAGE_SIZE, screen: 'listings' });
  const { items, reload, setItems, loadMore, loading, refreshing, loadingMore, total, error: loadError } = list;

  useLiveRefresh(() => reload(), ['listings'], { pollMs: 90000 });

  async function guard() {
    const r = await checkIsAdmin();
    if (!r.ok) throw new Error(r.error || 'ليس لديك صلاحية أدمن');
    return r.user;
  }

  const setStatus = useCallback(async (item, status, opts = {}) => {
    if (status === 'active' && !opts.override && !isQualityOverridden(item)) {
      const missing = listingQualityMissing(item);
      if (missing.length > 0) {
        Alert.alert('لا يمكن نشر إعلان ناقص', `الحقول الناقصة:\n• ${missing.join('\n• ')}`, [
          { text: 'إلغاء', style: 'cancel' },
          { text: 'استثناء صريح ونشر', style: 'destructive', onPress: () => setStatus(item, status, { override: true }) },
        ]);
        return;
      }
    }
    setBusyId(item.id);
    try {
      await guard();
      const sb = getSupabase();
      const patch = { status, updated_at: new Date().toISOString() };
      if (status === 'active' && opts.override) {
        patch.quality_override = true;
        patch.quality_override_reason = 'استثناء صريح من الأدمن عبر تطبيق الإدارة';
      }
      if (edit && edit.id === item.id && edit.adminNote !== undefined) patch.admin_note = edit.adminNote.trim() || null;
      if (status === 'active') {
        const days = item.category === 'jobs' ? 30 : item.category === 'real_estate' ? 45 : 21;
        patch.published_at = new Date().toISOString();
        patch.expires_at = new Date(Date.now() + days * 86400000).toISOString();
        patch.platform_visible_days = days;
      }
      if (status === 'archived' || status === 'rejected') patch.archived_at = new Date().toISOString();
      patch.status = normalizeStatus(status);
      const { error } = await sb.from('listings').update(patch).eq('id', item.id).eq('origin', 'user');
      if (error) throw new Error(listingErrorMessage(error, patch));
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, ...patch } : x)));
      if (status === 'active') {
        try {
          const { data: existing } = await sb.from('notifications').select('id')
            .contains('payload', { listing_id: item.id, kind: 'listing_published' }).limit(1);
          if (!Array.isArray(existing) || existing.length === 0) {
            await sb.from('notifications').insert({
              title: 'تم نشر إعلانك',
              message: `تم قبول ونشر «${item.title || 'إعلانك'}» على منصة ViP Yemen.`,
              category: item.category || 'general', target_type: 'all', status: 'sent',
              payload: { listing_id: item.id, kind: 'listing_published' },
            });
          }
        } catch { /* notification must not break publishing */ }
        try {
          const { data: tg, error: tgErr } = await sb.functions.invoke('telegram-admin', { body: { action: 'publishListing', listingId: item.id } });
          if (tg?.ok === false || tgErr) {
            Alert.alert('نُشر الإعلان', `نُشر في المنصة وظهر للمستخدمين. تعذّر إرسال تيليجرام: ${tg?.error || tgErr?.message || 'خطأ غير معروف'}`);
          } else {
            Alert.alert('نُشر الإعلان', `نُشر وظهر للمستخدمين وأُرسل إلى تيليجرام (رسالة ${tg?.message_id ?? '—'}).`);
          }
        } catch (tgErr) {
          Alert.alert('نُشر الإعلان', `نُشر في المنصة. تعذّر إرسال تيليجرام: ${String(tgErr?.message || tgErr)}`);
        }
      }
      reload();
    } catch (e) { Alert.alert('خطأ', listingErrorMessage(e, { status: normalizeStatus(status), category: item?.category })); } finally { setBusyId(null); }
  }, [edit, reload, setItems]);

  const togglePhone = useCallback(async (item) => {
    setBusyId(item.id);
    try {
      await guard();
      const sb = getSupabase();
      const next = !item.phone_verified;
      const { error } = await sb.from('listings').update({ phone_verified: next, updated_at: new Date().toISOString() }).eq('id', item.id).eq('origin', 'user');
      if (error) throw new Error(listingErrorMessage(error, { category: item?.category }));
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, phone_verified: next } : x)));
    } catch (e) { Alert.alert('خطأ', listingErrorMessage(e, { category: item?.category })); } finally { setBusyId(null); }
  }, [setItems]);

  const toggleEdit = useCallback((item) => {
    if (expandedId === item.id) { setExpandedId(null); setEdit(null); return; }
    setExpandedId(item.id);
    setEdit({
      id: item.id, adminNote: item.admin_note || '', title: item.title || '', city: item.city || '',
      price: item.price != null ? String(item.price) : '', contact_name: item.contact_name || '', contact_phone: item.contact_phone || '',
    });
  }, [expandedId]);

  async function saveEdit() {
    if (!edit) return;
    setBusyId(edit.id);
    try {
      await guard();
      const sb = getSupabase();
      const patch = {
        title: edit.title.trim() || null, city: edit.city.trim() || null,
        price: edit.price ? Number(edit.price) : null,
        contact_name: edit.contact_name.trim() || null, contact_phone: edit.contact_phone.trim() || null,
        admin_note: edit.adminNote.trim() || null, updated_at: new Date().toISOString(),
      };
      const { error } = await sb.from('listings').update(patch).eq('id', edit.id).eq('origin', 'user');
      if (error) throw new Error(listingErrorMessage(error, patch));
      setItems((prev) => prev.map((x) => (x.id === edit.id ? { ...x, ...patch } : x)));
      setExpandedId(null);
      setEdit(null);
    } catch (e) { Alert.alert('خطأ', listingErrorMessage(e)); } finally { setBusyId(null); }
  }

  const remove = useCallback((item) => {
    Alert.alert('حذف الإعلان', `حذف «${item.title || item.id}» نهائياً؟`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف', style: 'destructive',
        onPress: async () => {
          setBusyId(item.id);
          try {
            await guard();
            const { error } = await getSupabase().from('listings').delete().eq('id', item.id).eq('origin', 'user');
            if (error) throw error;
            setItems((prev) => prev.filter((x) => x.id !== item.id));
          } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setBusyId(null); }
        },
      },
    ]);
  }, [setItems]);

  const title = archived ? 'الأرشيف' : (category === 'all' ? 'كل الطلبات' : (CATEGORY_LABELS[category] || category));
  const renderItem = useCallback(({ item }) => (
    <ListingCard
      item={item}
      open={expandedId === item.id}
      edit={edit && edit.id === item.id ? edit : null}
      busy={busyId === item.id}
      onToggle={toggleEdit}
      onStatus={setStatus}
      onPhone={togglePhone}
      onRemove={remove}
      onEditChange={setEdit}
      onSave={saveEdit}
    />
  ), [expandedId, edit, busyId, toggleEdit, setStatus, togglePhone, remove]);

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
        <View>
          <View style={ui.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={ui.title}>{title}</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>الطلبات ({items.length}{total > items.length ? ` من ${total}` : ''}) — listings · origin=user</Text>
            </View>
            <Pressable onPress={() => reload()} style={ui.smallBtn} accessibilityRole="button">
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
                <Icon name="RefreshCw" size={14} color={C.goldText} />
                <Text style={ui.smallBtnText}>{refreshing ? '...' : 'تحديث'}</Text>
              </View>
            </Pressable>
          </View>
          <ErrorState message={loadError} onRetry={() => reload()} />
          {loadError && items.length > 0 ? <View style={ui.card}><Text style={{ color: C.warning, fontSize: 12, fontWeight: '700', textAlign: 'right' }}>لا يوجد اتصال — تُعرض بيانات محفوظة. سيُحدَّث تلقائياً عند عودة الشبكة.</Text></View> : null}
          <View style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, backgroundColor: C.inputBg, paddingHorizontal: 12, marginBottom: 10 }}>
              <Icon name="Search" size={16} color={C.textMuted} />
              <TextInput
                style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }}
                placeholder="العنوان / الاسم / الهاتف / المدينة (بحث في الخادم)"
                placeholderTextColor={C.textMuted}
                value={q}
                onChangeText={setQ}
              />
            </View>
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={STATUS_FILTERS}
              keyExtractor={(f) => f.key}
              contentContainerStyle={{ gap: 8 }}
              renderItem={({ item: f }) => (
                <Pressable onPress={() => setStatusFilter(f.key)} style={[ui.chip, statusFilter === f.key ? { backgroundColor: C.goldSoft, borderColor: C.gold500 } : null]}>
                  <Text style={ui.chipText}>{f.label}</Text>
                </Pressable>
              )}
            />
          </View>
          {loading && items.length === 0 ? <ActivityIndicator color={C.gold400} style={{ marginTop: 20 }} /> : null}
          {!loading && items.length === 0 ? (
            <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد طلبات مطابقة.</Text></View>
          ) : null}
        </View>
      )}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={C.gold400} style={{ marginTop: 12 }} /> : (items.length < total ? (
        <Pressable onPress={loadMore} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]} accessibilityRole="button">
          <Text style={ui.smallBtnText}>تحميل المزيد ({Math.max(0, total - items.length)} متبقي)</Text>
        </Pressable>
      ) : null)}
    />
  );
}
