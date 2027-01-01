/**
 * عقد قيود public.listings (تحقق حي 2026-12-31).
 *
 * المصدر الوحيد للقيم في الويب وتطبيق الأدمن هو config/listings-constraints.json.
 * لا ترسل واجهات التحرير أسماء العرض العربية؛ أرسل رموز الجدول (value) فقط.
 */
import raw from '../../config/listings-constraints.json';

type FieldKey = 'category' | 'status' | 'currency';
type FieldConfig = {
  column: string;
  constraint: string | null;
  allowed: string[];
  labels: Record<string, string>;
  aliases: Record<string, string>;
};
const CONSTRAINTS = raw as unknown as Record<FieldKey, FieldConfig>;

export const CATEGORY_VALUES = CONSTRAINTS.category.allowed;
export const STATUS_VALUES = CONSTRAINTS.status.allowed;
export const CURRENCY_VALUES = CONSTRAINTS.currency.allowed;

export const CATEGORY_LABELS = CONSTRAINTS.category.labels;
export const STATUS_LABELS = CONSTRAINTS.status.labels;
export const CURRENCY_LABELS = CONSTRAINTS.currency.labels;

export const CATEGORY_OPTIONS = CATEGORY_VALUES.map((value) => ({ value, label: CATEGORY_LABELS[value] || value }));
export const STATUS_OPTIONS = STATUS_VALUES.map((value) => ({ value, label: STATUS_LABELS[value] || value }));
export const CURRENCY_OPTIONS = CURRENCY_VALUES.map((value) => ({ value, label: CURRENCY_LABELS[value] || value }));

const FIELD_AR: Record<FieldKey, string> = { category: 'القسم', status: 'الحالة', currency: 'العملة' };
const FALLBACK: Record<FieldKey, string> = { category: 'e_marketing', status: 'pending_review', currency: 'YER' };

function fieldKey(name: string): FieldKey | null {
  if (/category/i.test(name)) return 'category';
  if (/status/i.test(name)) return 'status';
  if (/currency/i.test(name)) return 'currency';
  return null;
}

function canonical(field: FieldKey, value: unknown): string | null {
  const cfg = CONSTRAINTS[field];
  const text = String(value ?? '').trim();
  if (!text) return null;
  const exact = text.toLowerCase();
  if (cfg.allowed.includes(exact)) return exact;
  if (field === 'currency' && cfg.allowed.includes(text.toUpperCase())) return text.toUpperCase();
  const alias = cfg.aliases[text] || cfg.aliases[exact];
  if (alias && cfg.allowed.includes(alias)) return alias;
  return null;
}

export function canonicalCategory(value: unknown): string | null { return canonical('category', value); }
export function canonicalStatus(value: unknown): string | null { return canonical('status', value); }
export function canonicalCurrency(value: unknown): string | null { return canonical('currency', value); }

export function normalizeCategory(value: unknown): string {
  return canonicalCategory(value) || FALLBACK.category;
}
export function normalizeStatus(value: unknown): string {
  return canonicalStatus(value) || FALLBACK.status;
}
export function normalizeCurrency(value: unknown): string {
  if (value == null || String(value).trim() === '') return FALLBACK.currency;
  const code = canonicalCurrency(value);
  if (code) return code;
  const upper = String(value).trim().toUpperCase();
  // لا يوجد قيد check على العملة في الجدول؛ نحفظ أي رمز ثلاثي قديم كما هو.
  if (/^[A-Z]{3}$/.test(upper)) return upper;
  return FALLBACK.currency;
}

export function labelFor(field: FieldKey, value: unknown): string {
  const key = field === 'currency' ? String(value ?? '').toUpperCase() : String(value ?? '');
  return CONSTRAINTS[field].labels[key] || key;
}

export function allowedText(field: FieldKey): string {
  const cfg = CONSTRAINTS[field];
  return cfg.allowed.map((v) => `${v} (${cfg.labels[v] || v})`).join('، ');
}

export function rejectedValueMessage(field: FieldKey, value: unknown): string {
  const rawValue = String(value ?? '').trim() || 'غير محددة';
  return `${FIELD_AR[field]} «${rawValue}» غير مسموح. القيم المسموحة: ${allowedText(field)}.`;
}

export function validateListingEnums(payload: Record<string, unknown>): string | null {
  for (const field of ['category', 'status', 'currency'] as FieldKey[]) {
    if (payload[field] === undefined || payload[field] === null) continue;
    if (field === 'currency') {
      const code = normalizeCurrency(payload.currency);
      if (!/^[A-Z]{3}$/.test(code)) return rejectedValueMessage('currency', payload.currency);
      continue;
    }
    if (!canonical(field, payload[field])) return rejectedValueMessage(field, payload[field]);
  }
  return null;
}

/** ترجمة أخطاء قيود check من القاعدة إلى رسالة عربية تذكر الحقل والقيمة المرفوضة. */
export function translateListingError(error: unknown, values: Record<string, unknown> = {}): string {
  const rawText = String((error as { message?: unknown })?.message ?? error ?? '').trim();
  const m = rawText.match(/violates check constraint "([^"]+)"/i) || rawText.match(/check constraint "([^"]+)"/i);
  if (!m) return '';
  const name = m[1];
  const field = fieldKey(name);
  if (field) {
    const cfg = CONSTRAINTS[field];
    const rawValue = values[field];
    const value = rawValue != null && String(rawValue).trim() !== '' ? String(rawValue) : '';
    const valueText = value
      ? `«${value}»${labelFor(field, value) && labelFor(field, value) !== value ? ` (${labelFor(field, value)})` : ''}`
      : 'غير محددة';
    return `رفضت قاعدة البيانات ${FIELD_AR[field]} ${valueText}. القيم المسموحة: ${allowedText(field)}. (قيد ${name})`;
  }
  const rawValue = Object.values(values).filter((v) => v != null && String(v).trim() !== '').map(String).join('، ');
  return `رفضت قاعدة البيانات قيمة غير مسموحة${rawValue ? ` «${rawValue}»` : ''} بسبب قيد التحقق «${name}».`;
}

export function listingErrorMessage(error: unknown, values: Record<string, unknown> = {}): string {
  const translated = translateListingError(error, values);
  if (translated) return translated;
  return String((error as { message?: unknown })?.message ?? error ?? 'تعذر حفظ الإعلان');
}
