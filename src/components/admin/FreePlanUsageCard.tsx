// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
import { useEffect, useState } from "react";
import { usebackend, useMutation } from "@/lib/backendShim";
import {
  AlertTriangle,
  Archive,
  Clock,
  Database,
  HardDrive,
  RefreshCw,
  TrendingUp,
  Trash2,
  ShieldCheck,
} from "lucide-react";
import { api } from '@/lib/api';
import { Button, Card, Spinner } from "@/components/ui";

/**
 * 📊 استخدام المنصة — حماية الخطة المجانية (backend Free: 0.5GB قاعدة ·
 * 1GB ملفات · مليون استدعاء/شهر). تقرأ لقطة يومية من usageMetrics و تعرض:
 * اتجاه 14 يوماً · نمو الأسبوع · الحدود الرسمية · الملفات المؤرشفة · وإدارة
 * سياسة الاحتفاظ التلقائي (fileRetention): مدة يحددها الإدارة لإخلاء ملفات
 * الطلبات المؤرشفة، وإمكانية إيقافه فوراً — التنظيف اليدوي يبقى متاحاً.
 */
export function FreePlanUsageCard({ token }: { token: string }) {
  const backend = usebackend();
  // 🛡️ تحميل بمرة واحدة مع التقاط الأخطاء: إن كان الباك اند الحيّ لم يُنشر
  // بعد بوحدة usageMetrics (مثلاً قبل إصلاح مفتاح النشر)، تُعرض بطاقة
  // إشعار أنيقة بدل أن تسقط صفحة الإعدادات كلها.
  const [usage, setUsage] = useState<any>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const collectNow = useMutation(api.usageMetrics.collectNow);
  const purge = useMutation(api.usageMetrics.purgeArchivedFiles);
  const cleanupOrphans = useMutation(api.storage.cleanupOrphansNow);
  const updateSetting = useMutation(api.settings.updateSetting);
  const [storage, setStorage] = useState<any>(null);
  const [busy, setBusy] = useState<"refresh" | "purge" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** سياسة الاحتفاظ التلقائي — null حتى يكتمل التحميل (لا واجهة قبلها). */
  const [retention, setRetention] = useState<{
    enabled: boolean;
    graceDays: number;
  } | null>(null);
  const [busyRetention, setBusyRetention] = useState(false);

  async function load() {
    try {
      const r = await backend.query(api.usageMetrics.summary, { token });
      console.info('[AdminSettings] usageMetrics.summary shape:', {
        type: typeof r,
        keys: r && typeof r === 'object' ? Object.keys(r) : [],
        historyIsArray: Array.isArray(r?.history),
      });
      if (!r || typeof r !== 'object' || r.ok === false) {
        setUsage(null);
        setLoadError(r?.error ?? 'تعذّر تحميل بيانات الاستخدام');
        return;
      }
      setUsage(r);
      setLoadError(null);
      try {
        setStorage(await backend.query(api.storage.stats, { token }));
      } catch {
        setStorage(null);
      }
    } catch (e: any) {
      setLoadError(e?.message ?? "تعذّر تحميل بيانات الاستخدام");
    }
    // سياسة الاحتفاظ — تُقرأ من إعدادات المنصة (admin-only) مع قيم افتراضية
    // آمنة: أي فشل يُبقي الواجهة على الافتراضي ولا يعطّل البطاقة كلها.
    try {
      const all: any = await backend.query(api.settings.getAll, { token });
      const v = all?.fileRetention;
      setRetention({
        enabled: v?.enabled !== false,
        graceDays: typeof v?.graceDays === "number" ? v.graceDays : 90,
      });
    } catch {
      setRetention({ enabled: true, graceDays: 90 });
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (!usage) {
    return (
      <Card className="p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-cream">
          <Database className="h-4 w-4 text-gold-400" />
          استخدام المنصة — الخطة المجانية
        </h3>
        {loadError ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
            <p>
              وحدة تتبّع الاستخدام غير مُنشورة على الباك اند الحيّ بعد — تظهر
              تلقائياً بعد نشر أحدث الشيفرة إلى نشر المنصة (مفتاح النشر الصحيح).
            </p>
            <Button variant="ghost" onClick={load}>
              <RefreshCw className="h-3.5 w-3.5" />
              إعادة المحاولة
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-center py-6">
            <Spinner className="h-6 w-6 text-gold-400" />
          </div>
        )}
      </Card>
    );
  }

  const latest = usage && typeof usage === 'object' ? usage.latest ?? null : null;
  const history = Array.isArray(usage?.history) ? usage.history.filter(Boolean) : [];
  const latestCounts = latest && latest.counts && typeof latest.counts === 'object' && !Array.isArray(latest.counts) ? latest.counts : {};
  const maxTotal = Math.max(1, ...history.map((h: any) => Number(h?.totalDocs) || 0));
  const growth = typeof usage?.weeklyGrowthPct === 'number' ? usage.weeklyGrowthPct : null;
  const growthHot = growth !== null && growth >= 20;
  const quotaSource = usage?.quotas?.source || 'https://supabase.com/docs/guides/platform/billing-on-free-tier';

  async function handleRefresh() {
    setBusy("refresh");
    setNote(null);
    try {
      const r = await collectNow({ token });
      setNote(`تم تحديث اللقطة: ${r.totalDocs} سجلاً · ${r.attachmentRefs} ملف مرفق.`);
    } catch (e: any) {
      setNote(e.message ?? "تعذّر التحديث");
    } finally {
      setBusy(null);
    }
  }

  async function saveRetention(patch: Partial<{ enabled: boolean; graceDays: number }>) {
    const prev = retention;
    const next = {
      enabled: retention?.enabled ?? true,
      graceDays: retention?.graceDays ?? 90,
      ...patch,
    };
    setRetention(next);
    setBusyRetention(true);
    setNote(null);
    try {
      await updateSetting({ token, key: "fileRetention", value: next });
      setNote(
        next.enabled
          ? `الاحتفاظ التلقائي: يُحذف محتوى ملفات الطلبات المؤرشفة بعد ${next.graceDays} يوماً من الأرشفة (يُنفَّذ يومياً 05:30 UTC).`
          : "تم إيقاف الحذف التلقائي — لن يُحذف أي ملف إلا بأمرك من زر «تنظيف المخزن».",
      );
    } catch (e: any) {
      // فشل الحفظ = العودة الفورية للقيمة السابقة كي لا تخدع الواجهة الإدارة.
      setRetention(prev);
      setNote(e.message ?? "تعذّر حفظ إعداد الاحتفاظ");
    } finally {
      setBusyRetention(false);
    }
  }

  async function handleOrphanCleanup() {
    setBusy("purge");
    setNote(null);
    try {
      const r = await cleanupOrphans({ token });
      setNote(`تم حذف ${r.removed} ملفاً يتيماً وتحرير ${(r.bytes / 1024 / 1024).toFixed(1)}MB.`);
      setStorage(await backend.query(api.storage.stats, { token }));
    } catch (e: any) {
      setNote(e.message ?? "تعذّر تنظيف الملفات اليتيمة");
    } finally {
      setBusy(null);
    }
  }

  async function handlePurge() {
    const ok = window.confirm(
      "تنظيف الملفات المؤرشفة من تخزين المنصة؟\n\nسيُحذف محتوى ملفات الطلبات المنتهية (المؤرشفة) فقط — تبقى سجلاتها وبياناتها كما هي للاستئناف. لا يمكن التراجع عن الحذف."
    );
    if (!ok) return;
    setBusy("purge");
    setNote(null);
    try {
      const r = await purge({ token, confirm: true, limit: 300 });
      setNote(`تم تحرير ${r.deleted} ملفاً من التخزين (حتى 300 في الدفعة — كرّر للباقي).`);
    } catch (e: any) {
      setNote(e.message ?? "تعذّر التنظيف");
    } finally {
      setBusy(null);
    }
  }

  const quotaRows = [
    {
      icon: Database,
      label: "قاعدة البيانات",
      value: "0.5 GB",
      note: "صفوف + فهارس (الفهرس يُحتسب نسخة إضافية)",
    },
    {
      icon: HardDrive,
      label: "ملفات التخزين",
      value: "1 GB",
      note: "مرفقات العملاء + النسخ الاحتياطية",
    },
    {
      icon: TrendingUp,
      label: "استدعاءات الوظائف",
      value: "1M / شهر",
      note: "العملاء + crons + الاشتراكات + الملفات",
    },
  ];

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-cream">
          <Database className="h-4 w-4 text-gold-400" />
          استخدام المنصة — الخطة المجانية
        </h3>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-ink-300">
            آخر لقطة:{" "}
            {latest ? new Date(latest.collectedAt).toLocaleString("ar-YE", { hour12: false }) : "—"}
          </span>
          <Button variant="ghost" onClick={handleRefresh} disabled={busy !== null}>
            {busy === "refresh" ? (
              <Spinner className="h-3.5 w-3.5" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            تحديث الآن
          </Button>
        </div>
      </div>

      {note && (
        <div className="mb-4 rounded-xl border border-gold-500/30 bg-gold-500/10 p-3 text-[11px] leading-relaxed text-gold-200">
          {note}
        </div>
      )}

      {storage && (
        <div className="mb-4 rounded-xl border border-ink-700/60 bg-ink-900/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-black text-cream">
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
              مراقبة التخزين الذكي — SHA-256
            </p>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${
                storage.warning === "danger"
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                  : storage.warning === "warning"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                    : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              }`}
            >
              {storage.usedPercent}% من 1GB
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-800">
            <div
              className={`h-full rounded-full ${storage.warning === "danger" ? "bg-rose-500" : storage.warning === "warning" ? "bg-amber-400" : "bg-emerald-400"}`}
              style={{ width: `${Math.max(1, storage.usedPercent)}%` }}
            />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-4">
            <div className="rounded-lg bg-ink-950/50 p-2">ملفات فريدة: <b className="text-cream">{storage.uniqueFiles}</b></div>
            <div className="rounded-lg bg-ink-950/50 p-2">مرتبطة: <b className="text-emerald-300">{storage.linkedFiles}</b></div>
            <div className="rounded-lg bg-ink-950/50 p-2">يتيمة: <b className="text-amber-300">{storage.orphanFiles}</b></div>
            <div className="rounded-lg bg-ink-950/50 p-2">مكررة مُنعت: <b className="text-sky-300">{storage.duplicatesPrevented}</b></div>
            <div className="rounded-lg bg-ink-950/50 p-2">مرفوضة: <b className="text-rose-300">{storage.rejectedFiles}</b></div>
            <div className="rounded-lg bg-ink-950/50 p-2">حُذفت يتيمة: <b className="text-emerald-300">{storage.orphansCleaned}</b></div>
            <div className="rounded-lg bg-ink-950/50 p-2">تالفة/مكررة حُذفت: <b className="text-emerald-300">{storage.brokenRemoved + storage.duplicatesRemoved}</b></div>
            <div className="rounded-lg bg-ink-950/50 p-2">المساحة: <b className="text-cream">{(storage.totalBytes / 1024 / 1024).toFixed(1)}MB</b></div>
            <div className="rounded-lg bg-ink-950/50 p-2">مساحة يتيمة: <b className="text-amber-300">{(storage.orphanBytes / 1024 / 1024).toFixed(1)}MB</b></div>
          </div>
          <Button
            variant="ghost"
            className="mt-2 !px-3 !py-1.5 text-[11px]"
            disabled={busy !== null}
            onClick={handleOrphanCleanup}
          >
            <Trash2 className="h-3.5 w-3.5" />
            تنظيف اليتيمة الآن
          </Button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-navy-600 bg-navy-800/50 p-3">
          <p className="text-[11px] text-ink-300">إجمالي السجلات المعدودة</p>
          <p className="mt-1 text-2xl font-extrabold text-cream">
            {latest ? (Number(latest.totalDocs) || 0).toLocaleString("ar-YE") : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-navy-600 bg-navy-800/50 p-3">
          <p className="text-[11px] text-ink-300">ملفات مرفقة (حصة 1GB)</p>
          <p className="mt-1 text-2xl font-extrabold text-cream">
            {latest ? (Number(latest.attachmentRefs) || 0).toLocaleString("ar-YE") : "—"}
          </p>
        </div>
        <div
          className={`rounded-xl border p-3 ${
            growthHot
              ? "border-amber-500/40 bg-amber-500/10"
              : "border-navy-600 bg-navy-800/50"
          }`}
        >
          <p className="text-[11px] text-ink-300">نمو الأسبوع</p>
          <p
            className={`mt-1 text-2xl font-extrabold ${
              growthHot ? "text-amber-300" : "text-cream"
            }`}
          >
            {growth === null ? "—" : `${growth > 0 ? "+" : ""}${growth}%`}
          </p>
        </div>
      </div>

      {growthHot && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            نمو أسبوعي فوق 20% — راقب الاتجاه أدناه ونظّف الملفات المؤرشفة، أو راجع
            صفحة الاستخدام في لوحة backend قبل بلوغ حد الخطة.
          </p>
        </div>
      )}

      {history.length > 1 && (
        <div className="mt-4">
          <p className="mb-2 text-[11px] text-ink-300">اتجاه السجلات — آخر {history.length} يوماً</p>
          <div className="flex h-16 items-end gap-[3px]">
            {history.filter(Boolean).map((h: any, index: number) => (
              <div
                key={`${h.collectedAt ?? index}`}
                className="flex-1 rounded-t bg-gold-500/60 transition-all hover:bg-gold-400"
                style={{ height: `${Math.max(6, Math.round(((Number(h.totalDocs) || 0) / maxTotal) * 100))}%` }}
                title={`${new Date(h.collectedAt).toLocaleDateString("ar-YE")}: ${h.totalDocs ?? 0} سجل`}
              />
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-navy-600 bg-navy-800/40 p-3">
          <p className="mb-2 text-[11px] font-bold text-cream">أكبر الجداول حجماً</p>
          <ul className="space-y-1 text-[11px] text-ink-300">
            {(Object.entries(latestCounts) as [string, number][])
              .sort((a, b) => b[1] - a[1])
              .slice(0, 8)
              .map(([table, n]: [string, number]) => (
              <li key={table} className="flex items-center justify-between gap-2" dir="ltr">
                <span className="truncate">{table}</span>
                <span className="font-bold text-cream">
                  {n >= 1000 ? "1000+" : n.toLocaleString("en-US")}
                </span>
              </li>
            ))}
            {latest && Object.keys(latestCounts).length === 0 && (
              <li className="text-ink-300">لا توجد لقطات بعد — اضغط «تحديث الآن».</li>
            )}
          </ul>
        </div>

        <div className="rounded-xl border border-navy-600 bg-navy-800/40 p-3">
          <p className="mb-2 text-[11px] font-bold text-cream">حدود الخطة المجانية (رسمية)</p>
          <ul className="space-y-2">
            {quotaRows.map((q) => (
              <li key={q.label} className="flex items-start gap-2 text-[11px]">
                <q.icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-400" />
                <div>
                  <span className="text-cream">{q.label}: </span>
                  <span className="font-extrabold text-gold-300">{q.value}</span>
                  <span className="text-ink-300"> — {q.note}</span>
                </div>
              </li>
            ))}
          </ul>
          <a
            href={quotaSource}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-[11px] text-gold-400 underline hover:text-gold-300"
            dir="ltr"
          >
            docs.backend.dev/production/state/limits
          </a>
        </div>
      </div>

      {retention && (
        <div className="mt-4 rounded-xl border border-navy-600 bg-navy-800/40 p-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-300">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
              <div>
                <p className="text-[12px] font-black text-cream">
                  🧹 الاحتفاظ التلقائي بالملفات القديمة
                </p>
                <p className="mt-0.5">
                  {retention.enabled ? (
                    <>
                      يُحذف <b className="text-cream">محتوى</b> ملفات الطلبات
                      <b className="text-cream"> المؤرشفة فقط</b> بعد{" "}
                      <b className="text-gold-300">{retention.graceDays} يوماً</b> من
                      الأرشفة — السجلات والبيانات تبقى كما هي للاستئناف.
                    </>
                  ) : (
                    <>
                      <b className="text-amber-300">معطّل الآن</b> — لا يُحذف أي ملف
                      تلقائياً؛ التنظيف يدوي حصراً من زر «تنظيف المخزن».
                    </>
                  )}
                </p>
              </div>
            </div>
            <Button
              variant="ghost"
              onClick={() => saveRetention({ enabled: !retention.enabled })}
              disabled={busyRetention}
            >
              {busyRetention ? <Spinner className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
              {retention.enabled ? "إيقاف الحذف التلقائي" : "تفعيل الحذف التلقائي"}
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] text-ink-400">مدة الاحتفاظ بعد الأرشفة:</span>
            {[30, 60, 90, 180, 365].map((days) => {
              const on = retention.graceDays === days;
              const disabled = busyRetention || !retention.enabled;
              return (
                <button
                  key={days}
                  type="button"
                  disabled={disabled}
                  onClick={() => saveRetention({ graceDays: days })}
                  className={
                    on
                      ? "rounded-lg border border-gold-400/60 bg-gold-400/20 px-2.5 py-1.5 text-[11px] font-black text-gold-200"
                      : "rounded-lg border border-ink-600/60 bg-ink-900/50 px-2.5 py-1.5 text-[11px] font-bold text-ink-300 transition-colors hover:border-gold-500/50 hover:text-gold-200 disabled:opacity-50"
                  }
                >
                  {on ? "✓ " : ""}
                  {days} يوماً
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(latest?.reclaimableRefs ?? 0) > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-navy-600 bg-navy-800/40 p-3">
          <div className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-300">
            <Archive className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />
            <p>
              <b className="text-cream">
                {(latest?.reclaimableRefs ?? 0).toLocaleString("ar-YE")} ملف
              </b>{" "}
              تابعة لطلبات <b className="text-cream">مؤرشفة</b> (منتهية العرض) ما زالت تحتل
              التخزين. التنظيف يدوي ومؤكَّد — السجلات والبيانات تبقى كما هي.
            </p>
          </div>
          <Button onClick={handlePurge} disabled={busy !== null}>
            {busy === "purge" ? <Spinner className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
            تنظيف المخزن (حتى 300)
          </Button>
        </div>
      )}
    </Card>
  );
}
