import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { isQueryFailure } from "@/lib/backendShim";
import { useOptionalQuery } from "@/lib/snapshot";
import { api } from '@/lib/api';
import { ratingsSummariesRef } from "@/lib/ratings";
import { useSnapshotQuery } from "@/lib/snapshot";
import { motion } from "framer-motion";
import { ArrowLeft, ListFilter, PenLine, Scale, X } from "lucide-react";
import { SubmissionForm } from "@/components/SubmissionForm";
import { SubmissionCard, type PublicSubmission } from "@/components/SubmissionCard";
import { RealEstateCard } from "@/components/RealEstateCard";
import { JobCard } from "@/components/JobCard";
import { LiveNotices } from "@/components/LiveNotices";
import { TrustedSources } from "@/components/TrustedSources";
import { EmptyState, Spinner } from "@/components/ui";
import type { CategoryConfig } from "@/lib/categories";
import { useLang } from "@/lib/i18n";
import { useSeo } from "@/lib/seo";
import { cn } from "@/lib/utils";
import { locationOf, matchesPurpose, numericField } from "@/lib/property";
import { clearList, useStoredIds } from "@/lib/propertyLists";

export function SectionPage({ category }: { category: CategoryConfig }) {
  const { t, tCat, tField, lang } = useLang();
  // 🔎 عنوان ووصف فريد لكل قسم — يجعل محرّكات البحث تفهرس كل صفحة على حدة
  const sectionLabel = category.label;
  useSeo({
    title: `${sectionLabel} — توظيف وعقارات وتسويق وبرمجيات في اليمن | ViP Yemen`,
    description: `أحدث ${sectionLabel} موثّقة في اليمن على منصة ViP Yemen — كل طلب يُراجَع ويُدقَّق قبل النشر، مع توثيق إلكتروني بالتوقيع والبصمة وتواصل مباشر عبر واتساب 00967711780999.`,
  });
  const published = useSnapshotQuery("subm.all." + category.key, api.submissions.listPublished, {
    category: category.key,
  });
  const publishedError = isQueryFailure(published) ? published.error : null;
  const isRealEstate = category.key === "real_estate";
  const isJobs = category.key === "jobs";
  const [searchParams, setSearchParams] = useSearchParams();
  const [stateType, setStateType] = useState<string>("all");
  const [showForm, setShowForm] = useState(false);
  const [query, setQuery] = useState("");
  const [gov, setGov] = useState("all");
  const compareIds = useStoredIds("compare");

  // 🏠 فلاتر العقارات محفوظة في الرابط نفسه (?type=rent&district=…&min=…) —
  // رابط قابل للمشاركة، والرجوع من صفحة العقار يعيد نفس الفلاتر والتمرير.
  const typeFilter = isRealEstate ? searchParams.get("type") ?? "all" : stateType;
  const purposeFilter = isRealEstate ? searchParams.get("purpose") ?? "all" : "all";
  const districtFilter = isRealEstate ? searchParams.get("district") ?? "" : "";
  const propertyTypeFilter = isRealEstate ? searchParams.get("ptype") ?? "all" : "all";
  const minPrice = isRealEstate ? searchParams.get("min") ?? "" : "";
  const maxPrice = isRealEstate ? searchParams.get("max") ?? "" : "";
  const minArea = isRealEstate ? searchParams.get("area") ?? "" : "";
  const jobWork = isJobs ? searchParams.get("jwork") ?? "" : "";
  const jobField = isJobs ? searchParams.get("field") ?? "" : "";
  const jobNoExp = isJobs && searchParams.get("noexp") === "1";

  function setType(value: string) {
    if (!isRealEstate) {
      setStateType(value);
      return;
    }
    setParam("type", value);
  }

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (!value || value === "all") next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  }

  function clearFilters() {
    setSearchParams(new URLSearchParams(), { replace: true });
    setGov("all");
    setQuery("");
    setStateType("all");
  }

  const hasFilters =
    (isRealEstate && [typeFilter, purposeFilter, propertyTypeFilter].some((v) => v !== "all")) ||
    Boolean(districtFilter || minPrice || maxPrice || minArea) ||
    Boolean(jobWork || jobField || jobNoExp) || gov !== "all" || Boolean(query.trim());

  const items = useMemo(() => {
    if (!Array.isArray(published)) return [];
    let rows = published as unknown as PublicSubmission[];
    if (typeFilter !== "all") rows = rows.filter((r) => r.type === typeFilter);
    if (gov !== "all") {
      rows = rows.filter((r) => `${locationOf(r)} ${(r as any).city ?? ""} ${(r.fields as any)?.governorate ?? ""}`.includes(gov));
    }
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      rows = rows.filter((r) => `${r.title} ${r.description ?? ""} ${locationOf(r)} ${JSON.stringify(r.fields ?? {})}`.toLowerCase().includes(q));
    }
    if (isJobs) {
      if (jobWork) rows = rows.filter((r) => (r.fields?.workType ?? "") === jobWork);
      if (jobField.trim()) {
        const q = jobField.trim().toLowerCase();
        rows = rows.filter((r) => (r.fields?.profession ?? "").toLowerCase().includes(q));
      }
      if (jobNoExp) {
        rows = rows.filter((r) =>
          /بدون|لا خبرة|0\s*سن|fresh/i.test(r.fields?.experience ?? "")
        );
      }
    }
    if (!isRealEstate) return rows;
    if (purposeFilter !== "all") rows = rows.filter((r) => matchesPurpose(r, purposeFilter));
    if (districtFilter.trim()) {
      const q = districtFilter.trim().toLowerCase();
      rows = rows.filter((r) => locationOf(r).toLowerCase().includes(q));
    }
    if (propertyTypeFilter !== "all") {
      rows = rows.filter((r) => r.fields?.propertyType === propertyTypeFilter);
    }
    if (minPrice || maxPrice) {
      const min = Number(minPrice.replace(/\D/g, ""));
      const max = Number(maxPrice.replace(/\D/g, ""));
      rows = rows.filter((r) => {
        if (r.price === undefined) return false;
        if (minPrice && min && r.price < min) return false;
        if (maxPrice && max && r.price > max) return false;
        return true;
      });
    }
    if (minArea) {
      const min = Number(minArea.replace(/\D/g, ""));
      rows = rows.filter((r) => (numericField(r, "area") ?? 0) >= min);
    }
    return rows;
  }, [
    published,
    typeFilter,
    isRealEstate,
    purposeFilter,
    districtFilter,
    propertyTypeFilter,
    minPrice,
    maxPrice,
    minArea,
    isJobs,
    jobWork,
    jobField,
    jobNoExp,
    query,
    gov,
  ]);

  const ratingSubjects = useMemo(
    () => items.map((i) => ({ subjectType: "submission", subjectId: i._id })),
    [items]
  );
  const ratingMap = useOptionalQuery(ratingsSummariesRef, { subjects: ratingSubjects });

  return (
    <div className="animate-fade-up">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-ink-700/50">
        <div
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage: `radial-gradient(circle at 20% 20%, ${category.glow[0]}, transparent 40%), radial-gradient(circle at 80% 80%, ${category.glow[1]}, transparent 50%)`,
          }}
        />
        <div className="container-app relative py-14 sm:py-20">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="max-w-3xl"
          >
            <span className="chip mb-4 !border-gold-500/40 !bg-gold-500/10 !text-gold-300">
              <category.icon className="h-3.5 w-3.5" />
              {tCat(category.key, "label")}
            </span>
            <h1 className="section-title leading-tight text-cream">
              {tCat(category.key, "hero").split(" ").slice(0, -1).join(" ")}{" "}
              <span className="gold-text">{tCat(category.key, "hero").split(" ").slice(-1)}</span>
            </h1>
            <div className="section-title-underline" />
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink-300 sm:text-base">
              {tCat(category.key, "description")}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button onClick={() => setShowForm((s) => !s)} className="btn-gold">
                {showForm ? (
                  <>
                    <ListFilter className="h-4 w-4" />
                    {t("viewPosts")}
                  </>
                ) : (
                  <>
                    <PenLine className="h-4 w-4" />
                    {t("registerNowBtn")}
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      <div className="container-app py-10">
        {showForm ? (
          <div className="mx-auto max-w-3xl">
            <SubmissionForm category={category} />
          </div>
        ) : (
          <>
            {/* تنبيهات حية: شاغرة / تم التوظيف · متاح / تم البيع + حالة القنوات */}
            <div className="mb-6">
              <LiveNotices category={category.key} />
            </div>
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-cream">
                <span>{t("publishedIn")} {tCat(category.key, "label")}</span>
                <span className="rounded-full border border-gold-500/40 bg-gold-500/10 px-2.5 py-0.5 text-xs font-black text-gold-300">
                  {Array.isArray(published) ? items.length : "…"}
                </span>
              </h2>
              <div className="flex flex-wrap gap-2">
                {isRealEstate ? (
                  <>
                    {[
                      { value: "all", ar: "الكل", en: "All" },
                      { value: "sale", ar: "للبيع", en: "For sale" },
                      { value: "rent", ar: "للإيجار", en: "For rent" },
                      { value: "installment", ar: "تقسيط", en: "Installment" },
                    ].map((p) => (
                      <button
                        key={p.value}
                        onClick={() => setParam("purpose", p.value)}
                        className={cn(
                          "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                          purposeFilter === p.value
                            ? "bg-gold-500 text-ink-950"
                            : "border border-ink-600/60 text-ink-300 hover:border-gold-500/50"
                        )}
                      >
                        {lang === "ar" ? p.ar : p.en}
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => setType("all")}
                      className={cn(
                        "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                        typeFilter === "all"
                          ? "bg-gold-500 text-ink-950"
                          : "border border-ink-600/60 text-ink-300 hover:border-gold-500/50"
                      )}
                    >
                      {t("all")}
                    </button>
                    {category.types.map((tp) => (
                      <button
                        key={tp.value}
                        onClick={() => setType(tp.value)}
                        className={cn(
                          "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                          typeFilter === tp.value
                            ? "bg-gold-500 text-ink-950"
                            : "border border-ink-600/60 text-ink-300 hover:border-gold-500/50"
                        )}
                      >
                        {tField(category.key, tp.value, "label")}
                      </button>
                    ))}
                  </>
                )}
              </div>
            </div>

            <div className="mb-6 grid gap-3 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-4 sm:grid-cols-2">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={lang === "ar" ? "ابحث في هذا القسم…" : "Search this section…"}
                className="w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-3 py-2 text-xs font-semibold text-cream outline-none placeholder:text-ink-500 focus:border-gold-500/60"
              />
              <select
                value={gov}
                onChange={(e) => setGov(e.target.value)}
                className="w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-3 py-2 text-xs font-semibold text-cream outline-none focus:border-gold-500/60"
              >
                <option value="all">{lang === "ar" ? "كل المحافظات" : "All governorates"}</option>
                {["صنعاء","عدن","تعز","إب","الحديدة","حضرموت","مأرب","ذمار","لحج","أبين","شبوة","البيضاء","صعدة","حجة","عمران","المحويت","ريمة","الجوف","المهرة","سقطرى"].map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            {isRealEstate && (
              <div className="mb-6 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  <label className="block text-[10px] font-bold text-ink-400">
                    {lang === "ar" ? "نوع الإعلان" : "Listing type"}
                    <select
                      value={typeFilter}
                      onChange={(e) => setParam("type", e.target.value)}
                      className="mt-1 w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-2.5 py-2 text-xs font-semibold text-cream outline-none focus:border-gold-500/60"
                    >
                      <option value="all">{lang === "ar" ? "الكل" : "All"}</option>
                      {category.types.map((tp) => (
                        <option key={tp.value} value={tp.value}>
                          {tField(category.key, tp.value, "label")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[10px] font-bold text-ink-400">
                    {lang === "ar" ? "نوع العقار" : "Property type"}
                    <select
                      value={propertyTypeFilter}
                      onChange={(e) => setParam("ptype", e.target.value)}
                      className="mt-1 w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-2.5 py-2 text-xs font-semibold text-cream outline-none focus:border-gold-500/60"
                    >
                      <option value="all">{lang === "ar" ? "الكل" : "All"}</option>
                      {["أرض", "منزل", "عمارة", "فيلا", "شقة", "محل تجاري", "مزرعة"].map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[10px] font-bold text-ink-400">
                    {lang === "ar" ? "الحي / المنطقة" : "District"}
                    <input
                      value={districtFilter}
                      onChange={(e) => setParam("district", e.target.value)}
                      placeholder={lang === "ar" ? "مثال: حدة" : "e.g. Hadda"}
                      className="mt-1 w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-2.5 py-2 text-xs font-semibold text-cream outline-none placeholder:text-ink-500 focus:border-gold-500/60"
                    />
                  </label>
                  <label className="block text-[10px] font-bold text-ink-400">
                    {lang === "ar" ? "أقل مساحة (م²)" : "Min area (m²)"}
                    <input
                      value={minArea}
                      onChange={(e) => setParam("area", e.target.value.replace(/\D/g, ""))}
                      inputMode="numeric"
                      placeholder="100"
                      className="mt-1 w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-2.5 py-2 text-xs font-semibold text-cream outline-none placeholder:text-ink-500 focus:border-gold-500/60"
                    />
                  </label>
                  <label className="block text-[10px] font-bold text-ink-400">
                    {lang === "ar" ? "السعر من" : "Price from"}
                    <input
                      value={minPrice}
                      onChange={(e) => setParam("min", e.target.value.replace(/\D/g, ""))}
                      inputMode="numeric"
                      placeholder="0"
                      className="mt-1 w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-2.5 py-2 text-xs font-semibold text-cream outline-none placeholder:text-ink-500 focus:border-gold-500/60"
                    />
                  </label>
                  <label className="block text-[10px] font-bold text-ink-400">
                    {lang === "ar" ? "السعر إلى" : "Price to"}
                    <input
                      value={maxPrice}
                      onChange={(e) => setParam("max", e.target.value.replace(/\D/g, ""))}
                      inputMode="numeric"
                      placeholder="∞"
                      className="mt-1 w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-2.5 py-2 text-xs font-semibold text-cream outline-none placeholder:text-ink-500 focus:border-gold-500/60"
                    />
                  </label>
                </div>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-ink-600/60 px-3 py-1.5 text-[11px] font-bold text-ink-300 hover:border-rose-400/50 hover:text-rose-300"
                  >
                    <X className="h-3.5 w-3.5" /> {lang === "ar" ? "مسح الفلاتر" : "Clear filters"}
                  </button>
                )}
              </div>
            )}

            {isJobs && (
              <div className="mb-6 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block text-[10px] font-bold text-ink-400">
                    {lang === "ar" ? "نوع العمل" : "Work type"}
                    <select
                      value={jobWork}
                      onChange={(e) => setParam("jwork", e.target.value)}
                      className="mt-1 w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-2.5 py-2 text-xs font-semibold text-cream outline-none focus:border-gold-500/60"
                    >
                      <option value="">{lang === "ar" ? "الكل" : "All"}</option>
                      {["دوام كامل", "دوام جزئي", "عن بُعد", "مؤقت / موسمي"].map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[10px] font-bold text-ink-400">
                    {lang === "ar" ? "المجال / المهنة" : "Field"}
                    <input
                      value={jobField}
                      onChange={(e) => setParam("field", e.target.value)}
                      placeholder={lang === "ar" ? "مثال: محاسب" : "e.g. accountant"}
                      className="mt-1 w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-2.5 py-2 text-xs font-semibold text-cream outline-none placeholder:text-ink-500 focus:border-gold-500/60"
                    />
                  </label>
                  <label className="flex items-end gap-2 pb-2 text-xs font-bold text-ink-300">
                    <input
                      type="checkbox"
                      checked={jobNoExp}
                      onChange={(e) => setParam("noexp", e.target.checked ? "1" : "")}
                      className="h-4 w-4 accent-[#d4af37]"
                    />
                    {lang === "ar" ? "بدون خبرة فقط" : "No experience only"}
                  </label>
                  {hasFilters && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="mt-auto inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-ink-600/60 px-3 text-[11px] font-bold text-ink-300 hover:border-rose-400/50 hover:text-rose-300"
                    >
                      <X className="h-3.5 w-3.5" /> {lang === "ar" ? "مسح الفلاتر" : "Clear filters"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {published === undefined ? (
              <div className="flex justify-center py-16 text-gold-400">
                <Spinner className="h-8 w-8" />
              </div>
            ) : publishedError ? (
              <div className="rounded-2xl border border-ink-700/50 bg-ink-900/40 px-4 py-10">
                <EmptyState title={publishedError} hint={lang === "ar" ? "تعذّر تحميل الإعلانات من Supabase." : "Listings could not be loaded from Supabase."} />
              </div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-ink-700/50 bg-ink-900/40 px-4 py-10">
                <EmptyState
                  title={
                    hasFilters
                      ? lang === "ar"
                        ? "لا توجد نتائج مطابقة للفلاتر"
                        : "No listings match these filters"
                      : lang === "ar" ? "لا توجد إعلانات" : "No listings"
                  }
                  hint={
                    hasFilters
                      ? lang === "ar"
                        ? "جرّب توسيع البحث أو امسح الفلاتر لعرض كل المنشورات."
                        : "Try broadening your search or clear the filters to see all listings."
                      : t("noPostsHint")
                  }
                />
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="btn-ghost mx-auto mt-2 flex"
                  >
                    <X className="h-4 w-4" /> {lang === "ar" ? "مسح الفلاتر" : "Clear filters"}
                  </button>
                )}
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {items.map((item) =>
                  isRealEstate ? (
                    <RealEstateCard
                      key={item._id}
                      item={item}
                      rating={ratingMap?.[`submission:${item._id}`]}
                    />
                  ) : category.key === "jobs" ? (
                    <JobCard
                      key={item._id}
                      item={item}
                      rating={ratingMap?.[`submission:${item._id}`]}
                    />
                  ) : (
                    <SubmissionCard key={item._id} item={item} />
                  )
                )}
              </div>
            )}

            <button
              onClick={() => setShowForm(true)}
              className="btn-ghost mx-auto mt-10 flex"
            >
              <ArrowLeft className="h-4 w-4" />
              {t("registerNowBtn")}
            </button>
          </>
        )}
      </div>

      {/* شريط المقارنة العائم — يظهر بعد اختيار عقار واحد على الأقل */}
      {isRealEstate && compareIds.length > 0 && !showForm && (
        <div className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-gold-500/40 bg-ink-950/95 px-3 py-2 shadow-2xl backdrop-blur">
          <span className="whitespace-nowrap text-xs font-extrabold text-cream">
            {compareIds.length} {lang === "ar" ? "للمقارنة" : "to compare"}
          </span>
          <Link to="/compare" className="btn-gold !px-3 !py-2 text-[11px]">
            <Scale className="h-3.5 w-3.5" /> {lang === "ar" ? "قارن الآن" : "Compare"}
          </Link>
          <button
            type="button"
            onClick={() => clearList("compare")}
            aria-label={lang === "ar" ? "مسح المقارنة" : "Clear compare"}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600/60 text-ink-300 hover:text-rose-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 🏅 جهات ومتاجر موثوقة — تظهر في القسم التابع لها فقط */}
      <TrustedSources categoryKey={category.key} />
    </div>
  );
}
