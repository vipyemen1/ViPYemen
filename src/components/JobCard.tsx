import { Link } from "react-router-dom";
import { ArrowLeft, Building2, Clock, MapPin, Wallet } from "lucide-react";
import type { PublicSubmission } from "./SubmissionCard";
import { Card } from "./ui";
import { useLang } from "@/lib/i18n";
import { timeAgo } from "@/lib/utils";
import { RatingStars } from "./Rating";
import type { RatingSummary } from "@/lib/ratings";
import { TranslateBlock } from "./TranslateBlock";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "VY";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function JobCard({ item, rating }: { item: PublicSubmission; rating?: RatingSummary }) {
  const { lang } = useLang();
  const ar = lang === "ar";
  const employer = item.type === "employer";
  const company = employer ? item.fields?.company || item.fullName : item.fullName;
  const workType = item.fields?.workType || "";
  const salary = employer ? item.fields?.salary : item.fields?.expectedSalary;
  const experience = item.fields?.experience || "";
  const profession = item.fields?.profession || "";
  const location = item.address || item.fields?.district || "";
  const isNew = Date.now() - (item.publishedAt ?? item.createdAt) < 7 * 86400000;
  const noExperience = /بدون|لا خبرة|0\s*سن|fresh/i.test(experience);
  const remote = /عن بُعد|عن بعد|remote/i.test(workType);

  return (
    <Card className="card-surface-hover flex h-full flex-col p-5">
      <div className="flex items-start gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold-500/30 bg-gold-500/10 text-sm font-black text-gold-300">
          {initials(company)}
        </div>
        <div className="min-w-0 flex-1">
          <Link
            to={`/job/${item._id}`}
            className="line-clamp-2 text-base font-extrabold leading-snug text-cream transition-colors hover:text-gold-200"
          >
            {item.title}
            {(item as any).sourceUrl && (
              <a href={String((item as any).sourceUrl)} target="_blank" rel="noopener noreferrer"
                className="mt-1 block text-[11px] font-bold text-gold-300 underline">عرض المصدر الأصلي ↗</a>
            )}
          </Link>
          <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-ink-300">
            <Building2 className="h-3.5 w-3.5 shrink-0 text-ink-400" />
            <span className="line-clamp-1">
              {company}
              {location ? ` · ${location}` : ""}
              {workType ? ` · ${workType}` : ""}
            </span>
          </p>
        </div>
      </div>

      <p className="mt-3 flex items-center gap-2 text-sm font-extrabold text-gold-300">
        <Wallet className="h-4 w-4 shrink-0" />
        {salary?.trim() || (ar ? "يُحدَّد بعد المقابلة" : "To be determined after interview")}
      </p>

      {item.description && (
        <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ink-300">{item.description}</p>
      )}

      <TranslateBlock
        title={item.title}
        description={item.description ?? ""}
        extra={[item.fields?.requirements, item.fields?.qualifications, item.fields?.skills]
          .filter(Boolean)
          .join("\n")}
        compact
      />

      <div className="mt-3 flex flex-wrap gap-1.5">
        {profession && <span className="chip">{profession}</span>}
        {remote && (
          <span className="chip !border-sky-500/40 !bg-sky-500/10 !text-sky-300">
            {ar ? "عن بُعد" : "Remote"}
          </span>
        )}
        {isNew && (
          <span className="chip !border-emerald-500/40 !bg-emerald-500/10 !text-emerald-300">
            {ar ? "جديد" : "New"}
          </span>
        )}
        {noExperience && (
          <span className="chip !border-violet-500/40 !bg-violet-500/10 !text-violet-300">
            {ar ? "بدون خبرة" : "No experience"}
          </span>
        )}
      </div>

      <div className="mt-2">
        <RatingStars summary={rating} compact />
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-ink-700/50 pt-3">
        <span className="flex items-center gap-1 text-[11px] font-semibold text-ink-400">
          <Clock className="h-3.5 w-3.5" /> {timeAgo(item.publishedAt ?? item.createdAt)}
        </span>
        {location && (
          <span className="flex max-w-[45%] items-center gap-1 text-[11px] font-semibold text-ink-400">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="line-clamp-1">{location}</span>
          </span>
        )}
      </div>

      <Link to={`/job/${item._id}`} className="btn-gold mt-3 w-full !py-2.5 text-sm">
        {employer ? (ar ? "قدّم الآن" : "Apply now") : ar ? "تواصل لتوظيفه" : "Contact to hire"}
        <ArrowLeft className="h-4 w-4" />
      </Link>
    </Card>
  );
}
