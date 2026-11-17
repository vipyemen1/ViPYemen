export const colors = {
  bg: "#070B1D",
  bgDeep: "#050816",
  panel: "#0E1530",
  panelAlt: "#131C3D",
  line: "rgba(255,255,255,0.09)",
  lineStrong: "rgba(212,175,55,0.35)",
  gold: "#D4AF37",
  goldSoft: "#F0D47A",
  goldDark: "#8C6B12",
  text: "#F8F4E8",
  muted: "#A6B0D0",
  faint: "#7782A6",
  green: "#28C76F",
  greenSoft: "rgba(40,199,111,0.14)",
  blue: "#4C8DFF",
  blueSoft: "rgba(76,141,255,0.14)",
  violet: "#A98BFF",
  violetSoft: "rgba(169,139,255,0.14)",
  amber: "#F4B740",
  amberSoft: "rgba(244,183,64,0.14)",
  red: "#FF6B6B",
  redSoft: "rgba(255,107,107,0.14)",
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
export const PLATFORM_EMAIL = "ViPYemen1@outlook.com";
export const SITE_URL = "https://vipyemen.com";
export const RELEASES_URL = "https://github.com/vipyemen1/ViPYemen/releases/latest";
