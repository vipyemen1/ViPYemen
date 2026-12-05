// @ts-nocheck — V6.28.0 Supabase migration
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useAction } from "@/lib/hooks";
import { useOptionalQuery } from "@/lib/useOptionalQuery";
import { ArrowRight, ChevronLeft, Search, ShieldCheck } from "lucide-react-native";
import { api } from "@/lib/api";
import { useResponsive } from "@/lib/responsive";
import { CATEGORIES } from "@/lib/categories";
import { ListingCard } from "@/components/ListingCard";
import { OfferCard } from "@/components/OfferCard";
import { Card, EmptyState, Screen } from "@/components/ui";
import { Ownership } from "@/components/AppFooter";
import { colors, fonts, radius } from "@/theme";

type Answer = { ok: true; text: string } | { ok: false; reason?: string };

export default function SearchScreen() {
  const router = useRouter();
  const { pagePadding, isTablet } = useResponsive();
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const ask = useAction(api.ai.answer);

  const jobs = (useOptionalQuery<any[]>(api.submissions.listPublished, { category: "jobs" }) || []) as any[];
  const estate = (useOptionalQuery<any[]>(api.submissions.listPublished, { category: "real_estate" }) || []) as any[];
  const market = (useOptionalQuery<any[]>(api.submissions.listPublished, { category: "emarket" }) || []) as any[];
  const software = (useOptionalQuery<any[]>(api.submissions.listPublished, { category: "software" }) || []) as any[];
  const offers = (useOptionalQuery<any[]>(api.offers.listPublished, {}) || []) as any[];

  const listings = useMemo(() => [...jobs, ...estate, ...market, ...software], [jobs, estate, market, software]);
  const q = query.trim().toLowerCase();

  const listingResults = useMemo(() => {
    if (!q) return [];
    return listings.filter((row) => {
      const haystack = [row.title, row.description, row.fullName, JSON.stringify(row.fields ?? {})]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [listings, q]);

  const offerResults = useMemo(() => {
    if (!q) return [];
    return offers.filter((row) => `${row.title} ${row.description}`.toLowerCase().includes(q));
  }, [offers, q]);

  async function runAnswer() {
    if (!q) return;
    setAsking(true);
    setAnswer(null);
    setAnswerError(null);
    try {
      const result = (await ask({ question: query.trim(), lang: "ar" })) as Answer;
      if (result?.ok) setAnswer(result.text);
      else setAnswerError("تعذّر الحصول على إجابة الآن — النتائج من المنصة معروضة أدناه.");
    } catch {
      setAnswerError("تعذّر الاتصال بالخدمة الآن — النتائج من المنصة معروضة أدناه.");
    } finally {
      setAsking(false);
    }
  }

  const total = listingResults.length + offerResults.length;

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={10}>
          <ArrowRight size={21} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={styles.title}>البحث الشامل</Text>
          <Text style={styles.subtitle}>ابحث في كل أقسام المنصة</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: pagePadding, width: "100%", maxWidth: 1080, alignSelf: "center" },
        ]}
      >
        <Card style={styles.searchCard}>
          <View style={styles.searchRow}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => void runAnswer()}
              placeholder="وظيفة، عقار، منتج، خدمة أو استفسار…"
              placeholderTextColor={colors.faint}
              returnKeyType="search"
              style={styles.input}
              textAlign="right"
            />
            <Pressable onPress={() => void runAnswer()} style={styles.searchButton} disabled={!q || asking}>
              {asking ? <ActivityIndicator color={colors.bg} size="small" /> : <Search size={20} color={colors.bg} />}
            </Pressable>
          </View>
          <Text style={styles.hint}>
            اكتب كلمة واحدة أو أكثر — نتائج الإعلانات والعروض تظهر تلقائياً مع إجابة موجزة عند الحاجة.
          </Text>
        </Card>

        {!q ? (
          <Card style={styles.emptyHint}>
            <Search size={28} color={colors.gold} />
            <Text style={styles.emptyTitle}>ابحث في المنصة</Text>
            <Text style={styles.emptyText}>
              أمثلة: مهندس مدني، شقة للإيجار، لابتوب، متجر إلكتروني، عروض الصيانة.
            </Text>
          </Card>
        ) : (
          <>
            {asking ? (
              <View style={styles.answerLoading}>
                <ActivityIndicator color={colors.gold} />
                <Text style={styles.answerLoadingText}>جارٍ تجهيز الإجابة…</Text>
              </View>
            ) : null}

            {answer ? (
              <Card style={styles.answerCard}>
                <View style={styles.answerHead}>
                  <ShieldCheck size={16} color={colors.gold} />
                  <Text style={styles.answerTitle}>إجابة المنصة</Text>
                </View>
                <Text style={styles.answerText}>{answer}</Text>
              </Card>
            ) : null}

            {answerError ? (
              <Text style={styles.errorText}>{answerError}</Text>
            ) : null}

            <Text style={styles.resultsTitle}>
              نتائج المنصة ({total})
            </Text>

            {listingResults.length > 0 ? (
              <View style={styles.grid}>
                {listingResults.map((row) => {
                  const category = CATEGORIES.find((c) => c.key === row.category) || CATEGORIES[0];
                  return (
                    <View key={row._id} style={{ width: isTablet ? "48.8%" : "100%" }}>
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
            ) : null}

            {offerResults.length > 0 ? (
              <View style={styles.grid}>
                {offerResults.map((offer) => (
                  <OfferCard
                    key={offer._id}
                    offer={offer}
                    onPress={() => router.push({ pathname: "/offer/[id]", params: { id: offer._id } } as any)}
                  />
                ))}
              </View>
            ) : null}

            {total === 0 ? (
              <EmptyState title="لا توجد نتائج مطابقة" body="جرّب كلمة أقصر أو مختلفة، أو تصفّح الأقسام من الصفحة الرئيسية." />
            ) : null}

            <Pressable onPress={() => router.push("/(tabs)" as any)} style={styles.homeLink}>
              <ChevronLeft size={16} color={colors.gold} />
              <Text style={styles.homeLinkText}>العودة إلى الرئيسية</Text>
            </Pressable>
          </>
        )}

        <Ownership />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.black, fontSize: 22, color: colors.text, textAlign: "right" },
  subtitle: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right", marginTop: 2 },
  content: { paddingBottom: 32, gap: 14 },
  searchCard: { gap: 9, borderColor: colors.lineStrong },
  searchRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  input: { flex: 1, minHeight: 50, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgDeep, color: colors.text, paddingHorizontal: 13, fontFamily: fonts.regular, fontSize: 14 },
  searchButton: { width: 50, height: 50, borderRadius: radius.sm, backgroundColor: colors.gold, alignItems: "center", justifyContent: "center" },
  hint: { fontFamily: fonts.regular, fontSize: 10.5, lineHeight: 19, color: colors.faint, textAlign: "right" },
  emptyHint: { alignItems: "center", gap: 7, paddingVertical: 30 },
  emptyTitle: { fontFamily: fonts.black, fontSize: 16, color: colors.text },
  emptyText: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 21, color: colors.muted, textAlign: "center" },
  answerLoading: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 12 },
  answerLoadingText: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.muted },
  answerCard: { gap: 7, borderColor: colors.lineStrong },
  answerHead: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  answerTitle: { fontFamily: fonts.black, fontSize: 13, color: colors.goldSoft },
  answerText: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 24, color: colors.text, textAlign: "right" },
  errorText: { fontFamily: fonts.bold, fontSize: 11, color: colors.amber, textAlign: "right" },
  resultsTitle: { fontFamily: fonts.black, fontSize: 17, color: colors.text, textAlign: "right", marginTop: 4 },
  grid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 12 },
  homeLink: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingVertical: 13, backgroundColor: "rgba(212,175,55,0.07)" },
  homeLinkText: { fontFamily: fonts.bold, fontSize: 12, color: colors.goldSoft },
});
