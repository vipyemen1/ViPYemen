import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { fmtDate, nowIso, requireAdmin, showError } from '../lib/adminApi';
import { setAppConfig } from '../lib/appConfig';
import { getSupabase } from '../lib/supabaseClient';
import { Icon } from '../lib/icons';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';
import { useLiveRefresh } from '../lib/useLive';

/**
 * لوحة الكنترول — port of web AdminControl.
 * Tables: listings, app_config, followups, employer_ratings,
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
  const [suggestions, setSuggestions] = useState([]);
  const [ratingRows, setRatingRows] = useState([]);
  const [ratingDraft, setRatingDraft] = useState({ key: '', name: '', rating: '5', note: '' });
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [notice, setNotice] = useState({ message: '', level: 'info' });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const sb = getSupabase();
      const count = (col, filters = []) => {
        let query = sb.from('listings').select('id', { count: 'exact', head: true });
        for (const f of filters) query = f.op === 'eq' ? query.eq(f.col, f.val) : f.op === 'in' ? query.in(f.col, f.val) : f.op === 'is' ? query.is(f.col, f.val) : query;
        return query;
      };
      const [total, pending, archived, jobs, hired, estate, sold, emarket, ads, offers, users, controlStats, noticeRow, archiveRows, returnRows, ratingData, suggestionData] = await Promise.all([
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
        sb.rpc('admin_control_stats').then((r) => r?.data || null).catch(() => null),
        sb.from('app_config').select('value').eq('key', 'live_notices').maybeSingle(),
        sb.from('listings').select('id,title,status,category,updated_at').eq('status', 'archived').order('updated_at', { ascending: false }).limit(30),
        sb.from('followups').select('id,full_name,status,updated_at').in('status', ['converted', 'interested']).order('updated_at', { ascending: false }).limit(30),
        sb.from('employer_ratings').select('*').order('created_at', { ascending: false }).limit(100),
        sb.from('match_suggestions').select('*').order('created_at', { ascending: false }).limit(100),
      ]);
      const all = total.count || 0;
      const pendingCount = pending.count || 0;
      const archivedCount = archived.count || 0;
      const published = Math.max(0, all - pendingCount - archivedCount);
      const avgRating = controlStats?.ratings_avg != null ? String(controlStats.ratings_avg) : '—';
      const matchBy = controlStats?.matches_by_status || {};
      setStats({
        total: all, pending: pendingCount, archived: archivedCount, published,
        approvalRate: all ? Math.round((published / all) * 100) : 0,
        pendingRate: all ? Math.round((pendingCount / all) * 100) : 0,
        archiveRate: all ? Math.round((archivedCount / all) * 100) : 0,
        jobs: jobs.count || 0, hired: hired.count || 0, estate: estate.count || 0, sold: sold.count || 0,
        emarket: emarket.count || 0, ads: ads.count || 0, offers: offers.count || 0, users: users.count || 0,
        ratings: Number(controlStats?.ratings_total) || 0, avgRating, matches: Number(controlStats?.matches_total) || 0, matchBy,
      });
      setNotices(Array.isArray(noticeRow.data?.value) ? noticeRow.data.value : []);
      setArchive(archiveRows.data || []);
      setReturning(returnRows.data || []);
      setRatingRows(ratingData.data || []);
      const sRows = suggestionData.data || [];
      const ids = [...new Set(sRows.flatMap((r) => [r.listing_id, r.candidate_id]).filter(Boolean))];
      const titleById = {};
      if (ids.length) {
        const { data: ls } = await sb.from('listings').select('id,title,city,status').in('id', ids);
        for (const l of ls || []) titleById[l.id] = l;
      }
      setSuggestions(sRows.map((r) => ({
        ...r,
        scorePct: Number(r.score) <= 1 ? Math.round(Number(r.score) * 100) : Math.round(Number(r.score) || 0),
        requestTitle: titleById[r.listing_id]?.title || '—',
        candidateTitle: titleById[r.candidate_id]?.title || '—',
        city: titleById[r.listing_id]?.city || titleById[r.candidate_id]?.city || '',
      })).sort((a, b) => b.scorePct - a.scorePct));
      setLoadError('');
    } catch (e) { setLoadError(String(e?.message || e)); } finally { setLoading(false); }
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
  useLiveRefresh(load, ['listings', 'ads', 'offers', 'notifications', 'app_config', 'followups']);

  async function publishNotice() {
    if (!notice.message.trim()) { Alert.alert('تنبيه', 'اكتب نص الإشعار'); return; }
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const next = [{ message: notice.message.trim(), level: notice.level || 'info', at: nowIso() }, ...notices].slice(0, 20);
      const { error } = await setAppConfig(sb, 'live_notices', next);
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
      const { error } = await setAppConfig(sb, 'search_index', value);
      if (error) throw error;
      Alert.alert('تم', `تم بناء الفهرس: ${value.public_listings} إعلان منشور.`);
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function runMatchNow() {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { data: listings, error } = await sb.from('listings').select('id,title,category,city').in('status', ['active', 'published']).limit(100);
      if (error) throw error;
      const rows = [];
      for (const l of listings || []) {
        for (const m of listings || []) {
          if (l.id === m.id || l.category !== m.category) continue;
          if (l.city && m.city && l.city !== m.city) continue;
          rows.push({ listing_id: l.id, candidate_id: m.id, kind: l.category === 'jobs' ? 'job' : l.category === 'real_estate' ? 'property' : 'product', score: l.city && m.city ? 0.9 : 0.6, status: 'suggested' });
          if (rows.length >= 200) break;
        }
        if (rows.length >= 200) break;
      }
      if (rows.length) {
        const { error: e2 } = await sb.from('match_suggestions').insert(rows);
        if (e2) throw e2;
      }
      Alert.alert('تم', `تم إنشاء ${rows.length} اقتراح مطابقة.`);
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function setSuggestionStatus(row, status) {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { error } = await sb.from('match_suggestions').update({ status, updated_at: nowIso() }).eq('id', row.id);
      if (error) throw error;
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function addRating() {
    if (!ratingDraft.key.trim()) { Alert.alert('تنبيه', 'معرّف جهة العمل مطلوب'); return; }
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { error } = await sb.from('employer_ratings').insert({
        employer_key: ratingDraft.key.trim(), employer_name: ratingDraft.name.trim() || null,
        rating: Math.max(1, Math.min(5, Number(ratingDraft.rating) || 1)), note: ratingDraft.note.trim() || null,
      });
      if (error) throw error;
      setRatingDraft({ key: '', name: '', rating: '5', note: '' });
      await load();
    } catch (e) { showError(e); } finally { setBusy(false); }
  }

  async function recalcRatings() {
    setBusy(true);
    try {
      await requireAdmin();
      const sb = getSupabase();
      const by = {};
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from('employer_ratings').select('employer_key,rating').range(from, from + 999);
        if (error) throw error;
        if (!data || !data.length) break;
        for (const r of data) {
        const k = r.employer_key;
          by[k] = by[k] || { count: 0, sum: 0 };
          by[k].count += 1; by[k].sum += Number(r.rating) || 0;
        }
        if (data.length < 1000) break;
      }
      const out = {};
      for (const k of Object.keys(by)) out[k] = { count: by[k].count, avg: by[k].sum / by[k].count };
      const { error: e2 } = await setAppConfig(sb, 'employer_ratings', out);
      if (e2) throw e2;
      Alert.alert('تم', `تمت إعادة حساب ${Object.keys(out).length} جهة عمل.`);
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

  const renderSuggestion = useCallback(({ item: s }) => (
    <View style={ui.card}>
      <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{s.scorePct}% — {s.requestTitle} ↔ {s.candidateTitle}</Text>
      <Text style={[ui.muted, { marginTop: 2 }]}>{s.status} • {s.kind || '-'} {s.city ? `• ${s.city}` : ''}</Text>
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        <Pressable onPress={() => setSuggestionStatus(s, 'accepted')} disabled={busy} style={ui.successBtn}><Text style={ui.successBtnText}>قبول</Text></Pressable>
        <Pressable onPress={() => setSuggestionStatus(s, 'contacted')} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>تم التواصل</Text></Pressable>
        <Pressable onPress={() => setSuggestionStatus(s, 'rejected')} disabled={busy} style={ui.warnBtn}><Text style={ui.warnBtnText}>رفض</Text></Pressable>
      </View>
    </View>
  ), [busy]);

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={ui.content}
      data={suggestions}
      keyExtractor={(item) => String(item.id)}
      renderItem={renderSuggestion}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      removeClippedSubviews
      ListHeaderComponent={(
        <>
      <View style={ui.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={ui.title}>لوحة الكنترول</Text>
          <Text style={[ui.muted, { marginTop: 4 }]}>نظرة شاملة + إجراءات فورية {userEmail}</Text>
        </View>
        <Pressable onPress={load} style={ui.smallBtn}><Text style={ui.smallBtnText}>{loading ? '...' : 'تحديث'}</Text></Pressable>
      </View>

      <ErrorState message={loadError} onRetry={load} />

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
        <Text style={ui.label}>معرّف جهة العمل (هاتف/مفتاح)</Text>
        <TextInput style={ui.input} value={ratingDraft.key} onChangeText={(v) => setRatingDraft((d) => ({ ...d, key: v }))} />
        <Text style={ui.label}>اسم جهة العمل</Text>
        <TextInput style={ui.input} value={ratingDraft.name} onChangeText={(v) => setRatingDraft((d) => ({ ...d, name: v }))} />
        <Text style={ui.label}>التقييم (1-5)</Text>
        <TextInput style={ui.input} keyboardType="numeric" value={ratingDraft.rating} onChangeText={(v) => setRatingDraft((d) => ({ ...d, rating: v }))} />
        <Text style={ui.label}>ملاحظة</Text>
        <TextInput style={ui.input} value={ratingDraft.note} onChangeText={(v) => setRatingDraft((d) => ({ ...d, note: v }))} />
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
          <Pressable onPress={addRating} disabled={busy} style={ui.btnGold}><Text style={ui.btnGoldText}>إضافة تقييم</Text></Pressable>
          <Pressable onPress={recalcRatings} disabled={busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>إعادة حساب المتوسطات</Text></Pressable>
        </View>
        {ratingRows.map((r) => (
          <Text key={r.id} style={[ui.muted, { marginTop: 6 }]}>• {r.employer_name || r.employer_key} — {r.rating}/5 {r.note ? `— ${r.note}` : ''} {r.created_at ? `— ${fmtDate(r.created_at)}` : ''}</Text>
        ))}
        {ratingRows.length === 0 ? <Text style={[ui.muted, { marginTop: 6 }]}>لا توجد تقييمات.</Text> : null}
      </View>

      <View style={ui.card}>
        <Text style={ui.h2}>المطابقة</Text>
        <Text style={[ui.body, { marginTop: 4 }]}>إجمالي الاقتراحات: {stats?.matches ?? '—'}</Text>
        {stats?.matchBy ? Object.entries(stats.matchBy).map(([k, v]) => (
          <Text key={k} style={[ui.muted, { marginTop: 2 }]}>{k}: {v}</Text>
        )) : null}
        <Pressable onPress={runMatchNow} disabled={busy} style={[ui.btnGold, { marginTop: 10 }]}><Text style={ui.btnGoldText}>تشغيل المطابقة الآن</Text></Pressable>
        {suggestions.length === 0 ? <Text style={[ui.muted, { marginTop: 6 }]}>لا توجد اقتراحات.</Text> : null}
      </View>
        </>
      )}
    />
  );
}
