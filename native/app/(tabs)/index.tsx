// @ts-nocheck — V6.28.0 Supabase migration
import { useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronLeft,
  Code2,
  Gift,
  Home,
  Megaphone,
  Radio,
  ShieldCheck,
  ShoppingBag,
  Star,
  Users,
  X,
} from "lucide-react-native";
import { api } from "@/lib/api";
import { useOptionalQuery } from "@/lib/useOptionalQuery";
import { CATEGORIES } from "@/lib/categories";
import { CHANNELS } from "@/lib/channels";
import { Brand } from "@/components/Brand";
import { ListingCard } from "@/components/ListingCard";
import { OfferCard } from "@/components/OfferCard";
import { Badge, Card, GoldButton, Screen, SectionHeader } from "@/components/ui";
import { AppFooter } from "@/components/AppFooter";
import { categoryTheme, colors, fonts, radius, shadow } from "@/theme";
import { openUrl } from "@/lib/utils";
import { useResponsive } from "@/lib/responsive";

const ICONS = { briefcase: Briefcase, home: Home, "shopping-bag": ShoppingBag, code: Code2 };

function Stat({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value?: number;
  color: string;
}) {
  return (
    <View style={styles.stat}>
      <View style={[styles.statIcon, { backgroundColor: `${color}18` }]}>{icon}</View>
      <Text style={styles.statValue}>{typeof value === "number" ? value.toLocaleString("en-US") : "—"}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export default function HomeTab() {
  const router = useRouter();
  const { isTablet, pagePadding, maxContentWidth } = useResponsive();
  const state = useOptionalQuery(api.controlPanel.publicState, {}) as any;
  const [selectedAd, setSelectedAd] = useState<any>(null);
  const ads = (useOptionalQuery(api.ads.listActive, {}) || []) as any[];
  const offers = (useOptionalQuery(api.offers.listPublished, {}) || []) as any[];
  const jobs = (useOptionalQuery(api.submissions.listPublished, { category: "jobs", limit: 8 }) || []) as any[];
  const estate = (useOptionalQuery(api.submissions.listPublished, { category: "real_estate", limit: 8 }) || []) as any[];
  const market = (useOptionalQuery(api.submissions.listPublished, { category: "emarket", limit: 8 }) || []) as any[];
  const software = (useOptionalQuery(api.submissions.listPublished, { category: "software", limit: 8 }) || []) as any[];

  const latest = useMemo(() => {
    const all = [...jobs, ...estate, ...market, ...software];
    return all
      .sort((a, b) => (b.publishedAt || b.createdAt || 0) - (a.publishedAt || a.createdAt || 0))
      .slice(0, 5);
  }, [jobs, estate, market, software]);

  // Convex returns { counts: {...} }; the Supabase replica returns the counters
  // directly. Accept both so the stats row never falls back to dashes.
  const counts = state?.counts || state || {};

  return (
    <Screen>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { width: "100%", maxWidth: maxContentWidth, alignSelf: "center" },
        ]}
      >
        <LinearGradient
          colors={["#232A8F", colors.bgDeep]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={[styles.hero, { marginHorizontal: pagePadding, padding: isTablet ? 28 : 18 }]}
        >
          <View style={styles.heroGlow} />
          <Brand />
          <View style={styles.heroText}>
            <Badge label="منصة يمنية موثوقة" color={colors.green} background={colors.greenSoft} icon={<ShieldCheck size={11} color={colors.green} />} />
            <Text style={[styles.headline, isTablet && styles.headlineWide]}>
              فرصتك القادمة…{"\n"}
              <Text style={{ color: colors.goldSoft }}>في مكان واحد.</Text>
            </Text>
            <Text style={[styles.subline, isTablet && { fontSize: 14, lineHeight: 25 }]}>
              وظائف وعقارات وسوق إلكتروني وخدمات برمجية — بمراجعة إدارية وتواصل مباشر.
            </Text>
          </View>
          <View style={styles.heroActions}>
            <GoldButton
              label="تصفح الوظائف"
              icon={<Briefcase size={17} color={colors.bg} />}
              onPress={() => router.push("/(tabs)/jobs" as any)}
              style={{ flex: 1 }}
            />
            <Pressable onPress={() => router.push("/offers" as any)} style={styles.heroGhost}>
              <Gift size={16} color={colors.goldSoft} />
              <Text style={styles.heroGhostText}>العروض</Text>
            </Pressable>
          </View>
          <View style={styles.stats}>
            <Stat icon={<Briefcase size={15} color={colors.blue} />} label="شاغر" value={counts.vacant} color={colors.blue} />
            <Stat icon={<CheckCircle2 size={15} color={colors.gold} />} label="تم التوظيف" value={counts.hired} color={colors.gold} />
            <Stat icon={<ShoppingBag size={15} color={colors.green} />} label="متاح" value={counts.available} color={colors.green} />
            <Stat icon={<Star size={15} color={colors.violet} />} label="تم البيع" value={counts.sold} color={colors.violet} />
          </View>
        </LinearGradient>

        {ads.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.ads, { paddingHorizontal: pagePadding }]}
          >
            {ads.slice(0, 5).map((ad) => (
              <Pressable
                key={ad._id}
                onPress={() => setSelectedAd(ad)}
                style={styles.ad}
              >
                {ad.imageUrl ? (
                  <Image source={{ uri: String(ad.imageUrl) }} style={styles.adImage} resizeMode="cover" />
                ) : (
                  <Megaphone size={16} color={colors.gold} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.adTitle} numberOfLines={1}>{ad.title}</Text>
                  <Text style={styles.adText} numberOfLines={2}>{ad.message}</Text>
                </View>
                <ChevronLeft size={16} color={colors.faint} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        <View style={[styles.section, { paddingHorizontal: pagePadding }]}>
          <SectionHeader title="أقسام المنصة" subtitle="اختر القسم الذي يناسبك" />
          <View style={styles.grid}>
            {CATEGORIES.map((category) => {
              const Icon = ICONS[category.icon];
              const theme = categoryTheme[category.key];
              return (
                <Pressable
                  key={category.key}
                  accessibilityRole="button"
                  accessibilityLabel={category.label}
                  onPress={() => router.push(`/(tabs)/${category.key === "real_estate" ? "estate" : category.key === "emarket" ? "market" : category.key}` as any)}
                  style={({ pressed }) => [
                    styles.category,
                    { width: isTablet ? "23.5%" : "48%" },
                    pressed && { transform: [{ scale: 0.98 }] },
                  ]}
                >
                  <View style={[styles.categoryIcon, { backgroundColor: theme.soft }]}>
                    <Icon size={22} color={theme.accent} />
                  </View>
                  <Text style={styles.categoryTitle}>{category.short}</Text>
                  <Text style={styles.categoryText} numberOfLines={2}>{category.hero}</Text>
                  <ArrowLeft size={15} color={colors.faint} style={{ alignSelf: "flex-start", marginTop: 2 }} />
                </Pressable>
              );
            })}
          </View>
        </View>

        {offers.length > 0 ? (
          <View style={[styles.section, { paddingHorizontal: pagePadding }]}>
            <SectionHeader
              title="عروض وخصومات"
              subtitle="عروض حصرية من المنصة"
              action="الكل"
              onAction={() => router.push("/offers" as any)}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontal}>
              {offers.slice(0, 6).map((offer) => (
                <OfferCard
                  key={offer._id}
                  offer={offer}
                  onPress={() => router.push({ pathname: "/offer/[id]", params: { id: offer._id } } as any)}
                />
              ))}
            </ScrollView>
          </View>
        ) : null}

        <View style={[styles.section, { paddingHorizontal: pagePadding }]}>
          <SectionHeader title="أحدث الإعلانات" subtitle="مباشرة من لوحة الإدارة" />
          {latest.length === 0 ? (
            <Card style={styles.loadingCard}>
              <Text style={styles.loadingText}>يتم جلب أحدث الإعلانات…</Text>
            </Card>
          ) : (
            <View style={styles.latestGrid}>
              {latest.map((row) => {
                const category = CATEGORIES.find((c) => c.key === row.category) || CATEGORIES[0];
                return (
                  <View
                    key={row._id}
                    style={{ width: isTablet ? "48.8%" : "100%" }}
                  >
                    <ListingCard
                      row={row}
                      category={category}
                      onPress={() =>
                        router.push({
                          pathname: "/listing/[category]/[id]",
                          params: { category: row.category, id: row._id },
                        } as any)
                      }
                    />
                  </View>
                );
              })}
            </View>
          )}
        </View>

        <Pressable
          onPress={() => router.push("/submit/real_estate" as any)}
          accessibilityRole="button"
          style={[styles.ctaCard, { marginHorizontal: pagePadding }]}
        >
          <LinearGradient colors={["#232A8F", colors.bgDeep]} style={StyleSheet.absoluteFill} />
          <Building2 size={30} color={colors.gold} />
          <Text style={styles.ctaTitle}>لديك عقار أو منتج للبيع؟</Text>
          <Text style={styles.ctaText}>أضف إعلانك مجاناً وسيُراجع من الإدارة قبل النشر.</Text>
          <View style={styles.ctaButton}>
            <Text style={styles.ctaButtonText}>أضف إعلاناً الآن</Text>
            <ArrowLeft size={15} color={colors.bg} />
          </View>
        </Pressable>

        <Card style={[styles.trust, { marginHorizontal: pagePadding }]}>
          <View style={styles.trustRow}>
            <Users size={21} color={colors.gold} />
            <Text style={styles.trustTitle}>لماذا ViP Yemen؟</Text>
          </View>
          <View style={{ gap: 9 }}>
            {[
              "مراجعة إدارية لكل إعلان قبل النشر",
              "تواصل مباشر وبيانات محمية",
              "يعمل بدون إنترنت بعد أول فتح",
              "تطبيق أصلي سريع على Android وiOS",
            ].map((item) => (
              <View key={item} style={styles.trustItem}>
                <CheckCircle2 size={14} color={colors.green} />
                <Text style={styles.trustText}>{item}</Text>
              </View>
            ))}
          </View>
        </Card>

        <View style={[styles.section, { paddingHorizontal: pagePadding }]}>
          <SectionHeader
            title="قنوات المنصة"
            subtitle="تابع الجديد عبر القنوات الرسمية"
            action="الكل"
            onAction={() => router.push("/channels" as any)}
          />
          <View style={styles.channels}>
            {CHANNELS.map((channel) => {
              const Icon = channel.icon;
              return (
                <Pressable
                  key={channel.id}
                  onPress={() => openUrl(channel.href)}
                  style={({ pressed }) => [
                    styles.channelChip,
                    { borderColor: `${channel.color}44` },
                    pressed && { transform: [{ scale: 0.97 }] },
                  ]}
                >
                  <Icon size={14} color={channel.color} />
                  <Text style={styles.channelChipText}>{channel.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable onPress={() => router.push("/channels" as any)} style={styles.channelsAll}>
            <Radio size={15} color={colors.gold} />
            <Text style={styles.channelsAllText}>عرض كل القنوات الرسمية</Text>
            <ArrowLeft size={14} color={colors.gold} />
          </Pressable>
        </View>

        <View style={{ marginHorizontal: pagePadding }}>
          <AppFooter />
        </View>
      </ScrollView>

      <Modal visible={selectedAd !== null} transparent animationType="fade" onRequestClose={() => setSelectedAd(null)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedAd(null)} />
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Pressable onPress={() => setSelectedAd(null)} hitSlop={10} style={styles.modalClose}>
                <X size={17} color={colors.text} />
              </Pressable>
              <Text style={styles.modalTitle}>{selectedAd?.title}</Text>
            </View>
            {selectedAd?.imageUrl ? (
              <Image source={{ uri: String(selectedAd.imageUrl) }} style={styles.modalImage} resizeMode="cover" />
            ) : null}
            <ScrollView style={{ maxHeight: 280 }}>
              <Text style={styles.modalText}>{selectedAd?.message}</Text>
            </ScrollView>
            {selectedAd?.link ? (
              <GoldButton
                label="انتقل إلى جهة الإعلان"
                icon={<ArrowLeft size={16} color={colors.bg} />}
                onPress={() => openUrl(String(selectedAd.link))}
              />
            ) : null}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 30 },
  hero: { marginTop: 8, borderRadius: radius.xl, overflow: "hidden", gap: 18, borderWidth: 1, borderColor: colors.line },
  heroGlow: { position: "absolute", width: 220, height: 220, borderRadius: 110, backgroundColor: "rgba(212,175,55,0.10)", top: -100, left: -70 },
  heroText: { gap: 8, alignItems: "flex-end" },
  headline: { fontFamily: fonts.black, fontSize: 33, color: colors.text, textAlign: "right", lineHeight: 43 },
  headlineWide: { fontSize: 44, lineHeight: 56 },
  subline: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, textAlign: "right", lineHeight: 22, maxWidth: "94%" },
  heroActions: { flexDirection: "row-reverse", gap: 9, alignItems: "center" },
  heroGhost: { flexDirection: "row-reverse", alignItems: "center", gap: 5, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, paddingHorizontal: 13, minHeight: 52, backgroundColor: "rgba(212,175,55,0.07)" },
  heroGhostText: { fontFamily: fonts.bold, fontSize: 12, color: colors.goldSoft },
  stats: { flexDirection: "row-reverse", backgroundColor: "rgba(13,16,95,0.70)", borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, paddingVertical: 11 },
  stat: { flex: 1, alignItems: "center", gap: 3 },
  statIcon: { width: 28, height: 28, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  statValue: { fontFamily: fonts.black, fontSize: 16, color: colors.text },
  statLabel: { fontFamily: fonts.regular, fontSize: 9.5, color: colors.faint },
  ads: { flexDirection: "row-reverse", gap: 9, paddingHorizontal: 12, paddingTop: 14 },
  ad: { flexDirection: "row-reverse", alignItems: "center", gap: 8, width: 292, backgroundColor: colors.panel, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, padding: 12 },
  adImage: { width: 44, height: 44, borderRadius: 10, backgroundColor: colors.bg },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(4,6,26,0.86)", alignItems: "center", justifyContent: "center", padding: 18 },
  modalCard: { width: "100%", maxWidth: 460, maxHeight: "86%", backgroundColor: colors.panel, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.lineStrong, padding: 16, gap: 12 },
  modalHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 10 },
  modalTitle: { flex: 1, fontFamily: fonts.black, fontSize: 18, color: colors.text, textAlign: "right", lineHeight: 26 },
  modalClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line },
  modalImage: { width: "100%", height: 200, borderRadius: radius.lg, backgroundColor: colors.bg },
  modalText: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, textAlign: "right", lineHeight: 24 },
  adTitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.goldSoft, textAlign: "right" },
  adText: { fontFamily: fonts.regular, fontSize: 10, color: colors.muted, textAlign: "right", marginTop: 2 },
  section: { paddingTop: 24, gap: 0 },
  grid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 10 },
  latestGrid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 12 },
  category: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 13, gap: 7, ...shadow.card },
  categoryIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  categoryTitle: { fontFamily: fonts.black, fontSize: 15, color: colors.text, textAlign: "right" },
  categoryText: { fontFamily: fonts.regular, fontSize: 10, color: colors.muted, textAlign: "right", lineHeight: 16, minHeight: 32 },
  horizontal: { flexDirection: "row-reverse", gap: 10, paddingBottom: 2 },
  loadingCard: { alignItems: "center" },
  loadingText: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
  ctaCard: { marginTop: 16, marginBottom: 0, borderRadius: radius.xl, overflow: "hidden", padding: 22, gap: 8, alignItems: "flex-end", borderWidth: 1, borderColor: colors.lineStrong },
  ctaTitle: { fontFamily: fonts.black, fontSize: 20, color: colors.text, textAlign: "right" },
  ctaText: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, textAlign: "right", lineHeight: 20 },
  ctaButton: { flexDirection: "row-reverse", alignItems: "center", gap: 6, backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 13, paddingVertical: 9, marginTop: 6 },
  ctaButtonText: { fontFamily: fonts.black, fontSize: 11, color: colors.bg },
  trust: { marginTop: 16, marginBottom: 0, gap: 12 },
  trustRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  trustTitle: { fontFamily: fonts.black, fontSize: 16, color: colors.text },
  trustItem: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  trustText: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.muted },
  channels: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 7 },
  channelChip: { flexDirection: "row-reverse", alignItems: "center", gap: 5, borderWidth: 1, borderRadius: radius.pill, backgroundColor: "rgba(255,255,255,0.04)", paddingHorizontal: 10, paddingVertical: 7 },
  channelChipText: { fontFamily: fonts.bold, fontSize: 10.5, color: colors.text },
  channelsAll: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingVertical: 11, backgroundColor: "rgba(212,175,55,0.06)" },
  channelsAllText: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.goldSoft },
});
