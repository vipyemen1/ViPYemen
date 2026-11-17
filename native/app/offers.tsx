import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { ArrowRight, Sparkles } from "lucide-react-native";
import { api } from "@/lib/api";
import { OfferCard } from "@/components/OfferCard";
import { EmptyState, Screen } from "@/components/ui";
import { colors, fonts } from "@/theme";

export default function OffersScreen() {
  const router = useRouter();
  const offers = (useQuery(api.offers.listPublished, {}) || []) as any[];

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={10}>
          <ArrowRight size={21} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={styles.title}>العروض والخصومات</Text>
          <Text style={styles.subtitle}>عروض حصرية تُدار من لوحة التحكم</Text>
        </View>
        <Sparkles size={22} color={colors.gold} />
      </View>
      <FlatList
        data={offers}
        keyExtractor={(item: any) => item._id}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={<EmptyState title="لا توجد عروض حالياً" body="ستظهر العروض الجديدة هنا فور نشرها من الإدارة." />}
        renderItem={({ item }: { item: any }) => (
          <OfferCard
            offer={item}
            wide
            onPress={() => router.push({ pathname: "/offer/[id]", params: { id: item._id } } as any)}
          />
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.black, fontSize: 22, color: colors.text, textAlign: "right" },
  subtitle: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right", marginTop: 2 },
  content: { paddingHorizontal: 16, paddingBottom: 30, gap: 12 },
});
