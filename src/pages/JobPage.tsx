import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { isQueryFailure, useMutation } from "@/lib/backendShim";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  Share2,
  Wallet,
  X,
} from "lucide-react";
import { api } from '@/lib/api';
import { useOptionalQuery, useSnapshotQuery } from "@/lib/snapshot";
import type { PublicSubmission } from "@/components/SubmissionCard";
import { JobCard } from "@/components/JobCard";
import { EmptyState, Spinner } from "@/components/ui";
import { useLang } from "@/lib/i18n";
import { useSeo } from "@/lib/seo";
import { PLATFORM_WHATSAPP_LINK, whatsappLink, timeAgo } from "@/lib/utils";
import { RatingForm, RatingStars } from "@/components/Rating";
import { TranslateBlock } from "@/components/TranslateBlock";
import { ratingsSummaryRef } from "@/lib/ratings";
import { stripDuplicateTitle } from "@/lib/listingQuality";

/** 🎯 حاسبة التوافق العامة — لا تكشف أي بيانات متقدمين. */
function JobMatchCard({ item, ar }: { item: any; ar: boolean }) {
  const [profession, setProfession] = useState<string>(item.fields?.profession ?? "");
  const [experience, setExperience] = useState("");
  const [city, setCity] = useState(item.address ?? "");
  const [salary, setSalary] = useState("");
  const [ready, setReady] = useState(false);
  const result = useOptionalQuery(
    api.matching.scoreForJob,
    ready && profession.trim()
      ? {
          jobId: item._id as never,
          profession: profession.trim(),
          experience: experience.trim() || undefined,
          city: city.trim() || undefined,
          expectedSalary: salary.trim() || undefined,
        }
      : "skip"
  );

  return (
    <section className="mt-4 rounded-2xl border border-sky-500/25 bg-sky-500/5 p-5">
      <h2 className="text-base font-extrabold text-cream">
        {ar ? "هل تناسبك هذه الوظيفة؟" : "How well do you fit?"}
      </h2>
      <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
        {ar
          ? "أدخل تخصصك وخبرتك لحساب نسبة توافق تقديرية مع متطلبات الوظيفة. لا تُحفظ بياناتك."
          : "Enter your field and experience for an estimated match score. Nothing is stored."}
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <input value={profession} onChange={(e) => setProfession(e.target.value)} placeholder={ar ? "تخصصك" : "Your field"} className="h-9 rounded-lg border border-ink-700 bg-ink-900 px-3 text-xs text-cream outline-none focus:border-sky-500/60" />
        <input value={experience} onChange={(e) => setExperience(e.target.value)} placeholder={ar ? "سنوات الخبرة" : "Years of experience"} className="h-9 rounded-lg border border-ink-700 bg-ink-900 px-3 text-xs text-cream outline-none focus:border-sky-500/60" />
        <input value={city} onChange={(e) => setCity(e.target.value)} placeholder={ar ? "مدينتك" : "Your city"} className="h-9 rounded-lg border border-ink-700 bg-ink-900 px-3 text-xs text-cream outline-none focus:border-sky-500/60" />
        <input value={salary} onChange={(e) => setSalary(e.target.value)} placeholder={ar ? "راتبك المتوقع" : "Expected salary"} className="h-9 rounded-lg border border-ink-700 bg-ink-900 px-3 text-xs text-cream outline-none focus:border-sky-500/60" />
      </div>
      <button type="button" onClick={() => setReady(true)} disabled={!profession.trim()} className="mt-2 rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-black text-ink-950 disabled:opacity-50">
        {ar ? "احسب نسبة التوافق" : "Calculate match"}
      </button>
      {result && (
        <div className="mt-3 rounded-xl border border-sky-500/20 bg-ink-950/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink-300">{ar ? "نسبة التوافق" : "Match score"}</span>
            <span className="text-2xl font-black text-sky-300">{result.score}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-800">
            <div className="h-full rounded-full bg-sky-400" style={{ width: `${result.score}%` }} />
          </div>
          {result.reasons.length > 0 && (
            <ul className="mt-2 space-y-1 text-[10px] leading-relaxed text-ink-300">
              {result.reasons.map((r: string, i: number) => <li key={i}>• {r}</li>)}
            </ul>
          )}
          <p className="mt-2 text-[9px] text-ink-500">
            {ar ? "تقدير آلي — القرار النهائي لصاحب العمل." : "Automated estimate — the employer decides."}
          </p>
        </div>
      )}
    </section>
  );
}

