import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { fmtDate, requireAdmin, showError } from '../lib/adminApi';
import { getSupabase } from '../lib/supabaseClient';
import { useLiveRefresh } from '../lib/useLive';
import { useCachedQuery, usePagedList } from '../lib/useQuery';
import { ui, C } from '../lib/ui';
import { ErrorState } from '../lib/StatusNotice';

const STATUS = {
  green: { color: C.success, label: 'سليم' },
  amber: { color: C.warning, label: 'يحتاج انتباه' },
  red: { color: C.danger, label: 'خطأ' },
};
const RUN_LABELS = {
  auto_ingest: 'جلب المصادر (auto-ingest)',
  worker: 'طابور النشر والإشعارات (worker)',
  cleanup: 'التنظيف الدوري (cleanup)',
};
const PAGE_SIZE = 20;

function Dot({ status }) {
  const s = STATUS[status] || STATUS.amber;
  return <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: s.color, marginLeft: 8 }} />;
}

async function fetchHealth() {
  const sb = getSupabase();
  const [h, r, phRes] = await Promise.all([
    sb.rpc('system_health'),
    sb.from('automation_runs').select('*').order('started_at', { ascending: false }).limit(12),
    sb.rpc('publish_health').catch(() => ({ data: null })),
  ]);
  if (h.error) throw new Error(h.error.message);
  if (r.error) throw new Error(r.error.message);
  let ph = null;
  if (!phRes?.error && phRes?.data) ph = phRes.data;
  if (!ph) {
    try {
      const cfg = await sb.from('app_config').select('value').eq('key', 'publish_health').maybeSingle();
      if (cfg?.data?.value && typeof cfg.data.value === 'object') ph = { ok: true, ...cfg.data.value };
    } catch { /* optional */ }
  }
  return { health: h.data || null, runs: r.data || [], publishHealth: ph };
}

