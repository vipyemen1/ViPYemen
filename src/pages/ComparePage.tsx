import { useMemo } from "react";
import { Link } from "react-router-dom";
import { isQueryFailure } from "@/lib/backendShim";
import { ArrowRight, Scale, Trash2, X } from "lucide-react";
import { api } from '@/lib/api';
import { useSnapshotQuery } from "@/lib/snapshot";
import type { PublicSubmission } from "@/components/SubmissionCard";
import { EmptyState, Spinner } from "@/components/ui";
import { useLang } from "@/lib/i18n";
import { useSeo } from "@/lib/seo";
import { amountText, coverImage, numericField, pricePerM2, purposeLabel, purposeOf } from "@/lib/property";
import { clearList, removeFromList, useStoredIds } from "@/lib/propertyLists";

export function ComparePage() {
  const { lang } = useLang();
  const ar = lang === "ar";
  useSeo({
    title: ar ? "مقارنة العقارات — ViP Yemen" : "Compare properties — ViP Yemen",
    description: ar ? "قارن حتى 3 عقارات جنباً إلى جنب: السعر، المساحة، الغرف، الحي، الغرض." : "Compare up to 3 properties: price, area, rooms, district and purpose.",
  });

  const ids = useStoredIds("compare");
  const published = useSnapshotQuery("subm.all.real_estate", api.submissions.listPublished, {
    category: "real_estate",
  });
  const publishedError = isQueryFailure(published) ? published.error : null;
  const rows = useMemo(() => {
    if (!Array.isArray(published)) return [];
    const all = published as unknown as PublicSubmission[];
    return ids.map((id) => all.find((r) => r._id === id)).filter((r): r is PublicSubmission => Boolean(r));
  }, [published, ids]);

  const cell = (value: string | number | null | undefined, strong = false) =>
    value === null || value === undefined || value === "" ? (
      <span className="text-ink-500">—</span>
    ) : (
      <span className={strong ? "font-extrabold text-cream" : "text-ink-200"}>{value}</span>
    );

  return (
    <div className="animate-fade-up">
      <section className="border-b border-ink-700/50 py-10">
        <div className="container-app">
          <span className="chip !border-gold-500/40 !bg-gold-500/10 !text-gold-300">
            <Scale className="h-3.5 w-3.5" /> {ar ? "مقارنة العقارات" : "Property comparison"}
          </span>
          <h1 className="section-title mt-4 text-cream">
            {ar ? "قارن قبل أن تقرر" : "Compare before you decide"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-300">
            {ar
              ? "اختر حتى 3 عقارات من قسم العقارات ثم قارن السعر والمساحة والغرف والحي والغرض في جدول واحد."
              : "Select up to 3 properties, then compare price, area, rooms, district and purpose in one table."}
          </p>
        </div>
      </section>

      <div className="container-app py-10">
        {published === undefined ? (
          <div className="flex justify-center py-16 text-gold-400">
            <Spinner className="h-8 w-8" />
          </div>
        ) : publishedError ? (
          <EmptyState title={publishedError} hint={ar ? "تعذّر تحميل العقارات من Supabase." : "Properties could not be loaded from Supabase."} />
        ) : rows.length === 0 ? (
          <>
            <EmptyState
              title={ar ? "لم تختر عقارات للمقارنة بعد" : "No properties selected yet"}
              hint={ar ? "افتح قسم العقارات واضغط «أضف للمقارنة» على 2–3 عقارات." : "Open Real Estate and tap “Compare” on 2–3 properties."}
            />
            <div className="mt-6 flex justify-center">
              <Link to="/real-estate" className="btn-gold">
                <ArrowRight className="h-4 w-4" /> {ar ? "تصفّح العقارات" : "Browse properties"}
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-bold text-ink-200">
                {ar ? `${rows.length} عقارات مختارة` : `${rows.length} selected`}
              </p>
              <button type="button" onClick={() => clearList("compare")} className="btn-ghost !px-3 !py-2 text-xs">
                <Trash2 className="h-4 w-4" /> {ar ? "مسح الكل" : "Clear all"}
              </button>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-ink-700/50">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <thead>
                  <tr className="bg-ink-900/70 text-right">
                    <th className="sticky right-0 z-10 min-w-[150px] bg-ink-900/95 p-3 text-[11px] font-black text-ink-400">
                      {ar ? "العقار" : "Property"}
                    </th>
                    {rows.map((r) => (
                      <th key={r._id} className="min-w-[190px] border-r border-ink-700/40 p-3 align-top">
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => removeFromList("compare", r._id)}
                            aria-label={ar ? "إزالة" : "Remove"}
                            className="absolute left-0 top-0 flex h-6 w-6 items-center justify-center rounded-full border border-ink-600/60 text-ink-300 hover:text-rose-300"
                          >
                            <X className="h-3 w-3" />
                          </button>
                          <Link to={`/property/${r._id}`} className="block">
                            {coverImage(r) ? (
                              <img src={coverImage(r)} alt={r.title} loading="lazy" className="mb-2 aspect-[16/10] w-full rounded-lg object-cover" />
                            ) : (
                              <div className="mb-2 aspect-[16/10] w-full rounded-lg bg-ink-800" />
                            )}
                            <span className="line-clamp-2 text-xs font-extrabold text-cream hover:text-gold-200">{r.title}</span>
                          </Link>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    {
                      label: ar ? "السعر" : "Price",
                      render: (r: PublicSubmission) =>
                        r.price ? cell(amountText(r.price, r.currency, lang), true) : cell(ar ? "عند التواصل" : "On request"),
                    },
                    {
                      label: ar ? "سعر المتر" : "Price / m²",
                      render: (r: PublicSubmission) => {
                        const v = pricePerM2(r);
                        return cell(v ? `${v.toLocaleString("en-US")} ${r.currency === "usd" ? "$" : ar ? "ريال" : "YER"}` : null);
                      },
                    },
                    {
                      label: ar ? "المساحة" : "Area",
                      render: (r: PublicSubmission) => cell(numericField(r, "area") ? `${numericField(r, "area")} ${ar ? "م²" : "m²"}` : null),
                    },
                    {
                      label: ar ? "الغرف" : "Rooms",
                      render: (r: PublicSubmission) => cell(numericField(r, "rooms")),
                    },
                    {
                      label: ar ? "الطوابق" : "Floors",
                      render: (r: PublicSubmission) => cell(numericField(r, "floors")),
                    },
                    {
                      label: ar ? "الحمامات" : "Bathrooms",
                      render: (r: PublicSubmission) => cell(numericField(r, "bathrooms")),
                    },
                    {
                      label: ar ? "الحي" : "District",
                      render: (r: PublicSubmission) => cell(r.fields?.district || r.address || null),
                    },
                    {
                      label: ar ? "الغرض" : "Purpose",
                      render: (r: PublicSubmission) => cell(purposeLabel(purposeOf(r), lang)),
                    },
                    {
                      label: ar ? "النوع" : "Type",
                      render: (r: PublicSubmission) => cell(r.fields?.propertyType || null),
                    },
                    {
                      label: ar ? "الحالة" : "Status",
                      render: (r: PublicSubmission) => cell(r.status === "sold" ? (ar ? "تم البيع" : "Sold") : ar ? "متاح" : "Available"),
                    },
                  ].map((row) => (
                    <tr key={row.label} className="border-t border-ink-700/40">
                      <th className="sticky right-0 z-10 bg-ink-950/95 p-3 text-right text-[11px] font-bold text-ink-400">
                        {row.label}
                      </th>
                      {rows.map((r) => (
                        <td key={r._id} className="border-r border-ink-700/40 p-3 text-xs">
                          {row.render(r)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="border-t border-ink-700/40">
                    <th className="sticky right-0 z-10 bg-ink-950/95 p-3" />
                    {rows.map((r) => (
                      <td key={r._id} className="border-r border-ink-700/40 p-3">
                        <Link to={`/property/${r._id}`} className="btn-gold w-full !px-3 !py-2 text-[11px]">
                          {ar ? "تفاصيل العقار" : "View details"}
                        </Link>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
