import { Linking } from "react-native";
import { PLATFORM_WHATSAPP, SITE_URL } from "@/theme";

export function money(value?: number, currency = "YER"): string {
  if (!value || value <= 0) return "السعر عند التواصل";
  const code = String(currency || "YER").trim().toUpperCase();
  const label = code === "USD" || code === "$" ? "دولار أمريكي" : code === "SAR" ? "ر.س" : "ريال يمني";
  return `${value.toLocaleString("en-US")} ${label}`;
}

export function arabicDate(value?: number): string {
  if (!value) return "";
  try {
    return new Intl.DateTimeFormat("ar-YE", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(value));
  } catch {
    return new Date(value).toLocaleDateString();
  }
}

export function digits(value: string): string {
  return (value || "").replace(/\D/g, "");
}

export function normalizeYemeniPhone(value: string): string {
  let d = digits(value);
  if (d.startsWith("00967")) d = d.slice(5);
  if (d.startsWith("967")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return d;
}

export function isValidYemeniPhone(value: string): boolean {
  return /^7[0134589]\d{7}$/.test(normalizeYemeniPhone(value));
}

export function whatsappUrl(phone: string, message: string): string {
  const d = normalizeYemeniPhone(phone);
  return `https://wa.me/${d.length >= 9 ? `967${d}` : PLATFORM_WHATSAPP}?text=${encodeURIComponent(message)}`;
}

export async function openUrl(url: string): Promise<void> {
  if (!/^(https?|tel|mailto):/i.test(url)) return;
  // `canOpenURL` returns false for https/tel links on Android 11+ unless the
  // app declares a <queries> block, which made every external button (website,
  // APKPure, channels, WhatsApp) look frozen. Opening directly lets the system
  // resolve the intent, and failures are still swallowed.
  try {
    await Linking.openURL(url);
  } catch {
    try {
      if (await Linking.canOpenURL(url)) await Linking.openURL(url);
    } catch {
      // A missing external handler must never crash the app.
    }
  }
}

export function siteUrl(path = "/"): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export function fieldValue(row: any, key: string): string {
  const value = row?.fields?.[key];
  if (value === undefined || value === null || value === "") return "";
  return String(value);
}

export function initials(name?: string): string {
  const parts = String(name || "ViP Yemen").trim().split(/\s+/);
  return (parts[0]?.[0] || "V") + (parts[1]?.[0] || "");
}

export function statusLabel(status?: string): string {
  if (status === "sold") return "تم البيع";
  if (status === "published") return "متاح";
  if (status === "pending") return "قيد المراجعة";
  if (status === "archived") return "مؤرشف";
  return status || "";
}
