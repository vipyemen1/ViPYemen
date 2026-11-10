import { useMemo, useState } from "react";
import { api } from "../convex/_generated/api";
import { useSnapshotQuery } from "@/lib/snapshot";
import { motion } from "framer-motion";
import { ArrowLeft, ListFilter, PenLine } from "lucide-react";
import { SubmissionForm } from "@/components/SubmissionForm";
import { SubmissionCard, type PublicSubmission } from "@/components/SubmissionCard";
import { LiveNotices } from "@/components/LiveNotices";
import { TrustedSources } from "@/components/TrustedSources";
import { EmptyState, Spinner } from "@/components/ui";
import type { CategoryConfig } from "@/lib/categories";
import { useLang } from "@/lib/i18n";
import { useSeo } from "@/lib/seo";
import { cn } from "@/lib/utils";

export function SectionPage({ category }: { category: CategoryConfig }) {
  const { t, tCat, tField } = useLang();
  // 🔎 عنوان ووصف فريد لكل قسم — يجعل محرّكات البحث تفهرس كل صفحة على حدة
  const sectionLabel = category.label;
  useSeo({
    title: `${sectionLabel} — توظيف وعقارات وتسويق وبرمجيات في اليمن | ViP Yemen`,
    description: `أحدث ${sectionLabel} موثّقة في اليمن على منصة ViP Yemen — كل طلب يُراجَع ويُدقَّق قبل النشر، مع توثيق إلكتروني بالتوقيع والبصمة وتواصل مباشر عبر واتساب 00967711780999.`,
  });
  const published = useSnapshotQuery("subm.all." + category.key, api.submissions.listPublished, {
    category: category.key,
  });
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [showForm, setShowForm] = useState(false);

  const items = useMemo(() => {
    if (!published) return [];
    const rows = published as unknown as PublicSubmission[];
    if (typeFilter === "all") return rows;
    return rows.filter((r) => r.type === typeFilter);
  }, [published, typeFilter]);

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
                  {published ? items.length : "…"}
                </span>
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setTypeFilter("all")}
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
                    onClick={() => setTypeFilter(tp.value)}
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
              </div>
            </div>

            {!published ? (
              <div className="flex justify-center py-16 text-gold-400">
                <Spinner className="h-8 w-8" />
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                title={t("noPosts")}
                hint={t("noPostsHint")}
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {items.map((item) => (
                  <SubmissionCard key={item._id} item={item} />
                ))}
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

      {/* 🏅 جهات ومتاجر موثوقة — تظهر في القسم التابع لها فقط */}
      <TrustedSources categoryKey={category.key} />
    </div>
  );
}