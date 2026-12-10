// @ts-nocheck — V6.28.0 Supabase migration (runtime-safe shim)
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/Logo";
import { isQueryFailure, useMutation } from "@/lib/backendShim";
import { useSnapshotQuery } from "@/lib/snapshot";
import { Link } from "react-router-dom";
import { Reveal } from "@/components/Reveal";
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  Code2,
  Crown,
  Home,
  LayoutGrid,
  Megaphone,
  MessageCircle,
  Mail,
  Send,
  Search,
  ShieldCheck,
  ShoppingBag,
  Users,
  Eye,
  Globe2,
  Lock,
  X,
} from "lucide-react";
import { api } from '@/lib/api';
import { CATEGORIES } from "@/lib/categories";
import { SubmissionCard, type PublicSubmission } from "@/components/SubmissionCard";
import { OfferCard } from "@/components/OfferCard";
import { ChannelsSection } from "@/components/ChannelsSection";
import { HeroIllustration, VerifiedSeal } from "@/components/Illustrations";
import { Spinner } from "@/components/ui";
import { SectionHeading } from "@/components/SectionHeading";
import { useLang } from "@/lib/i18n";
import { PLATFORM_WHATSAPP_DISPLAY, PLATFORM_WHATSAPP_LINK, cn } from "@/lib/utils";

