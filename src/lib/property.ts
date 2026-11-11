import type { PublicSubmission } from "@/components/SubmissionCard";

/** أدوات مشتركة لعقارات ViP Yemen — تعمل على الحقول الموجودة فعلاً فقط. */

const AR_DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};

export function normalizeDigits(value?: string): string {
  if (!value) return "";
  return value
    .split("")
    .map((c) => AR_DIGITS[c] ?? c)
    .join("");
}

export function numericField(item: PublicSubmission, name: string): number | null {
  const raw = normalizeDigits(item.fields?.[name]);
  const match = raw.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** أول صورة متاحة: مرفق داخلي ثم صورة المصدر الخارجية. */
export function coverImage(item: PublicSubmission): string | undefined {
  const attachment = item.attachments?.find(
    (a) => a.url && (a.kind?.toLowerCase().includes("image") || /\.(jpe?g|png|webp|avif|gif)$/i.test(a.url))
  );
  return attachment?.url ?? item.attachments?.find((a) => a.url)?.url ?? item.fields?.imageUrl ?? undefined;
}

export type PurposeKey = "sale" | "rent" | "installment" | null;

export function purposeOf(item: PublicSubmission): PurposeKey {
  const p = item.fields?.purpose ?? "";
  if (p.includes("تقسيط")) return "installment";
  if (p.includes("إيجار") || p.includes("ايجار")) return "rent";
  if (p.includes("بيع")) return "sale";
  return null;
}

export function purposeLabel(key: PurposeKey, lang: "ar" | "en"): string {
  const map = {
    sale: { ar: "للبيع", en: "For sale" },
    rent: { ar: "للإيجار", en: "For rent" },
    installment: { ar: "تقسيط", en: "Installment" },
  } as const;
  if (!key) return lang === "ar" ? "عقار" : "Property";
  return map[key][lang];
}

/** سعر المتر المربع — يُحسب فقط عند وجود سعر ومساحة صحيحين. */
export function pricePerM2(item: PublicSubmission): number | null {
  const area = numericField(item, "area");
  if (!area || !item.price) return null;
  return Math.round(item.price / area);
}

export function amountText(price: number, currency: string | undefined, lang: "ar" | "en"): string {
  const unit = currency === "usd" ? "$" : lang === "ar" ? "ريال يمني" : "YER";
  return `${price.toLocaleString("en-US")} ${unit}`;
}
