/**
 * Shared UI styles for the Admin App. Values come from ../theme.ts, which is
 * copied from the web dashboard CSS (src/index.css + Tailwind classes).
 */
import { StyleSheet } from 'react-native';
import { colors as c, radii as r, spacing as sp, fonts as f } from '../theme';

export const C = c;

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  scroll: { flex: 1, backgroundColor: c.bg },
  content: { padding: sp.lg, paddingBottom: 40 },

  header: {
    backgroundColor: c.cardSolid,
    borderColor: c.cardBorder,
    borderWidth: 1,
    borderRadius: r.lg,
    padding: sp.xl,
    marginBottom: sp.lg,
  },
  headerTitle: { color: c.gold400, fontSize: f.xxl, fontWeight: f.weights.black, textAlign: 'right', fontFamily: f.family },
  headerSub: { color: c.textBody, fontSize: f.xs, marginTop: 6, textAlign: 'right', fontFamily: f.family },

  title: { color: c.textTitle, fontSize: f.xl, fontWeight: f.weights.black, textAlign: 'right', fontFamily: f.family },
  h2: { color: c.textTitle, fontSize: f.sm, fontWeight: f.weights.extrabold, textAlign: 'right', marginBottom: sp.md, fontFamily: f.family },
  body: { color: c.textBody, fontSize: f.xs + 1, textAlign: 'right', fontFamily: f.family },
  muted: { color: c.textMuted, fontSize: f.xs, textAlign: 'right', fontFamily: f.family },
  gold: { color: c.goldText, fontWeight: f.weights.bold },
  error: { color: c.danger, fontSize: f.xs, textAlign: 'right', fontFamily: f.family },
  ok: { color: c.success, fontSize: f.xs, textAlign: 'right', fontFamily: f.family },

  card: {
    backgroundColor: c.card,
    borderColor: c.cardBorder,
    borderWidth: 1,
    borderRadius: r.lg, // rounded-2xl (.card-surface)
    padding: sp.lg,
    marginBottom: sp.md,
  },
  row: { paddingVertical: sp.md, borderBottomWidth: 1, borderColor: c.divider },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: sp.sm },

  label: { color: c.textLabel, fontSize: f.xs, fontWeight: f.weights.semibold, marginBottom: 6, textAlign: 'right', fontFamily: f.family },
  input: {
    borderWidth: 1,
    borderColor: c.inputBorder,
    backgroundColor: c.inputBg,
    borderRadius: r.md, // rounded-xl
    paddingHorizontal: 16, // px-4
    paddingVertical: 10, // py-2.5
    marginBottom: sp.md,
    color: c.text,
    fontSize: f.sm,
    textAlign: 'right',
    fontFamily: f.family,
  },
  inputMultiline: { minHeight: 80, textAlignVertical: 'top' },

  btnGold: {
    backgroundColor: c.gold500, // web: gradient gold-400 -> gold-600; RN uses solid fallback
    borderRadius: r.md,
    paddingVertical: 12, // py-3
    paddingHorizontal: 24, // px-6
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: sp.buttonHeight,
  },
  btnGoldText: { color: c.onGold, fontSize: f.sm, fontWeight: f.weights.bold, fontFamily: f.family },

  btnGhost: {
    borderWidth: 1,
    borderColor: c.inputBorder, // border-ink-600/70
    borderRadius: r.md,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: sp.buttonHeight,
  },
  btnGhostText: { color: c.text, fontSize: f.sm, fontWeight: f.weights.semibold, fontFamily: f.family },

  smallBtn: {
    borderWidth: 1,
    borderColor: c.inputBorder,
    backgroundColor: c.softRow,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: r.sm,
  },
  smallBtnText: { color: c.goldText, fontSize: f.xs, fontWeight: f.weights.bold, fontFamily: f.family },

  dangerBtn: { backgroundColor: c.dangerBg, borderWidth: 1, borderColor: c.dangerBorder, paddingVertical: 8, paddingHorizontal: 12, borderRadius: r.sm },
  dangerBtnText: { color: c.danger, fontSize: f.xs, fontWeight: f.weights.bold, fontFamily: f.family },
  successBtn: { backgroundColor: c.successBg, borderWidth: 1, borderColor: c.successBorder, paddingVertical: 8, paddingHorizontal: 12, borderRadius: r.sm },
  successBtnText: { color: c.success, fontSize: f.xs, fontWeight: f.weights.bold, fontFamily: f.family },
  warnBtn: { backgroundColor: c.warningBg, borderWidth: 1, borderColor: c.warningBorder, paddingVertical: 8, paddingHorizontal: 12, borderRadius: r.sm },
  warnBtnText: { color: c.warning, fontSize: f.xs, fontWeight: f.weights.bold, fontFamily: f.family },

  chip: {
    alignSelf: 'flex-start',
    borderRadius: r.full,
    borderWidth: 1,
    borderColor: c.goldSoftBorder,
    backgroundColor: c.goldSoft,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  chipText: { color: c.goldText, fontSize: 11, fontWeight: f.weights.semibold, fontFamily: f.family },

  badge: { minWidth: 20, borderRadius: r.full, backgroundColor: c.roseBadge, paddingHorizontal: 6, paddingVertical: 1, alignItems: 'center' },
  badgeText: { color: c.badgeText, fontSize: 10, fontWeight: f.weights.black },

  statGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  statCard: {
    width: '48%',
    backgroundColor: c.card,
    borderColor: c.cardBorder,
    borderWidth: 1,
    borderRadius: r.lg,
    padding: sp.lg,
    marginBottom: sp.md,
  },
  statLabel: { color: c.textBody, fontSize: f.xs, textAlign: 'right', fontFamily: f.family },
  statValue: { color: c.gold400, fontSize: f.xxl, fontWeight: f.weights.black, marginTop: 6, textAlign: 'right', fontFamily: f.family },

  divider: { height: 1, backgroundColor: c.divider, marginVertical: sp.md },
});
