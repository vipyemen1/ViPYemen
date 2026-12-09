// @ts-nocheck — V6.28.0 Supabase migration
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import { refreshNativeQuery, useOptionalQuery } from "@/lib/useOptionalQuery";
import { useRouter } from "expo-router";
import { ArrowRight, Crown } from "lucide-react-native";
import { api } from "@/lib/api";
import { OfferCard } from "@/components/OfferCard";
import { EmptyState, Screen } from "@/components/ui";
import { colors, fonts } from "@/theme";
import { useResponsive } from "@/lib/responsive";

export default function OffersScreen() {
  const router = useRouter();
  const { isTablet, pagePadding, maxContentWidth } = useResponsive();
  const [refreshing, setRefreshing] = useState(false);
  const offers = (useOptionalQuery<any[]>(api.offers.listPublished, {}) || []) as any[];
  const onRefresh = async () => {
    setRefreshing(true);
    try { await refreshNativeQuery("offer:all"); }
    finally { setRefreshing(false); }
  };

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
        <Crown size={22} color={colors.gold} />
      </View>
      <FlatList
        key={isTablet ? "two-columns" : "one-column"}
        numColumns={isTablet ? 2 : 1}
        columnWrapperStyle={isTablet ? styles.columnRow : undefined}
        data={offers}
        keyExtractor={(item: any) => item._id}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: pagePadding, width: "100%", maxWidth: maxContentWidth, alignSelf: "center" },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}
        ListEmptyComponent={<EmptyState title="لا توجد عروض حالياً" body="ستظهر العروض الجديدة هنا فور نشرها من الإدارة." />}
        renderItem={({ item }: { item: any }) => (
          <View style={styles.item}>
            <OfferCard
              offer={item}
              wide
              onPress={() => router.push({ pathname: "/offer/[id]", params: { id: item._id } } as any)}
            />
          </View>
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
  content: { paddingBottom: 30, gap: 12 },
  item: { flex: 1 },
  columnRow: { gap: 12 },
});
