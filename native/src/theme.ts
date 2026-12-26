// Official ViP Yemen palette — mirrors the website's royal-blue and gold
// identity (#121685 / #D4AF37) so the native app and the website feel like one
// product. Accent colors intentionally match the website category accents.
export const colors = {
  bg: "#121685",
  bgDeep: "#0D105F",
  panel: "#1A1E52",
  panelAlt: "#282D67",
  line: "rgba(255,255,255,0.10)",
  lineStrong: "rgba(212,175,55,0.42)",
  gold: "#D4AF37",
  goldSoft: "#EEDa95",
  goldDark: "#8C6B12",
  text: "#FAF7EF",
  muted: "#B0B8F0",
  faint: "#9AA3E8",
  green: "#10B981",
  greenSoft: "rgba(16,185,129,0.15)",
  blue: "#3884FF",
  blueSoft: "rgba(56,132,255,0.15)",
  violet: "#8B5CF6",
  violetSoft: "rgba(139,92,246,0.15)",
  amber: "#F59E0B",
  amberSoft: "rgba(245,158,11,0.15)",
  red: "#FB7185",
  redSoft: "rgba(251,113,133,0.15)",
  white: "#FFFFFF",
  black: "#000000",
};

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };

export const shadow = {
  card: {
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  gold: {
    shadowColor: colors.gold,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
};

export const fonts = {
  regular: "Cairo_400Regular",
  medium: "Cairo_600SemiBold",
  bold: "Cairo_700Bold",
  black: "Cairo_800ExtraBold",
};

export const categoryTheme: Record<
  string,
  { accent: string; soft: string; label: string; short: string }
> = {
  jobs: { accent: colors.blue, soft: colors.blueSoft, label: "التوظيف", short: "توظيف" },
  real_estate: { accent: colors.green, soft: colors.greenSoft, label: "العقارات", short: "عقارات" },
  emarket: { accent: colors.amber, soft: colors.amberSoft, label: "السوق", short: "سوق" },
  software: { accent: colors.violet, soft: colors.violetSoft, label: "البرمجيات", short: "برمجيات" },
  offers: { accent: colors.gold, soft: "rgba(212,175,55,0.14)", label: "العروض", short: "عروض" },
};

export const PLATFORM_WHATSAPP = "967711780999";
export const PLATFORM_PHONE = "+967773597404";
export const PLATFORM_EMAIL = "ViPYemen1@outlook.com";
// The two official public sites. SITE_URL is the primary (Vercel);
// RENDER_SITE_URL is the always-on secondary mirror.
export const SITE_URL = "https://vi-p-yemen.vercel.app";
export const RENDER_SITE_URL = "https://vipyemen.onrender.com";
export const APK_PURE_URL = "https://apkpure.com/vipyemen/com.vip.yemen/download";
// Store links only (no GitHub). Update these when official store listings are live.
export const APKPURE_APP_URL = "https://apkpure.net/p/com.vip.yemen";
export const GOOGLE_PLAY_URL = "https://play.google.com/store/apps/details?id=com.vip.yemen";
export const APP_STORE_URL = ""; // set when App Store listing is live
export const STORE_UPDATE_URL = APKPURE_APP_URL;
