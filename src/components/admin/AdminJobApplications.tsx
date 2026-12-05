// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@/lib/backendShim";
import {
  Briefcase,
  CheckCircle2,
  Copy,
  ExternalLink,
  Inbox,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  UserRound,
} from "lucide-react";
import { api } from '@/lib/api';
import { whatsappLink, timeAgo } from "@/lib/utils";

const STATUSES: { key: string; ar: string; cls: string }[] = [
  { key: "new", ar: "جديد", cls: "border-sky-400/40 bg-sky-400/10 text-sky-200" },
  { key: "reviewed", ar: "تمت المراجعة", cls: "border-ink-500/40 bg-ink-700/30 text-ink-200" },
  { key: "shortlisted", ar: "مرشّح", cls: "border-gold-400/40 bg-gold-400/10 text-gold-200" },
  { key: "linked", ar: "تم الربط", cls: "border-violet-400/40 bg-violet-400/10 text-violet-200" },
  { key: "hired", ar: "تم التوظيف", cls: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200" },
  { key: "rejected", ar: "مرفوض", cls: "border-rose-400/40 bg-rose-400/10 text-rose-200" },
];

function statusMeta(key: string) {
  return STATUSES.find((s) => s.key === key) ?? STATUSES[0];
}

function toEmployerMessage(r: any): string {
  return (
    `مرحباً ${r.employerName}، معك فريق ViP Yemen بخصوص وظيفة «${r.jobTitle}».\n` +
    `لدينا متقدم عبر المنصة:\n` +
    `• الاسم: ${r.applicantName}\n` +
    `• الهاتف: ${r.applicantPhone}\n` +
    (r.applicantEmail ? `• البريد: ${r.applicantEmail}\n` : "") +
    (r.city ? `• المدينة: ${r.city}\n` : "") +
    (r.experience ? `• الخبرة: ${r.experience}\n` : "") +
    (r.coverNote ? `• رسالة التقديم: ${r.coverNote}\n` : "") +
    (r.cvUrl ? `• السيرة الذاتية: ${r.cvUrl}\n` : "") +
    `نترك لك التواصل معه مباشرة، ونحن لمتابعة أي تفاصيل.`
  );
}

function toApplicantMessage(r: any): string {
  return (
    `مرحباً ${r.applicantName}، معك فريق ViP Yemen بخصوص تقديمك على «${r.jobTitle}».\n` +
    `تمت مشاركة بياناتك مع جهة النشر:\n` +
    `• ${r.employerName}\n` +
    `• ${r.employerPhone}\n` +
    `سيتم التواصل معك لمتابعة طلبك. بالتوفيق!`
  );
}

export function AdminJobApplications({ token }: { token: string }) {
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const stats = useQuery(api.jobApplications.stats, { token });
  const rows = useQuery(api.jobApplications.list, {
    token,
    status: status === "all" ? undefined : status,
    search: search.trim() || undefined,
  });
  const setStatusMut = useMutation(api.jobApplications.setStatus);

  const cards = useMemo(
    () => [
      { label: "الإجمالي", value: stats?.total ?? 0, cls: "text-cream" },
      { label: "جديد", value: stats?.new ?? 0, cls: "text-sky-300" },
      { label: "مرشّح", value: stats?.shortlisted ?? 0, cls: "text-gold-300" },
      { label: "تم الربط", value: stats?.linked ?? 0, cls: "text-violet-300" },
      { label: "تم التوظيف", value: stats?.hired ?? 0, cls: "text-emerald-300" },
    ],
    [stats]
  );

  async function act(row: any, next: string) {
    setBusyId(row._id);
    try {
      await setStatusMut({ token, id: row._id, status: next });
    } catch (err: any) {
      alert(err?.message ?? "تعذّر تحديث الحالة");
    } finally {
      setBusyId(null);
    }
  }

  async function linkEmployer(row: any) {
    if (row.employerPhone) {
      window.open(whatsappLink(row.employerPhone, toEmployerMessage(row)), "_blank", "noopener");
    } else if (row.employerEmail) {
      const subject = encodeURIComponent(`متقدم لوظيفة: ${row.jobTitle}`);
      const body = encodeURIComponent(toEmployerMessage(row));
      window.location.href = `mailto:${row.employerEmail}?subject=${subject}&body=${body}`;
    }
    await act(row, "linked");
  }

  async function copyPhone(phone: string) {
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(phone);
      window.setTimeout(() => setCopied((v) => (v === phone ? null : v)), 1500);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-gold-500/25 bg-gradient-to-b from-ink-900 to-ink-950 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-extrabold text-cream">
              <Briefcase className="h-4 w-4 text-gold-400" />
              طلبات التوظيف الموثّقة
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
              كل تقديم يُحفظ بهوية المتقدم وبيانات جهة النشر. لا يظهر أي منها للعامة، والربط يتم هنا.
            </p>
          </div>
          {stats && stats.today > 0 && (
            <span className="chip !border-emerald-500/40 !bg-emerald-500/10 !text-emerald-300">
              {stats.today} اليوم
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {cards.map((c) => (
            <div key={c.label} className="rounded-xl border border-ink-700/60 bg-ink-950/60 p-2.5">
              <p className="text-[10px] font-bold text-ink-400">{c.label}</p>
              <p className={`mt-0.5 text-lg font-black ${c.cls}`}>{c.value}</p>
            </div>
          ))}
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_180px]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو الهاتف أو الوظيفة أو جهة النشر…"
              className="w-full rounded-xl border border-ink-600/60 bg-ink-950/70 py-2.5 pl-9 pr-3 text-xs font-semibold text-cream outline-none placeholder:text-ink-500 focus:border-gold-500/60"
            />
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-xl border border-ink-600/60 bg-ink-950/70 px-3 py-2.5 text-xs font-bold text-cream outline-none focus:border-gold-500/60"
          >
            <option value="all">كل الحالات</option>
            {STATUSES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.ar}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!rows ? (
        <div className="rounded-2xl border border-ink-700/50 bg-ink-900/40 p-8 text-center text-xs text-ink-400">
          جارٍ تحميل طلبات التوظيف…
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-ink-700/50 bg-ink-900/40 p-8 text-center">
          <Inbox className="mx-auto h-8 w-8 text-ink-500" />
          <p className="mt-2 text-sm font-extrabold text-ink-200">لا توجد طلبات مطابقة</p>
          <p className="mt-1 text-xs text-ink-400">ستظهر هنا كل طلبات التقديم فور وصولها.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r: any) => {
            const meta = statusMeta(r.status);
            return (
              <article key={r._id} className="rounded-2xl border border-ink-700/50 bg-ink-900/40 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold-500/30 bg-gold-500/10 text-sm font-black text-gold-300">
                      {r.applicantName.slice(0, 2)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="truncate text-sm font-black text-cream">{r.applicantName}</h4>
                        <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${meta.cls}`}>
                          {meta.ar}
                        </span>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-400">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" /> {r.applicantPhone}
                        </span>
                        {r.applicantEmail && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3 w-3" /> {r.applicantEmail}
                          </span>
                        )}
                        {r.city && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" /> {r.city}
                          </span>
                        )}
                        <span>{timeAgo(r.createdAt)}</span>
                      </p>
                    </div>
                  </div>
                  <select
                    value={r.status}
                    disabled={busyId === r._id}
                    onChange={(e) => act(r, e.target.value)}
                    className="rounded-lg border border-ink-600/60 bg-ink-950/70 px-2 py-1.5 text-[10px] font-bold text-ink-200 outline-none disabled:opacity-50"
                  >
                    {STATUSES.map((s) => (
                      <option key={s.key} value={s.key}>{s.ar}</option>
                    ))}
                  </select>
                </div>

                <div className="mt-3 rounded-xl border border-ink-700/60 bg-ink-950/50 p-3">
                  <p className="text-[10px] font-bold text-ink-400">الوظيفة وجهة النشر</p>
                  <p className="mt-1 text-xs font-extrabold text-gold-300">{r.jobTitle}</p>
                  <p className="mt-1 text-[11px] font-semibold text-ink-300">
                    {r.employerName}
                    {r.employerPhone ? <> · <span dir="ltr">{r.employerPhone}</span></> : null}
                    {r.employerEmail ? ` · ${r.employerEmail}` : ""}
                  </p>
                </div>

                {(r.experience || r.coverNote || r.cvUrl) && (
                  <div className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-ink-300">
                    {r.experience && <p><span className="font-bold text-ink-400">الخبرة:</span> {r.experience}</p>}
                    {r.coverNote && <p className="whitespace-pre-line"><span className="font-bold text-ink-400">رسالة التقديم:</span> {r.coverNote}</p>}
                    {r.cvUrl && (
                      <a href={r.cvUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-sky-300 hover:underline">
                        <ExternalLink className="h-3 w-3" /> فتح السيرة الذاتية
                      </a>
                    )}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => linkEmployer(r)}
                    disabled={busyId === r._id || (!r.employerPhone && !r.employerEmail)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> ربط وإرسال لجهة النشر
                  </button>
                  <a
                    href={whatsappLink(r.applicantPhone, toApplicantMessage(r))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600/60 px-3 py-1.5 text-[10px] font-bold text-ink-200 hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    <UserRound className="h-3.5 w-3.5" /> مراسلة المتقدم
                  </a>
                  <button
                    type="button"
                    onClick={() => copyPhone(r.applicantPhone)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600/60 px-3 py-1.5 text-[10px] font-bold text-ink-200 hover:border-gold-500/40 hover:text-gold-300"
                  >
                    {copied === r.applicantPhone ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === r.applicantPhone ? "تم النسخ" : "نسخ الهاتف"}
                  </button>
                  <button
                    type="button"
                    onClick={() => act(r, "hired")}
                    disabled={busyId === r._id || r.status === "hired"}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600/60 px-3 py-1.5 text-[10px] font-bold text-ink-200 hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> تم التوظيف
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
