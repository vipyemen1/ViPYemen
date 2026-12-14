/**
 * ViP Yemen Admin — design tokens copied from the Web Admin Dashboard.
 *
 * Source of truth: src/index.css (@theme) and the Tailwind classes used by
 * src/pages/AdminPage.tsx and src/components/admin/*.tsx. Every hex value
 * below is copied, not guessed.
 *
 * Web @theme tokens (src/index.css):
 *   --color-gold-50..900, --color-ink-50..950, --color-cream, --font-sans
 */

export const colors = {
  // Gold scale — src/index.css --color-gold-*
  gold50: '#fbf7e9',
  gold100: '#f6ecc8',
  gold200: '#eeda95',
  gold300: '#e5c55f',
  gold400: '#ddb43d',
  gold500: '#d4af37',
  gold600: '#b8922a',
  gold700: '#947222',
  gold800: '#755a1f',
  gold900: '#5c471c',

  // Royal-blue "ink" scale — src/index.css --color-ink-*
  ink50: '#eef0fb',
  ink100: '#e0e3f8',
  ink200: '#c6cbf1',
  ink300: '#b0b8f0',
  ink400: '#9aa3e8',
  ink500: '#545dba',
  ink600: '#434ba0',
  ink700: '#363c84',
  ink800: '#282d67',
  ink900: '#1a1e52',
  ink950: '#121685',

  // --color-cream
  cream: '#faf7ef',

  // Semi-transparent surfaces — web classes (Tailwind color / opacity)
  bg: '#121685', // body: bg-ink-950
  card: 'rgba(26, 30, 82, 0.7)', // .card-surface: bg-ink-900/70
  cardSolid: '#1a1e52', // ink-900
  cardBorder: 'rgba(54, 60, 132, 0.6)', // border-ink-700/60
  header: 'rgba(18, 22, 133, 0.9)', // bg-ink-950/90
  headerBorder: 'rgba(54, 60, 132, 0.5)', // border-ink-700/50
  sidebar: 'rgba(18, 22, 133, 0.6)', // bg-ink-950/60
  inputBg: 'rgba(18, 22, 133, 0.6)', // .input-app: bg-ink-950/60
  inputBorder: 'rgba(67, 75, 160, 0.7)', // border-ink-600/70
  softRow: 'rgba(40, 45, 103, 0.4)', // bg-ink-800/40
  divider: 'rgba(54, 60, 132, 0.5)',
  activeItem: 'rgba(212, 175, 55, 0.15)', // bg-gold-500/15
  goldSoft: 'rgba(212, 175, 55, 0.1)', // bg-gold-500/10
  goldSoftBorder: 'rgba(212, 175, 55, 0.3)', // border-gold-500/30

  // Text
  text: '#faf7ef', // text-cream
  textTitle: '#faf7ef',
  textBody: '#b0b8f0', // text-ink-300
  textMuted: '#9aa3e8', // text-ink-400
  textLabel: '#c6cbf1', // text-ink-200
  goldText: '#e5c55f', // text-gold-300 (active / highlighted)
  onGold: '#121685', // text-ink-950 on gold buttons

  // Status colors — Tailwind palette classes used by the web admin
  success: '#6ee7b7', // text-emerald-300
  successBg: 'rgba(16, 185, 129, 0.1)', // bg-emerald-500/10
  successBorder: 'rgba(16, 185, 129, 0.4)', // border-emerald-500/40
  danger: '#fda4af', // text-rose-300
  dangerBg: 'rgba(244, 63, 94, 0.1)', // bg-rose-500/10
  dangerBorder: 'rgba(244, 63, 94, 0.4)', // border-rose-500/40
  warning: '#fcd34d', // text-amber-300
  warningBg: 'rgba(245, 158, 11, 0.1)', // bg-amber-500/10
  warningBorder: 'rgba(245, 158, 11, 0.4)', // border-amber-500/40
  sky: '#7dd3fc', // text-sky-300
  skyBg: 'rgba(14, 165, 233, 0.1)',
  skyBorder: 'rgba(14, 165, 233, 0.4)',
  violet: '#c4b5fd', // text-violet-300
  violetBg: 'rgba(139, 92, 246, 0.1)',
  violetBorder: 'rgba(139, 92, 246, 0.4)',
  roseBadge: '#f43f5e', // bg-rose-500 (badge)
  badgeText: '#ffffff',

  // Brand gradients (web uses bg-gradient-to-b from-gold-400 to-gold-600)
  goldGradientFrom: '#ddb43d',
  goldGradientTo: '#b8922a',
  goldShadow: 'rgba(212, 175, 55, 0.6)',

  // Compatibility aliases used by older screens
  navy: '#121685',
  gold: '#d4af37',
  light: '#121685',
  white: '#1a1e52',
  muted: '#9aa3e8',
  border: 'rgba(67, 75, 160, 0.7)',
  error: '#fda4af',
  ok: '#6ee7b7',
};

/** Web font stack: --font-sans: "Cairo", "Segoe UI", system-ui, -apple-system, sans-serif */
export const fonts = {
  family: 'Cairo',
  fallback: 'Segoe UI',
  // Tailwind text sizes used by the web admin
  xs: 12, // text-xs
  sm: 14, // text-sm
  base: 16, // text-base
  lg: 18,
  xl: 20, // text-xl (page title: text-xl font-black)
  xxl: 24,
  weights: {
    normal: '400',
    semibold: '600',
    bold: '700',
    extrabold: '800',
    black: '900',
  },
};

/** Radii copied from the web classes. */
export const radii = {
  sm: 8, // rounded-lg
  md: 12, // rounded-xl (buttons, inputs, sidebar items)
  lg: 16, // rounded-2xl (.card-surface)
  full: 999, // rounded-full (chips, badges)
};

/** Spacing copied from the web classes (Tailwind 1 unit = 4px). */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12, // gap-3 / p-3
  lg: 16, // p-4
  xl: 20, // p-5
  xxl: 24, // p-6 / space-y-6
  headerHeight: 64, // h-16 top bar
  sidebarWidth: 256, // w-64 sidebar
  buttonHeight: 44, // .btn-gold: py-3 (12+12) + line-height 20
  inputHeight: 42, // .input-app: py-2.5 (10+10) + line-height 20
};

export const shadows = {
  goldButton: 'rgba(212, 175, 55, 0.6)',
};

export const theme = { colors, fonts, radii, spacing, shadows };
export default theme;
