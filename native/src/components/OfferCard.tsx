import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { Flame } from "lucide-react-native";
import { money } from "@/lib/utils";
import { colors, fonts, radius, shadow } from "@/theme";

export function OfferCard({ offer, onPress, wide }: { offer: any; onPress: () => void; wide?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, wide && { width: "100%" }, pressed && { transform: [{ scale: 0.99 }] }]}>
      {offer?.imageUrl ? (
        <Image source={{ uri: offer.imageUrl }} style={styles.image} contentFit="cover" transition={250} />
      ) : (
        <View style={[styles.image, styles.noImage]}>
          <Flame size={30} color={colors.gold} />
        </View>
      )}
      {offer?.discountPercent ? (
        <View style={styles.discount}>
          <Text style={styles.discountText}>-{offer.discountPercent}%</Text>
        </View>
      ) : null}
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>{offer?.title || "عرض خاص"}</Text>
        <Text style={styles.description} numberOfLines={2}>{offer?.description || ""}</Text>
        <View style={styles.prices}>
          {offer?.offerPrice ? <Text style={styles.price}>{money(offer.offerPrice)}</Text> : <View />}
          {offer?.originalPrice ? <Text style={styles.old}>{money(offer.originalPrice)}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { width: 270, backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: "hidden", ...shadow.card },
  image: { width: "100%", height: 128, backgroundColor: colors.bgDeep },
  noImage: { alignItems: "center", justifyContent: "center" },
  discount: { position: "absolute", top: 10, right: 10, backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4 },
  discountText: { fontFamily: fonts.black, fontSize: 10, color: colors.bg },
  body: { padding: 12, gap: 5 },
  title: { fontFamily: fonts.black, fontSize: 14.5, color: colors.text, textAlign: "right" },
  description: { fontFamily: fonts.regular, fontSize: 11, color: colors.muted, textAlign: "right", lineHeight: 18 },
  prices: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  price: { fontFamily: fonts.black, fontSize: 14, color: colors.goldSoft },
  old: { fontFamily: fonts.regular, fontSize: 10, color: colors.faint, textDecorationLine: "line-through" },
});
