import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { fetchRows, nowIso, requireAdmin, showError } from '../lib/adminApi';
import { setAppConfig } from '../lib/appConfig';
import { getSupabase } from '../lib/supabaseClient';
import { PRIVACY_URL } from '../lib/links';
import TelegramCard from '../lib/TelegramCard';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';
import { usePagedList } from '../lib/useQuery';

/**
 * قسم المطور / الإعدادات — port of web AdminSettings + AdminDeveloper
 * (releases, appStores, finance, payments, secure docs, usage metrics,
 * mirror status, contact/social settings, app_config, team access, password).
 * Uses the same Supabase tables/policies as the web dashboard.
 */

const CONTACT_FIELDS = [
  { key: 'brandName', label: 'اسم المنصة' },
  { key: 'brandTagline', label: 'الشعار التعريفي' },
  { key: 'whatsappNumber', label: 'رقم واتساب المنصة (لعرضه للعملاء)' },
  { key: 'phone', label: 'رقم الهاتف' },
  { key: 'email', label: 'البريد الإلكتروني' },
  { key: 'address', label: 'العنوان' },
];
const SOCIAL_FIELDS = [
  { key: 'facebook', label: 'فيسبوك' },
  { key: 'tiktok', label: 'تيك توك' },
  { key: 'instagram', label: 'إنستغرام' },
  { key: 'twitter', label: 'تويتر / X' },
  { key: 'linkedin', label: 'لينكدإن' },
  { key: 'youtube', label: 'يوتيوب' },
  { key: 'telegram', label: 'قناة تيليجرام' },
];
const PLATFORMS = [
  { key: 'android', label: 'أندرويد' },
  { key: 'ios', label: 'iOS' },
  { key: 'both', label: 'الكل' },
];
const TABS = [
  { key: 'general', label: 'عامة' },
  { key: 'stores', label: 'المتاجر' },
  { key: 'releases', label: 'الإصدارات' },
  { key: 'finance', label: 'المالية' },
  { key: 'payments', label: 'الدفعات' },
  { key: 'vault', label: 'الخزنة' },
  { key: 'usage', label: 'الاستخدام' },
  { key: 'system', label: 'النظام' },
];

function parseValue(v) {
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return v; }
}
function isValidHttps(url) {
  try { const u = new URL(String(url).trim()); return u.protocol === 'https:' && u.hostname.includes('.'); } catch { return false; }
}
function storeKey(name) {
  return String(name).trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-').replace(/^-+|-+$/g, '') || `store-${Date.now().toString(36)}`;
}
function normalizeStores(value) {
  let raw = value;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = []; } }
  if (!Array.isArray(raw)) return [];
  const seen = new Set(); const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name || '').trim();
    const url = String(item.url || '').trim();
    if (!name || !isValidHttps(url)) continue;
    const id = String(item.id || '').trim() || storeKey(name);
    if (seen.has(id)) continue; seen.add(id);
    const platform = ['android', 'ios', 'both'].includes(item.platform) ? item.platform : 'both';
    out.push({ id, name, platform, url, primary: item.primary === true });
  }
  const pIdx = Math.max(0, out.findIndex((s) => s.primary));
  return out.map((s, i) => ({ ...s, primary: i === pIdx }));
}

