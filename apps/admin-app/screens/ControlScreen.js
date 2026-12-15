import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { fmtDate, nowIso, requireAdmin, showError } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';

/**
 * لوحة الكنترول — port of web AdminControl.
 * Tables: listings, app_config, followups, admin_2fa, employer_ratings,
 *         match_suggestions, publishing_logs.
 * Telegram health goes through the telegram-admin edge function (no token here).
 */
function Stat({ label, value, color }) {
  return (
    <View style={ui.statCard}>
      <Text style={ui.statLabel}>{label}</Text>
      <Text style={[ui.statValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

export default function ControlScreen() {
  const [stats, setStats] = useState(null);
  const [notices, setNotices] = useState([]);
  const [archive, setArchive] = useState([]);
  const [returning, setReturning] = useState([]);
  const [twoFa, setTwoFa] = useState(null);
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [notice, setNotice] = useState({ message: '', level: 'info' });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const count = (col, filters = []) => {
        let query = sb.from('listings').select('id', { count: 'exact', head: true });
        for (const f of filters) query = f.op === 'eq' ? query.eq(f.col, f.val) : f.op === 'in' ? query.in(f.col, f.val) : f.op === 'is' ? query.is(f.col, f.val) : query;
        return query;
      };
      const [total, pending, archived, jobs, hired, estate, sold, emarket, ads, offers, users, ratings, matches, noticeRow, archiveRows, returnRows, fa] = await Promise.all([
        count('', [{ op: 'eq', col: 'origin', val: 'user' }]),
        count('', [{ op: 'eq', col: 'origin', val: 'user' }, { op: 'eq', col: 'status', val: 'pending_review' }]),
        count('', [{ op: 'eq', col: 'origin', val: 'user' }, { op: 'eq', col: 'status', val: 'archived' }]),
        count('', [{ op: 'eq', col: 'status', val: 'active' }, { op: 'eq', col: 'category', val: 'jobs' }]),
        count('', [{ op: 'eq', col: 'status', val: 'hired' }, { op: 'eq', col: 'category', val: 'jobs' }]),
        count('', [{ op: 'eq', col: 'status', val: 'active' }, { op: 'in', col: 'category', val: ['real_estate', 'realestate'] }]),
        count('', [{ op: 'eq', col: 'status', val: 'sold' }, { op: 'in', col: 'category', val: ['real_estate', 'realestate'] }]),
        count('', [{ op: 'eq', col: 'status', val: 'active' }, { op: 'in', col: 'category', val: ['e_marketing', 'emarket'] }]),
        sb.from('ads').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        sb.from('offers').select('id', { count: 'exact', head: true }).eq('status', 'published'),
        sb.from('profiles').select('id', { count: 'exact', head: true }),
        sb.from('employer_ratings').select('rating').limit(5000),
        sb.from('match_suggestions').select('status').limit(5000),
        sb.from('app_config').select('value').eq('key', 'live_notices').maybeSingle(),
        sb.from('listings').select('id,title,status,category,updated_at').eq('status', 'archived').order('updated_at', { ascending: false }).limit(30),
        sb.from('followups').select('id,full_name,status,updated_at').in('status', ['converted', 'interested']).order('updated_at', { ascending: false }).limit(30),
        sb.from('admin_2fa').select('enabled,confirmed_at').maybeSingle(),
      ]);
      const all = total.count || 0;
      const pendingCount = pending.count || 0;
      const archivedCount = archived.count || 0;
      const published = Math.max(0, all - pendingCount - archivedCount);
      const ratingList = ratings.data || [];
      const avgRating = ratingList.length ? (ratingList.reduce((s, r) => s + (Number(r.rating) || 0), 0) / ratingList.length).toFixed(2) : '—';
      const matchList = matches.data || [];
      const matchBy = {};
      for (const m of matchList) matchBy[m.status] = (matchBy[m.status] || 0) + 1;
      setStats({
        total: all, pending: pendingCount, archived: archivedCount, published,
        approvalRate: all ? Math.round((published / all) * 100) : 0,
        pendingRate: all ? Math.round((pendingCount / all) * 100) : 0,
        archiveRate: all ? Math.round((archivedCount / all) * 100) : 0,
        jobs: jobs.count || 0, hired: hired.count || 0, estate: estate.count || 0, sold: sold.count || 0,
        emarket: emarket.count || 0, ads: ads.count || 0, offers: offers.count || 0, users: users.count || 0,
        ratings: ratingList.length, avgRating, matches: matchList.length, matchBy,
      });
      setNotices(Array.isArray(noticeRow.data?.value) ? noticeRow.data.value : []);
      setArchive(archiveRows.data || []);
      setReturning(returnRows.data || []);
      setTwoFa(fa.data || null);
    } catch (e) { showError(e); } finally { setLoading(false); }
  }

  async function channelHealth() {
    setHealthError('');
    try {
      const sb = getSupabase();
      const { data, error } = await sb.functions.invoke('telegram-admin', { body: { action: 'channelPush.getChannelHealth' } });
      if (error) throw new Error(error.message || 'invoke failed');
      if (data?.ok === false) throw new Error(String(data.error || 'TELEGRAM_ERROR'));
      setHealth(data);
    } catch (e) {
      setHealth(null);
      setHealthError(`TELEGRAM: ${String(e?.message || e)} — انشر الدالة: supabase functions deploy telegram-admin`);
    }
  }

  useEffect(() => { load(); }, []);

  async function publishNotice() {
    if (!notice.message.trim()) { Alert.alert('تنبيه', 'اكتب نص الإشعار'); return; }
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const next = [{ message: notice.message.trim(), level: notice.level || 'info', at: nowIso() }, ...notices].slice(0, 20);
      const { error } = await sb.from('app_config').upsert({ key: 'live_notices', value: next, updated_at: nowIso() }, { onConflict: 'key' });
      if (error) throw error;
      setNotice({ message: '', level: 'info' });
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function archiveNow() {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      const { data, error } = await sb.from('listings').update({ status: 'archived', updated_at: nowIso() }).in('status', ['sold', 'expired', 'closed']).lt('updated_at', cutoff).select('id');
      if (error) throw error;
      Alert.alert('تم', `تمت أرشفة ${(data || []).length} إعلان.`);
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function buildIndex() {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { count } = await sb.from('listings').select('id', { count: 'exact', head: true }).eq('status', 'active');
      const value = { built_at: nowIso(), public_listings: count || 0 };
      const { error } = await sb.from('app_config').upsert({ key: 'search_index', value, updated_at: nowIso() }, { onConflict: 'key' });
      if (error) throw error;
      Alert.alert('تم', `تم بناء الفهرس: ${value.public_listings} إعلان منشور.`);
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function searchIndex() {
    const q = search.trim();
    if (!q) { setResults([]); return; }
    try {
      const sb = getSupabase();
      const { data, error } = await sb.from('listings').select('id,title,category,status,city,created_at').or(`title.ilike.%${q}%,city.ilike.%${q}%`).limit(50);
      if (error) throw error;
      setResults(data || []);
    } catch (e) { showError(e); }
  }

  let userEmail = '';
  try {
    const sb = getSupabase();
    userEmail = sb?.auth?.getUser ? '' : '';
  } catch { userEmail = ''; }

  return (
    <ScrollView style={ui.scroll} contentContainerStyle={ui.content}>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>لوحة الكنترول</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>نظرة شاملة + إجراءات فورية {userEmail}</Text>
        </View>
        <Pressable onPress={load} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
      </View>

      {loading && !stats ? <ActivityIndicator color={C.gold400} /> : null}

      {stats ? (
        <View style={ui.statGrid}>
          <Stat label="إجمالي الطلبات" value={stats.total} />
          <Stat label="بانتظار المراجعة" value={stats.pending} color={C.warning} />
          <Stat label="منشورة" value={stats.published} color={C.success} />
          <Stat label="مؤرشفة" value={stats.archived} />
          <Stat label="نسبة القبول" value={`${stats.approvalRate}%`} color={C.success} />
          <Stat label="نسبة الانتظار" value={`${stats.pendingRate}%`} color={C.warning} />
          <Stat label="وظائف شاغرة" value={stats.jobs} />
          <Stat label="تم التعيين" value={stats.hired} />
          <Stat label="عقارات متاحة" value={stats.estate} />
          <Stat label="تم البيع" value={stats.sold} />
          <Stat label="تسويق إلكتروني" value={stats.emarket} />
          <Stat label="إعلانات نشطة" value={stats.ads} />
          <Stat label="عروض منشورة" value={stats.offers} />
          <Stat label="المستخدمون" value={stats.users} />
        </View>
      ) : null}

      <View style={ui.card}>
        <Text style={ui.h2}>إجراءات فورية</Text>
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
          <Pressable onPress={archiveNow} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>أرشفة القديم الآن</Text></Pressable>
          <Pressable onPress={buildIndex} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>بناء فهرس البحث</Text></Pressable>
          <Pressable onPress={channelHealth} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>فحص قناة تلغرام</Text></Pressable>
        </View>
        {health ? (
          <View style={{ marginTop: 10 }}>
            <Text style={ui.ok}>حالة القناة: {health.ok ? 'سليمة' : 'تحتاج فحصاً'}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{JSON.stringify(health).slice(0, 400)}</Text>
          </View>
        ) : null}
        {healthError ? <Text style={[ui.error, { marginTop: 10 }]}>{healthError}</Text> : null}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>إشعارات مباشرة (live notices)</Text>
        <TextInput style={ui.input} placeholder="نص الإشعار" placeholderTextColor={C.textMuted} value={notice.message} onChangeText={(v) => setNotice((n) => ({ ...n, message: v }))} />
        <TextInput style={ui.input} placeholder="المستوى: info / warn / danger" placeholderTextColor={C.textMuted} value={notice.level} onChangeText={(v) => setNotice((n) => ({ ...n, level: v }))} />
        <Pressable onPress={publishNotice} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>نشر الإشعار</Text></Pressable>
        {notices.map((n, i) => (
          <Text key={i} style={[ui.muted, { marginTop: 8 }]}>• [{n.level}] {n.message} — {fmtDate(n.at)}</Text>
        ))}
        {notices.length === 0 ? <Text style={[ui.muted, { marginTop: 8 }]}>لا توجد إشعارات مباشرة.</Text> : null}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>بحث سريع في الإعلانات</Text>
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
          <TextInput style={[ui.input, { flex: 1 }]} placeholder="عنوان أو مدينة" placeholderTextColor={C.textMuted} value={search} onChangeText={setSearch} />
          <Pressable onPress={searchIndex} style={[ui.smallBtn, { alignSelf: 'flex-start', paddingVertical: 12 }]}><Text style={ui.smallBtnText}>بحث</Text></Pressable>
        </View>
        {results.map((r) => (
          <View key={r.id} style={ui.row}>
            <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{r.title}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{r.category} • {r.city || '-'} • {r.status}</Text>
          </View>
        ))}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>آخر المؤرشف ({archive.length})</Text>
        {archive.map((r) => (
          <View key={r.id} style={ui.row}>
            <Text style={{ color: C.textTitle, fontWeight: '600', textAlign: 'right' }}>{r.title}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{r.category} • {fmtDate(r.updated_at)}</Text>
          </View>
        ))}
        {archive.length === 0 ? <Text style={ui.muted}>لا يوجد.</Text> : null}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>عملاء عائدون ({returning.length})</Text>
        {returning.map((r) => (
          <View key={r.id} style={ui.row}>
            <Text style={{ color: C.textTitle, fontWeight: '600', textAlign: 'right' }}>{r.full_name || '-'}</Text>
            <Text style={[ui.muted, { marginTop: 2 }]}>{r.status} • {fmtDate(r.updated_at)}</Text>
          </View>
        ))}
        {returning.length === 0 ? <Text style={ui.muted}>لا يوجد.</Text> : null}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>تقييمات جهات العمل</Text>
        <Text style={[ui.body, { marginTop: 4 }]}>عدد التقييمات: {stats?.ratings ?? '—'} • المتوسط: {stats?.avgRating ?? '—'}</Text>
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>المطابقة</Text>
        <Text style={[ui.body, { marginTop: 4 }]}>إجمالي الاقتراحات: {stats?.matches ?? '—'}</Text>
        {stats?.matchBy ? Object.entries(stats.matchBy).map(([k, v]) => (
          <Text key={k} style={[ui.muted, { marginTop: 2 }]}>{k}: {v}</Text>
        )) : null}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>التحقق بخطوتين</Text>
        <Text style={[ui.body, { marginTop: 4 }]}>الحالة: {twoFa?.enabled ? 'مفعّل' : 'غير مفعّل'} {twoFa?.confirmed_at ? `• ${fmtDate(twoFa.confirmed_at)}` : ''}</Text>
        <Text style={[ui.muted, { marginTop: 4 }]}>لإدارة 2FA افتح شاشة التحقق بخطوتين من صفحة الدخول.</Text>
      </View>
    </ScrollView>
  );
}
