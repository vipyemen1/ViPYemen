import { useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { ActivityIndicator, View, Text, Pressable, ScrollView, TextInput, Alert, Switch } from 'react-native';
import { getSupabase } from '../lib/supabaseClient';
import { checkIsAdmin } from '../lib/adminGuard';
import TelegramCard from '../lib/TelegramCard';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';

const nowIso = () => new Date().toISOString();
const plusDaysIso = (d) => new Date(Date.now() + d * 24 * 60 * 60 * 1000).toISOString();

export default function PublishingScreen() {
  const navigation = useNavigation();
  const [tab, setTab] = useState('ads');
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState([]);
  const [ads, setAds] = useState([]);
  const [offers, setOffers] = useState([]);
  const [form, setForm] = useState({ title: '', message: '', image_url: '', link: '', is_featured: false, original_price: '', offer_price: '', advertiser_name: '', advertiser_phone: '', advertiser_whatsapp: '', advertiser_email: '', advertiser_address: '', advertiser_url: '' });
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => { loadAll(); }, []);
  useLiveRefresh(loadAll, ['listings', 'offers', 'app_config', 'system_jobs'], { pollMs: 45000 });

  async function loadAll() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const [a, o, l] = await Promise.all([
        sb.from('ads').select('*').order('created_at', { ascending: false }).limit(30),
        sb.from('offers').select('*').order('created_at', { ascending: false }).limit(30),
        sb.from('publishing_logs').select('*').order('created_at', { ascending: false }).limit(30),
      ]);
      setAds(a.data || []); setOffers(o.data || []); setLogs(l.data || []);
      setLoadError('');
    } catch (e) { setLoadError(String(e?.message || e)); }
    finally { setLoading(false); }
  }

  async function guard() {
    const r = await checkIsAdmin();
    if (!r.ok) throw new Error(r.error || 'ليس لديك صلاحية أدمن');
    return r.user;
  }

  async function log(actor, entity_type, entity_id, action, status, details = {}) {
    try {
      const sb = getSupabase();
      await sb.from('publishing_logs').insert({ actor_id: actor?.id || null, entity_type, entity_id, action, channel: 'app', status, details });
    } catch {}
  }

  async function createAndPublish() {
    if (busy) return;
    if (!form.title.trim()) { Alert.alert('تنبيه', 'العنوان مطلوب'); return; }
    setBusy(true);
    try {
      const actor = await guard();
      const sb = getSupabase();
      if (tab === 'ads') {
        const payload = {
          title: form.title.trim(),
          message: form.message.trim(),
          image_url: form.image_url.trim() || null,
          link: form.link.trim() || null,
          advertiser_name: form.advertiser_name.trim() || null,
          advertiser_phone: form.advertiser_phone.trim() || null,
          advertiser_whatsapp: form.advertiser_whatsapp.trim() || null,
          advertiser_email: form.advertiser_email.trim() || null,
          advertiser_address: form.advertiser_address.trim() || null,
          advertiser_url: form.advertiser_url.trim() || null,
          status: 'active',
          starts_at: nowIso(),
          ends_at: plusDaysIso(7),
          created_by: actor.id,
        };
        const { data, error } = await sb.from('ads').insert(payload).select().single();
        if (error) throw error;
        await log(actor, 'ad', data.id, 'publish_now', 'success', { title: data.title });
        Alert.alert('تم', 'تم نشر الإعلان وسيظهر فوراً في تطبيق المستخدمين (Realtime).');
      } else {
        const payload = {
          title: form.title.trim(),
          description: form.message.trim(),
          image_url: form.image_url.trim() || null,
          original_price: form.original_price ? Number(form.original_price) : null,
          offer_price: form.offer_price ? Number(form.offer_price) : null,
          is_featured: !!form.is_featured,
          advertiser_name: form.advertiser_name.trim() || null,
          advertiser_phone: form.advertiser_phone.trim() || null,
          advertiser_whatsapp: form.advertiser_whatsapp.trim() || null,
          advertiser_email: form.advertiser_email.trim() || null,
          advertiser_address: form.advertiser_address.trim() || null,
          advertiser_url: form.advertiser_url.trim() || null,
          status: 'published',
          starts_at: nowIso(),
          ends_at: plusDaysIso(7),
          created_by: actor.id,
        };
        const { data, error } = await sb.from('offers').insert(payload).select().single();
        if (error) throw error;
        await log(actor, 'offer', data.id, 'publish_now', 'success', { title: data.title });
        Alert.alert('تم', 'تم نشر العرض وسيظهر فوراً في تطبيق المستخدمين (Realtime).');
      }
      setForm({ title: '', message: '', image_url: '', link: '', is_featured: false, original_price: '', offer_price: '', advertiser_name: '', advertiser_phone: '', advertiser_whatsapp: '', advertiser_email: '', advertiser_address: '', advertiser_url: '' });
      await loadAll();
    } catch (e) {
      Alert.alert('فشل النشر', String(e?.message || e));
    } finally { setBusy(false); }
  }

  async function toggleStatus(kind, item) {
    try {
      const actor = await guard();
      const sb = getSupabase();
      if (kind === 'ad') {
        const next = item.status === 'active' ? 'paused' : 'active';
        const { error } = await sb.from('ads').update({ status: next }).eq('id', item.id);
        if (error) throw error;
        await log(actor, 'ad', item.id, next === 'active' ? 'activate' : 'pause', 'success', {});
      } else {
        const next = item.status === 'published' ? 'archived' : 'published';
        const { error } = await sb.from('offers').update({ status: next, starts_at: item.starts_at || nowIso(), ends_at: item.ends_at || plusDaysIso(7) }).eq('id', item.id);
        if (error) throw error;
        await log(actor, 'offer', item.id, next === 'published' ? 'publish' : 'archive', 'success', {});
      }
      await loadAll();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }

  async function markSold(kind, item) {
    try {
      const actor = await guard();
      const sb = getSupabase();
      const table = kind === 'ad' ? 'ads' : 'offers';
      const payload = { status: 'archived', sold_at: nowIso(), archived_at: nowIso(), updated_at: nowIso() };
      const { error } = await sb.from(table).update(payload).eq('id', item.id);
      if (error) throw error;
      await log(actor, kind === 'ad' ? 'ad' : 'offer', item.id, 'sold_archived', 'success', { title: item.title });
      await loadAll();
      Alert.alert('تم', 'تم وضع علامة تم البيع/انتهى. سيختفي من الواجهات وسيُحذف تلقائياً بعد فترة الأرشفة.');
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }

  async function remove(kind, id) {
    try {
      const actor = await guard();
      const sb = getSupabase();
      const table = kind === 'ad' ? 'ads' : 'offers';
      const { error } = await sb.from(table).delete().eq('id', id);
      if (error) throw error;
      await log(actor, kind === 'ad' ? 'ad' : 'offer', id, 'delete', 'success', {});
      await loadAll();
    } catch (e) { Alert.alert('خطأ', String(e?.message || e)); }
  }

  const list = tab === 'ads' ? ads : offers;
  return (
    <ScrollView style={ui.scroll} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <ErrorState message={loadError} onRetry={loadAll} />
      {loading ? <ActivityIndicator color={C.gold400} style={{ marginVertical: 8 }} /> : null}
      <TelegramCard initialText={form.title ? `${form.title}\n${form.message || ''}` : ''} />
      <Pressable onPress={() => navigation.navigate('AutoIngest')} style={[ui.btnGhost, { marginBottom: 12 }]}>
        <Text style={ui.btnGhostText}>مصادر السحب الآلي / المراجعة / المحظورات</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', marginBottom: 12, gap: 8 }}>
        {['ads', 'offers'].map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[t === tab ? ui.btnGold : ui.btnGhost, { flex: 1 }]}>
            <Text style={t === tab ? ui.btnGoldText : ui.btnGhostText}>{t === 'ads' ? 'إعلانات' : 'عروض'}</Text>
          </Pressable>
        ))}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>إنشاء ونشر فوري ({tab === 'ads' ? 'إعلان' : 'عرض'})</Text>
        <TextInput style={ui.input} placeholder="العنوان *" placeholderTextColor={C.textMuted} value={form.title} onChangeText={(v) => setForm((f) => ({ ...f, title: v }))} />
        <TextInput style={[ui.input, ui.inputMultiline, { minHeight: 90 }]} multiline placeholder={tab === 'ads' ? 'نص الإعلان' : 'وصف العرض'} placeholderTextColor={C.textMuted} value={form.message} onChangeText={(v) => setForm((f) => ({ ...f, message: v }))} />
        <TextInput style={ui.input} placeholder="رابط الصورة (اختياري)" placeholderTextColor={C.textMuted} value={form.image_url} onChangeText={(v) => setForm((f) => ({ ...f, image_url: v }))} />
        <Text style={[ui.h2, { marginTop: 4, marginBottom: 6 }]}>بيانات المعلن الأصلية (داخل لوحة التحكم فقط)</Text>
        <TextInput style={ui.input} placeholder="اسم الجهة/المتجر/المعلن" placeholderTextColor={C.textMuted} value={form.advertiser_name} onChangeText={(v) => setForm((f) => ({ ...f, advertiser_name: v }))} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="هاتف" placeholderTextColor={C.textMuted} value={form.advertiser_phone} onChangeText={(v) => setForm((f) => ({ ...f, advertiser_phone: v }))} />
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="واتساب" placeholderTextColor={C.textMuted} value={form.advertiser_whatsapp} onChangeText={(v) => setForm((f) => ({ ...f, advertiser_whatsapp: v }))} />
        </View>
        <TextInput style={ui.input} placeholder="البريد الإلكتروني (اختياري)" placeholderTextColor={C.textMuted} value={form.advertiser_email} onChangeText={(v) => setForm((f) => ({ ...f, advertiser_email: v }))} />
        <TextInput style={ui.input} placeholder="العنوان (اختياري)" placeholderTextColor={C.textMuted} value={form.advertiser_address} onChangeText={(v) => setForm((f) => ({ ...f, advertiser_address: v }))} />
        <TextInput style={ui.input} placeholder="رابط المصدر/الجهة الأصلي (للتوثيق الداخلي)" placeholderTextColor={C.textMuted} value={form.advertiser_url} onChangeText={(v) => setForm((f) => ({ ...f, advertiser_url: v }))} />
        {tab === 'ads' ? (
          <TextInput style={ui.input} placeholder="رابط عند الضغط (اختياري)" placeholderTextColor={C.textMuted} value={form.link} onChangeText={(v) => setForm((f) => ({ ...f, link: v }))} />
        ) : (
          <View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput style={[ui.input, { flex: 1 }]} placeholder="السعر قبل" placeholderTextColor={C.textMuted} keyboardType="numeric" value={form.original_price} onChangeText={(v) => setForm((f) => ({ ...f, original_price: v }))} />
              <TextInput style={[ui.input, { flex: 1 }]} placeholder="سعر العرض" placeholderTextColor={C.textMuted} keyboardType="numeric" value={form.offer_price} onChangeText={(v) => setForm((f) => ({ ...f, offer_price: v }))} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 }}>
              <Switch value={form.is_featured} onValueChange={(v) => setForm((f) => ({ ...f, is_featured: v }))} />
              <Text style={{ color: C.textLabel, fontSize: 12, fontWeight: '700' }}>عرض مميز</Text>
            </View>
          </View>
        )}
        <Pressable onPress={createAndPublish} disabled={busy} style={[ui.btnGold, { opacity: busy ? 0.6 : 1 }]}>
          <Text style={ui.btnGoldText}>{busy ? 'جارٍ النشر...' : 'نشر فوري (يظهر للمستخدمين الآن)'}</Text>
        </Pressable>
        <Text style={[ui.muted, { marginTop: 8 }]}>يُحفظ في Supabase + يُسجل في publishing_logs. ظهور فوري عبر Realtime.</Text>
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>آخر العناصر ({tab === 'ads' ? 'الإعلانات' : 'العروض'})</Text>
        {list.length === 0 ? <Text style={ui.muted}>لا يوجد عناصر.</Text> : list.map((item) => (
          <View key={item.id} style={ui.row}>
            <Text style={{ fontWeight: '700', color: C.textTitle }}>{item.title}</Text>
            <Text style={ui.muted}>الحالة: {item.status} • {item.created_at ? new Date(item.created_at).toLocaleString() : ''}</Text>
            {(item.advertiser_name || item.advertiser_phone || item.advertiser_whatsapp) ? (
              <Text style={[ui.muted, { marginTop: 4 }]}>المعلن: {item.advertiser_name || '-'} | هاتف: {item.advertiser_phone || '-'} | واتساب: {item.advertiser_whatsapp || '-'}</Text>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <Pressable onPress={() => toggleStatus(tab === 'ads' ? 'ad' : 'offer', item)} style={ui.smallBtn}>
                <Text style={ui.smallBtnText}>{(item.status === 'active' || item.status === 'published') ? 'إيقاف/أرشفة' : 'تفعيل/نشر'}</Text>
              </Pressable>
              <Pressable onPress={() => markSold(tab === 'ads' ? 'ad' : 'offer', item)} style={ui.warnBtn}>
                <Text style={ui.warnBtnText}>تم البيع/انتهى</Text>
              </Pressable>
              <Pressable onPress={() => remove(tab === 'ads' ? 'ad' : 'offer', item.id)} style={ui.dangerBtn}>
                <Text style={ui.dangerBtnText}>حذف</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>

      <View style={ui.card}>
        <View style={ui.rowBetween}>
          <Text style={ui.h2}>سجل النشر</Text>
          <Pressable onPress={loadAll}><Text style={ui.gold}>تحديث</Text></Pressable>
        </View>
        {logs.length === 0 ? <Text style={ui.muted}>لا توجد سجلات.</Text> : logs.map((l) => (
          <View key={l.id} style={ui.row}>
            <Text style={{ color: C.textTitle, fontWeight: '600' }}>{l.action} • {l.entity_type} • {l.status}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{l.channel} — {l.created_at ? new Date(l.created_at).toLocaleString() : ''}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
