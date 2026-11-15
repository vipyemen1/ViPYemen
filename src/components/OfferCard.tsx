import { Link } from "react-router-dom";
import { ArrowLeft, BadgePercent, Crown, ImageOff } from "lucide-react";
import { Badge, Card } from "./ui";
import { useLang } from "@/lib/i18n";
import { formatCountdown, useCountdown } from "@/lib/useCountdown";
import { useState } from "react";
import { RatingStars } from "./Rating";
import type { RatingSummary } from "@/lib/ratings";
import { TranslateBlock } from "./TranslateBlock";

export interface PublicOffer {
  _id: string;
  title: string;
  description: string;
  imageUrl?: string;
  videoUrl?: string;
  originalPrice?: number;
  offerPrice?: number;
  discountPercent?: number;
  isFeatured: boolean;
  status?: string;
  platformExpiresAt?: number;
  createdAt: number;
}

/** 🏷️ كرت عرض مختصر — للتفاصيل والطلب انتقل إلى صفحة العرض. */
export function OfferCard({ offer, rating }: { offer: PublicOffer; rating?: RatingSummary }) {
  const { lang } = useLang();
  const ar = lang === "ar";
  const [imgFailed, setImgFailed] = useState(false);
  const { remaining, expired } = useCountdown(offer.platformExpiresAt);
  const discount =
    offer.discountPercent ??
    (offer.originalPrice && offer.offerPrice && offer.originalPrice > offer.offerPrice
      ? Math.round((1 - offer.offerPrice / offer.originalPrice) * 100)
      : undefined);

  return (
    <Card
      className={`card-surface-hover flex h-full flex-col overflow-hidden ${
        offer.isFeatured ? "border-gold-500/50 shadow-[0_8px_40px_-12px_rgba(212,175,55,0.3)]" : ""
      }`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-ink-900">
        <Link to={`/offer/${offer._id}`} className="absolute inset-0" aria-label={offer.title}>
          {offer.imageUrl && !imgFailed ? (
            <img
              src={offer.imageUrl}
              alt={offer.title}
              loading="lazy"
              decoding="async"
              width={640}
              height={480}
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-ink-800 to-ink-950 text-ink-400">
              <ImageOff className="h-7 w-7" />
              <span className="text-[11px] font-bold">{ar ? "لا توجد صورة" : "No photo"}</span>
            </div>
          )}
        </Link>

        {discount ? (
          <span className="pointer-events-none absolute right-3 top-3 rounded-full border border-rose-400/40 bg-rose-500/90 px-2.5 py-1 text-[11px] font-black text-white shadow-lg">
            -{discount}%
          </span>
        ) : null}

        {offer.isFeatured && (
          <span className="pointer-events-none absolute left-3 top-3 flex items-center gap-1 rounded-full border border-gold-500/50 bg-ink-950/80 px-2.5 py-1 text-[10px] font-black text-gold-300 backdrop-blur">
            <Crown className="h-3 w-3" /> {ar ? "مميّز" : "Featured"}
          </span>
        )}

        {offer.platformExpiresAt && !expired && (
          <span className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-ink-950/80 px-2.5 py-1 text-[10px] font-black text-amber-300 backdrop-blur">
            ⏳ {formatCountdown(remaining)}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <Link
          to={`/offer/${offer._id}`}
          className="line-clamp-2 text-sm font-extrabold leading-snug text-cream transition-colors hover:text-gold-200"
        >
          {offer.title}
        </Link>
        <p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-ink-300">{offer.description}</p>
        <TranslateBlock title={offer.title} description={offer.description} compact />
        <div className="mt-2">
          <RatingStars summary={rating} compact />
        </div>

        {offer.offerPrice !== undefined && (
          <div className="mt-3 flex flex-wrap items-baseline gap-2">
            <span className="text-xl font-black text-gold-300">
              {offer.offerPrice.toLocaleString("en-US")} {ar ? "ريال" : "YER"}
            </span>
            {offer.originalPrice !== undefined && offer.originalPrice > offer.offerPrice && (
              <span className="text-xs font-bold text-ink-400 line-through">
                {offer.originalPrice.toLocaleString("en-US")}
              </span>
            )}
          </div>
        )}

        {expired && (
          <Badge className="mt-2 w-fit border-ink-500/40 bg-ink-800 text-ink-300">
            {ar ? "انتهى العرض" : "Ended"}
          </Badge>
        )}

        <Link to={`/offer/${offer._id}`} className="btn-gold mt-auto w-full !py-2.5 text-sm">
          <BadgePercent className="h-4 w-4" />
          {ar ? "تفاصيل العرض والطلب" : "View offer & order"}
          <ArrowLeft className="h-4 w-4" />
        </Link>
      </div>
    </Card>
  );
}
