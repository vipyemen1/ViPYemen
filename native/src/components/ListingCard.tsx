import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Heart, MapPin, Star } from "lucide-react-native";
import type { NativeCategory } from "@/lib/categories";
import { fieldValue, money, statusLabel } from "@/lib/utils";
import { colors, fonts, radius, shadow } from "@/theme";
import { Badge } from "./ui";

export type Rating = { average: number; count: number };

export function Stars({ rating, size = 12 }: { rating?: Rating; size?: number }) {
  if (!rating?.count) return null;
  return (
    <View style={styles.stars}>
      <Text style={styles.ratingText}>{rating.average.toFixed(1)}</Text>
      <Star size={size} color={colors.gold} fill={colors.gold} />
      <Text style={styles.countText}>({rating.count})</Text>
    </View>
  );
}

export function ListingCard({
  row,
  category,
  rating,
  favorite,
  onFavorite,
  onPress,
}: {
  row: any;
  category: NativeCategory;
  rating?: Rating;
  favorite?: boolean;
  onFavorite?: () => void;
  onPress: () => void;
}) {
  const image =
    row?.attachments?.find((a: any) => a?.kind === "image" && a?.url)?.url ||
    row?.imageUrl ||
    row?.image_url ||
    row?.fields?.imageUrl ||
    (Array.isArray(row?.fields?.images) ? row.fields.images[0] : null) ||
    null;
  const location =
    fieldValue(row, "district") ||
    fieldValue(row, "governorate") ||
    row?.address ||
    "";
  const subtitle =
    fieldValue(row, "profession") ||
    fieldValue(row, "propertyType") ||
    fieldValue(row, "productType") ||
    fieldValue(row, "projectType") ||
    "";
  const sold = row?.status === "sold";
  const isJob = category.key === "jobs";

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.99 }] }]}>
      <View style={styles.topRow}>
        {onFavorite ? (
          <Pressable onPress={onFavorite} hitSlop={12} style={styles.heart}>
            <Heart
              size={17}
              color={favorite ? colors.red : colors.faint}
              fill={favorite ? colors.red : "transparent"}
            />
          </Pressable>
        ) : (
          <View />
        )}
        <View style={styles.badges}>
          {sold ? (
            <Badge label={statusLabel("sold")} color={colors.blue} background={colors.blueSoft} />
          ) : (
            <Badge label={category.short} color={colors.gold} />
          )}
          {subtitle ? <Badge label={subtitle} color={colors.muted} background="rgba(255,255,255,0.04)" /> : null}
        </View>
      </View>

      {image ? (
        <Image source={{ uri: image }} style={styles.image} contentFit="cover" transition={250} />
      ) : (
        <View style={styles.placeholder}>
          <Text style={styles.placeholderBrand}>ViP Yemen</Text>
          <Text style={styles.placeholderCat}>{category.short}</Text>
        </View>
      )}

      <Text style={styles.title} numberOfLines={2}>
        {row?.title || "إعلان"}
      </Text>
      {row?.description ? (
        <Text style={styles.description} numberOfLines={2}>
          {row.description}
        </Text>
      ) : null}

      <View style={styles.metaRow}>
        {location ? (
          <View style={styles.meta}>
            <Text style={styles.metaText} numberOfLines={1}>{location}</Text>
            <MapPin size={12} color={colors.faint} />
          </View>
        ) : (
          <View />
        )}
        <Stars rating={rating} />
      </View>

      {(row?.sourceUrl || row?.source_url) ? (
        <Pressable
          onPress={(e) => { e.stopPropagation?.(); Linking.openURL(String(row.sourceUrl || row.source_url)); }}
          style={styles.sourceBtn}
        >
          <Text style={styles.sourceText}>عرض المصدر الأصلي ↗</Text>
        </Pressable>
      ) : null}

      <View style={styles.footer}>
        {!isJob && row?.price ? <Text style={styles.price}>{money(row.price, row.currency)}</Text> : <View />}
        {isJob ? <Text style={styles.jobType}>{row?.type === "employer" ? "وظيفة متاحة" : "باحث عن عمل"}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.panel,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 9,
    ...shadow.card,
  },
  topRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  badges: { flexDirection: "row-reverse", gap: 6, flexWrap: "wrap", flex: 1 },
  heart: { width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(255,255,255,0.04)", alignItems: "center", justifyContent: "center" },
  image: { width: "100%", height: 154, borderRadius: radius.md, backgroundColor: colors.bgDeep },
  placeholder: { width: "100%", height: 58, borderRadius: radius.md, backgroundColor: "rgba(212,175,55,0.08)", borderWidth: 1, borderColor: "rgba(212,175,55,0.25)", flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12 },
  placeholderBrand: { fontFamily: fonts.black, fontSize: 13, color: colors.goldSoft },
  placeholderCat: { fontFamily: fonts.bold, fontSize: 10.5, color: colors.muted },
  sourceBtn: { marginTop: 8, alignSelf: "flex-start", borderRadius: radius.sm, borderWidth: 1, borderColor: colors.gold, paddingHorizontal: 10, paddingVertical: 5 },
  sourceText: { color: colors.gold, fontSize: 11, fontWeight: "700" },
  title: { fontFamily: fonts.black, fontSize: 16, color: colors.text, textAlign: "right", lineHeight: 24 },
  description: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, textAlign: "right", lineHeight: 20 },
  metaRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8 },
  meta: { flexDirection: "row-reverse", alignItems: "center", gap: 4, flex: 1 },
  metaText: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, maxWidth: "85%" },
  stars: { flexDirection: "row-reverse", alignItems: "center", gap: 3 },
  ratingText: { fontFamily: fonts.bold, fontSize: 11, color: colors.goldSoft },
  countText: { fontFamily: fonts.regular, fontSize: 9, color: colors.faint },
  footer: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  price: { fontFamily: fonts.black, fontSize: 15, color: colors.goldSoft },
  jobType: { fontFamily: fonts.bold, fontSize: 10, color: colors.faint },
});
