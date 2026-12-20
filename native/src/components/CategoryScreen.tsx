import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { refreshNativeQuery, useOptionalQuery } from "@/lib/useOptionalQuery";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Briefcase, Code2, Home, Plus, Search, ShoppingBag, WifiOff } from "lucide-react-native";
import { api } from "@/lib/api";
import { getCategory } from "@/lib/categories";
import { useCachedList } from "@/hooks/useCached";
import { useFavorites } from "@/hooks/useFavorites";
import { ListingCard } from "./ListingCard";
import { Brand } from "./Brand";
import { Badge, EmptyState, Screen } from "./ui";
import { categoryTheme, colors, fonts, radius } from "@/theme";
import { useResponsive } from "@/lib/responsive";

const ICONS = { briefcase: Briefcase, home: Home, "shopping-bag": ShoppingBag, code: Code2 };

export function CategoryScreen({ categoryKey }: { categoryKey: string }) {
  const category = getCategory(categoryKey);
  const theme = categoryTheme[category.key];
  const router = useRouter();
  const { isTablet, pagePadding, maxContentWidth } = useResponsive();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [gov, setGov] = useState("all");
  const [refreshing, setRefreshing] = useState(false);
  const favorites = useFavorites();

  const live = useOptionalQuery<any[]>(api.submissions.listPublished, { category: category.key, limit: 250 });
  const { data, offline } = useCachedList<any[]>(`submissions:${category.key}`, live as any);
  const onRefresh = async () => {
    setRefreshing(true);
    try { await refreshNativeQuery(`submission:${category.key === "emarket" ? "e_marketing" : category.key}`); }
    finally { setRefreshing(false); }
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data || []).filter((row: any) => {
      if (type !== "all" && row.type !== type) return false;
      if (gov !== "all") {
        const loc = `${row.city || ""} ${row.address || ""} ${row.fields?.governorate || ""}`;
        if (!loc.includes(gov)) return false;
      }
      if (!q) return true;
      return [row.title, row.description, row.address, JSON.stringify(row.fields || {})]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [data, search, type, gov]);

  const subjects = useMemo(
    () => rows.slice(0, 60).map((row: any) => ({ subjectType: "submission", subjectId: row._id })),
    [rows]
  );
  const ratings = useOptionalQuery(api.ratings.summaries, subjects.length ? { subjects } : "skip") as
    | Record<string, { average: number; count: number }>
    | undefined;

  const Icon = ICONS[category.icon];
  const filters = [{ value: "all", label: "الكل" }, ...category.types.map((t) => ({ value: t.value, label: t.label }))];

  return (
    <Screen>
      <FlatList
        key={isTablet ? "two-columns" : "one-column"}
        numColumns={isTablet ? 2 : 1}
        columnWrapperStyle={isTablet ? styles.columnRow : undefined}
        data={rows}
        keyExtractor={(item: any) => item._id}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: pagePadding, width: "100%", maxWidth: maxContentWidth, alignSelf: "center" },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />}
        ListHeaderComponent={
          <>
            <View style={styles.brandTop}>
              <Brand compact />
            </View>
            <LinearGradient
              colors={[`${theme.soft}`, colors.bg]}
              start={{ x: 0.1, y: 0 }}
              end={{ x: 0.9, y: 1 }}
              style={[styles.hero, { marginHorizontal: -pagePadding, paddingHorizontal: pagePadding + 2 }]}
            >
              <View style={styles.heroRow}>
                <Pressable
                  onPress={() => router.push(`/submit/${category.key}` as any)}
                  style={styles.add}
                >
                  <Plus size={17} color={colors.bg} />
                  <Text style={styles.addText}>أضف إعلان</Text>
                </Pressable>
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <View style={[styles.iconWrap, { backgroundColor: theme.soft, borderColor: `${theme.accent}55` }]}>
                    <Icon size={22} color={theme.accent} />
                  </View>
                  <Text style={styles.title}>{category.label}</Text>
                  <Text style={styles.heroText}>{category.hero}</Text>
                </View>
              </View>
              <View style={styles.heroMeta}>
                {offline ? <Badge label="نسخة دون اتصال" color={colors.amber} background={colors.amberSoft} icon={<WifiOff size={11} color={colors.amber} />} /> : <View />}
                <Text style={styles.count}>{rows.length} إعلان</Text>
              </View>
            </LinearGradient>

            <View style={styles.searchWrap}>
              <Search size={18} color={colors.faint} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="ابحث في القسم…"
                placeholderTextColor={colors.faint}
                style={styles.search}
                textAlign="right"
              />
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              {["all", "صنعاء", "عدن", "تعز", "إب", "الحديدة", "حضرموت", "مأرب", "ذمار", "لحج", "أبين", "شبوة", "البيضاء", "صعدة", "حجة", "عمران", "المحويت", "ريمة", "الجوف", "المهرة", "سقطرى"].map((g) => {
                const active = gov === g;
                return (
                  <Pressable key={g} onPress={() => setGov(g)} style={[styles.filter, active && { backgroundColor: theme.accent, borderColor: theme.accent }]}>
                    <Text style={[styles.filterText, active && { color: colors.bg }]}>{g === "all" ? "كل المحافظات" : g}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.filters}>
              {filters.map((filter) => {
                const active = type === filter.value;
                return (
                  <Pressable
                    key={filter.value}
                    onPress={() => setType(filter.value)}
                    style={[styles.filter, active && { backgroundColor: theme.accent, borderColor: theme.accent }]}
                  >
                    <Text style={[styles.filterText, active && { color: colors.bg }]} numberOfLines={1}>
                      {filter.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        }
        renderItem={({ item }: { item: any }) => (
          <View style={styles.item}>
            <ListingCard
              row={item}
              category={category}
              favorite={favorites.has(item._id)}
              onFavorite={() => favorites.toggle(item._id)}
              rating={ratings?.[`submission:${item._id}`]}
              onPress={() =>
                router.push({
                  pathname: "/listing/[category]/[id]",
                  params: { category: category.key, id: item._id },
                } as any)
              }
            />
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            title={data === undefined ? "جارٍ التحميل…" : "لا توجد إعلانات مطابقة"}
            body={data === undefined ? "يتم جلب أحدث الإعلانات من المنصة." : "جرّب كلمة بحث أخرى أو أضف أول إعلان في هذا القسم."}
          />
        }
        ListFooterComponent={<View style={{ height: 24 }} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 30, gap: 12 },
  brandTop: { paddingTop: 4 },
  item: { flex: 1 },
  columnRow: { gap: 12 },
  hero: { paddingTop: 16, paddingBottom: 18, gap: 14 },
  heroRow: { flexDirection: "row-reverse", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  iconWrap: { width: 44, height: 44, borderRadius: 15, borderWidth: 1, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  title: { fontFamily: fonts.black, fontSize: 27, color: colors.text, textAlign: "right" },
  heroText: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, textAlign: "right", marginTop: 4, lineHeight: 21 },
  add: { flexDirection: "row-reverse", alignItems: "center", gap: 4, backgroundColor: colors.gold, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 9 },
  addText: { fontFamily: fonts.black, fontSize: 11, color: colors.bg },
  heroMeta: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  count: { fontFamily: fonts.bold, fontSize: 11, color: colors.faint },
  searchWrap: { flexDirection: "row-reverse", alignItems: "center", gap: 8, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 13 },
  search: { flex: 1, height: 48, color: colors.text, fontFamily: fonts.regular, fontSize: 13 },
  filters: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 7, paddingVertical: 2 },
  filter: { maxWidth: "100%", borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, paddingHorizontal: 12, paddingVertical: 7 },
  filterText: { fontFamily: fonts.bold, fontSize: 10.5, color: colors.muted },
});