export function Landing() {
  const { t, lang } = useLang();
  const stats = useSnapshotQuery("stats.public", api.submissions.getPublicStats);
  const ads = useSnapshotQuery("ads.active", api.ads.listActive);
  const offers = useSnapshotQuery("offers.published", api.offers.listPublished);
  const jobs = useSnapshotQuery("subm.l3.jobs", api.submissions.listPublished, {
    category: "jobs",
    limit: 3,
  });
  const realEstate = useSnapshotQuery("subm.l3.real_estate", api.submissions.listPublished, {
    category: "real_estate",
    limit: 3,
  });
  const emarket = useSnapshotQuery("subm.l3.emarket", api.submissions.listPublished, {
    category: "emarket",
    limit: 3,
  });
  const listingError = [jobs, realEstate, emarket].find(isQueryFailure)?.error ?? null;
  const listingsPending = [jobs, realEstate, emarket].some((value) => value === undefined);
  const jobRows = Array.isArray(jobs) ? jobs : [];
  const propertyRows = Array.isArray(realEstate) ? realEstate : [];
  const marketRows = Array.isArray(emarket) ? emarket : [];
  // إعلان مفتوح بالتفاصيل الكاملة + صورته (لا يغادر الزائر الصفحة).
  const [openAd, setOpenAd] = useState<Record<string, any> | null>(null);

  const timestamp = (value: unknown) => {
    if (typeof value === "number") return value;
    const parsed = Date.parse(String(value ?? ""));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const latest: PublicSubmission[] = [
    ...(jobRows as unknown as PublicSubmission[]),
    ...(propertyRows as unknown as PublicSubmission[]),
    ...(marketRows as unknown as PublicSubmission[]),
  ]
    .sort((a, b) => timestamp(b.createdAt) - timestamp(a.createdAt))
    .slice(0, 6);

  return (
    <div className="animate-fade-up">
      {/* ============ Hero ============ */}
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(ellipse 70% 55% at 50% -5%, rgba(212,175,55,0.15), transparent), radial-gradient(ellipse 45% 40% at 88% 40%, rgba(84,93,186,0.55), transparent), radial-gradient(ellipse 45% 40% at 10% 70%, rgba(212,175,55,0.06), transparent)",
          }}
        />
        <div className="container-app relative pb-20 pt-16 text-center sm:pt-24">
          <Reveal immediate>
            <span className="chip mx-auto !border-gold-500/40 !bg-gold-500/10 !text-gold-300">
              <Crown className="h-3.5 w-3.5" />
              {t("heroBadge")}
            </span>
            <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-black leading-[1.25] text-cream sm:text-5xl lg:text-6xl">
              {t("heroTitle1")}
              <span className="gold-text"> {t("heroTitle2")}</span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-sm leading-relaxed text-ink-300 sm:text-base">
              {t("heroSub")}
            </p>
            <div className="mx-auto mt-8 grid max-w-2xl grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { to: "/jobs", icon: Briefcase, ar: "أبحث عن وظيفة", en: "Find a job" },
                { to: "/real-estate", icon: Home, ar: "أبحث عن عقار", en: "Find a property" },
                { to: "/emarket", icon: ShoppingBag, ar: "أتصفح المنتجات", en: "Browse products" },
                { to: "/software", icon: Code2, ar: "أطلب خدمة برمجية", en: "Request software" },
              ].map((goal) => (
                <Link
                  key={goal.to}
                  to={goal.to}
                  className="flex items-center justify-center gap-2 rounded-xl border border-gold-500/30 bg-ink-900/60 px-3 py-3 text-[12px] font-black text-cream transition-colors hover:border-gold-500/60 hover:bg-gold-500/10 hover:text-gold-200"
                >
                  <goal.icon className="h-4 w-4 shrink-0 text-gold-400" />
                  {lang === "ar" ? goal.ar : goal.en}
                </Link>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
              <Link to="/jobs" className="btn-gold">
                <PenLineIcon className="h-4 w-4" />
                {lang === "ar" ? "انشر إعلانك" : "Post your listing"}
              </Link>
              <Link to="/offers" className="btn-ghost">
                <Crown className="h-4 w-4" />
                {lang === "ar" ? "تصفح العروض" : "Browse offers"}
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-[11px] font-black text-gold-300/90">
              <VerifiedSeal className="h-5 w-5" />
              {t("verified")}
            </div>
          </Reveal>

          <Reveal immediate delay={250} className="mx-auto mt-14 max-w-5xl">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { icon: Users, label: t("statTotal"), value: stats?.total },
                { icon: Briefcase, label: t("statJobsOpen"), value: stats?.jobsOpen },
                {
                  icon: CheckCircle2,
                  label: t("statHired"),
                  value: stats?.hired,
                },
                { icon: Home, label: t("statProperty"), value: stats?.counts?.real_estate },
                {
                  icon: BadgeCheck,
                  label: t("statSold"),
                  value: stats?.soldItems,
                  featured: true,
                },
                { icon: Megaphone, label: t("statOffers"), value: stats?.offers },
              ].map((s) => (
                <div
                  key={s.label}
                  className={cn(
                    "card-surface p-4 text-center",
                    s.featured &&
                      "relative overflow-hidden border-gold-500/55 bg-gradient-to-b from-gold-500/15 via-ink-900 to-ink-900 shadow-[0_10px_34px_-16px_rgba(212,175,55,0.65)]"
                  )}
                >
                  {s.featured && (
                    <span className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-l from-transparent via-gold-400 to-transparent" />
                  )}
                  <s.icon className={cn("mx-auto mb-2 h-5 w-5", s.featured ? "text-gold-300" : "text-gold-400")} />
                  <p className={cn("text-xl font-black tabular-nums", s.featured ? "text-gold-200" : "text-cream")}>
                    {typeof s.value === "number" ? <AnimatedNumber value={s.value} /> : "—"}
                  </p>
                  <p className={cn("mt-0.5 text-[11px] font-semibold", s.featured ? "text-gold-300" : "text-ink-300")}>
                    {s.label}
                  </p>
                </div>
              ))}
            </div>
            {isQueryFailure(stats) ? (
              <p className="mt-4 text-center text-[10.5px] font-bold text-rose-300" role="alert">{stats.error}</p>
            ) : (
              <p className="mt-4 flex items-center justify-center gap-2 text-[10.5px] font-bold text-ink-400">
                <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                {t("statsLive")}
              </p>
            )}
          </Reveal>
        </div>
      </section>

      {/* ============ Services ============ */}
      <section className="container-app py-16">
        <SectionHeading icon={LayoutGrid} title={t("sectionsTitle")} subtitle={t("sectionsSub")} center />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORIES.map((c, i) => (
            <Reveal key={c.key} delay={i * 80} className="h-full">
              <Link
                to={`/${c.key === "real_estate" ? "real-estate" : c.key === "emarket" ? "emarket" : c.key === "software" ? "software" : "jobs"}`}
                className="card-surface card-surface-hover group block h-full p-6"
              >
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-gold-500/30 bg-gold-500/10 text-gold-300 transition-transform group-hover:scale-110">
                  <c.icon className="h-6 w-6" />
                </div>
                <h3 className="text-lg font-extrabold text-cream">{c.label}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-ink-300">{c.hero}</p>
                <p className="mt-4 flex items-center gap-1.5 text-xs font-black text-gold-400">
                  {t("enterSection")}
                  <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-1" />
                </p>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ============ How it works ============ */}
      <section className="border-y border-ink-700/40 bg-ink-900/40 py-16">
        <div className="container-app">
          <SectionHeading icon={ShieldCheck} title={t("howTitle")} subtitle={t("howSub")} center />
          <div className="grid gap-4 md:grid-cols-4">
            {[
              { icon: PenLineIcon, title: t("step1"), text: t("step1Text") },
              { icon: Eye, title: t("step2"), text: t("step2Text") },
              { icon: ShieldCheck, title: t("step3"), text: t("step3Text") },
              { icon: Megaphone, title: t("step4"), text: t("step4Text") },
            ].map((step) => (
              <div key={step.title} className="card-surface p-5 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-gold-500/40 bg-gold-500/10 text-gold-300">
                  <step.icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-extrabold text-cream">{step.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-300">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============ Latest listings ============ */}
      <section className="container-app py-16">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <SectionHeading icon={BadgeCheck} title={t("latestTitle")} className="mb-0" />
          <Link to="/jobs" className="flex shrink-0 items-center gap-1.5 pb-2 text-sm font-black text-gold-400 hover:text-gold-300">
            {t("browseAll")}
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </div>
        {listingsPending ? (
          <div className="flex justify-center py-10 text-gold-400">
            <Spinner className="h-8 w-8" />
          </div>
        ) : listingError ? (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300" role="alert">{listingError}</p>
        ) : latest.length === 0 ? (
          <p className="py-10 text-center text-sm font-bold text-ink-300">{lang === "ar" ? "لا توجد إعلانات" : "No listings"}</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {latest.map((item) => (
              <SubmissionCard key={item._id} item={item} />
            ))}
          </div>
        )}
      </section>

      {/* ============ Promotional ads section ============ */}
      {isQueryFailure(ads) ? (
        <p className="container-app pb-4 text-xs text-rose-300" role="alert">{ads.error}</p>
      ) : Array.isArray(ads) && ads.length > 0 && (
        <section className="container-app pb-4">
          <SectionHeading icon={Megaphone} title={t("adsTitle")} subtitle={t("adsSub")} center />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(ads as any[]).slice(0, 6).map((ad) => (
              <button
                type="button"
                key={ad._id}
                onClick={() => setOpenAd(ad)}
                aria-label={`${ad.title} — ${t("adsTitle")}`}
                className="card-surface card-surface-hover relative w-full overflow-hidden p-5 text-right"
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-l from-gold-400 via-gold-500/60 to-transparent" />
                {ad.imageUrl && (
                  <img
                    src={ad.imageUrl}
                    alt={ad.title}
                    loading="lazy"
                    className="mb-3 h-36 w-full rounded-xl border border-ink-700/60 bg-ink-900 object-cover"
                  />
                )}
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold-500/40 bg-gold-500/10 text-gold-300">
                    <Crown className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-black text-cream">{ad.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-300">{ad.message}</p>
                    <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-black text-gold-400">
                      <Eye className="h-3.5 w-3.5" />
                      {lang === "ar" ? "عرض التفاصيل" : "View details"}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ============ Featured offers ============ */}
      {isQueryFailure(offers) ? (
        <p className="container-app py-2 text-xs text-rose-300" role="alert">{offers.error}</p>
      ) : Array.isArray(offers) && offers.length > 0 && (
        <section className="border-y border-ink-700/40 bg-ink-900/40 py-16">
          <div className="container-app">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <SectionHeading icon={Crown} title={t("offersTitle")} highlight={undefined} className="mb-0" />
              <Link to="/offers" className="flex shrink-0 items-center gap-1.5 pb-2 text-sm font-black text-gold-400 hover:text-gold-300">
                {t("allOffers")}
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {(offers as any[]).slice(0, 3).map((offer: any) => (
                <OfferCard key={offer._id} offer={offer} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ============ Trust / Why us ============ */}
      <section className="container-app py-16">
        <div className="card-surface grid gap-8 p-8 md:grid-cols-2 md:p-12">
          <div>
            <SectionHeading icon={ShieldCheck} title={t("whyTitle")} className="mb-6" />
            <ul className="mt-6 space-y-4">
              {[t("whyReason1"), t("whyReason2"), t("whyReason3"), t("whyReason4"), t("whyReason5")].map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm font-semibold text-ink-200">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-gold-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col justify-center gap-4">
            <div className="card-surface p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#25d366]/15 text-[#4ade80]">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-black text-cream">{t("whatsappDirect")}</p>
                  <p className="text-xs text-ink-300" dir="ltr">{PLATFORM_WHATSAPP_DISPLAY}</p>
                </div>
              </div>
              <a href={PLATFORM_WHATSAPP_LINK} target="_blank" rel="noopener noreferrer" className="btn-gold mt-4 w-full !py-2.5 text-xs">
                <MessageCircle className="h-4 w-4" />
                {t("waSendMessage")}
              </a>
            </div>
            <div className="card-surface p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-black text-cream">{t("adminSecure")}</p>
                  <p className="text-xs text-ink-300">{t("adminSecureDesc")}</p>
                </div>
              </div>
              <Link to="/admin" className="btn-ghost mt-4 w-full !py-2.5 text-xs">
                {t("adminEnter")}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ============ التغطية الجغرافية: اليمن · السعودية · مصر · العالم ============ */}
      <section id="coverage" className="container-app py-16">
        <SectionHeading
          icon={Globe2}
          title={lang === "ar" ? "نعمل في اليمن والسعودية ومصر — ونفتح أبوابنا لكل العالم" : "Working in Yemen, Saudi Arabia and Egypt — open to the world"}
          subtitle={
            lang === "ar"
              ? "توظيف وعقارات وتسويق إلكتروني وخدمات برمجية بمراجعة إدارية، وتوجيه مباشر إلى جهة النشر في بلدك."
              : "Jobs, real estate, e-commerce and software services — verified, then routed straight to the publisher."
          }
          center
        />
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            {
              flag: "🇾🇪",
              name: lang === "ar" ? "اليمن — المركز الرئيسي" : "Yemen — headquarters",
              cities:
                lang === "ar"
                  ? "صنعاء · عدن · تعز · إب · الحديدة · حضرموت · المكلا"
                  : "Sanaa · Aden · Taiz · Ibb · Hodeidah · Hadramout · Mukalla",
              body:
                lang === "ar"
                  ? "وظائف وأراضٍ ومنازل وشقق ومحلات، ومنتجات وخدمات برمجية — كل إعلان يُراجع قبل النشر."
                  : "Jobs, land, homes, apartments and shops, plus products and software services — every listing reviewed before publishing.",
            },
            {
              flag: "🇸🇦",
              name: lang === "ar" ? "السعودية — فرص وخدمات" : "Saudi Arabia — jobs & services",
              cities: lang === "ar" ? "الرياض · جدة · مكة · الدمام · الخبر" : "Riyadh · Jeddah · Makkah · Dammam · Khobar",
              body:
                lang === "ar"
                  ? "ربط الباحثين عن عمل والعملاء في السعودية بأصحاب العمل وجهات العروض، وخدمات برمجية وتطوير مواقع وتطبيقات."
                  : "Connecting job seekers and buyers in Saudi Arabia with employers and providers, plus software, web and app development.",
            },
            {
              flag: "🇪🇬",
              name: lang === "ar" ? "مصر — عقارات وخدمات" : "Egypt — property & services",
              cities: lang === "ar" ? "القاهرة · الجيزة · الإسكندرية · المنصورة" : "Cairo · Giza · Alexandria · Mansoura",
              body:
                lang === "ar"
                  ? "عروض عقارية وفرص عمل وخدمات تسويق إلكتروني وبرمجة، مع توجيه العميل إلى الناشر الرسمي مباشرة."
                  : "Property offers, job opportunities, e-commerce marketing and software work — clients routed directly to the publisher.",
            },
          ].map((c) => (
            <div key={c.flag} className="card-surface p-6">
              <div className="flex items-center gap-2 text-2xl">
                <span aria-hidden>{c.flag}</span>
                <h3 className="text-sm font-black text-cream">{c.name}</h3>
              </div>
              <p className="mt-1 text-[11px] font-bold text-gold-300">{c.cities}</p>
              <p className="mt-3 text-[13px] leading-relaxed text-ink-300">{c.body}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="/jobs" className="chip !border-gold-500/30 !bg-gold-500/10 !text-gold-300 hover:!bg-gold-500/20">
                  {t("jobs")}
                </Link>
                <Link to="/real-estate" className="chip hover:!border-gold-500/50">
                  {t("realEstate")}
                </Link>
                <Link to="/emarket" className="chip hover:!border-gold-500/50">
                  {t("emarket")}
                </Link>
              </div>
            </div>
          ))}
        </div>
        <p className="mx-auto mt-6 max-w-3xl text-center text-[11px] leading-relaxed text-ink-400">
          {lang === "ar"
            ? "بقية دول العالم: خدمات برمجية وتطوير تطبيقات ومواقع، وتسويق للمنتجات والعروض — الطلب يصل إلى إدارة الإعلانات والعروض ويُوجَّه لجهة النشر مباشرة."
            : "Rest of the world: software development, apps and websites, plus product and offer marketing — requests reach our ads & offers desk and are routed to the publisher."}
        </p>
      </section>

      {/* ============ Digital channels ============ */}
      <section className="border-y border-ink-700/40 bg-ink-900/30 py-16">
        <div className="container-app">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <SectionHeading icon={Megaphone} title={t("channelsTitle")} subtitle={t("channelsSub")} className="mb-0" />
            <Link
              to="/channels"
              className="flex shrink-0 items-center gap-1.5 pb-2 text-sm font-black text-gold-400 hover:text-gold-300"
            >
              {t("channelsPage")}
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </div>
          <ChannelsSection />
        </div>
      </section>

      {/* ============ Final CTA ============ */}
      <section className="container-app pb-4">
        <div className="relative overflow-hidden rounded-3xl border border-gold-500/30 bg-gradient-to-br from-ink-900 via-ink-950 to-ink-900 p-10 text-center sm:p-16">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: "radial-gradient(circle at 50% 0%, rgba(212,175,55,0.18), transparent 55%)",
            }}
          />
          <LogoMark className="mx-auto mb-4 h-10 w-10" />
          <h2 className="mx-auto max-w-2xl text-2xl font-black leading-relaxed text-cream sm:text-3xl">
            {t("finalCta")}
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-ink-300">
            {t("finalCtaSub")}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link to="/jobs" className="btn-gold">
              <Building2 className="h-4 w-4" />
              {t("registerNow")}
            </Link>
            <Link to="/offers" className="btn-ghost">
              <Crown className="h-4 w-4" />
              {t("watchOffers")}
            </Link>
          </div>
          <NewsletterSection />
        </div>
      </section>

      {openAd && <AdDetails ad={openAd} onClose={() => setOpenAd(null)} />}
    </div>
  );
}

/**
 * 📣 تفاصيل الإعلان كاملة — تُفتح بالضغط على أي إعلان وتعرض صورته ونصه
 * الكامل والمدة المتبقية ورابط جهة الإعلان، دون مغادرة الصفحة.
 */
function AdDetails({ ad, onClose }: { ad: Record<string, any>; onClose: () => void }) {
  const { lang } = useLang();
  const ar = lang === "ar";

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const ends = typeof ad.endsAt === "number" ? new Date(ad.endsAt) : null;
  const platformEnds =
    typeof ad.platformExpiresAt === "number" ? new Date(ad.platformExpiresAt) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ad.title}
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-end justify-center bg-ink-950/80 backdrop-blur-sm sm:items-center sm:p-6"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-gold-500/30 bg-ink-950 shadow-[0_30px_90px_-30px_rgba(0,0,0,0.9)] sm:rounded-3xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={ar ? "إغلاق" : "Close"}
          className="absolute left-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-ink-600/60 bg-ink-950/85 text-cream transition-colors hover:border-gold-500/60 hover:text-gold-300"
        >
          <X className="h-4 w-4" />
        </button>

        {ad.imageUrl && (
          <img
            src={ad.imageUrl}
            alt={ad.title}
            className="max-h-[46vh] w-full bg-ink-900 object-contain"
          />
        )}

        <div className="overflow-y-auto p-5 sm:p-7">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold-500/40 bg-gold-500/10 text-gold-300">
              <Crown className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-black leading-relaxed text-cream sm:text-xl">
              {ad.title}
            </h2>
          </div>

          <p className="mt-4 whitespace-pre-line text-sm leading-8 text-ink-200">
            {ad.message}
          </p>

          {(ends || platformEnds) && (
            <p className="mt-4 text-[11px] font-bold text-ink-400">
              {platformEnds
                ? `${ar ? "ظاهر على المنصة حتى" : "On the platform until"}: ${platformEnds.toLocaleDateString("ar-YE", { year: "numeric", month: "long", day: "numeric" })}`
                : `${ar ? "ينتهي" : "Ends"}: ${ends!.toLocaleDateString("ar-YE", { year: "numeric", month: "long", day: "numeric" })}`}
            </p>
          )}

          {typeof ad.link === "string" && ad.link.trim() && (
            <a
              href={ad.link}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-gold mt-6 w-full justify-center"
            >
              {ar ? "انتقل إلى جهة الإعلان" : "Open the advertiser link"}
              <ArrowLeft className="h-4 w-4" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/** 📮 نشرة البريد — اشتراك بقاعدة المشتركين (حقل website فخّ للبوتات). */
function NewsletterSection() {
  const subscribe = useMutation(api.campaigns.subscribe);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const r = await subscribe({ email, name: name || undefined, source: "landing", website: website || undefined });
      setMsg(r.message);
      setEmail("");
      setName("");
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "تعذر الاشتراك، أعد المحاولة");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-16 max-w-2xl rounded-3xl border border-gold-500/30 bg-ink-900/60 p-8 text-center">
      <Mail className="mx-auto h-8 w-8 text-gold-400" />
      <h3 className="mt-3 text-xl font-black text-cream">اشترك في نشرة ViP Yemen</h3>
      <p className="mt-2 text-sm text-ink-300">
        أحدث الوظائف والعقارات والعروض تصلك على بريدك أولاً بأول — يمكنك إلغاء الاشتراك
        في أي وقت من تذييل أي رسالة.
      </p>
      <form onSubmit={submit} className="mt-5 flex flex-col gap-2 sm:flex-row">
        {/* فخ البوتات: مخفي عن البشر */}
        <input
          type="text"
          name="website"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="الاسم (اختياري)"
          className="w-full rounded-xl border border-ink-600/60 bg-ink-950/80 px-4 py-3 text-sm text-cream outline-none focus:border-gold-500/60 sm:w-40"
        />
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="بريدك الإلكتروني"
          dir="ltr"
          className="min-w-0 flex-1 rounded-xl border border-ink-600/60 bg-ink-950/80 px-4 py-3 text-left text-sm text-cream outline-none focus:border-gold-500/60"
        />
        <button type="submit" disabled={busy} className="btn-gold shrink-0 disabled:opacity-60">
          <Send className="h-4 w-4" />
          اشتراك
        </button>
      </form>
      {msg && <p className="mt-3 text-xs font-bold text-emerald-300">{msg}</p>}
      {err && <p className="mt-3 text-xs font-bold text-rose-300">{err}</p>}
    </div>
  );
}

/** عدّاد متحرك للأرقام الحية — يحترم تفضيل تقليل الحركة. */
function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const target = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setDisplay(target);
      return;
    }
    let frame = 0;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / 850);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <>{display.toLocaleString("en-US")}</>;
}

function PenLineIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}
