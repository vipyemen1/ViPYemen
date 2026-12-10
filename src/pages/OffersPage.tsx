import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { isQueryFailure } from "@/lib/backendShim";
import { useOptionalQuery } from "@/lib/snapshot";
import { LogoMark } from "@/components/Logo";
import { RatingStars } from "@/components/Rating";
import { ratingsSummariesRef } from "@/lib/ratings";
import { motion } from "framer-motion";
import { Crown, MessageCircle, PlayCircle, BadgePercent, ShieldCheck } from "lucide-react";
import { api } from '@/lib/api';
import { OfferCard, type PublicOffer } from "@/components/OfferCard";
import { Badge, EmptyState, Spinner } from "@/components/ui";
import { PLATFORM_WHATSAPP_DISPLAY, PLATFORM_WHATSAPP_LINK } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { useSnapshotQuery } from "@/lib/snapshot";

export function OffersPage() {
  const { t, lang } = useLang();
  const offers = useSnapshotQuery("offers.published", api.offers.listPublished);
  const offersError = isQueryFailure(offers) ? offers.error : null;
  const allRows = (Array.isArray(offers) ? offers : []) as unknown as PublicOffer[];
  const [searchParams, setSearchParams] = useSearchParams();
  const sort = searchParams.get("sort") ?? "all";
  const rows = useMemo(() => {
    const now = Date.now();
    if (sort === "today") {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      return allRows.filter((o) => o.createdAt >= start.getTime());
    }
    if (sort === "discount") {
      return [...allRows].sort((a, b) => (b.discountPercent ?? 0) - (a.discountPercent ?? 0));
    }
    if (sort === "ending") {
      return allRows
        .filter((o) => o.platformExpiresAt && o.platformExpiresAt > now)
        .sort((a, b) => (a.platformExpiresAt ?? 0) - (b.platformExpiresAt ?? 0));
    }
    return allRows;
  }, [allRows, sort]);
  const featured = rows.find((o) => o.isFeatured) ?? rows[0];
  const rest = rows.filter((o) => o._id !== featured?._id);
  const ratingSubjects = useMemo(
    () => rows.map((o) => ({ subjectType: "offer", subjectId: o._id })),
    [rows]
  );
  const ratingMap = useOptionalQuery(ratingsSummariesRef, { subjects: ratingSubjects });

  return (
    <div className="animate-fade-up">
      <section className="relative overflow-hidden border-b border-ink-700/50">
        <div
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              "radial-gradient(circle at 15% 20%, rgba(212,175,55,0.4), transparent 45%), radial-gradient(circle at 85% 80%, rgba(212,175,55,0.15), transparent 40%)",
          }}
        />
        <div className="container-app relative py-14 text-center sm:py-16">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="chip mx-auto !border-gold-500/40 !bg-gold-500/10 !text-gold-300">
              <Crown className="h-3.5 w-3.5" />
              {t("offersHallBadge")}
            </span>
            <h1 className="section-title mt-4 text-cream">
              {t("offersHallTitle").split(" ").slice(0, -1).join(" ")}{" "}
              <span className="gold-text">{t("offersHallTitle").split(" ").slice(-1)}</span>
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-ink-300">
              {t("offersHallSub")}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold text-ink-300">
              <span className="chip !border-gold-500/40 !bg-gold-500/10 !text-gold-300">
                <BadgePercent className="h-3.5 w-3.5" /> {t("realDiscounts")}
              </span>
              <span className="chip !border-emerald-500/40 !bg-emerald-500/10 !text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" /> {t("adminVerified")}
              </span>
              <span className="chip !border-sky-500/40 !bg-sky-500/10 !text-sky-300">
                <LogoMark className="h-4 w-4" /> {t("liveUpdates")}
              </span>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="container-app py-12">
        <div className="mb-6 flex flex-wrap gap-2">
          {[
            { value: "all", ar: "الكل", en: "All" },
            { value: "today", ar: "اليوم", en: "Today" },
            { value: "discount", ar: "أعلى خصم", en: "Highest discount" },
            { value: "ending", ar: "ينتهي قريباً", en: "Ending soon" },
          ].map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                if (f.value === "all") next.delete("sort");
                else next.set("sort", f.value);
                setSearchParams(next, { replace: true });
              }}
              className={
                sort === f.value
                  ? "rounded-lg bg-gold-500 px-3 py-1.5 text-xs font-bold text-ink-950"
                  : "rounded-lg border border-ink-600/60 px-3 py-1.5 text-xs font-bold text-ink-300 hover:border-gold-500/50"
              }
            >
              {lang === "ar" ? f.ar : f.en}
            </button>
          ))}
        </div>

        {offers === undefined ? (
          <div className="flex justify-center py-16 text-gold-400">
            <Spinner className="h-8 w-8" />
          </div>
        ) : offersError ? (
          <EmptyState title={offersError} hint={lang === "ar" ? "تعذّر تحميل العروض من Supabase." : "Offers could not be loaded from Supabase."} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={t("noOffers")}
            hint={sort === "all" ? t("noOffersHint") : "لا توجد عروض مطابقة لهذا الفلتر — اختر «الكل»."}
          />
        ) : (
          <>
            {featured && (
              <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55 }}
                className="relative mb-10 overflow-hidden rounded-3xl border border-gold-500/40 shadow-[0_20px_80px_-30px_rgba(212,175,55,0.45)]"
              >
                <div className="absolute inset-0 bg-gradient-to-l from-ink-950 via-ink-950/85 to-ink-900/40" />
                {featured.imageUrl && (
                  <img
                    src={featured.imageUrl}
                    alt={featured.title}
                    fetchPriority="high"
                    decoding="async"
                    sizes="100vw"
                    className="absolute inset-0 h-full w-full object-cover opacity-45"
                  />
                )}
                <div className="relative grid gap-6 p-7 sm:p-10 lg:grid-cols-[1.4fr_1fr] lg:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className="border-gold-500/50 bg-gold-500/20 text-gold-200">
                        <Crown className="h-3.5 w-3.5" />
                        {t("featuredOffer")}
                      </Badge>
                      {featured.discountPercent ? (
                        <Badge className="border-rose-500/50 bg-rose-500/15 text-rose-300">
                          <BadgePercent className="h-3.5 w-3.5" />
                          {t("discount")} {featured.discountPercent}%
                        </Badge>
                      ) : null}
                    </div>
                    <h2 className="mt-4 text-2xl font-black leading-snug text-cream sm:text-3xl">
                      {featured.title}
                    </h2>
                    <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-200">
                      {featured.description}
                    </p>
                    <div className="mt-2">
                      <RatingStars summary={ratingMap?.[`offer:${featured._id}`]} />
                    </div>
                    <div className="mt-5 flex flex-wrap items-center gap-4">
                      {featured.offerPrice !== undefined && (
                        <div className="flex items-baseline gap-2.5">
                          <span className="text-3xl font-black text-gold-300">
                            {featured.offerPrice.toLocaleString("en-US")}
                            <span className="mr-1 text-sm font-bold">{t("riyal")}</span>
                          </span>
                          {featured.originalPrice !== undefined && (
                            <span className="text-sm font-bold text-ink-400 line-through">
                              {featured.originalPrice.toLocaleString("en-US")}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="mt-6 flex flex-wrap gap-3">
                      <Link to={`/offer/${featured._id}`} className="btn-gold">
                        <MessageCircle className="h-4 w-4" />
                        {t("requestOffer")}
                      </Link>
                      {featured.videoUrl && (
                        <a
                          href={featured.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-ghost"
                        >
                          <PlayCircle className="h-4 w-4 text-gold-400" />
                          {t("watchVideo")}
                        </a>
                      )}
                    </div>
                  </div>
                  {featured.imageUrl && (
                    <div className="hidden lg:block">
                      <img
                        src={featured.imageUrl}
                        alt={featured.title}
                        className="aspect-video w-full rounded-2xl border border-gold-500/30 object-cover shadow-2xl"
                      />
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {rest.length > 0 && (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {rest.map((offer, i) => (
                  <motion.div
                    key={offer._id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.07, duration: 0.45 }}
                  >
                    <OfferCard offer={offer} rating={ratingMap?.[`offer:${offer._id}`]} />
                  </motion.div>
                ))}
              </div>
            )}

            <div className="mt-12 flex flex-col items-center gap-4 rounded-3xl border border-gold-500/25 bg-gold-500/5 p-8 text-center">
              <p className="max-w-lg text-sm leading-relaxed text-ink-200">
                {t("offersCta")}
              </p>
              <a href={PLATFORM_WHATSAPP_LINK} target="_blank" rel="noopener noreferrer" className="btn-gold">
                <MessageCircle className="h-4 w-4" />
                {t("whatsappBusiness")}: {PLATFORM_WHATSAPP_DISPLAY}
              </a>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
