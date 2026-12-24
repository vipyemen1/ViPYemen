import { useEffect } from "react";
import { isNativeApp } from "./native";

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function formatDate(ts?: number): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString("ar-YE", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function formatDateTime(ts?: number): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("ar-YE", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function currencyLabel(currency?: string): string {
  const code = String(currency || "YER").trim().toUpperCase();
  if (code === "USD" || code === "$") return "دولار أمريكي";
  if (code === "SAR") return "ريال سعودي";
  return "ريال يمني";
}

export function formatPrice(price?: number, currency?: string): string {
  if (price === undefined || price === null) return "";
  return `${price.toLocaleString("en-US")} ${currencyLabel(currency)}`;
}

export function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "الآن";
  if (mins < 60) return `منذ ${mins} دقيقة`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `منذ ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `منذ ${days} يوم`;
  return formatDate(ts);
}

export function fileKindOf(mime: string): string {
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  return "file";
}

export function whatsappLink(phone: string, text: string): string {
  let number = phone.replace(/[^0-9]/g, "");
  // 00967… / 0967… كانت تُنتج 9670967… — أزل صفر البادئة قبل إضافة رمز اليمن.
  if (number.startsWith("00")) number = number.slice(2);
  let waNumber: string;
  if (number.startsWith("967")) waNumber = number;
  else if (number.startsWith("0")) waNumber = `967${number.replace(/^0+/, "")}`;
  else if (number.length >= 11) waNumber = number; // رقم دولي بدون + (مثل 966…)
  else waNumber = `967${number}`;
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;
}

export const PLATFORM_WHATSAPP_DISPLAY = "00967711780999";
export const PLATFORM_WHATSAPP_LINK = "https://wa.me/967711780999";

/**
 * Opens an external URL in a new tab (web) or the system browser (mobile app)
 * with noopener isolation — the app shell is never navigated away from.
 *
 * Inside the Capacitor WebView `window.open()` is a no-op (no multiple
 * windows), so store badges and social icons silently did nothing. Assigning
 * the location there lets Capacitor hand the URL to the system browser, which
 * is the only reliable way out of the app shell.
 */
export function openExternal(url: string): void {
  if (!/^https?:\/\//i.test(url)) return;

  if (isNativeApp()) {
    window.location.href = url;
    return;
  }

  let win: Window | null = null;
  try {
    win = window.open(url, "_blank", "noopener,noreferrer");
  } catch {
    win = null;
  }
  if (win) {
    win.opener = null;
    return;
  }

  // Popup blocked (common on mobile browsers): a real anchor click still opens
  // the link in a new context instead of failing silently.
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/**
 * Global guard: any click on an external http(s) link without target="_blank"
 * is redirected to the system browser / a new tab, so the user is never ejected
 * from the app. Same-origin links (SPA routes) keep their default behavior.
 */
export function useExternalLinkGuard(): void {
  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const el = event.target as Element | null;
      const anchor = el?.closest?.("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || !/^https?:\/\//i.test(href)) return;
      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (url.origin === window.location.origin) return;
      // target="_blank" links already open in a new context on the web, but the
      // native WebView cannot open one — route those through openExternal too.
      if (anchor.target === "_blank" && !isNativeApp()) return;
      event.preventDefault();
      openExternal(url.href);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
}