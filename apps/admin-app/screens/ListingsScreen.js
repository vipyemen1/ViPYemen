import { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert, ActivityIndicator } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { checkIsAdmin } from '../lib/adminGuard';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { listingQualityMissing, isQualityOverridden } from '../lib/listingQuality';

/**
 * Listings — port of web AdminSubmissions (src/components/admin/AdminSubmissions.tsx).
 * Tables: public.listings only. Columns used: id, origin, status, category, title,
 * description, price, currency, city, contact_name, contact_phone, contact_whatsapp,
 * phone_verified, admin_note, platform_visible_days, published_at, expires_at,
 * created_at, updated_at. There is no features table.
 */

const CATEGORY_LABELS = {
  jobs: 'توظيف',
  real_estate: 'عقارات',
  emarket: 'تسويق إلكتروني',
  e_marketing: 'تسويق إلكتروني',
  software: 'برمجيات',
};

const STATUS_LABELS = {
  pending_review: 'بانتظار المراجعة',
  active: 'منشور',
  archived: 'مؤرشف',
  blocked: 'محظور',
  sold: 'تم البيع',
  hired: 'تم التوظيف',
  expired: 'منتهي',
  vacant: 'شاغر',
};

const CATEGORY_VALUES = {
  jobs: ['jobs'],
  real_estate: ['real_estate', 'realestate'],
  emarket: ['e_marketing', 'emarket'],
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

function statusColor(status) {
  if (status === 'active') return C.success;
  if (status === 'pending_review') return C.warning;
  if (status === 'archived') return C.textMuted;
  if (status === 'blocked') return C.danger;
  return C.sky;
}

export default function ListingsScreen({ route }) {
  const params = route?.params || {};
  const category = params.category || 'all';
  const archived = !!params.archived;
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [edit, setEdit] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [limit, setLimit] = useState(100);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  async function guard() {
    const r = await checkIsAdmin();
    if (!r.ok) throw new Error(r.error || 'ليس لديك صلاحية أدمن');
    return r.user;
  }

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      let query = sb.from('listings').select('*', { count: 'exact' }).eq('origin', 'user').order('created_at', { ascending: false }).range(0, limit - 1);
      if (category !== 'all') {
        const values = CATEGORY_VALUES[category] || [category];
        query = values.length > 1 ? query.in('category', values) : query.eq('category', values[0]);
      }
      if (archived) query = query.eq('status', 'archived');
      const { data, error, count } = await query;
      if (error) throw error;
      setItems(data || []);
      setTotal(count ?? (data || []).length);
      setHasMore((data || []).length >= limit && (count ?? 0) > (data || []).length);
      setLoadError('');
    } catch (e) {
      setLoadError(String(e?.message || e));
    } finally { setLoading(false); }
  }

  useEffect(() => { load(); }, [category, archived, limit]);
  useLiveRefresh(load, ['listings', 'notifications'], { pollMs: 30000 });

  async function setStatus(item, status, opts = {}) {
    // بوابة الجودة: لا نشر لإعلان ناقص إلا باستثناء صريح من الأدمن.
    if (status === 'active' && !opts.override && !isQualityOverridden(item)) {
      const missing = listingQualityMissing(item);
      if (missing.length > 0) {
        Alert.alert(
          'لا يمكن نشر إعلان ناقص',
          `الحقول الناقصة:\n• ${missing.join('\n• ')}`,
          [
            { text: 'إلغاء', style: 'cancel' },
            { text: 'استثناء صريح ونشر', style: 'destructive', onPress: () => setStatus(item, status, { override: true }) },
          ]
        );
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
      const { error } = await sb.from('listings').update(patch).eq('id', item.id).eq('origin', 'user');
      if (error) throw error;
      if (status === 'active') {
        try {
          // The DB trigger writes this notification; insert only if it is absent.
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
      await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setBusyId(null); }
  }

  async function togglePhone(item) {
    setBusyId(item.id);
    try {
      await guard();
      const sb = getSupabase();
      const { error } = await sb.from('listings').update({ phone_verified: !item.phone_verified, updated_at: new Date().toISOString() }).eq('id', item.id).eq('origin', 'user');
      if (error) throw error;
      await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setBusyId(null); }
  }

  function openEdit(item) {
    setExpandedId(item.id);
    setEdit({
      id: item.id,
      adminNote: item.admin_note || '',
      title: item.title || '',
      city: item.city || '',
      price: item.price != null ? String(item.price) : '',
      contact_name: item.contact_name || '',
      contact_phone: item.contact_phone || '',
    });
  }

  async function saveEdit() {
    if (!edit) return;
    setBusyId(edit.id);
    try {
      await guard();
      const sb = getSupabase();
      const patch = {
        title: edit.title.trim() || null,
        city: edit.city.trim() || null,
        price: edit.price ? Number(edit.price) : null,
        contact_name: edit.contact_name.trim() || null,
        contact_phone: edit.contact_phone.trim() || null,
        admin_note: edit.adminNote.trim() || null,
        updated_at: new Date().toISOString(),
      };
      const { error } = await sb.from('listings').update(patch).eq('id', edit.id).eq('origin', 'user');
      if (error) throw error;
      setExpandedId(null);
      setEdit(null);
      await load();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setBusyId(null); }
  }

  async function remove(item) {
    Alert.alert('حذف الإعلان', `حذف «${item.title || item.id}» نهائياً؟`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          setBusyId(item.id);
          try {
            await guard();
            const sb = getSupabase();
            const { error } = await sb.from('listings').delete().eq('id', item.id).eq('origin', 'user');
            if (error) throw error;
            await load();
          } catch (e) { Alert.alert('خطأ', String(e?.message || e)); } finally { setBusyId(null); }
        },
      },
    ]);
  }

  const term = q.trim();
  const filtered = items.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (!term) return true;
    return [item.title, item.description, item.contact_name, item.contact_phone, item.city, String(item.id)]
      .filter(Boolean)
      .some((v) => String(v).includes(term));
  });

  const title = archived ? 'الأرشيف' : (category === 'all' ? 'كل الطلبات' : (CATEGORY_LABELS[category] || category));

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View>
          <Text style={ui.title}>{title}</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>الطلبات ({filtered.length}{total > items.length ? ` من ${total}` : ''}) — listings · origin=user</Text>
        </View>
        <Pressable onPress={load} style={ui.smallBtn} accessibilityRole="button">
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 6 }}>
            <Icon name="RefreshCw" size={14} color={C.goldText} />
            <Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text>
          </View>
        </Pressable>
      </View>

      <ErrorState message={loadError} onRetry={load} />

      <View style={ui.card}>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: C.inputBorder, borderRadius: 12, backgroundColor: C.inputBg, paddingHorizontal: 12, marginBottom: 10 }}>
          <Icon name="Search" size={16} color={C.textMuted} />
          <TextInput
            style={{ flex: 1, color: C.text, fontSize: 14, textAlign: 'right', paddingVertical: 10 }}
            placeholder="العنوان / الاسم / الهاتف / المدينة"
            placeholderTextColor={C.textMuted}
            value={q}
            onChangeText={setQ}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {STATUS_FILTERS.map((f) => (
            <Pressable
              key={f.key}
              onPress={() => setStatusFilter(f.key)}
              style={[ui.chip, statusFilter === f.key ? { backgroundColor: C.goldSoft, borderColor: C.gold500 } : null]}
            >
              <Text style={ui.chipText}>{f.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {loading && items.length === 0 ? <ActivityIndicator color={C.gold400} style={{ marginTop: 20 }} /> : null}
      {!loading && filtered.length === 0 ? (
        <View style={ui.card}><Text style={[ui.muted, { textAlign: 'center' }]}>لا توجد طلبات مطابقة.</Text></View>
      ) : null}

      {filtered.map((item) => {
        const open = expandedId === item.id;
        const busy = busyId === item.id;
        return (
          <View key={item.id} style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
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
            {(() => {
              if (isQualityOverridden(item)) {
                return <Text style={{ color: C.warning, fontSize: 11, fontWeight: '700', marginTop: 4 }}>استثناء جودة صريح: {item.quality_override_reason || 'بدون سبب'}</Text>;
              }
              const missing = listingQualityMissing(item);
              return missing.length > 0 ? (
                <Text style={{ color: C.danger, fontSize: 11, fontWeight: '800', marginTop: 4 }}>ناقص للنشر: {missing.join(' · ')}</Text>
              ) : null;
            })()}
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {item.status !== 'active' && (
                <Pressable onPress={() => setStatus(item, 'active')} disabled={busy} style={ui.successBtn} accessibilityRole="button">
                  <Text style={ui.successBtnText}>قبول ونشر</Text>
                </Pressable>
              )}
              {item.status !== 'blocked' && (
                <Pressable onPress={() => setStatus(item, 'blocked')} disabled={busy} style={ui.dangerBtn} accessibilityRole="button">
                  <Text style={ui.dangerBtnText}>رفض</Text>
                </Pressable>
              )}
              {item.status !== 'archived' && (
                <Pressable onPress={() => setStatus(item, 'archived')} disabled={busy} style={ui.warnBtn} accessibilityRole="button">
                  <Text style={ui.warnBtnText}>أرشفة</Text>
                </Pressable>
              )}
              <Pressable onPress={() => togglePhone(item)} disabled={busy} style={ui.smallBtn} accessibilityRole="button">
                <Text style={ui.smallBtnText}>{item.phone_verified ? 'رقم موثق ✓' : 'توثيق الرقم'}</Text>
              </Pressable>
              <Pressable onPress={() => (open ? (setExpandedId(null), setEdit(null)) : openEdit(item))} style={ui.smallBtn} accessibilityRole="button">
                <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 4 }}>
                  <Icon name={open ? 'ChevronDown' : 'Pencil'} size={13} color={C.goldText} />
                  <Text style={ui.smallBtnText}>{open ? 'إغلاق' : 'تعديل'}</Text>
                </View>
              </Pressable>
              <Pressable onPress={() => remove(item)} disabled={busy} style={ui.dangerBtn} accessibilityRole="button">
                <Text style={ui.dangerBtnText}>حذف</Text>
              </Pressable>
            </View>

            {open && edit && edit.id === item.id ? (
              <View style={{ marginTop: 12, borderTopWidth: 1, borderColor: C.divider, paddingTop: 12 }}>
                <Text style={ui.label}>العنوان</Text>
                <TextInput style={ui.input} value={edit.title} onChangeText={(v) => setEdit((e) => ({ ...e, title: v }))} />
                <Text style={ui.label}>المدينة</Text>
                <TextInput style={ui.input} value={edit.city} onChangeText={(v) => setEdit((e) => ({ ...e, city: v }))} />
                <Text style={ui.label}>السعر</Text>
                <TextInput style={ui.input} keyboardType="numeric" value={edit.price} onChangeText={(v) => setEdit((e) => ({ ...e, price: v }))} />
                <Text style={ui.label}>اسم صاحب الإعلان</Text>
                <TextInput style={ui.input} value={edit.contact_name} onChangeText={(v) => setEdit((e) => ({ ...e, contact_name: v }))} />
                <Text style={ui.label}>رقم الهاتف</Text>
                <TextInput style={ui.input} keyboardType="phone-pad" value={edit.contact_phone} onChangeText={(v) => setEdit((e) => ({ ...e, contact_phone: v }))} />
                <Text style={ui.label}>ملاحظة الإدارة</Text>
                <TextInput style={[ui.input, ui.inputMultiline]} multiline value={edit.adminNote} onChangeText={(v) => setEdit((e) => ({ ...e, adminNote: v }))} />
                <Pressable onPress={saveEdit} disabled={busy} style={ui.btnGold} accessibilityRole="button">
                  <Text style={ui.btnGoldText}>{busy ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        );
      })}

      {hasMore ? (
        <Pressable onPress={() => setLimit((v) => v + 100)} disabled={loading} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]} accessibilityRole="button">
          <Text style={ui.smallBtnText}>{loading ? '...' : `تحميل المزيد (${Math.max(0, total - items.length)} متبقي)`}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}