export default function HealthScreen() {
  const [busy, setBusy] = useState(null);

  const hq = useCachedQuery('health:overview', fetchHealth, { ttl: 10000, screen: 'health' });
  const health = hq.data?.health || null;
  const runs = hq.data?.runs || [];
  const publishHealth = hq.data?.publishHealth || null;
  const loadError = hq.error;

  const fetchJobsPage = useCallback(async ({ offset, limit }) => {
    const { data, error, count } = await getSupabase().from('system_jobs')
      .select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;
    return { items: data || [], total: count ?? (data || []).length };
  }, []);
  const jobsList = usePagedList('health:jobs', fetchJobsPage, { pageSize: PAGE_SIZE, screen: 'health_jobs' });
  const { items: jobs, total: jobsTotal, loading: jobsLoading, loadingMore, reload: reloadJobs, loadMore } = jobsList;

  const reloadAll = useCallback(() => { hq.reload(); reloadJobs(); }, [hq, reloadJobs]);
  useLiveRefresh(() => reloadAll(), ['system_jobs', 'automation_runs', 'app_config', 'ingest_sources', 'notifications'], { pollMs: 60000 });

  async function runWorker() {
    setBusy('worker');
    try {
      await requireAdmin();
      const { data, error } = await getSupabase().functions.invoke('automation-worker', { body: { action: 'run', limit: 20 } });
      if (error) throw new Error(`${error.message} — انشر الدالة: supabase functions deploy automation-worker`);
      if (data?.ok === false) throw new Error(String(data.error || 'فشل تشغيل الطابور'));
      Alert.alert('تم', `أُنجز ${data.done ?? 0} · أُعيد ${data.retried ?? 0} · فشل ${data.failed ?? 0} · تُخطي ${data.skipped ?? 0}`);
      reloadAll();
    } catch (e) { showError(e); } finally { setBusy(null); }
  }

  async function toggleAutoPublish() {
    const paused = publishHealth?.auto_publish_paused === true;
    setBusy('autopublish');
    try {
      await requireAdmin();
      const sb = getSupabase();
      const { data: cur } = await sb.from('app_config').select('value').eq('key', 'automation_control').maybeSingle();
      const prev = cur?.value && typeof cur.value === 'object' ? cur.value : {};
      const value = { ...prev, auto_publish_paused: !paused, gate_auto_publish: paused, ingest_quarantine_mode: false, updated_at: new Date().toISOString() };
      const { error } = await sb.from('app_config').upsert({ key: 'automation_control', value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      if (error) throw error;
      Alert.alert('تم', paused ? 'تم تشغيل النشر التلقائي.' : 'تم إيقاف النشر التلقائي مؤقتاً — الجلب يستمر والجديد يدخل المراجعة.');
      hq.reload();
    } catch (e) { showError(e); } finally { setBusy(null); }
  }

  async function runCleanup() {
    setBusy('cleanup');
    try {
      await requireAdmin();
      const { data, error } = await getSupabase().rpc('run_cleanup_now');
      if (error) throw new Error(error.message);
      if (data?.ok === false) throw new Error(String(data.error || 'فشل التنظيف'));
      Alert.alert('تم', `نتيجة التنظيف: ${JSON.stringify(data?.result || {})}`);
      reloadAll();
    } catch (e) { showError(e); } finally { setBusy(null); }
  }

  const components = Array.isArray(health?.components) ? health.components : [];
  const errors = Array.isArray(health?.errors) ? health.errors : [];
  const audit = Array.isArray(health?.audit) ? health.audit : [];
  const runMap = health?.runs || {};
  const queue = health?.queue || {};

  const renderJob = useCallback(({ item: j }) => (
    <View style={ui.card}>
      <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{j.job_type} · {j.status}</Text>
      <Text style={[ui.muted, { marginTop: 2 }]}>محاولات {j.attempts}/{j.max_attempts} · {fmtDate(j.created_at)}</Text>
      {j.last_error ? <Text style={[ui.error, { marginTop: 2 }]}>{j.last_error}</Text> : null}
    </View>
  ), []);

  return (
    <FlatList
      style={ui.scroll}
      contentContainerStyle={ui.content}
      data={jobs}
      keyExtractor={(j) => String(j.id)}
      renderItem={renderJob}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={7}
      removeClippedSubviews
      onEndReached={loadMore}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={(
        <View>
          <View style={ui.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={ui.title}>المراقبة والصحة</Text>
              <Text style={[ui.muted, { marginTop: 4 }]}>فحص موحد لكل المكونات — يتحدث تلقائياً</Text>
              {health?.generated_at ? <Text style={[ui.muted, { marginTop: 2 }]}>آخر فحص: {fmtDate(health.generated_at)}</Text> : null}
            </View>
            <Pressable onPress={reloadAll} style={ui.smallBtn}><Text style={ui.smallBtnText}>{hq.refreshing ? '...' : 'تحديث'}</Text></Pressable>
          </View>
          <ErrorState message={loadError} onRetry={reloadAll} />
          {loadError && health ? <View style={ui.card}><Text style={{ color: C.warning, fontSize: 12, fontWeight: '700', textAlign: 'right' }}>لا يوجد اتصال — تُعرض بيانات محفوظة. سيُحدَّث تلقائياً عند عودة الشبكة.</Text></View> : null}
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <Pressable onPress={runWorker} disabled={!!busy} style={ui.btnGold}><Text style={ui.btnGoldText}>{busy === 'worker' ? '...' : 'معالجة الطابور الآن'}</Text></Pressable>
            <Pressable onPress={runCleanup} disabled={!!busy} style={ui.smallBtn}><Text style={ui.smallBtnText}>{busy === 'cleanup' ? '...' : 'تشغيل التنظيف الآن'}</Text></Pressable>
          </View>
          <View style={[ui.card, { borderColor: publishHealth?.stalled ? C.danger : C.success }]}>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <Text style={{ color: publishHealth?.stalled ? C.danger : C.textTitle, fontWeight: '800', fontSize: 14 }}>
                {publishHealth?.stalled ? 'تحذير: النشر متوقف أو متأخر' : 'صحة النشر — سليمة'}
              </Text>
              <Text style={{ color: publishHealth?.auto_publish_paused ? C.warning : C.success, fontSize: 11, fontWeight: '800' }}>
                النشر التلقائي: {publishHealth?.auto_publish_paused ? 'موقوف' : 'مفعّل'}
              </Text>
            </View>
            {(publishHealth?.alerts || []).map((a, i) => (
              <Text key={i} style={[ui.error, { marginTop: 4 }]}>• {String(a)}</Text>
            ))}
            {(publishHealth?.sections || []).map((s) => {
              const st = STATUS[s.status] || STATUS.amber;
              return (
                <View key={s.key} style={[ui.row, { borderBottomWidth: 1, borderBottomColor: C.cardBorder }]}>
                  <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{s.label}</Text>
                    <Text style={{ color: st.color, fontSize: 11, fontWeight: '800' }}>{st.label}</Text>
                  </View>
                  <Text style={[ui.muted, { marginTop: 2 }]}>آخر نشر ناجح: {s.last_published_at ? fmtDate(s.last_published_at) : 'لا يوجد'} • منشور: {s.active_count ?? 0}</Text>
                </View>
              );
            })}
            {!publishHealth ? <Text style={[ui.muted, { marginTop: 4 }]}>لا توجد بيانات صحة نشر بعد — طبّق ترحيل v6.36.3 أو شغّل الجلب مرة واحدة.</Text> : null}
            {publishHealth?.last_ingest_error ? <Text style={[ui.error, { marginTop: 4 }]}>آخر خطأ جلب: {String(publishHealth.last_ingest_error)}</Text> : null}
            <Pressable onPress={toggleAutoPublish} disabled={!!busy} style={[publishHealth?.auto_publish_paused ? ui.btnGold : ui.warnBtn, { marginTop: 10 }]}>
              <Text style={publishHealth?.auto_publish_paused ? ui.btnGoldText : ui.warnBtnText}>
                {busy === 'autopublish' ? '...' : publishHealth?.auto_publish_paused ? 'تشغيل النشر التلقائي' : 'إيقاف النشر التلقائي مؤقتاً'}
              </Text>
            </Pressable>
          </View>
          {hq.loading && !health ? <ActivityIndicator color={C.gold400} /> : null}
          {health ? (
            <>
              <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
                <View style={ui.statCard}><Text style={ui.statLabel}>مهام معلقة</Text><Text style={[ui.statValue, { color: C.warning }]}>{queue.pending ?? 0}</Text></View>
                <View style={ui.statCard}><Text style={ui.statLabel}>قيد التنفيذ</Text><Text style={ui.statValue}>{queue.running ?? 0}</Text></View>
                <View style={ui.statCard}><Text style={ui.statLabel}>فاشلة</Text><Text style={[ui.statValue, { color: C.danger }]}>{queue.failed ?? 0}</Text></View>
                <View style={ui.statCard}><Text style={ui.statLabel}>تمت بنجاح</Text><Text style={[ui.statValue, { color: C.success }]}>{queue.done ?? 0}</Text></View>
                <View style={ui.statCard}><Text style={ui.statLabel}>طلبات عالقة +7 أيام</Text><Text style={[ui.statValue, { color: C.warning }]}>{health.stale_pending ?? 0}</Text></View>
              </View>
              {components.map((c) => {
                const s = STATUS[c.status] || STATUS.amber;
                return (
                  <View key={c.key} style={[ui.card, { borderColor: s.color }]}>
                    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', flex: 1 }}>
                        <Dot status={c.status} />
                        <Text style={{ color: C.textTitle, fontWeight: '800', fontSize: 14 }}>{c.label}</Text>
                      </View>
                      <Text style={{ color: s.color, fontSize: 11, fontWeight: '800' }}>{s.label}</Text>
                    </View>
                    <Text style={[ui.body, { marginTop: 6 }]}>{c.detail || '—'}</Text>
                    {c.at ? <Text style={[ui.muted, { marginTop: 2 }]}>آخر تحديث: {fmtDate(c.at)}</Text> : null}
                  </View>
                );
              })}
              <View style={ui.card}>
                <Text style={ui.h2}>آخر تشغيل لكل أتمتة</Text>
                {Object.keys(RUN_LABELS).map((key) => {
                  const run = runMap[key];
                  const color = run ? (run.status === 'error' ? C.danger : run.status === 'warning' ? C.warning : C.success) : C.textMuted;
                  return (
                    <View key={key} style={[ui.row, { borderBottomWidth: 1, borderBottomColor: C.cardBorder }]}>
                      <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{RUN_LABELS[key]}</Text>
                      <Text style={[ui.muted, { marginTop: 2 }]}>{run ? `${fmtDate(run.started_at)} · ${run.status}` : 'لم يُشغَّل بعد'}</Text>
                      {run?.error ? <Text style={[ui.error, { marginTop: 2 }]}>{run.error}</Text> : null}
                      <Text style={{ color, fontSize: 11, fontWeight: '800', marginTop: 2 }}>{run ? (run.status === 'error' ? 'خطأ' : run.status === 'warning' ? 'تحذير' : 'سليم') : 'لم يبدأ'}</Text>
                    </View>
                  );
                })}
              </View>
              <View style={ui.card}>
                <Text style={ui.h2}>آخر الأخطاء</Text>
                {errors.length === 0 ? <Text style={ui.ok}>لا توجد أخطاء مسجلة — كل المكونات سليمة.</Text> : null}
                {errors.map((e, i) => (
                  <View key={i} style={[ui.row, { borderBottomWidth: 1, borderBottomColor: C.cardBorder }]}>
                    <Text style={{ color: C.danger, fontWeight: '700', textAlign: 'right' }}>{e.source} — {e.text}</Text>
                    <Text style={[ui.muted, { marginTop: 2 }]}>{e.at ? fmtDate(e.at) : '—'}</Text>
                  </View>
                ))}
              </View>
              <View style={ui.card}>
                <Text style={ui.h2}>سجل التدقيق (آخر الإجراءات الحساسة)</Text>
                {audit.length === 0 ? <Text style={ui.muted}>لا توجد إجراءات مسجلة بعد.</Text> : null}
                {audit.map((a) => (
                  <View key={a.id} style={[ui.row, { borderBottomWidth: 1, borderBottomColor: C.cardBorder }]}>
                    <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{a.action} · {a.entity_type || ''}</Text>
                    <Text style={[ui.muted, { marginTop: 2 }]}>{a.actor_email || 'نظام/خدمة'} · {fmtDate(a.at)}</Text>
                  </View>
                ))}
              </View>
              <View style={ui.card}>
                <Text style={ui.h2}>سجل التشغيل الأخير</Text>
                {runs.length === 0 ? <Text style={ui.muted}>لم يُسجَّل أي تشغيل بعد.</Text> : null}
                {runs.map((r) => (
                  <View key={r.id} style={[ui.row, { borderBottomWidth: 1, borderBottomColor: C.cardBorder }]}>
                    <Text style={{ color: C.textTitle, fontWeight: '700', textAlign: 'right' }}>{RUN_LABELS[r.run_type] || r.run_type} · {r.status}</Text>
                    <Text style={[ui.muted, { marginTop: 2 }]}>{fmtDate(r.started_at)}</Text>
                    {r.error ? <Text style={[ui.error, { marginTop: 2 }]}>{r.error}</Text> : null}
                  </View>
                ))}
              </View>
            </>
          ) : null}
          <View style={[ui.card, { paddingVertical: 10 }]}>
            <Text style={ui.h2}>طابور المهام ({jobs.length}{jobsTotal > jobs.length ? ` من ${jobsTotal}` : ''})</Text>
          </View>
          {jobsLoading && jobs.length === 0 ? <ActivityIndicator color={C.gold400} /> : null}
          {!jobsLoading && jobs.length === 0 ? <View style={ui.card}><Text style={ui.muted}>الطابور فارغ — لا مهام معلقة.</Text></View> : null}
        </View>
      )}
      ListFooterComponent={loadingMore ? <ActivityIndicator color={C.gold400} style={{ marginTop: 12 }} /> : (jobs.length < jobsTotal ? (
        <Pressable onPress={loadMore} style={[ui.smallBtn, { justifyContent: 'center', marginTop: 8 }]}><Text style={ui.smallBtnText}>تحميل المزيد ({Math.max(0, jobsTotal - jobs.length)} متبقي)</Text></Pressable>
      ) : null)}
    />
  );
}
