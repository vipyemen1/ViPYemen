import { Link, useParams } from "react-router-dom";
import { useOptionalQuery } from "@/lib/snapshot";
import { ArrowRight, BadgeCheck, Briefcase, ExternalLink, MapPin, UserRound } from "lucide-react";
import { api } from "../convex/_generated/api";
import { EmptyState, Spinner } from "@/components/ui";
import { useLang } from "@/lib/i18n";

export function JobProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { lang } = useLang();
  const ar = lang === "ar";
  const profile = useOptionalQuery(api.submissions.getJobProfile, id ? { id: id as never } : "skip");

  if (profile === undefined) {
    return <div className="flex justify-center py-24 text-gold-400"><Spinner className="h-8 w-8" /></div>;
  }
  if (!profile) {
    return (
      <div className="container-app py-20">
        <EmptyState
          title={ar ? "الملف غير موجود أو غير منشور" : "Profile not found"}
          hint={ar ? "تصفّح الوظائف المتاحة." : "Browse available jobs."}
        />
        <div className="mt-6 flex justify-center"><Link to="/jobs" className="btn-gold"><ArrowRight className="h-4 w-4" /> {ar ? "الوظائف" : "Jobs"}</Link></div>
      </div>
    );
  }

  const isSeeker = profile.kind === "seeker";
  const name = isSeeker ? profile.fullName : profile.companyName;
  const link = (url?: string) => url && /^https?:\/\//i.test(url) ? url : undefined;

  return (
    <div className="container-app max-w-3xl py-10">
      <div className="rounded-2xl border border-gold-500/25 bg-gradient-to-b from-ink-900 to-ink-950 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-gold-500/30 bg-gold-500/10 text-2xl font-black text-gold-300">
              {!isSeeker && link(profile.logoUrl) ? (
                <img src={profile.logoUrl} alt="" className="h-full w-full object-cover" />
              ) : isSeeker ? <UserRound className="h-8 w-8" /> : name.slice(0, 2)}
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-ink-400">
                {isSeeker ? (ar ? "باحث عن عمل" : "Job seeker") : ar ? "جهة نشر" : "Employer"}
              </p>
              <h1 className="mt-1 text-xl font-black text-cream">{name}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-300">
                {isSeeker && profile.profession && <span className="chip">{profile.profession}</span>}
                {profile.city && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {profile.city}</span>}
                {!isSeeker && profile.phoneVerified && (
                  <span className="inline-flex items-center gap-1 text-emerald-300"><BadgeCheck className="h-3.5 w-3.5" /> {ar ? "موثّق" : "Verified"}</span>
                )}
              </p>
            </div>
          </div>
          <Link to={`/jobs/${id}`} className="btn-ghost !py-2 text-xs">
            <Briefcase className="h-4 w-4" /> {ar ? "الإعلان" : "Listing"}
          </Link>
        </div>

        {isSeeker ? (
          <div className="mt-6 space-y-4 text-sm leading-relaxed text-ink-200">
            {profile.availability && <p><b className="text-cream">{ar ? "التوفر:" : "Availability:"}</b> {profile.availability}</p>}
            {profile.experience && <p><b className="text-cream">{ar ? "الخبرة:" : "Experience:"}</b> {profile.experience}</p>}
            {profile.skills && <p><b className="text-cream">{ar ? "المهارات:" : "Skills:"}</b> {profile.skills}</p>}
            {profile.certificates && <p className="whitespace-pre-line"><b className="text-cream">{ar ? "الشهادات:" : "Certificates:"}</b> {profile.certificates}</p>}
            <div className="flex flex-wrap gap-2">
              {link(profile.cvUrl) && <a href={profile.cvUrl} target="_blank" rel="noopener noreferrer" className="btn-gold !py-2 text-xs"><ExternalLink className="h-4 w-4" /> {ar ? "السيرة الذاتية" : "CV"}</a>}
              {link(profile.portfolioUrl) && <a href={profile.portfolioUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost !py-2 text-xs"><ExternalLink className="h-4 w-4" /> {ar ? "معرض الأعمال" : "Portfolio"}</a>}
              {link(profile.videoUrl) && <a href={profile.videoUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost !py-2 text-xs"><ExternalLink className="h-4 w-4" /> {ar ? "فيديو تعريفي" : "Intro video"}</a>}
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-4 text-sm leading-relaxed text-ink-200">
            {profile.about && <p className="whitespace-pre-line">{profile.about}</p>}
            {profile.employees && <p><b className="text-cream">{ar ? "عدد الموظفين:" : "Employees:"}</b> {profile.employees}</p>}
            {link(profile.website) && <a href={profile.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky-300 hover:underline"><ExternalLink className="h-3.5 w-3.5" /> {profile.website}</a>}
          </div>
        )}

        <p className="mt-6 rounded-xl border border-ink-700 bg-ink-950/50 p-3 text-[11px] leading-relaxed text-ink-400">
          {ar
            ? "لا يُعرض هاتف أو بريد هذا الطرف علناً. التواصل يتم عبر طلب على المنصة وموافقة صريحة."
            : "Phone and email are not public. Contact happens through a platform request and explicit consent."}
        </p>
      </div>
    </div>
  );
}