function Tabs({ tab, setTab }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
      {TABS.map((t) => (
        <Pressable key={t.key} onPress={() => setTab(t.key)} style={[ui.chip, tab === t.key ? { borderColor: C.gold500, backgroundColor: C.gold500 + '22' } : null]}>
          <Text style={ui.chipText}>{t.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export default function SettingsScreen() {
  const [tab, setTab] = useState('general');
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const [rows, setRows] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [cfg, setCfg] = useState({ maintenance_mode: false, maintenance_message: '', apkpure_url: '', play_url: '', appstore_url: '', update_message: '' });
  const [ai, setAi] = useState({ enabled: false, model: 'gemini-3.5-flash-lite', daily_limit: '30', max_chars: '8000' });
  const [general, setGeneral] = useState({});
  const [newKey, setNewKey] = useState({ key: '', value: '' });
  const [editValues, setEditValues] = useState({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  // stores
  const [stores, setStores] = useState([]);
  const [storeDraft, setStoreDraft] = useState({ name: '', url: '', platform: 'android', primary: false });

  // releases
  const [releases, setReleases] = useState([]);
  const [releaseDraft, setReleaseDraft] = useState({ version: '', title: '', description: '', platform: 'android', file_url: '', size: '', notes: '' });
  const [releaseEditId, setReleaseEditId] = useState(null);

  // finance
  const [finance, setFinance] = useState([]);
  const [finDraft, setFinDraft] = useState({ type: 'income', amount: '', description: '', category: '' });

  // payments
  const [payments, setPayments] = useState([]);
  const [payNote, setPayNote] = useState({});

  // vault / secure docs
  const [docs, setDocs] = useState([]);
  const [docDraft, setDocDraft] = useState({ key: '', label: '', value: '' });
  const [docReveal, setDocReveal] = useState({});

  // usage metrics
  const [usage, setUsage] = useState([]);
  const [usageError, setUsageError] = useState('');
  const [mirror, setMirror] = useState(null);

  // password
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });

  // Server-side pagination for the active tab's list; no full-table downloads.
  const fetchPage = useCallback(async ({ offset, limit }) => {
    const sb = getSupabase();
    const safe = term.replace(/[%,()]/g, ' ').trim();
    let table = null; let order = 'created_at'; let cols = '*'; let apply = (query) => query;
    if (tab === 'releases') { table = 'releases'; apply = (query) => safe ? query.or(`version.ilike.%${safe}%,title.ilike.%${safe}%`) : query; }
    else if (tab === 'finance') { table = 'finance'; apply = (query) => safe ? query.or(`description.ilike.%${safe}%,category.ilike.%${safe}%,type.ilike.%${safe}%`) : query; }
    else if (tab === 'payments') { table = 'payments'; apply = (query) => safe ? query.or(`reference.ilike.%${safe}%,payer_name.ilike.%${safe}%,phone.ilike.%${safe}%,status.ilike.%${safe}%`) : query; }
    else if (tab === 'vault') { table = 'secure_docs'; order = 'updated_at'; cols = 'id,key,label,file_path,created_at,updated_at'; apply = (query) => safe ? query.or(`key.ilike.%${safe}%,label.ilike.%${safe}%`) : query; }
    else if (tab === 'usage') { table = 'usage_metrics'; order = 'captured_at'; }
    else if (tab === 'system') { table = 'app_config'; order = 'key'; apply = (query) => safe ? query.ilike('key', `%${safe}%`) : query; }
    if (!table) return { items: [], total: 0 };
    let query = sb.from(table).select(cols, { count: 'exact' }).order(order, { ascending: false }).order('id', { ascending: false });
    query = apply(query);
    const { data, error, count } = await query.range(offset, offset + limit - 1);
    if (error) throw error;
    return { items: data || [], total: count ?? (data || []).length };
  }, [tab, term]);
  const listKey = useMemo(() => `settings:${tab}:${term}`, [tab, term]);
  const list = usePagedList(listKey, fetchPage, { pageSize: 25, screen: 'settings' });
  const { items: listRows, total: listTotal, refreshing: listRefreshing, loading: listLoading, loadingMore, reload: reloadList, loadMore, setItems: setListItems } = list;

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const [config, editors, use, mir] = await Promise.all([
        fetchRows('app_config', { order: 'key', limit: 100 }),
        fetchRows('profiles', { limit: 50, filters: [{ col: 'role', val: 'admin' }] }),
        sb.from('usage_metrics').select('*').order('captured_at', { ascending: false }).limit(1),
        sb.from('mirror_cursor').select('*').limit(10),
      ]);
      setRows(config);
      setAdmins(editors);
      reloadList();
      const next = { maintenance_mode: false, maintenance_message: '', apkpure_url: '', play_url: '', appstore_url: '', update_message: '' };
      const g = {};
      for (const f of [...CONTACT_FIELDS, ...SOCIAL_FIELDS]) g[f.key] = '';
      let appStores = [];
      let aiCfg = { enabled: false, model: 'gemini-3.5-flash-lite', daily_limit: '30', max_chars: '8000' };
      for (const row of config) {
        const value = row.value;
        if (row.key === 'ai_extract' && value && typeof value === 'object') {
          aiCfg = {
            enabled: value.enabled === true,
            model: String(value.model || ''),
            daily_limit: String(value.daily_limit ?? 30),
            max_chars: String(value.max_chars ?? 8000),
          };
        }
        if (row.key === 'maintenance') { next.maintenance_mode = !!value?.enabled; next.maintenance_message = value?.message || ''; }
        if (row.key === 'store_links') { next.apkpure_url = value?.apkpure_url || ''; next.play_url = value?.play_url || ''; next.appstore_url = value?.appstore_url || ''; }
        if (row.key === 'update_message') next.update_message = value?.text || '';
        if (row.key === 'appStores') appStores = normalizeStores(value);
        for (const f of [...CONTACT_FIELDS, ...SOCIAL_FIELDS]) {
          if (row.key === f.key) g[f.key] = value == null ? '' : String(typeof value === 'object' ? JSON.stringify(value) : value);
        }
      }
      setCfg(next);
      setGeneral(g);
      setStores(appStores);
      setAi(aiCfg);
      setUsage(use.data || []);
      if (mir.error) setMirror({ error: String(mir.error.message || mir.error) });
      else setMirror({ rows: mir.data || [] });
      setUsageError(use.error ? String(use.error.message || use.error) : '');
      setLoadError('');
    } catch (e) { setLoadError(String(e?.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  useLiveRefresh(load, ['app_config', 'releases', 'finance', 'payments', 'secure_docs', 'usage_metrics'], { pollMs: 45000 });

  async function upsert(key, value) {
    const sb = getSupabase();
    const { error } = await setAppConfig(sb, key, value);
    if (error) throw error;
  }

  async function runAction(fn) {
    setBusy(true);
    try { await fn(); } catch (e) { showError(e); } finally { setBusy(false); }
  }

  /* ---------- general / system ---------- */
  const saveGeneral = () => runAction(async () => {
    await requireAdmin();
    for (const f of [...CONTACT_FIELDS, ...SOCIAL_FIELDS]) await upsert(f.key, String(general[f.key] || '').trim());
    Alert.alert('تم', 'تم حفظ بيانات التواصل والروابط.');
    await load();
  });

  const saveAi = () => runAction(async () => {
    const model = String(ai.model || '').trim();
    const dailyLimit = Math.floor(Number(ai.daily_limit));
    const maxChars = Math.floor(Number(ai.max_chars));
    if (!model) { Alert.alert('تنبيه', 'اسم نموذج Poe مطلوب'); return; }
    if (!Number.isFinite(dailyLimit) || dailyLimit < 1 || dailyLimit > 500) { Alert.alert('تنبيه', 'الحد اليومي يجب أن يكون بين 1 و500'); return; }
    if (!Number.isFinite(maxChars) || maxChars < 200 || maxChars > 20000) { Alert.alert('تنبيه', 'أقصى طول للنص يجب أن يكون بين 200 و20000 حرف'); return; }
    await requireAdmin();
    await upsert('ai_extract', { enabled: !!ai.enabled, model, daily_limit: dailyLimit, max_chars: maxChars });
    Alert.alert('تم', ai.enabled ? 'تم حفظ إعدادات الاستخراج وتفعيلها فوراً.' : 'تم حفظ إعدادات الاستخراج وإيقافها فوراً.');
    await load();
  });

  const saveSystem = () => runAction(async () => {
    await requireAdmin();
    await upsert('maintenance', { enabled: !!cfg.maintenance_mode, message: cfg.maintenance_message || '' });
    await upsert('store_links', { apkpure_url: cfg.apkpure_url || '', play_url: cfg.play_url || '', appstore_url: cfg.appstore_url || '' });
    await upsert('update_message', { text: cfg.update_message || '' });
    Alert.alert('تم', 'تم حفظ الإعدادات في Supabase.');
    await load();
  });

  const saveConfigRow = (row) => runAction(async () => {
    await requireAdmin();
    await upsert(row.key, parseValue(row.value));
    await load();
  });

  const addConfigRow = () => runAction(async () => {
    if (!newKey.key.trim()) { Alert.alert('تنبيه', 'المفتاح مطلوب'); return; }
    await requireAdmin();
    await upsert(newKey.key.trim(), parseValue(newKey.value));
    setNewKey({ key: '', value: '' });
    await load();
  });

  const changePassword = () => runAction(async () => {
    if (pw.next !== pw.confirm) { Alert.alert('تنبيه', 'كلمتا المرور غير متطابقتين'); return; }
    if (pw.next.length < 8) { Alert.alert('تنبيه', 'كلمة المرور يجب أن تكون 8 أحرف على الأقل'); return; }
    const sb = getSupabase();
    const { error } = await sb.auth.updateUser({ password: pw.next });
    if (error) throw new Error(error.message || 'تعذر تغيير كلمة المرور');
    setPw({ current: '', next: '', confirm: '' });
    Alert.alert('تم', 'تم تغيير كلمة المرور.');
  });

  /* ---------- stores ---------- */
  const saveStores = (list) => runAction(async () => {
    const clean = normalizeStores(list);
    await requireAdmin();
    await upsert('appStores', clean);
    setStores(clean);
  });
  const addStore = () => {
    if (!storeDraft.name.trim() || !isValidHttps(storeDraft.url)) { Alert.alert('تنبيه', 'اسم المتجر ورابط https صحيح مطلوبان'); return; }
    const item = { id: storeKey(storeDraft.name), name: storeDraft.name.trim(), platform: storeDraft.platform, url: storeDraft.url.trim(), primary: !!storeDraft.primary };
    const next = stores.some((s) => s.id === item.id) ? stores.map((s) => (s.id === item.id ? { ...s, ...item } : s)) : [...stores, item];
    saveStores(next).then(() => setStoreDraft({ name: '', url: '', platform: 'android', primary: false }));
  };
  const removeStore = (id) => Alert.alert('حذف متجر', 'حذف هذا المتجر؟', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: () => saveStores(stores.filter((s) => s.id !== id)) },
  ]);
  const makePrimary = (id) => saveStores(stores.map((s) => ({ ...s, primary: s.id === id })));

  /* ---------- releases ---------- */
  const saveRelease = () => runAction(async () => {
    if (!releaseDraft.version.trim() || !releaseDraft.title.trim()) { Alert.alert('تنبيه', 'الإصدار والعنوان مطلوبان'); return; }
    await requireAdmin();
    const sb = getSupabase();
    const payload = {
      version: releaseDraft.version.trim(), title: releaseDraft.title.trim(), description: releaseDraft.description || '',
      platform: releaseDraft.platform || 'android', file_url: releaseDraft.file_url || null, size: releaseDraft.size || null, notes: releaseDraft.notes || null,
    };
    const { error } = releaseEditId
      ? await sb.from('releases').update(payload).eq('id', releaseEditId)
      : await sb.from('releases').insert(payload);
    if (error) throw error;
    setReleaseDraft({ version: '', title: '', description: '', platform: 'android', file_url: '', size: '', notes: '' });
    setReleaseEditId(null);
    await load();
  });
  const editRelease = (r) => {
    setReleaseEditId(r.id);
    setReleaseDraft({ version: r.version || '', title: r.title || '', description: r.description || '', platform: r.platform || 'android', file_url: r.file_url || '', size: r.size || '', notes: r.notes || '' });
  };
  const deleteRelease = (r) => Alert.alert('حذف إصدار', `حذف ${r.version}؟`, [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: () => runAction(async () => { await requireAdmin(); const sb = getSupabase(); const { error } = await sb.from('releases').delete().eq('id', r.id); if (error) throw error; await load(); }) },
  ]);

  /* ---------- finance ---------- */
  const addFinance = () => runAction(async () => {
    if (!finDraft.description.trim() || finDraft.amount === '') { Alert.alert('تنبيه', 'الوصف والمبلغ مطلوبان'); return; }
    await requireAdmin();
    const sb = getSupabase();
    const { error } = await sb.from('finance').insert({ type: finDraft.type === 'expense' ? 'expense' : 'income', amount: Number(finDraft.amount) || 0, description: finDraft.description.trim(), category: finDraft.category.trim() || null });
    if (error) throw error;
    setFinDraft({ type: 'income', amount: '', description: '', category: '' });
    await load();
  });
  const deleteFinance = (r) => Alert.alert('حذف قيد', 'حذف هذا القيد المالي؟', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: () => runAction(async () => { await requireAdmin(); const sb = getSupabase(); const { error } = await sb.from('finance').delete().eq('id', r.id); if (error) throw error; await load(); }) },
  ]);
  const financeTotals = finance.reduce((acc, r) => {
    const n = Number(r.amount) || 0;
    if (r.type === 'expense') acc.expense += n; else acc.income += n;
    return acc;
  }, { income: 0, expense: 0 });

  /* ---------- payments ---------- */
  const updatePayment = (p, patch) => runAction(async () => {
    await requireAdmin();
    const sb = getSupabase();
    const { error } = await sb.from('payments').update({ ...patch, updated_at: nowIso() }).eq('id', p.id);
    if (error) throw error;
    await load();
  });
  const rejectPayment = (p) => updatePayment(p, { status: 'rejected', note: payNote[p.id] ?? p.note ?? null });
  const reviewPayment = (p) => updatePayment(p, { status: 'reviewing', note: payNote[p.id] ?? p.note ?? null });
  const settlePayment = (p) => updatePayment(p, { status: 'settled', settled_at: nowIso(), note: payNote[p.id] ?? p.note ?? null });
  const deletePayment = (p) => Alert.alert('حذف دفعة', 'حذف سند الدفع نهائياً؟', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: () => runAction(async () => { await requireAdmin(); const sb = getSupabase(); const { error } = await sb.from('payments').delete().eq('id', p.id); if (error) throw error; await load(); }) },
  ]);

  /* ---------- vault / secure docs ---------- */
  const saveDoc = () => runAction(async () => {
    if (!docDraft.key.trim()) { Alert.alert('تنبيه', 'المفتاح مطلوب'); return; }
    await requireAdmin();
    const sb = getSupabase();
    const { error } = await sb.from('secure_docs').upsert({
      key: docDraft.key.trim(), label: docDraft.label.trim() || null,
      value_cipher: docDraft.value || null, updated_at: nowIso(),
    }, { onConflict: 'key' });
    if (error) throw error;
    setDocDraft({ key: '', label: '', value: '' });
    await load();
  });
  const revealDoc = (key) => runAction(async () => {
    const sb = getSupabase();
    const { data, error } = await sb.from('secure_docs').select('value_cipher').eq('key', key).maybeSingle();
    if (error) throw error;
    setDocReveal((m) => ({ ...m, [key]: data?.value_cipher ?? '' }));
  });
  const openDocFile = (path) => runAction(async () => {
    if (!path) { Alert.alert('تنبيه', 'لا يوجد ملف مرتبط بهذا المستند'); return; }
    const sb = getSupabase();
    const { data, error } = await sb.storage.from('secure-docs').createSignedUrl(path, 600);
    if (error) throw error;
    if (data?.signedUrl) await Linking.openURL(data.signedUrl);
  });
  const deleteDoc = (d) => Alert.alert('حذف مستند', `حذف «${d.key}»؟`, [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: () => runAction(async () => { await requireAdmin(); const sb = getSupabase(); const { error } = await sb.from('secure_docs').delete().eq('key', d.key); if (error) throw error; await load(); }) },
  ]);

  /* ---------- usage metrics / mirror ---------- */
  const collectUsage = () => runAction(async () => {
    await requireAdmin();
    const sb = getSupabase();
    const [live, archived, ads] = await Promise.all([
      sb.from('listings').select('id', { count: 'exact', head: true }).neq('status', 'archived'),
      sb.from('listings').select('id', { count: 'exact', head: true }).eq('status', 'archived'),
      sb.from('ads').select('id', { count: 'exact', head: true }),
    ]);
    const { error } = await sb.from('usage_metrics').insert({ listings: live.count || 0, archived_listings: archived.count || 0, storage_files: ads.count || 0 });
    if (error) throw error;
    Alert.alert('تم', 'تم تسجيل قياس الاستخدام.');
    await load();
  });
  const purgeArchived = () => Alert.alert('تنظيف السجلات', 'حذف سجلات التدقيق الأقدم من 90 يوماً؟', [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'تنفيذ', style: 'destructive', onPress: () => runAction(async () => {
      await requireAdmin();
      const sb = getSupabase();
      const cutoff = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString();
      const { data, error } = await sb.from('admin_audit_logs').delete().lt('created_at', cutoff).select('id');
      if (error) throw error;
      Alert.alert('تم', `تم حذف ${(data || []).length} سجل.`);
      await load();
    }) },
  ]);

  const rendered = rows.map((r) => ({ ...r, editText: typeof r.value === 'string' ? r.value : JSON.stringify(r.value ?? null) }));
  const values = { ...Object.fromEntries(rendered.map((r) => [r.key, r.editText])), ...editValues };
  const latestUsage = usage[0];

  const renderItem = useCallback(({ item }) => {
    const r = item;
    if (tab === 'releases') {
      return (
        <View style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{r.version} — {r.title}</Text>
          <Text style={ui.muted}>{r.platform} • {r.size || '-'} • {r.created_at ? new Date(r.created_at).toLocaleString() : '-'}</Text>
          {r.file_url ? <Text style={ui.muted}>{r.file_url}</Text> : null}
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <Pressable onPress={() => editRelease(r)} style={ui.smallBtn}><Text style={ui.smallBtnText}>تعديل</Text></Pressable>
            <Pressable onPress={() => deleteRelease(r)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      );
    }
    if (tab === 'finance') {
      return (
        <View style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{r.type === 'expense' ? 'مصروف' : 'دخل'} • {r.amount}</Text>
          <Text style={ui.muted}>{r.description || '-'} • {r.category || '-'} • {r.created_at ? new Date(r.created_at).toLocaleString() : '-'}</Text>
          <View style={{ flexDirection: 'row-reverse', marginTop: 8 }}>
            <Pressable onPress={() => deleteFinance(r)} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      );
    }
    if (tab === 'payments') {
      return (
        <View style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{r.reference || r.id} • {r.amount} {r.currency || 'YER'}</Text>
          <Text style={ui.muted}>{r.payer_name || '-'} • {r.phone || '-'} • {r.method} • {r.status}</Text>
          {r.proof_url ? <Text style={ui.muted}>{r.proof_url}</Text> : null}
          <TextInput style={ui.input} placeholder="ملاحظة المراجعة" placeholderTextColor={C.textMuted} value={payNote[r.id] ?? r.note ?? ''} onChangeText={(v) => setPayNote((m) => ({ ...m, [r.id]: v }))} />
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
            <Pressable onPress={() => reviewPayment(r)} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>قيد المراجعة</Text></Pressable>
            <Pressable onPress={() => settlePayment(r)} disabled={busy} style={ui.successBtn}><Text style={ui.successBtnText}>تسوية</Text></Pressable>
            <Pressable onPress={() => rejectPayment(r)} disabled={busy} style={ui.warnBtn}><Text style={ui.warnBtnText}>رفض</Text></Pressable>
            <Pressable onPress={() => deletePayment(r)} disabled={busy} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      );
    }
    if (tab === 'vault') {
      return (
        <View style={ui.card}>
          <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{r.key} — {r.label || '-'}</Text>
          {r.file_path ? <Text style={ui.muted}>ملف: {r.file_path}</Text> : null}
          {docReveal[r.key] !== undefined ? <Text style={ui.body}>القيمة: {String(docReveal[r.key] ?? '-')}</Text> : null}
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <Pressable onPress={() => revealDoc(r.key)} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>إظهار القيمة</Text></Pressable>
            {r.file_path ? <Pressable onPress={() => openDocFile(r.file_path)} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>فتح الملف</Text></Pressable> : null}
            <Pressable onPress={() => deleteDoc(r)} disabled={busy} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
          </View>
        </View>
      );
    }
    if (tab === 'usage') {
      return (
        <View style={ui.card}>
          <Text style={ui.muted}>{r.captured_at ? new Date(r.captured_at).toLocaleString() : '-'} — إعلانات {r.listings} • مؤرشف {r.archived_listings} • ملفات {r.storage_files}</Text>
        </View>
      );
    }
    return (
      <View style={ui.card}>
        <Text style={ui.label}>{r.key}</Text>
        <TextInput style={ui.input} value={values[r.key]} onChangeText={(v) => setEditValues((e) => ({ ...e, [r.key]: v }))} multiline={String(values[r.key] ?? '').length > 60} />
        <Pressable onPress={() => saveConfigRow({ key: r.key, value: values[r.key] })} style={ui.smallBtn}><Text style={ui.smallBtnText}>حفظ {r.key}</Text></Pressable>
      </View>
    );
  }, [tab, values, payNote, docReveal, busy]);

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={ui.content}
      data={listRows}
      keyExtractor={(item) => String(item.id ?? item.key ?? item.captured_at)}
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
          <Text style={ui.title}>قسم المطور</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>الإعدادات • المتاجر • الإصدارات • المالية • الدفعات • الخزنة • الاستخدام</Text>
        </View>
        <Pressable onPress={load} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
      </View>

      <ErrorState message={loadError} onRetry={load} />
      <Tabs tab={tab} setTab={setTab} />
      {['releases', 'finance', 'payments', 'vault', 'system', 'usage'].includes(tab) ? (
        <View style={ui.card}>
          <TextInput style={ui.input} value={q} onChangeText={setQ} placeholder="بحث على الخادم" placeholderTextColor={C.textMuted} />
        </View>
      ) : null}
      {usageError ? <Text style={[ui.error, { marginTop: 6 }]}>{usageError}</Text> : null}
      {listRefreshing ? <ActivityIndicator color={C.gold400} style={{ marginBottom: 6 }} /> : null}

      {tab === 'general' ? (
        <>
          <View style={ui.card}>
            <Text style={ui.h2}>بيانات التواصل</Text>
            {CONTACT_FIELDS.map((f) => (
              <View key={f.key}>
                <Text style={ui.label}>{f.label}</Text>
                <TextInput style={ui.input} autoCapitalize="none" value={general[f.key] || ''} onChangeText={(v) => setGeneral((g) => ({ ...g, [f.key]: v }))} />
              </View>
            ))}
            <Pressable onPress={saveGeneral} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>{busy ? '...' : 'حفظ بيانات التواصل'}</Text></Pressable>
          </View>

          <View style={ui.card}>
            <Text style={ui.h2}>روابط التواصل الاجتماعي</Text>
            {SOCIAL_FIELDS.map((f) => (
              <View key={f.key}>
                <Text style={ui.label}>{f.label}</Text>
                <TextInput style={ui.input} autoCapitalize="none" value={general[f.key] || ''} onChangeText={(v) => setGeneral((g) => ({ ...g, [f.key]: v }))} />
              </View>
            ))}
            <Pressable onPress={saveGeneral} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>{busy ? '...' : 'حفظ الروابط'}</Text></Pressable>
          </View>

          <View style={ui.card}>
            <Text style={ui.h2}>تغيير كلمة المرور</Text>
            <Text style={ui.label}>كلمة المرور الحالية</Text>
            <TextInput style={ui.input} secureTextEntry value={pw.current} onChangeText={(v) => setPw((p) => ({ ...p, current: v }))} />
            <Text style={ui.label}>كلمة المرور الجديدة</Text>
            <TextInput style={ui.input} secureTextEntry value={pw.next} onChangeText={(v) => setPw((p) => ({ ...p, next: v }))} />
            <Text style={ui.label}>تأكيد كلمة المرور الجديدة</Text>
            <TextInput style={ui.input} secureTextEntry value={pw.confirm} onChangeText={(v) => setPw((p) => ({ ...p, confirm: v }))} />
            <Pressable onPress={changePassword} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>تغيير كلمة المرور</Text></Pressable>
          </View>
        </>
      ) : null}

      {tab === 'stores' ? (
        <>
          <View style={ui.card}>
            <Text style={ui.h2}>متاجر التطبيقات ({stores.length})</Text>
            <Text style={[ui.muted, { marginBottom: 8 }]}>تُحفظ في app_config ← appStores وتظهر تلقائياً في الواجهة العامة. الرابط يجب أن يكون https.</Text>
            {stores.map((s) => (
              <View key={s.id} style={ui.row}>
                <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{s.name} {s.primary ? '• أساسي' : ''}</Text>
                <Text style={ui.muted}>{s.platform} • {s.url}</Text>
                <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {!s.primary ? <Pressable onPress={() => makePrimary(s.id)} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>تعيين أساسي</Text></Pressable> : null}
                  <Pressable onPress={() => removeStore(s.id)} disabled={busy} style={ui.dangerBtn}><Text style={ui.dangerBtnText}>حذف</Text></Pressable>
                </View>
              </View>
            ))}
            {stores.length === 0 ? <Text style={ui.muted}>لا توجد متاجر مضافة.</Text> : null}
          </View>
          <View style={ui.card}>
            <Text style={ui.h2}>إضافة / تعديل متجر</Text>
            <Text style={ui.label}>الاسم</Text>
            <TextInput style={ui.input} value={storeDraft.name} onChangeText={(v) => setStoreDraft((d) => ({ ...d, name: v }))} />
            <Text style={ui.label}>الرابط (https)</Text>
            <TextInput style={ui.input} autoCapitalize="none" value={storeDraft.url} onChangeText={(v) => setStoreDraft((d) => ({ ...d, url: v }))} />
            <Text style={ui.label}>المنصة</Text>
            <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 8 }}>
              {PLATFORMS.map((p) => (
                <Pressable key={p.key} onPress={() => setStoreDraft((d) => ({ ...d, platform: p.key }))} style={[ui.chip, storeDraft.platform === p.key ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{p.label}</Text></Pressable>
              ))}
            </View>
            <Pressable onPress={addStore} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>حفظ المتجر</Text></Pressable>
          </View>
        </>
      ) : null}

      {tab === 'releases' ? (
        <>
          <View style={ui.card}>
            <Text style={ui.h2}>{releaseEditId ? 'تعديل إصدار' : 'إضافة إصدار'}</Text>
            {[['version', 'الإصدار *'], ['title', 'العنوان *'], ['file_url', 'رابط الملف'], ['size', 'الحجم'], ['notes', 'ملاحظات']].map(([col, label]) => (
              <View key={col}>
                <Text style={ui.label}>{label}</Text>
                <TextInput style={ui.input} autoCapitalize="none" value={releaseDraft[col]} onChangeText={(v) => setReleaseDraft((d) => ({ ...d, [col]: v }))} />
              </View>
            ))}
            <Text style={ui.label}>المنصة</Text>
            <View style={{ flexDirection: 'row-reverse', gap: 8, marginBottom: 8 }}>
              {['android', 'ios', 'web', 'docs'].map((p) => (
                <Pressable key={p} onPress={() => setReleaseDraft((d) => ({ ...d, platform: p }))} style={[ui.chip, releaseDraft.platform === p ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{p}</Text></Pressable>
              ))}
            </View>
            <Text style={ui.label}>الوصف</Text>
            <TextInput style={[ui.input, ui.inputMultiline]} multiline value={releaseDraft.description} onChangeText={(v) => setReleaseDraft((d) => ({ ...d, description: v }))} />
            <Pressable onPress={saveRelease} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>{releaseEditId ? 'حفظ التعديل' : 'إضافة الإصدار'}</Text></Pressable>
            {releaseEditId ? <Pressable onPress={() => { setReleaseEditId(null); setReleaseDraft({ version: '', title: '', description: '', platform: 'android', file_url: '', size: '', notes: '' }); }} style={ui.btnGhost}><Text style={ui.btnGhostText}>إلغاء التعديل</Text></Pressable> : null}
          </View>
          <View style={[ui.card, { paddingVertical: 10 }]}>
            <Text style={ui.h2}>الإصدارات ({listRows.length}{listTotal > listRows.length ? ` من ${listTotal}` : ''})</Text>
            {!listLoading && listRows.length === 0 ? <Text style={ui.muted}>لا توجد إصدارات.</Text> : null}
          </View>
        </>
      ) : null}

      {tab === 'finance' ? (
        <>
          <View style={ui.card}>
            <Text style={ui.h2}>النظام المالي</Text>
            <Text style={ui.body}>الدخل: {financeTotals.income} • المصروف: {financeTotals.expense} • الصافي: {financeTotals.income - financeTotals.expense}</Text>
            <View style={{ flexDirection: 'row-reverse', gap: 8, marginTop: 8, marginBottom: 8 }}>
              {[{ key: 'income', label: 'دخل' }, { key: 'expense', label: 'مصروف' }].map((t) => (
                <Pressable key={t.key} onPress={() => setFinDraft((d) => ({ ...d, type: t.key }))} style={[ui.chip, finDraft.type === t.key ? { borderColor: C.gold500 } : null]}><Text style={ui.chipText}>{t.label}</Text></Pressable>
              ))}
            </View>
            <Text style={ui.label}>المبلغ</Text>
            <TextInput style={ui.input} keyboardType="numeric" value={finDraft.amount} onChangeText={(v) => setFinDraft((d) => ({ ...d, amount: v }))} />
            <Text style={ui.label}>الوصف</Text>
            <TextInput style={ui.input} value={finDraft.description} onChangeText={(v) => setFinDraft((d) => ({ ...d, description: v }))} />
            <Text style={ui.label}>التصنيف</Text>
            <TextInput style={ui.input} value={finDraft.category} onChangeText={(v) => setFinDraft((d) => ({ ...d, category: v }))} />
            <Pressable onPress={addFinance} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>إضافة قيد</Text></Pressable>
          </View>
          <View style={ui.card}>
            <Text style={ui.h2}>القيود ({listRows.length}{listTotal > listRows.length ? ` من ${listTotal}` : ''})</Text>
            {!listLoading && listRows.length === 0 ? <Text style={ui.muted}>لا توجد قيود.</Text> : null}
          </View>
        </>
      ) : null}

      {tab === 'payments' ? (
        <View style={ui.card}>
          <Text style={ui.h2}>سندات الدفع ({listRows.length}{listTotal > listRows.length ? ` من ${listTotal}` : ''})</Text>
          {!listLoading && listRows.length === 0 ? <Text style={ui.muted}>لا توجد سندات دفع.</Text> : null}
        </View>
      ) : null}

      {tab === 'vault' ? (
        <>
          <View style={ui.card}>
            <Text style={ui.h2}>الخزنة والمستندات الآمنة ({docs.length})</Text>
            <Text style={ui.label}>المفتاح</Text>
            <TextInput style={ui.input} autoCapitalize="none" value={docDraft.key} onChangeText={(v) => setDocDraft((d) => ({ ...d, key: v }))} />
            <Text style={ui.label}>الوصف</Text>
            <TextInput style={ui.input} value={docDraft.label} onChangeText={(v) => setDocDraft((d) => ({ ...d, label: v }))} />
            <Text style={ui.label}>القيمة</Text>
            <TextInput style={[ui.input, ui.inputMultiline]} multiline autoCapitalize="none" value={docDraft.value} onChangeText={(v) => setDocDraft((d) => ({ ...d, value: v }))} />
            <Pressable onPress={saveDoc} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>حفظ المستند</Text></Pressable>
            <Text style={[ui.muted, { marginTop: 6 }]}>تنبيه: القيمة تُحفظ كما تُدخل في value_cipher. لا تضع مفاتيح حقيقية في تطبيق الجوال؛ استخدم Supabase Secrets.</Text>
          </View>
          <View style={[ui.card, { paddingVertical: 10 }]}>
            <Text style={ui.h2}>المستندات ({listRows.length}{listTotal > listRows.length ? ` من ${listTotal}` : ''})</Text>
            {!listLoading && listRows.length === 0 ? <Text style={ui.muted}>لا توجد مستندات.</Text> : null}
          </View>
        </>
      ) : null}

      {tab === 'usage' ? (
        <>
          <View style={ui.card}>
            <Text style={ui.h2}>قياس الاستخدام</Text>
            {latestUsage ? (
              <Text style={ui.body}>آخر قياس: {latestUsage.captured_at ? new Date(latestUsage.captured_at).toLocaleString() : '-'}{'\n'}الإعلانات: {latestUsage.listings} • المؤرشفة: {latestUsage.archived_listings} • الملفات: {latestUsage.storage_files}</Text>
            ) : <Text style={ui.muted}>لا توجد قياسات بعد.</Text>}
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <Pressable onPress={collectUsage} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>تسجيل قياس الآن</Text></Pressable>
              <Pressable onPress={purgeArchived} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>تنظيف سجلات التدقيق (90 يوماً)</Text></Pressable>
            </View>
          </View>
          <View style={[ui.card, { paddingVertical: 10 }]}>
            <Text style={ui.h2}>القياسات ({listRows.length}{listTotal > listRows.length ? ` من ${listTotal}` : ''})</Text>
            {!listLoading && listRows.length === 0 ? <Text style={ui.muted}>لا يوجد.</Text> : null}
          </View>
          <View style={ui.card}>
            <Text style={ui.h2}>حالة المزامنة (mirror)</Text>
            {mirror?.error ? (
              <Text style={ui.muted}>المزامنة: غير متاحة للوحة — {mirror.error}</Text>
            ) : (
              <>
                <Text style={ui.body}>المصادر: {(mirror?.rows || []).map((r) => r.source).filter(Boolean).join('، ') || 'لا يوجد'}</Text>
                <Text style={ui.muted}>عدد المؤشرات: {(mirror?.rows || []).length}</Text>
              </>
            )}
          </View>
        </>
      ) : null}

      {tab === 'system' ? (
        <>
          <View style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={ui.h2}>وضع الصيانة</Text>
              <Switch value={!!cfg.maintenance_mode} onValueChange={(v) => setCfg((c) => ({ ...c, maintenance_mode: v }))} />
            </View>
            <Text style={ui.label}>رسالة الصيانة</Text>
            <TextInput style={[ui.input, ui.inputMultiline]} multiline value={cfg.maintenance_message} onChangeText={(v) => setCfg((c) => ({ ...c, maintenance_message: v }))} />
            <Text style={ui.label}>رابط Apkpure</Text>
            <TextInput style={ui.input} autoCapitalize="none" value={cfg.apkpure_url} onChangeText={(v) => setCfg((c) => ({ ...c, apkpure_url: v }))} />
            <Text style={ui.label}>رابط Google Play</Text>
            <TextInput style={ui.input} autoCapitalize="none" value={cfg.play_url} onChangeText={(v) => setCfg((c) => ({ ...c, play_url: v }))} />
            <Text style={ui.label}>رابط App Store</Text>
            <TextInput style={ui.input} autoCapitalize="none" value={cfg.appstore_url} onChangeText={(v) => setCfg((c) => ({ ...c, appstore_url: v }))} />
            <Text style={ui.label}>رسالة التحديث</Text>
            <TextInput style={[ui.input, ui.inputMultiline]} multiline value={cfg.update_message} onChangeText={(v) => setCfg((c) => ({ ...c, update_message: v }))} />
            <Pressable onPress={saveSystem} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>{busy ? '...' : 'حفظ الإعدادات'}</Text></Pressable>
          </View>

          <TelegramCard />

          <View style={ui.card}>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={ui.h2}>استخراج الإعلانات بالذكاء الاصطناعي (Poe)</Text>
              <Switch value={!!ai.enabled} onValueChange={(v) => setAi((a) => ({ ...a, enabled: v }))} />
            </View>
            <Text style={[ui.muted, { marginBottom: 8 }]}>مفتاح الإيقاف يسري فوراً لأن دالة ai-extract-listing تقرأ هذا الإعداد في كل طلب. المفتاح POE_API_KEY يبقى في Supabase Secrets فقط.</Text>
            <Text style={ui.label}>اسم النموذج على Poe</Text>
            <TextInput style={ui.input} autoCapitalize="none" value={ai.model} onChangeText={(v) => setAi((a) => ({ ...a, model: v }))} placeholder="مثال: gemini-3.5-flash-lite" placeholderTextColor={C.textMuted} />
            <Text style={ui.label}>الحد اليومي للطلبات لكل مشرف</Text>
            <TextInput style={ui.input} keyboardType="numeric" value={ai.daily_limit} onChangeText={(v) => setAi((a) => ({ ...a, daily_limit: v }))} />
            <Text style={ui.label}>أقصى طول لنص الإعلان (حرف)</Text>
            <TextInput style={ui.input} keyboardType="numeric" value={ai.max_chars} onChangeText={(v) => setAi((a) => ({ ...a, max_chars: v }))} />
            <Pressable onPress={saveAi} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>{busy ? '...' : 'حفظ إعدادات الاستخراج'}</Text></Pressable>
          </View>

          <View style={ui.card}>
            <Text style={ui.h2}>التكاملات الخارجية</Text>
            <Text style={[ui.muted, { marginBottom: 8 }]}>هذه تحتاج مفاتيح على الخادم. التطبيق لا يخزّن أي مفتاح.</Text>
            {[
              ['WhatsApp', 'WHATSAPP_TOKEN'],
              ['OpenWA', 'OPENWA_API_KEY'],
              ['Facebook', 'FACEBOOK_TOKEN'],
              ['YouTube', 'YOUTUBE_API_KEY'],
              ['البريد (Resend)', 'RESEND_API_KEY'],
            ].map(([label, key]) => (
              <View key={key} style={ui.row}>
                <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{label}</Text>
                  <View style={ui.chip}><Text style={ui.chipText}>{key}</Text></View>
                </View>
                <Text style={[ui.muted, { marginTop: 4 }]}>يتطلب مفتاحاً على الخادم ({key}). يُضبط من Supabase Secrets ولا يُحفظ في التطبيق.</Text>
              </View>
            ))}
          </View>

          <View style={ui.card}>
            <Text style={ui.h2}>فريق الإدارة ({admins.length})</Text>
            <Text style={[ui.muted, { marginTop: 2, marginBottom: 8 }]}>للقراءة فقط. إضافة المشرفين وتغيير الأدوار تُدار من Supabase Dashboard ← Authentication و جدول profiles.</Text>
            {admins.map((a) => (
              <View key={a.id} style={ui.row}>
                <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{a.name || a.email || a.id}</Text>
                <Text style={[ui.muted, { marginTop: 2 }]}>{a.email || '-'} • {a.role} • {a.status || '-'}</Text>
              </View>
            ))}
            {admins.length === 0 ? <Text style={[ui.muted, { marginTop: 8 }]}>لا يوجد مشرفون.</Text> : null}
          </View>

          <View style={ui.card}>
            <Text style={ui.h2}>مفاتيح app_config ({listRows.length}{listTotal > listRows.length ? ` من ${listTotal}` : ''})</Text>
            <Text style={[ui.label, { marginTop: 8 }]}>مفتاح جديد</Text>
            <TextInput style={ui.input} placeholder="key" placeholderTextColor={C.textMuted} value={newKey.key} onChangeText={(v) => setNewKey((k) => ({ ...k, key: v }))} />
            <TextInput style={[ui.input, ui.inputMultiline]} multiline placeholder='value (JSON أو نص)' placeholderTextColor={C.textMuted} value={newKey.value} onChangeText={(v) => setNewKey((k) => ({ ...k, value: v }))} />
            <Pressable onPress={addConfigRow} disabled={busy} style={ui.btnGhost}><Text style={ui.btnGhostText}>إضافة / تحديث</Text></Pressable>
          </View>

          <View style={ui.card}>
            <Text style={ui.h2}>الخصوصية</Text>
            <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} accessibilityRole="link" style={{ paddingVertical: 10 }}>
              <Text style={[ui.gold, { textAlign: 'center' }]}>سياسة الخصوصية</Text>
            </Pressable>
            <Text style={[ui.muted, { textAlign: 'center' }]}>{PRIVACY_URL}</Text>
          </View>
        </>
      ) : null}

      {loading ? <ActivityIndicator color={C.gold400} /> : null}
      </>
      )}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={C.gold400} style={{ marginTop: 12 }} /> : (listRows.length < listTotal ? (
        <Pressable onPress={loadMore} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]}><Text style={ui.smallBtnText}>تحميل المزيد ({Math.max(0, listTotal - listRows.length)} متبقي)</Text></Pressable>
      ) : null)}
    />
  );
}
