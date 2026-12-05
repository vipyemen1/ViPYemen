// @ts-nocheck — V6.28.0 Supabase migration
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation } from "@/lib/hooks";
import { useOptionalQuery } from "@/lib/useOptionalQuery";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowRight, Flame, MessageCircle, Share2, Star } from "lucide-react-native";
import { api } from "@/lib/api";
import { money, openUrl, whatsappUrl } from "@/lib/utils";
import { Badge, Card, EmptyState, GoldButton } from "@/components/ui";
import { colors, fonts, radius } from "@/theme";
import { useResponsive } from "@/lib/responsive";

export default function OfferDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isTablet } = useResponsive();
  const offers = (useOptionalQuery<any[]>(api.offers.listPublished, {}) || []) as any[];
  const offer = useMemo(() => offers.find((item) => item._id === id), [offers, id]);
  const rating = useOptionalQuery(api.ratings.summary, id ? { subjectType: "offer", subjectId: String(id) } : "skip") as
    | { average: number; count: number }
    | undefined;
  const submitRating = useMutation(api.ratings.submit);
  const [rated, setRated] = useState(false);

  async function rate(stars: number) {
    if (!id) return;
    const preset = stars >= 5 ? "excellent" : stars === 4 ? "veryGood" : stars === 3 ? "good" : "acceptable";
    try {
      await submitRating({
        subjectType: "offer",
        subjectId: String(id),
        stars,
        preset,
        clientId: `native-offer-${String(id)}-${Date.now()}`,
      });
      setRated(true);
    } catch {
      // Validation and rate limits are handled server-side.
    }
  }

  if (offers.length && !offer) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <EmptyState title="العرض غير متاح" body="انتهت مدة العرض أو تم إيقافه." />
      </View>
    );
  }

  if (!offer) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <EmptyState title="جارٍ التحميل…" body="يتم جلب تفاصيل العرض." />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          <Pressable onPress={() => router.back()} style={styles.iconButton} hitSlop={10}>
            <ArrowRight size={21} color={colors.text} />
          </Pressable>
          <Text style={styles.topTitle}>عرض خاص</Text>
          <Pressable
            onPress={() => Share.share({ message: `${offer.title}\n${offer.description || ""}\nhttps://vi-p-yemen.vercel.app/offers` })}
            style={styles.iconButton}
            hitSlop={10}
          >
            <Share2 size={18} color={colors.text} />
          </Pressable>
        </View>

        {offer.imageUrl ? (
          <Image source={{ uri: offer.imageUrl }} style={[styles.hero, isTablet && styles.heroWide]} contentFit="cover" transition={250} />
        ) : (
          <View style={[styles.hero, styles.noImage, isTablet && styles.heroWide]}>
            <Flame size={46} color={colors.gold} />
          </View>
        )}

        <View style={[styles.body, { width: "100%", maxWidth: 980, alignSelf: "center" }]}>
          <View style={styles.badges}>
            <Badge label="عرض حصري" color={colors.gold} icon={<Flame size={11} color={colors.gold} />} />
            {offer.discountPercent ? <Badge label={`خصم ${offer.discountPercent}%`} color={colors.green} background={colors.greenSoft} /> : null}
          </View>
          <Text style={styles.title}>{offer.title}</Text>
          <Text style={styles.description}>{offer.description || ""}</Text>
          <View style={styles.prices}>
            {offer.offerPrice ? <Text style={styles.price}>{money(offer.offerPrice)}</Text> : <View />}
            {offer.originalPrice ? <Text style={styles.old}>{money(offer.originalPrice)}</Text> : null}
          </View>

          <Card style={{ gap: 10 }}>
            <View style={styles.ratingHead}>
              <Text style={styles.sectionTitle}>تقييم العرض</Text>
              {rating?.count ? (
                <View style={styles.ratingSummary}>
                  <Text style={styles.ratingNumber}>{rating.average.toFixed(1)}</Text>
                  <Star size={14} color={colors.gold} fill={colors.gold} />
                  <Text style={styles.ratingCount}>({rating.count})</Text>
                </View>
              ) : (
                <Text style={styles.ratingCount}>كن أول من يقيّم</Text>
              )}
            </View>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Pressable key={star} onPress={() => rate(star)} disabled={rated} hitSlop={8}>
                  <Star size={30} color={colors.gold} fill={star <= Math.round(rating?.average || 0) ? colors.gold : "transparent"} />
                </Pressable>
              ))}
            </View>
            {rated ? <Text style={styles.thanks}>تم تسجيل تقييمك.</Text> : null}
          </Card>
        </View>
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <GoldButton
          label="تواصل بخصوص العرض"
          icon={<MessageCircle size={17} color={colors.bg} />}
          onPress={() => openUrl(whatsappUrl("967711780999", `مرحباً، أستفسر عن عرض «${offer.title}» على ViP Yemen`))}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  topBar: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingBottom: 10 },
  topTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.muted },
  iconButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  hero: { width: "100%", height: 265, backgroundColor: colors.panel },
  heroWide: { height: 340 },
  noImage: { alignItems: "center", justifyContent: "center" },
  body: { padding: 16, gap: 12 },
  badges: { flexDirection: "row-reverse", gap: 6 },
  title: { fontFamily: fonts.black, fontSize: 25, color: colors.text, textAlign: "right", lineHeight: 34 },
  description: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, textAlign: "right", lineHeight: 24 },
  prices: { flexDirection: "row-reverse", alignItems: "center", gap: 12 },
  price: { fontFamily: fonts.black, fontSize: 23, color: colors.goldSoft },
  old: { fontFamily: fonts.regular, fontSize: 13, color: colors.faint, textDecorationLine: "line-through" },
  sectionTitle: { fontFamily: fonts.black, fontSize: 16, color: colors.text },
  ratingHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  ratingSummary: { flexDirection: "row-reverse", alignItems: "center", gap: 4 },
  ratingNumber: { fontFamily: fonts.black, fontSize: 15, color: colors.goldSoft },
  ratingCount: { fontFamily: fonts.regular, fontSize: 10, color: colors.faint },
  starsRow: { flexDirection: "row-reverse", justifyContent: "center", gap: 10 },
  thanks: { fontFamily: fonts.bold, fontSize: 11, color: colors.green, textAlign: "right" },
  bottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 11, backgroundColor: "rgba(18,22,133,0.97)", borderTopWidth: 1, borderTopColor: colors.line },
});
