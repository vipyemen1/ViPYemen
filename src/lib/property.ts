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

/** الحي/المدينة: يدعم حقول الإدخال اليدوي وحقل location في الإعلانات المستوردة. */
export function locationOf(item: PublicSubmission): string {
  return item.fields?.district || item.fields?.location || item.address || "";
}

/** أول صورة متاحة: مرفق داخلي ثم صورة المصدر الخارجية. */
export function coverImage(item: PublicSubmission): string | undefined {
  const attachment = item.attachments?.find(
    (a) => a.url && (a.kind?.toLowerCase().includes("image") || /\.(jpe?g|png|webp|avif|gif)$/i.test(a.url))
  );
  return attachment?.url ?? item.attachments?.find((a) => a.url)?.url ?? item.fields?.imageUrl ?? undefined;
}

export type PurposeKey = "sale" | "rent" | "installment" | null;

const RENT_RE = /(?:للإيجار|للايجار|إيجار|ايجار|rent(?:al)?)/i;
const SALE_RE = /(?:للبيع|بيع|sale|sell)/i;
const INSTALLMENT_RE = /(?:تقسيط|اقساط|أقساط|installment)/i;

/**
 * كثير من الإعلانات المستوردة لا تحتوي حقل `purpose`؛ نستنتج الغرض من العنوان
 * والوصف بدل إخفاء الإعلان من الفلتر. هذا ما كان يجعل «للإيجار» صفراً.
 */
function purposeText(item: PublicSubmission): string {
  return [
    item.fields?.purpose,
    item.fields?.listingType,
    item.fields?.listingPurpose,
    item.title,
    item.description,
  ]
    .filter(Boolean)
    .join(" ");
}

export function purposeOf(item: PublicSubmission): PurposeKey {
  const text = purposeText(item);
  if (INSTALLMENT_RE.test(text)) return "installment";
  if (RENT_RE.test(text)) return "rent";
  if (SALE_RE.test(text)) return "sale";
  return null;
}

/** مطابقة الفلتر — الإعلان الذي يحمل «بيع أو إيجار» يظهر في الفلترين. */
export function matchesPurpose(item: PublicSubmission, key: string): boolean {
  const text = purposeText(item);
  if (key === "rent") return RENT_RE.test(text);
  if (key === "sale") return SALE_RE.test(text);
  if (key === "installment") return INSTALLMENT_RE.test(text);
  return true;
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

export function currencyUnit(currency: string | undefined, lang: "ar" | "en"): string {
  const code = String(currency || "YER").trim().toUpperCase();
  if (code === "USD" || code === "$") return lang === "ar" ? "دولار أمريكي" : "USD";
  if (code === "SAR") return lang === "ar" ? "ريال سعودي" : "SAR";
  return lang === "ar" ? "ريال يمني" : "YER";
}

export function amountText(price: number, currency: string | undefined, lang: "ar" | "en"): string {
  return `${price.toLocaleString("en-US")} ${currencyUnit(currency, lang)}`;
}