function channel(): string {
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return cap?.isNativePlatform?.() ? "native" : "web";
  } catch {
    return "web";
  }
}

export function JobPage() {
  const { id } = useParams<{ id: string }>();
  const { lang } = useLang();
  const ar = lang === "ar";
  const published = useSnapshotQuery("subm.all.jobs", api.submissions.listPublished, { category: "jobs" });
  const publishedError = isQueryFailure(published) ? published.error : null;
  const rows = useMemo(() => (Array.isArray(published) ? (published as unknown as PublicSubmission[]) : []), [published]);
  const item = rows.find((r) => r._id === id);

  useSeo({
    title: item ? `${item.title} — وظائف ViP Yemen` : "وظيفة — ViP Yemen",
    description: item ? `${item.title} — ${item.fields?.company ?? item.fullName} · ${item.description?.slice(0, 120) ?? ""}` : "تفاصيل الوظيفة على ViP Yemen.",
  });

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [experience, setExperience] = useState("");
  const [cvUrl, setCvUrl] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [shared, setShared] = useState(false);
  const createRequest = useMutation(api.requests.create);
  const applyToJob = useMutation(api.jobApplications.submit);
  const rating = useOptionalQuery(ratingsSummaryRef, { subjectType: "submission", subjectId: id ?? "" });

  if (published === undefined && !item) {
    return (
      <div className="flex justify-center py-24 text-gold-400">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (publishedError) {
    return (
      <div className="container-app py-20">
        <EmptyState title={publishedError} hint={ar ? "تعذّر تحميل الوظائف من Supabase." : "Jobs could not be loaded from Supabase."} />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="container-app py-20">
        <EmptyState
          title={ar ? "الوظيفة غير موجودة أو لم تعد منشورة" : "Job not found or no longer published"}
          hint={ar ? "تصفّح بقية الوظائف المتاحة." : "Browse other available jobs."}
        />
        <div className="mt-6 flex justify-center">
          <Link to="/jobs" className="btn-gold">
            <ArrowRight className="h-4 w-4" /> {ar ? "العودة إلى الوظائف" : "Back to jobs"}
          </Link>
        </div>
      </div>
    );
  }

  const employer = item.type === "employer";
  const company = employer ? item.fields?.company || item.fullName : item.fullName;
  const salary = employer ? item.fields?.salary : item.fields?.expectedSalary;
  const location = item.address || item.fields?.district || "";
  const profession = item.fields?.profession || "";
  const workType = item.fields?.workType || "";
  const waText = ar
    ? `مرحباً، بخصوص «${item.title}» على ViP Yemen. أريد التقديم/الاستفسار.`
    : `Hello, regarding "${item.title}" on ViP Yemen. I would like to apply.`;
  const cvWa = `${PLATFORM_WHATSAPP_LINK}?text=${encodeURIComponent(
    ar
      ? `التقديم على وظيفة: «${item.title}» — ${company}. سأرفق سيرتي الذاتية (PDF).`
      : `Applying for "${item.title}" — ${company}. I will attach my CV (PDF).`
  )}`;
  const contactPhone = String(item.fields?.phone || item.phone || "").trim();
  const advertiserWa = !employer && contactPhone ? whatsappLink(contactPhone, waText) : null;
  const platformWa = `${PLATFORM_WHATSAPP_LINK}?text=${encodeURIComponent(waText)}`;
  const isNew = Date.now() - (item.publishedAt ?? item.createdAt) < 7 * 86400000;

  const detailRows = [
    profession ? { label: ar ? "التخصص" : "Field", value: profession } : null,
    workType ? { label: ar ? "نوع العمل" : "Work type", value: workType } : null,
    location ? { label: ar ? "الموقع" : "Location", value: location } : null,
    salary ? { label: ar ? "الراتب" : "Salary", value: salary } : null,
    item.fields?.experience ? { label: ar ? "الخبرة" : "Experience", value: item.fields.experience } : null,
  ].filter((r): r is { label: string; value: string } => Boolean(r));

  const similar = rows
    .filter((r) => r._id !== item._id && profession && r.fields?.profession === profession)
    .slice(0, 3);

  async function submit() {
    if (name.trim().length < 2) {
      setError(ar ? "يرجى كتابة الاسم." : "Please enter your name.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 7) {
      setError(ar ? "يرجى إدخال رقم هاتف صحيح." : "Please enter a valid phone.");
      return;
    }
    if (employer && !consent) {
      setError(ar ? "يلزم الموافقة على مشاركة بياناتك مع جهة النشر." : "Please consent to sharing your data with the employer.");
      return;
    }
    setError("");
    setState("sending");
    try {
      if (employer) {
        await applyToJob({
          jobId: item!._id as never,
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          city: city.trim() || undefined,
          experience: experience.trim() || undefined,
          coverNote: note.trim() || undefined,
          cvUrl: cvUrl.trim() || undefined,
          consent,
          channel: channel(),
        });
      } else {
        await createRequest({
          submissionId: item!._id as never,
          name: name.trim(),
          phone: phone.trim(),
          note: note.trim() || undefined,
          channel: channel(),
        });
      }
      setState("done");
    } catch (err: any) {
      setError(err?.message ?? (ar ? "تعذّر الإرسال. حاول مجدداً." : "Could not send. Try again."));
      setState("error");
    }
  }

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: item!.title, url: window.location.href });
      else await navigator.clipboard.writeText(window.location.href);
      setShared(true);
      window.setTimeout(() => setShared(false), 2000);
    } catch {
      /* cancelled */
    }
  }

  return (
    <div className="animate-fade-up pb-28">
      <div className="border-b border-ink-700/40">
        <div className="container-app flex items-center gap-2 py-4 text-xs font-semibold text-ink-400">
          <Link to="/jobs" className="hover:text-gold-300">{ar ? "الوظائف" : "Jobs"}</Link>
          <span>/</span>
          <span className="line-clamp-1 text-ink-200">{item.title}</span>
        </div>
      </div>

      <div className="container-app grid gap-8 py-6 sm:py-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div>
          <div className="rounded-2xl border border-ink-700/50 bg-ink-900/40 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 items-center justify-center rounded-full border border-gold-500/30 bg-gold-500/10 text-base font-black text-gold-300">
                  {company.slice(0, 2)}
                </div>
                <div>
                  <h1 className="text-xl font-black leading-snug text-cream">{item.title}</h1>
                  <div className="mt-1.5">
                    <RatingStars summary={rating} compact />
                  </div>
                  <p className="mt-1 text-xs font-semibold text-ink-300">
                    {company}
                    {location ? ` · ${location}` : ""}
                    {workType ? ` · ${workType}` : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={share}
                aria-label={ar ? "مشاركة" : "Share"}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink-600/60 text-ink-300 hover:text-gold-300"
              >
                {shared ? <CheckCircle2 className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {isNew && <span className="chip !border-emerald-500/40 !bg-emerald-500/10 !text-emerald-300">{ar ? "جديد" : "New"}</span>}
              {workType && <span className="chip">{workType}</span>}
              {item.phoneVerified && <span className="chip !border-emerald-500/40 !bg-emerald-500/10 !text-emerald-300">{ar ? "رقم موثّق" : "Verified"}</span>}
            </div>

            <p className="mt-4 flex items-center gap-2 text-base font-extrabold text-gold-300">
              <Wallet className="h-4 w-4" /> {salary?.trim() || (ar ? "يُحدَّد بعد المقابلة" : "To be determined after interview")}
            </p>

            {detailRows.length > 0 && (
              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {detailRows.map((r) => (
                  <div key={r.label} className="rounded-xl border border-ink-700/50 bg-ink-950/40 p-3">
                    <dt className="text-[10px] font-bold text-ink-400">{r.label}</dt>
                    <dd className="mt-1 text-sm font-extrabold text-cream">{r.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {employer && <JobMatchCard item={item} ar={ar} />}

          {item.description && (
            <section className="mt-4 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-5">
              <h2 className="text-base font-extrabold text-cream">{ar ? "وصف الوظيفة" : "Job description"}</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-200">{stripDuplicateTitle(item.description, item.title)}</p>
            </section>
          )}

          {item.fields?.requirements && (
            <section className="mt-4 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-5">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-cream">
                <FileText className="h-4 w-4 text-gold-400" /> {ar ? "الشروط والمتطلبات" : "Requirements"}
              </h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-200">{item.fields.requirements}</p>
            </section>
          )}

          {item.fields?.qualifications && (
            <section className="mt-4 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-5">
              <h2 className="text-base font-extrabold text-cream">{ar ? "المؤهلات والخبرات" : "Qualifications"}</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-200">{item.fields.qualifications}</p>
            </section>
          )}

          <div className="mt-4">
            <TranslateBlock
              title={item.title}
              description={item.description ?? ""}
              extra={[item.fields?.requirements, item.fields?.qualifications].filter(Boolean).join("\n")}
            />
          </div>

          <div className="mt-4">
            <RatingForm subjectType="submission" subjectId={item._id} />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-ink-400">
            <span className="flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" /> {employer ? (ar ? "وظيفة معروضة" : "Job offer") : ar ? "باحث عن عمل" : "Job seeker"}</span>
            <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {timeAgo(item.publishedAt ?? item.createdAt)}</span>
            {location && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {location}</span>}
          </div>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-gold-500/25 bg-gradient-to-b from-ink-900 to-ink-950 p-5 shadow-xl">
            <p className="text-sm font-extrabold text-cream">
              {employer ? (ar ? "التقديم على الوظيفة" : "Apply for this job") : ar ? "توظيف هذا الباحث" : "Hire this candidate"}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
              {ar
                ? "قدّم بدون سيرة ذاتية الآن، أو أرسل سيرتك PDF عبر واتساب فريق VIP Yemen."
                : "Apply without a CV now, or send your PDF CV via the ViP Yemen WhatsApp."}
            </p>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="btn-gold mt-4 w-full"
            >
              <Send className="h-4 w-4" />
              {employer ? (ar ? "التقديم بدون سيرة ذاتية" : "Apply without CV") : ar ? "اطلب توظيفه الآن" : "Request to hire"}
            </button>

            <a
              href={employer ? cvWa : advertiserWa ?? platformWa}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-extrabold text-emerald-300 hover:bg-emerald-500/20"
            >
              <MessageCircle className="h-4 w-4" />
              {employer
                ? ar ? "التقديم بالسيرة الذاتية (PDF) عبر واتساب" : "Apply with CV (PDF) via WhatsApp"
                : ar ? "تواصل مع الباحث عبر واتساب" : "Chat with candidate on WhatsApp"}
            </a>
            <p className="mt-3 text-center text-[10px] leading-relaxed text-ink-400">
              {ar ? "كل طلب يُسجَّل لدى إدارة المنصة ويُتابَع حتى الرد." : "Every application is recorded and followed up by the team."}
            </p>
          </div>

          <div className="mt-3 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-400">
              {ar ? "جهة النشر" : "Publisher"}
            </p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <Link to={`/profile/${item._id}`} className="text-sm font-extrabold text-cream hover:text-gold-300 hover:underline">
                {company}
              </Link>
              <span
                className={
                  item.phoneVerified
                    ? "chip !border-emerald-500/40 !bg-emerald-500/10 !text-emerald-300"
                    : "chip !border-amber-500/40 !bg-amber-500/10 !text-amber-300"
                }
              >
                {item.phoneVerified ? (ar ? "موثّق" : "Verified") : ar ? "قيد التوثيق" : "Pending"}
              </span>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-ink-400">
              {ar
                ? "كل إعلان يُراجع بشرياً، ويُحفظ اسم جهة النشر ورقمها. لا تُنشر إعلانات مجهولة الهوية."
                : "Every listing is reviewed and the publisher's name and phone are recorded. Anonymous ads are not published."}
            </p>
          </div>
        </aside>
      </div>

      {similar.length > 0 && (
        <div className="container-app pb-8">
          <h2 className="mb-4 text-lg font-extrabold text-cream">{ar ? "وظائف مشابهة" : "Similar jobs"}</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {similar.map((s) => <JobCard key={s._id} item={s} />)}
          </div>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gold-500/25 bg-ink-950/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="btn-gold flex-1"
          >
            <Send className="h-4 w-4" />
            {employer ? (ar ? "قدّم الآن — بدون سيرة" : "Apply now — no CV") : ar ? "اطلب توظيفه الآن" : "Request to hire"}
          </button>
          {!employer && contactPhone && (
            <a
              href={`tel:${contactPhone}`}
              aria-label={ar ? "اتصال" : "Call"}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gold-500/40 bg-gold-500/10 text-gold-300"
            >
              <Phone className="h-5 w-5" />
            </a>
          )}
          <a
            href={employer ? cvWa : advertiserWa ?? platformWa}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={ar ? "واتساب" : "WhatsApp"}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
          >
            <MessageCircle className="h-5 w-5" />
          </a>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-4 sm:items-center" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-gold-500/25 bg-ink-950 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-cream">
                  {employer ? (ar ? "التقديم السريع" : "Quick apply") : ar ? "طلب توظيف سريع" : "Quick hire request"}
                </h2>
                <p className="mt-1 text-xs text-ink-400">{item.title}</p>
              </div>
              <button
                type="button"
                onClick={() => { setOpen(false); setState("idle"); setError(""); }}
                aria-label={ar ? "إغلاق" : "Close"}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600/60 text-ink-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {state === "done" ? (
              <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-300" />
                <p className="mt-2 text-sm font-extrabold text-emerald-200">{ar ? "تم استلام طلبك" : "Application received"}</p>
                <p className="mt-1 text-xs text-ink-300">{ar ? "ستتواصل معك إدارة VIP Yemen لمتابعة طلبك." : "The ViP Yemen team will follow up with you."}</p>
                <button type="button" onClick={() => { setOpen(false); setState("idle"); setName(""); setPhone(""); setNote(""); }} className="btn-ghost mx-auto mt-4">
                  {ar ? "إغلاق" : "Close"}
                </button>
              </div>
            ) : (
              <>
                <label className="mt-4 block text-xs font-bold text-ink-300">
                  {ar ? "الاسم" : "Name"} *
                  <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-sm text-cream outline-none focus:border-gold-500/60" />
                </label>
                <label className="mt-3 block text-xs font-bold text-ink-300">
                  {ar ? "رقم الهاتف / واتساب" : "Phone / WhatsApp"} *
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" inputMode="tel" className="mt-1 w-full rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-left text-sm text-cream outline-none focus:border-gold-500/60" placeholder="7XXXXXXXX" />
                </label>
                {employer && (
                  <>
                    <label className="mt-3 block text-xs font-bold text-ink-300">
                      {ar ? "البريد الإلكتروني (اختياري)" : "Email (optional)"}
                      <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" dir="ltr" className="mt-1 w-full rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-left text-sm text-cream outline-none focus:border-gold-500/60" />
                    </label>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <label className="block text-xs font-bold text-ink-300">
                        {ar ? "المدينة" : "City"}
                        <input value={city} onChange={(e) => setCity(e.target.value)} className="mt-1 w-full rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-sm text-cream outline-none focus:border-gold-500/60" />
                      </label>
                      <label className="block text-xs font-bold text-ink-300">
                        {ar ? "الخبرة" : "Experience"}
                        <input value={experience} onChange={(e) => setExperience(e.target.value)} placeholder={ar ? "مثال: 3 سنوات" : "e.g. 3 years"} className="mt-1 w-full rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-sm text-cream outline-none focus:border-gold-500/60" />
                      </label>
                    </div>
                    <label className="mt-3 block text-xs font-bold text-ink-300">
                      {ar ? "رابط السيرة الذاتية (اختياري)" : "CV link (optional)"}
                      <input value={cvUrl} onChange={(e) => setCvUrl(e.target.value)} dir="ltr" placeholder="https://…" className="mt-1 w-full rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-left text-sm text-cream outline-none focus:border-gold-500/60" />
                    </label>
                  </>
                )}
                <label className="mt-3 block text-xs font-bold text-ink-300">
                  {employer ? (ar ? "نبذة / رسالة التقديم (اختياري)" : "Cover note (optional)") : ar ? "نبذة قصيرة (اختياري)" : "Short note (optional)"}
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="mt-1 w-full resize-none rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-sm text-cream outline-none focus:border-gold-500/60" />
                </label>
                {employer && (
                  <label className="mt-3 flex items-start gap-2 text-[11px] font-semibold leading-relaxed text-ink-300">
                    <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#d4af37]" />
                    {ar
                      ? "أوافق على مشاركة اسمي ورقمي وبيانات تقديمي مع جهة النشر لمتابعة هذه الوظيفة."
                      : "I agree to share my name, phone and application details with the employer for this job."}
                  </label>
                )}
                {error && <p className="mt-2 text-xs font-bold text-rose-300">{error}</p>}
                {state === "error" && <p className="mt-2 text-xs font-bold text-rose-300">{ar ? "تعذّر الإرسال. حاول مجدداً." : "Could not send. Try again."}</p>}
                <button type="button" onClick={submit} disabled={state === "sending"} className="btn-gold mt-4 w-full disabled:opacity-60">
                  {state === "sending" ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                  {state === "sending" ? (ar ? "جارٍ الإرسال…" : "Sending…") : ar ? "إرسال الطلب" : "Send application"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
