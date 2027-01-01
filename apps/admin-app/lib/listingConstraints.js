/**
 * عقد قيود public.listings لتطبيق الأدمن (نسخة مطابقة لـ config/listings-constraints.json).
 * يتحقق الفحص الآلي scripts/check-listings-constraints.mjs من التطابق.
 */
import raw from './listings-constraints.json';

const CONSTRAINTS = raw;
const FIELD_AR = { category: 'القسم', status: 'الحالة', currency: 'العملة' };
const FALLBACK = { category: 'e_marketing', status: 'pending_review', currency: 'YER' };

export const CATEGORY_VALUES = CONSTRAINTS.category.allowed;
export const STATUS_VALUES = CONSTRAINTS.status.allowed;
export const CURRENCY_VALUES = CONSTRAINTS.currency.allowed;
export const CATEGORY_LABELS = CONSTRAINTS.category.labels;
export const STATUS_LABELS = CONSTRAINTS.status.labels;
export const CURRENCY_LABELS = CONSTRAINTS.currency.labels;
export const CATEGORY_OPTIONS = CATEGORY_VALUES.map((value) => ({ value, label: CATEGORY_LABELS[value] || value }));
export const STATUS_OPTIONS = STATUS_VALUES.map((value) => ({ value, label: STATUS_LABELS[value] || value }));
export const CURRENCY_OPTIONS = CURRENCY_VALUES.map((value) => ({ value, label: CURRENCY_LABELS[value] || value }));

function fieldKey(name) {
  if (/category/i.test(name)) return 'category';
  if (/status/i.test(name)) return 'status';
  if (/currency/i.test(name)) return 'currency';
  return null;
}

function canonical(field, value) {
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

export function canonicalCategory(value) { return canonical('category', value); }
export function canonicalStatus(value) { return canonical('status', value); }
export function canonicalCurrency(value) { return canonical('currency', value); }
export function normalizeCategory(value) { return canonicalCategory(value) || FALLBACK.category; }
export function normalizeStatus(value) { return canonicalStatus(value) || FALLBACK.status; }
export function normalizeCurrency(value) {
  if (value == null || String(value).trim() === '') return FALLBACK.currency;
  const code = canonicalCurrency(value);
  if (code) return code;
  const upper = String(value).trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(upper)) return upper;
  return FALLBACK.currency;
}

export function labelFor(field, value) {
  const key = field === 'currency' ? String(value ?? '').toUpperCase() : String(value ?? '');
  return CONSTRAINTS[field].labels[key] || key;
}

export function allowedText(field) {
  const cfg = CONSTRAINTS[field];
  return cfg.allowed.map((v) => `${v} (${cfg.labels[v] || v})`).join('، ');
}

export function rejectedValueMessage(field, value) {
  const rawValue = String(value ?? '').trim() || 'غير محددة';
  return `${FIELD_AR[field]} «${rawValue}» غير مسموح. القيم المسموحة: ${allowedText(field)}.`;
}

export function translateListingError(error, values = {}) {
  const rawText = String(error?.message ?? error ?? '').trim();
  const m = rawText.match(/violates check constraint "([^"]+)"/i) || rawText.match(/check constraint "([^"]+)"/i);
  if (!m) return '';
  const name = m[1];
  const field = fieldKey(name);
  if (field) {
    const rawValue = values[field];
    const value = rawValue != null && String(rawValue).trim() !== '' ? String(rawValue) : '';
    const label = value ? labelFor(field, value) : '';
    const valueText = value ? `«${value}»${label && label !== value ? ` (${label})` : ''}` : 'غير محددة';
    return `رفضت قاعدة البيانات ${FIELD_AR[field]} ${valueText}. القيم المسموحة: ${allowedText(field)}. (قيد ${name})`;
  }
  const rawValue = Object.values(values).filter((v) => v != null && String(v).trim() !== '').map(String).join('، ');
  return `رفضت قاعدة البيانات قيمة غير مسموحة${rawValue ? ` «${rawValue}»` : ''} بسبب قيد التحقق «${name}».`;
}

export function listingErrorMessage(error, values = {}) {
  const translated = translateListingError(error, values);
  if (translated) return translated;
  return String(error?.message ?? error ?? 'تعذر حفظ الإعلان');
}
