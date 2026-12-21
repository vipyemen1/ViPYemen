import { useState } from "react";
import { Link } from "react-router-dom";
import {
  BadgeCheck,
  CheckCircle2,
  Heart,
  ImageOff,
  Layers,
  MapPin,
  Maximize,
  Scale,
} from "lucide-react";
import type { PublicSubmission } from "./SubmissionCard";
import { Card } from "./ui";
import { useLang } from "@/lib/i18n";
import { cn, timeAgo } from "@/lib/utils";
import {
  amountText,
  coverImage,
  locationOf,
  numericField,
  pricePerM2,
  purposeLabel,
  purposeOf,
} from "@/lib/property";
import { useStoredIds, toggleList, MAX_COMPARE } from "@/lib/propertyLists";
import { RatingStars } from "./Rating";
import type { RatingSummary } from "@/lib/ratings";
import { TranslateBlock } from "./TranslateBlock";

/**
 * 🏠 كرت العقار المختصر — للتصفح فقط.
 * لا يحتوي أي زر تواصل أو طلب؛ النقر على الصورة/العنوان يفتح صفحة التفاصيل.
 */
export function RealEstateCard({ item, rating }: { item: PublicSubmission; rating?: RatingSummary }) {
  const { lang } = useLang();
  const ar = lang === "ar";
  const [imgFailed, setImgFailed] = useState(false);
  const favorites = useStoredIds("favorites");
  const compare = useStoredIds("compare");
  const isSaved = favorites.includes(item._id);
  const inCompare = compare.includes(item._id);
  const compareFull = compare.length >= MAX_COMPARE && !inCompare;
  const sold = item.status === "sold";
  const purpose = purposeOf(item);
  const image = coverImage(item);
  const area = numericField(item, "area");
  const rooms = numericField(item, "rooms");
  const floors = numericField(item, "floors");
  const baths = numericField(item, "bathrooms");
  const perM2 = pricePerM2(item);
  const district = locationOf(item);
  const typeLabel = item.fields?.propertyType || "";

  const purposeTone =
    purpose === "rent"
      ? "border-sky-400/40 bg-sky-500/85 text-white"
      : purpose === "installment"
        ? "border-amber-400/40 bg-amber-500/90 text-ink-950"
        : purpose === "sale"
          ? "border-emerald-400/40 bg-emerald-500/85 text-white"
          : "border-gold-500/40 bg-ink-950/80 text-gold-300";

  const specs = [
    area ? `${area.toLocaleString("en-US")} ${ar ? "م²" : "m²"}` : null,
    floors ? `${floors} ${ar ? "طابق" : floors > 2 ? "floors" : "floor"}` : null,
    rooms ? `${rooms} ${ar ? "غرفة" : rooms > 2 ? "rooms" : "room"}` : null,
    baths ? `${baths} ${ar ? "حمام" : baths > 2 ? "bathrooms" : "bathroom"}` : null,
  ].filter(Boolean);

  function onCompare() {
    const res = toggleList("compare", item._id);
    if (res === "full") return;
  }

  return (
    <Card className={cn("card-surface-hover group flex h-full flex-col overflow-hidden", sold && "opacity-90")}>
      <div className={cn("relative w-full overflow-hidden bg-ink-900", image && !imgFailed ? "aspect-[16/9]" : "h-16")}>
        <Link to={`/property/${item._id}`} aria-label={item.title} className="absolute inset-0">
          {image && !imgFailed ? (
            <img
              src={image}
              alt={item.title}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-between bg-gradient-to-l from-ink-900 via-ink-800 to-ink-900 px-4">
              <span className="text-sm font-black text-gold-300">ViP Yemen</span>
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-ink-300">
                <ImageOff className="h-3.5 w-3.5" /> {ar ? "عقارات" : "Real estate"}
              </span>
            </div>
          )}
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-950/55 via-transparent to-transparent" />
        </Link>

        <span
          className={cn(
            "pointer-events-none absolute right-3 top-3 rounded-full border px-2.5 py-1 text-[11px] font-black shadow-lg backdrop-blur",
            sold ? "border-ink-400/30 bg-ink-800/90 text-ink-200" : purposeTone
          )}
        >
          {sold ? (ar ? "تم البيع" : "Sold") : purposeLabel(purpose, lang)}
        </span>

        <button
          type="button"
          onClick={() => toggleList("favorites", item._id)}
          aria-label={isSaved ? (ar ? "إزالة من المفضلة" : "Remove from favorites") : ar ? "حفظ في المفضلة" : "Save to favorites"}
          aria-pressed={isSaved}
          className={cn(
            "absolute left-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border shadow-lg backdrop-blur transition-all",
            isSaved
              ? "border-rose-400/50 bg-rose-500/20 text-rose-300"
              : "border-white/20 bg-ink-950/55 text-white/90 hover:border-rose-400/50 hover:text-rose-300"
          )}
        >
          <Heart className={cn("h-4 w-4", isSaved && "fill-current")} />
        </button>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-lg font-black leading-none text-gold-300">
            {item.price ? amountText(item.price, item.currency, lang) : ar ? "السعر عند التواصل" : "Price on request"}
          </p>
          {purpose && (
            <span className="shrink-0 text-[11px] font-bold text-ink-400">
              / {purposeLabel(purpose, lang)}
            </span>
          )}
        </div>
        {perM2 && (
          <p className="mt-1 text-[11px] font-semibold text-ink-400">
            {ar ? "سعر المتر" : "Price per m²"}: {perM2.toLocaleString("en-US")}{" "}
            {item.currency === "usd" ? "$" : ar ? "ريال" : "YER"}
          </p>
        )}

        <Link
          to={`/property/${item._id}`}
          className="mt-2 line-clamp-2 text-sm font-extrabold leading-snug text-cream transition-colors hover:text-gold-200"
        >
          {item.title}
          {(item as any).sourceUrl && (
            <a href={String((item as any).sourceUrl)} target="_blank" rel="noopener noreferrer"
              className="mr-1 inline-block text-[11px] font-bold text-gold-300 underline">عرض المصدر الأصلي ↗</a>
          )}
        </Link>

        {district && (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-300">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-gold-500/80" />
            <span className="line-clamp-1">
              {district}
              {typeLabel ? ` · ${typeLabel}` : ""}
            </span>
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-ink-200">
          {specs.length > 0 ? (
            specs.map((s, i) => (
              <span key={String(s)} className="flex items-center gap-2">
                {i > 0 && <span className="text-ink-500">·</span>}
                <span className="flex items-center gap-1">
                  {i === 0 && area ? <Maximize className="h-3 w-3 text-ink-400" /> : null}
                  {s}
                </span>
              </span>
            ))
          ) : (
            <span className="flex items-center gap-1 text-ink-400">
              <Layers className="h-3 w-3" /> {ar ? "التفاصيل في صفحة العقار" : "Details on the property page"}
            </span>
          )}
        </div>

        <div className="mt-2">
          <RatingStars summary={rating} compact />
        </div>

        <TranslateBlock title={item.title} description={item.description ?? ""} compact />

        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-[11px] font-semibold text-ink-400">
          {item.phoneVerified ? (
            <span className="flex items-center gap-1 text-emerald-300/90">
              <BadgeCheck className="h-3.5 w-3.5" /> {ar ? "رقم موثّق" : "Verified number"}
            </span>
          ) : (
            <span className="flex items-center gap-1 text-ink-300">
              <CheckCircle2 className="h-3.5 w-3.5" /> {ar ? "مراجَع من الإدارة" : "Admin reviewed"}
            </span>
          )}
          <span>·</span>
          <span>{timeAgo(item.publishedAt ?? item.createdAt)}</span>
        </div>

        <button
          type="button"
          onClick={onCompare}
          disabled={compareFull}
          title={compareFull ? (ar ? `الحد الأقصى ${MAX_COMPARE} عقارات` : `Compare up to ${MAX_COMPARE}`) : undefined}
          className={cn(
            "mt-3 flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-[11px] font-black transition-colors",
            inCompare
              ? "border-gold-500/60 bg-gold-500/15 text-gold-200"
              : "border-ink-600/60 text-ink-300 hover:border-gold-500/50 hover:text-gold-200",
            compareFull && "cursor-not-allowed opacity-40"
          )}
        >
          <Scale className="h-3.5 w-3.5" />
          {inCompare ? (ar ? "في المقارنة ✓" : "In compare ✓") : ar ? "+ أضف للمقارنة" : "+ Compare"}
        </button>
      </div>
    </Card>
  );
}
