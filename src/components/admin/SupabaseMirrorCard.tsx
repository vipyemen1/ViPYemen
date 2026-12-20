// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
import { useEffect, useState, type ReactNode } from "react";
import { usebackend } from "@/lib/backendShim";
import { DatabaseZap, Link2, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { api } from '@/lib/api';
import { Button, Card, Spinner } from "@/components/ui";

/**
 * 🏭 طبقة التوزيع — backend → Supabase (مستودع الأحداث)
 *
 * تعرض حالة المزامنة التلقائية: هل الإعداد موجود؟ أي رابط يُستخدم؟ متى آخر
 * دورة؟ كم سجلاً نُسِخ ولكل مصدر؟ وأي خطأ إن وُجد (منقّى من الروابط).
 * تُقرأ الحالة من `sinkSource.mirrorStatus` (تتطلب جلسة مدير)، وتُخفى
 * البطاقة بلطف إن لم تكن الوحدة منشورة على النشر الحيّ بعد.
 */
type MirrorStatus = {
  configured: boolean;
  ok: boolean;
  lastRunAt?: number;
  mirrored?: number;
  perSource?: Record<string, number>;
  urlSource?: string;
  error?: string | null;
  reason?: string;
};

type GovernorState = {
  pruned: number | null;
  retentionDays: number | null;
  prunedAt: number | null;
  error: string | null;
};

const SOURCE_LABELS: Record<string, string> = {
  emailLog: "سجل البريد",
  archiveLog: "سجل الأرشفة",
  channelPauseLog: "سجل إيقاف القنوات",
  loginAttempts: "سجلات الدخول",
  platformUsage: "لقطات الاستخدام",
};

export function SupabaseMirrorCard({ token }: { token: string }) {
  const backend = usebackend();
  const [status, setStatus] = useState<{
    sources: string[];
    status: MirrorStatus | null;
    governor?: GovernorState;
  } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    try {
      const r = await backend.query(api.sinkSource.mirrorStatus, { token });
      console.info('[AdminSettings] sinkSource.mirrorStatus shape:', {
        type: typeof r,
        keys: r && typeof r === 'object' ? Object.keys(r) : [],
        sourcesIsArray: Array.isArray(r?.sources),
      });
      if (!r || typeof r !== 'object' || r.ok === false) {
        setStatus(null);
        setLoadError(r?.error ?? 'تعذّر تحميل حالة المزامنة');
        return;
      }
      setStatus(r);
      setLoadError(null);
    } catch (e: any) {
      setLoadError(e?.message ?? "تعذّر تحميل حالة المزامنة");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (!status) {
    return (
      <Card className="p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-cream">
          <DatabaseZap className="h-4 w-4 text-gold-400" />
          طبقة التوزيع — مستودع Supabase
        </h3>
        {loadError ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
            <p>
              وحدة المزامنة غير مُنشورة على الباك اند الحيّ بعد — تظهر تلقائياً بعد
              نشر أحدث الشيفرة إلى نشر المنصة.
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

  const s = status && typeof status === 'object' ? status.status ?? null : null;
  const sources = Array.isArray(status?.sources) ? status.sources.filter(Boolean) : [];
  const healthy = s?.configured === true && s?.ok === true;
  const unconfigured = s?.configured === false;

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-extrabold text-cream">
          <DatabaseZap className="h-4 w-4 text-gold-400" />
          طبقة التوزيع — backend ← Supabase
        </h3>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
              healthy
                ? "bg-emerald-500/15 text-emerald-300"
                : unconfigured
                  ? "bg-amber-500/15 text-amber-300"
                  : "bg-rose-500/15 text-rose-300"
            }`}
          >
            {healthy ? "تعمل — أرشيف تلقائي" : unconfigured ? "غير مضبوطة" : "تعذّر"}
          </span>
          <Button variant="ghost" onClick={load} disabled={busy}>
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
            تحديث
          </Button>
        </div>
      </div>

      <p className="mb-4 rounded-xl border border-white/5 bg-white/[0.03] p-3 text-[11px] leading-relaxed text-cream/70">
        backend يبقى <span className="font-bold text-gold-300">مصدر الحقيقة الوحيد</span>؛ هذه الطبقة
        تنسخ السجلات التجميعية (التي تنمو بلا سقف) إلى Supabase كل 5 دقائق، فتخرج من حصة
        التخزين المجانية — بلا أي تغيير على مسارات الكتابة في التطبيق.
      </p>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="آخر دورة"
          value={s?.lastRunAt ? new Date(s.lastRunAt).toLocaleString("ar-EG") : "—"}
        />
        <Stat label="إجمالي ما نُسِخ" value={typeof s?.mirrored === "number" ? `${s.mirrored} سجل` : "—"} />
        <Stat
          label="الرابط المستخدم"
          value={
            s?.urlSource === "env"
              ? "المُزامَن من الأسرار"
              : s?.urlSource === "fallback"
                ? "مستنتج من المفتاح (احتياط)"
                : s?.urlSource === "derived"
                  ? "مستنتج من المفتاح"
                  : "—"
          }
        />
        <Stat
          label="تقليم الأرشيف"
          value={
            status.governor?.retentionDays
              ? `${status.governor.retentionDays} يوماً · ${status.governor.pruned ?? 0} صف`
              : "بانتظار أول دورة"
          }
        />
      </div>

      {sources.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-cream/60">
            <Link2 className="h-3.5 w-3.5" />
            الجداول المُزامَنة
          </div>
          <div className="flex flex-wrap gap-2">
            {sources.map((src) => (
              <span
                key={src}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-cream/80"
              >
                {SOURCE_LABELS[src] ?? src}
                {typeof s?.perSource?.[src] === "number" ? ` · ${s?.perSource?.[src]}` : ""}
              </span>
            ))}
          </div>
        </div>
      )}

      {unconfigured && (
        <Note tone="amber">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {s?.reason ?? "المفاتيح غير مضبوطة"} — لا يفعل النظام شيئاً الآن (لا خطأ ولا تأثير على
            التطبيق). يُفعَّل تلقائياً بمجرد مزامنة المفاتيح من أسرار المستودع.
          </span>
        </Note>
      )}

      {status.governor?.error && (
        <Note tone="amber">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>تعذّر تقليم الأرشيف في آخر دورة: {status.governor.error}</span>
        </Note>
      )}

      {!unconfigured && s?.error && (
        <Note tone="rose">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>آخر خطأ: {s.error}</span>
        </Note>
      )}

      {healthy && (
        <Note tone="emerald">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            تعمل بلا أخطاء — المستودع يمتلئ تلقائياً، والنقطة الحالية تقدّم النسخ لكل جدول.
          </span>
        </Note>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
      <div className="text-[10px] font-bold uppercase tracking-wide text-cream/45">{label}</div>
      <div className="mt-1 text-xs font-bold text-cream">{value}</div>
    </div>
  );
}

function Note({ children, tone }: { children: ReactNode; tone: "amber" | "rose" | "emerald" }) {
  const tones = {
    amber: "border-amber-500/30 bg-amber-500/10 text-amber-200",
    rose: "border-rose-500/30 bg-rose-500/10 text-rose-200",
    emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200",
  } as const;
  return (
    <div className={`mt-4 flex items-start gap-2 rounded-xl border p-3 text-[11px] leading-relaxed ${tones[tone]}`}>
      {children}
    </div>
  );
}
