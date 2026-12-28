// @ts-nocheck — v6.31.0 unified monitoring screen (web admin)
// One screen: DB, realtime, bot/channel, sources, last run of each automation,
// queue, last errors and audit trail. Green / red / amber per component.
import { useEffect, useState } from "react";
import { Button, Spinner, StatCard } from "@/components/ui";
import { api } from "@/lib/api";
import { useMutation, useQuery_experimental } from "@/lib/backendShim";
import { formatDateTime, timeAgo } from "@/lib/utils";

const COLORS: Record<string, { dot: string; border: string; text: string; label: string }> = {
  green: { dot: "bg-emerald-400", border: "border-emerald-500/40", text: "text-emerald-300", label: "سليم" },
  amber: { dot: "bg-amber-400", border: "border-amber-500/40", text: "text-amber-300", label: "يحتاج انتباه" },
  red: { dot: "bg-rose-500", border: "border-rose-500/40", text: "text-rose-300", label: "خطأ" },
};

const RUN_LABELS: Record<string, string> = {
  auto_ingest: "جلب المصادر (auto-ingest)",
  worker: "طابور النشر والإشعارات (worker)",
  cleanup: "التنظيف الدوري (cleanup)",
};

export function AdminHealth({ token }: { token: string }) {
  const [tick, setTick] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const healthQuery = useQuery_experimental({ query: api.system.health, args: { token, tick } });
  const runsQuery = useQuery_experimental({ query: api.system.listRuns, args: { token, tick, limit: 12 } });
  const jobsQuery = useQuery_experimental({ query: api.system.listJobs, args: { token, tick, limit: 12 } });
  const runJobs = useMutation(api.system.runJobs);
  const runCleanup = useMutation(api.system.runCleanup);
  const setAutoPublish = useMutation(api.system.setAutoPublish);

  // Auto refresh every 15 seconds; realtime subscriptions in the shim also refresh.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setTick((v) => v + 1);
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  async function act(key: string, work: () => Promise<any>, label: string) {
    setBusy(key); setMessage("");
    try {
      const res = await work();
      const summary = res && typeof res === "object"
        ? `تم — أُنجز ${res.done ?? 0}، أُعيد ${res.retried ?? 0}، فشل ${res.failed ?? 0}`
        : "";
      setMessage(`${label} ✓ ${res?.claimed !== undefined ? summary : ""}`);
      setTick((v) => v + 1);
    } catch (e: any) {
      setMessage(`${label} — ${e?.message || "فشل التنفيذ"}`);
    } finally { setBusy(null); }
  }

  const health = healthQuery.status === "success" ? healthQuery.data : null;
  const runs = runsQuery.status === "success" ? runsQuery.data || [] : [];
  const jobs = jobsQuery.status === "success" ? jobsQuery.data || [] : [];
  const components = Array.isArray(health?.components) ? health.components : [];
  const errors = Array.isArray(health?.errors) ? health.errors : [];
  const audit = Array.isArray(health?.audit) ? health.audit : [];
  const failedJobs = Array.isArray(health?.failed_jobs) ? health.failed_jobs : [];
  const counts = health?.runs || {};
  const publishHealth = health?.publish_health || null;
  const publishSections = Array.isArray(publishHealth?.sections) ? publishHealth.sections : [];
  const publishAlerts = Array.isArray(publishHealth?.alerts) ? publishHealth.alerts : [];
  const autoPaused = publishHealth?.auto_publish_paused === true;

  async function toggleAutoPublish() {
    await act("autopublish", () => setAutoPublish({ token, enabled: autoPaused }), autoPaused ? "تشغيل النشر التلقائي" : "إيقاف النشر التلقائي مؤقتاً");
  }

  return (
    <div className="space-y-5">
      <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h3 className="text-sm font-extrabold text-cream">مراقبة صحة المنظومة</h3>
          <p className="mt-1 text-[11px] text-ink-300">
            فحص موحّد لكل المكوّنات — يتحدث تلقائياً كل 15 ثانية. آخر فحص:{" "}
            {health?.generated_at ? formatDateTime(health.generated_at) : "—"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => setTick((v) => v + 1)}>تحديث الآن</Button>
          <Button variant="gold" loading={busy === "jobs"} onClick={() => act("jobs", () => runJobs({ token, limit: 20 }), "معالجة الطابور")}>
            معالجة الطابور الآن
          </Button>
          <Button variant="ghost" loading={busy === "cleanup"} onClick={() => act("cleanup", () => runCleanup({ token }), "التنظيف الدوري")}>
            تشغيل التنظيف الآن
          </Button>
        </div>
      </div>

      {message && <div className="rounded-xl border border-gold-500/30 bg-gold-500/10 px-3 py-2 text-xs font-bold text-gold-300">{message}</div>}

      {healthQuery.status === "pending" && (
        <div className="flex justify-center py-10 text-gold-400"><Spinner className="h-8 w-8" /></div>
      )}
      {healthQuery.status === "error" && (
        <div className="card-surface border-rose-500/40 p-4 text-sm font-bold text-rose-300" role="alert">
          تعذّر تحميل حالة النظام: {healthQuery.error?.message || "خطأ غير معروف"}
          <div className="mt-2 text-[11px] font-normal text-ink-300">
            تأكد من تطبيق ترحيل 20261222000000_v6311_integrated_system.sql (يضيف system_health).
          </div>
        </div>
      )}

      {health && (
        <>
          {/* v6.36.3: publishing health — never a silent stop */}
          <div className={`card-surface border p-4 ${publishHealth?.stalled ? "border-rose-500/50" : "border-emerald-500/30"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={`text-sm font-extrabold ${publishHealth?.stalled ? "text-rose-300" : "text-cream"}`}>
                {publishHealth?.stalled ? "تحذير: النشر متوقف أو متأخر" : "صحة النشر — سليمة"}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-[10px] font-black ${autoPaused ? "text-amber-300" : "text-emerald-300"}`}>
                  النشر التلقائي: {autoPaused ? "موقوف بمفتاح الإدارة" : "مفعّل"}
                </span>
                <Button variant={autoPaused ? "gold" : "ghost"} loading={busy === "autopublish"} onClick={toggleAutoPublish}>
                  {autoPaused ? "تشغيل النشر التلقائي" : "إيقاف النشر التلقائي مؤقتاً"}
                </Button>
              </div>
            </div>
            {publishAlerts.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pe-5 text-[11px] font-bold text-rose-300">
                {publishAlerts.map((a: any, i: number) => <li key={i}>{String(a)}</li>)}
              </ul>
            )}
            {publishSections.length > 0 ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                {publishSections.map((s: any) => {
                  const st = COLORS[s.status] || COLORS.amber;
                  return (
                    <div key={s.key} className={`rounded-xl border ${st.border} bg-ink-800/40 px-3 py-2`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-bold text-cream">{s.label}</span>
                        <span className={`text-[10px] font-black ${st.text}`}>{st.label}</span>
                      </div>
                      <p className="mt-1 text-[10px] text-ink-300">آخر نشر ناجح: {s.last_published_at ? formatDateTime(s.last_published_at) : "لا يوجد"}</p>
                      <p className="text-[10px] text-ink-400">منشور حالياً: {s.active_count ?? 0}</p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2 text-[11px] text-ink-300">
                لا توجد بيانات صحة نشر بعد — طبّق ترحيل v6.36.3 أو شغّل الجلب مرة واحدة.
                {publishHealth?.last_ingest_at ? ` آخر جلب: ${formatDateTime(publishHealth.last_ingest_at)}` : ""}
              </p>
            )}
            {publishHealth?.last_ingest_error && <p className="mt-2 text-[10px] text-rose-300">آخر خطأ جلب: {String(publishHealth.last_ingest_error)}</p>}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {components.map((c: any) => {
              const style = COLORS[c.status] || COLORS.amber;
              return (
                <div key={c.key} className={`card-surface border ${style.border} p-4`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[13px] font-extrabold text-cream">
                      <span className={`h-3 w-3 shrink-0 rounded-full ${style.dot}`} />
                      {c.label}
                    </span>
                    <span className={`text-[10px] font-black ${style.text}`}>{style.label}</span>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-300">{c.detail || "—"}</p>
                  {c.at && <p className="mt-1 text-[10px] text-ink-500">آخر تحديث: {formatDateTime(c.at)}</p>}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatCard label="مهام معلّقة" value={health.queue?.pending ?? 0} accent="amber" />
            <StatCard label="قيد التنفيذ" value={health.queue?.running ?? 0} />
            <StatCard label="مهام فاشلة" value={health.queue?.failed ?? 0} accent="rose" />
            <StatCard label="تمت بنجاح" value={health.queue?.done ?? 0} accent="emerald" />
            <StatCard label="طلبات عالقة +7 أيام" value={health.stale_pending ?? 0} accent="amber" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card-surface p-4">
              <h3 className="mb-3 text-sm font-extrabold text-cream">آخر تشغيل لكل أتمتة</h3>
              <div className="space-y-2">
                {Object.keys(RUN_LABELS).map((key) => {
                  const run = counts[key];
                  const ok = run && run.status === "ok";
                  const bad = run && run.status === "error";
                  return (
                    <div key={key} className="flex items-start justify-between gap-2 rounded-xl border border-ink-700/50 bg-ink-800/40 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[12px] font-bold text-cream">{RUN_LABELS[key]}</p>
                        <p className="mt-0.5 text-[10px] text-ink-400">
                          {run ? `${formatDateTime(run.started_at)} · ${run.summary?.inserted !== undefined ? `جديد ${run.summary.inserted}` : run.summary?.done !== undefined ? `أُنجز ${run.summary.done}` : run.status}` : "لم يُشغَّل بعد"}
                        </p>
                        {run?.error && <p className="mt-0.5 text-[10px] text-rose-300">{run.error}</p>}
                      </div>
                      <span className={`shrink-0 text-[10px] font-black ${bad ? "text-rose-300" : ok ? "text-emerald-300" : "text-amber-300"}`}>
                        {run ? (bad ? "خطأ" : ok ? "سليم" : "تحذير") : "لم يبدأ"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card-surface p-4">
              <h3 className="mb-3 text-sm font-extrabold text-cream">آخر الأخطاء</h3>
              <div className="space-y-2">
                {errors.length === 0 && <p className="text-[11px] text-emerald-300">لا توجد أخطاء مسجلة — كل المكوّنات سليمة.</p>}
                {errors.map((e: any, i: number) => (
                  <div key={i} className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px]">
                    <p className="font-bold text-rose-200">{e.source} — {e.text}</p>
                    <p className="mt-0.5 text-[10px] text-ink-400">{e.at ? formatDateTime(e.at) : "—"}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card-surface p-4">
              <h3 className="mb-3 text-sm font-extrabold text-cream">طابور المهام (آخر 12)</h3>
              <div className="space-y-2">
                {jobs.length === 0 && <p className="text-[11px] text-ink-400">الطابور فارغ — لا مهام معلّقة.</p>}
                {jobs.map((j: any) => (
                  <div key={j.id} className="flex items-start justify-between gap-2 rounded-xl border border-ink-700/50 bg-ink-800/40 px-3 py-2 text-[11px]">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-cream">{j.job_type}</p>
                      <p className="text-[10px] text-ink-400">محاولات {j.attempts}/{j.max_attempts} · {timeAgo(j.created_at)}</p>
                      {j.last_error && <p className="mt-0.5 text-[10px] text-rose-300">{j.last_error}</p>}
                    </div>
                    <span className={`shrink-0 font-black ${j.status === "failed" ? "text-rose-300" : j.status === "done" ? "text-emerald-300" : "text-amber-300"}`}>{j.status}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="card-surface p-4">
              <h3 className="mb-3 text-sm font-extrabold text-cream">سجل التدقيق (آخر الإجراءات الحساسة)</h3>
              <div className="space-y-2">
                {audit.length === 0 && <p className="text-[11px] text-ink-400">لا توجد إجراءات مسجلة بعد.</p>}
                {audit.map((a: any) => (
                  <div key={a.id} className="rounded-xl border border-ink-700/50 bg-ink-800/40 px-3 py-2 text-[11px]">
                    <p className="font-bold text-cream">{a.action} <span className="font-normal text-ink-400">· {a.entity_type || ""}</span></p>
                    <p className="text-[10px] text-ink-400">{a.actor_email || "نظام/خدمة"} · {formatDateTime(a.at)}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {failedJobs.length > 0 && (
            <div className="card-surface border-rose-500/40 p-4">
              <h3 className="mb-2 text-sm font-extrabold text-rose-300">مهام فشلت نهائياً ({failedJobs.length})</h3>
              <p className="text-[11px] text-ink-300">راجع الخطأ ثم أعد نشر الإعلان من قسم الطلبات لإنشاء مهمة جديدة.</p>
            </div>
          )}

          <div className="card-surface p-4">
            <h3 className="mb-2 text-sm font-extrabold text-cream">سجل التشغيل الأخير</h3>
            <div className="space-y-1.5">
              {runs.length === 0 && <p className="text-[11px] text-ink-400">لم يُسجَّل أي تشغيل بعد.</p>}
              {runs.map((r: any) => (
                <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-ink-700/50 bg-ink-800/40 px-3 py-1.5 text-[11px]">
                  <span className="font-bold text-ink-200">{RUN_LABELS[r.run_type] || r.run_type}</span>
                  <span className="text-ink-400">{formatDateTime(r.started_at)}</span>
                  <span className={r.status === "error" ? "font-black text-rose-300" : r.status === "warning" ? "font-black text-amber-300" : "font-black text-emerald-300"}>{r.status}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
