// @ts-nocheck — V6.28.0 Supabase migration
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Share, StatusBar, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation } from "@/lib/hooks";
import { useOptionalQuery } from "@/lib/useOptionalQuery";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  FileText,
  Heart,
  MapPin,
  MessageCircle,
  Phone,
  Share2,
  Star,
  UserRound,
} from "lucide-react-native";
import { api } from "@/lib/api";
import { getCategory, getType } from "@/lib/categories";
import { arabicDate, fieldValue, money, openUrl, statusLabel, whatsappUrl } from "@/lib/utils";
import { useFavorites } from "@/hooks/useFavorites";
import { Badge, Card, EmptyState, GhostButton, GoldButton } from "@/components/ui";
import { categoryTheme, colors, fonts, radius } from "@/theme";
import { useResponsive } from "@/lib/responsive";

function Row({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <View style={styles.row}>
      <Text style={styles.rowValue}>{value}</Text>
      <Text style={styles.rowLabel}>{label}</Text>
    </View>
  );
}

export default function ListingDetail() {
  const { category: categoryKey, id } = useLocalSearchParams<{ category: string; id: string }>();
  const category = getCategory(categoryKey);
  const theme = categoryTheme[category.key];
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, pagePadding } = useResponsive();
  const favorites = useFavorites();
  const [ratingBusy, setRatingBusy] = useState(false);
  const [rated, setRated] = useState(false);
  const [stalled, setStalled] = useState(false);

  // لا نترك المستخدم أمام «جارٍ التحميل» إلى الأبد إن تعذر الوصول للمصدر.
  useEffect(() => {
    const timer = setTimeout(() => setStalled(true), 10000);
    return () => clearTimeout(timer);
  }, []);

  const live = useOptionalQuery<any[]>(api.submissions.listPublished, { category: category.key, limit: 300 });
  const row = useMemo(() => (live || []).find((item) => item._id === id), [live, id]);
  const profile = useOptionalQuery(
    api.submissions.getJobProfile,
    category.key === "jobs" && id ? { id: id as any } : "skip"
  ) as any;
  const rating = useOptionalQuery(api.ratings.summary, id ? { subjectType: "submission", subjectId: String(id) } : "skip") as
    | { average: number; count: number }
    | undefined;
  const submitRating = useMutation(api.ratings.submit);

  async function rate(stars: number) {
    if (!id || ratingBusy) return;
    setRatingBusy(true);
    try {
      const preset = stars >= 5 ? "excellent" : stars === 4 ? "veryGood" : stars === 3 ? "good" : "acceptable";
      const clientId = `native-${String(id)}-${Date.now()}`;
      await submitRating({
        subjectType: "submission",
        subjectId: String(id),
        stars,
        preset,
        clientId,
      });
      setRated(true);
    } catch {
      // The server rate-limit or validation message is not a crash.
    } finally {
      setRatingBusy(false);
    }
  }

  if (live !== undefined && !row) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <EmptyState title="الإعلان غير متاح" body="قد يكون تم أرشفته أو انتهت مدة ظهوره." />
        <GhostButton label="رجوع" onPress={() => router.back()} style={{ margin: 16 }} />
      </View>
    );
  }

  if (!row) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <EmptyState
          title={stalled ? "تعذر جلب تفاصيل الإعلان" : "جارٍ التحميل…"}
          body={
            stalled
              ? "تحقق من اتصال الإنترنت ثم أعد المحاولة — الإعلان قد يكون مؤرشفاً."
              : "يتم جلب تفاصيل الإعلان من المنصة."
          }
        />
        {stalled ? (
          <GhostButton
            label="إعادة المحاولة"
            onPress={() => router.replace(`/listing/${category.key}/${id}` as any)}
            style={{ margin: 16 }}
          />
        ) : null}
      </View>
    );
  }

  const type = getType(category, row.type);
  // الصور في الإعلانات المستوردة تُخزَّن في fields.imageUrl وليست مرفقات،
  // فكانت صفحة التفاصيل تعرض «بلا صورة» رغم وجود صورة المنتج أو العقار.
  const imageUrls: string[] = Array.from(
    new Set(
      [
        ...((row.attachments || [])
          .filter((a: any) => a?.kind === "image" && a?.url)
          .map((a: any) => String(a.url))),
        row.fields?.imageUrl,
        ...(Array.isArray(row.fields?.images) ? row.fields.images : []),
      ].filter((url): url is string => typeof url === "string" && /^https?:\/\//i.test(url))
    )
  );
  const docs = (row.attachments || []).filter((a: any) => a?.kind !== "image" && a?.url);
  const fields = type.fields
    .map((field) => ({ label: field.label, value: fieldValue(row, field.name) }))
    .filter((item) => item.value);
  const tNorm = String(row.title || "").trim();
  const cleanDescription = row.description
    ? (tNorm.length >= 4 ? String(row.description).replace(new RegExp(tNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"), "gi"), " ").replace(/\s+/g, " ").trim() : String(row.description).trim())
    : "";
  const contactPhone = category.key === "jobs" ? "" : row.phone;
  const contactText = `مرحباً، بخصوص «${row.title}» على ViP Yemen${row._id ? ` — ${row._id}` : ""}`;
  const sold = row.status === "sold";

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bg} />
      <ScrollView contentContainerStyle={{ paddingBottom: 130 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
          <Pressable onPress={() => router.back()} style={styles.iconButton} hitSlop={10}>
            <ArrowRight size={21} color={colors.text} />
          </Pressable>
          <Text style={styles.topTitle}>{category.short}</Text>
          <View style={{ flexDirection: "row-reverse", gap: 7 }}>
            <Pressable onPress={() => favorites.toggle(String(id))} style={styles.iconButton} hitSlop={10}>
              <Heart size={18} color={favorites.has(String(id)) ? colors.red : colors.text} fill={favorites.has(String(id)) ? colors.red : "transparent"} />
            </Pressable>
            <Pressable
              onPress={() => Share.share({ message: `${row.title}\nhttps://vi-p-yemen.vercel.app/${category.key === "real_estate" ? "real-estate" : category.key}` })}
              style={styles.iconButton}
              hitSlop={10}
            >
              <Share2 size={18} color={colors.text} />
            </Pressable>
          </View>
        </View>

        {imageUrls.length > 0 ? (
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.gallery, { paddingHorizontal: pagePadding }]}
          >
            {imageUrls.map((url) => (
              <Image
                key={url}
                source={{ uri: url }}
                style={[styles.heroImage, { width: Math.min(width - pagePadding * 2, 840) }]}
                contentFit="cover"
                transition={250}
              />
            ))}
          </ScrollView>
        ) : (
          <View style={[styles.noImage, { marginHorizontal: pagePadding }]}>
            <Text style={styles.noImageBrand}>ViP Yemen</Text>
            <Text style={styles.noImageText}>{category.short}</Text>
          </View>
        )}

        <View style={[styles.body, { width: "100%", maxWidth: 980, alignSelf: "center" }]}>
          {(sold || row.phoneVerified) ? (
            <View style={styles.badges}>
              {sold ? <Badge label="تم البيع" color={colors.blue} background={colors.blueSoft} /> : null}
              {row.phoneVerified ? <Badge label="هاتف موثّق" color={colors.green} background={colors.greenSoft} icon={<CheckCircle2 size={11} color={colors.green} />} /> : null}
            </View>
          ) : null}

          <Text style={styles.title}>{row.title}</Text>
          {row.price ? <Text style={styles.price}>{money(row.price, row.currency)}</Text> : null}
          <View style={styles.meta}>
            {row.address || fieldValue(row, "district") ? (
              <View style={styles.metaItem}>
                <Text style={styles.metaText}>{row.address || fieldValue(row, "district")}</Text>
                <MapPin size={13} color={colors.faint} />
              </View>
            ) : null}
            {row.publishedAt ? (
              <View style={styles.metaItem}>
                <Text style={styles.metaText}>{arabicDate(row.publishedAt)}</Text>
                <CalendarDays size={13} color={colors.faint} />
              </View>
            ) : null}
          </View>

          {cleanDescription ? (
            <Card style={{ gap: 9 }}>
              <Text style={styles.sectionTitle}>التفاصيل</Text>
              <Text style={styles.description}>{cleanDescription}</Text>
            </Card>
          ) : null}

          {fields.length > 0 ? (
            <Card style={{ gap: 0 }}>
              <Text style={[styles.sectionTitle, { marginBottom: 6 }]}>بيانات الإعلان</Text>
              {fields.map((item) => (
                <Row key={item.label} label={item.label} value={item.value} />
              ))}
            </Card>
          ) : null}

          {profile ? (
            <Card style={{ gap: 9 }}>
              <View style={styles.profileHead}>
                {profile.kind === "employer" ? <Building2 size={19} color={colors.gold} /> : <UserRound size={19} color={colors.gold} />}
                <Text style={styles.sectionTitle}>{profile.kind === "employer" ? "عن المنشأة" : "الملف المهني"}</Text>
              </View>
              <Row label="الاسم" value={profile.companyName || profile.fullName || ""} />
              <Row label="التخصص" value={profile.profession || ""} />
              <Row label="المدينة" value={profile.city || ""} />
              <Row label="الخبرة" value={profile.experience || ""} />
              <Row label="التوفر" value={profile.availability || ""} />
              {profile.skills ? <Row label="المهارات" value={Array.isArray(profile.skills) ? profile.skills.join("، ") : String(profile.skills)} /> : null}
              {profile.about ? <Text style={styles.description}>{profile.about}</Text> : null}
            </Card>
          ) : null}

          {docs.length > 0 ? (
            <Card style={{ gap: 8 }}>
              <Text style={styles.sectionTitle}>المرفقات</Text>
              {docs.map((doc: any) => (
                <Pressable key={doc.url} onPress={() => openUrl(doc.url)} style={styles.docRow}>
                  <FileText size={16} color={colors.gold} />
                  <Text style={styles.docName} numberOfLines={1}>{doc.name || "مستند"}</Text>
                </Pressable>
              ))}
            </Card>
          ) : null}

          <Card style={{ gap: 10 }}>
            <View style={styles.ratingHead}>
              <Text style={styles.sectionTitle}>تقييم الإعلان</Text>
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
            <Text style={styles.ratingHint}>اختر عدد النجوم — لا تُنشر تعليقات نصية.</Text>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Pressable key={star} onPress={() => rate(star)} disabled={ratingBusy || rated} hitSlop={8}>
                  <Star size={30} color={colors.gold} fill={star <= Math.round(rating?.average || 0) ? colors.gold : "transparent"} />
                </Pressable>
              ))}
            </View>
            {rated ? <Text style={styles.thanks}>تم تسجيل تقييمك، شكراً لك.</Text> : null}
          </Card>

        </View>
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <GoldButton
          label={category.key === "jobs" ? "تواصل عبر المنصة" : "تواصل مع المعلن"}
          icon={<MessageCircle size={17} color={colors.bg} />}
          onPress={() =>
            openUrl(
              whatsappUrl(
                contactPhone || "967711780999",
                category.key === "jobs" ? `${contactText}\nأرغب في التقديم عبر المنصة.` : contactText
              )
            )
          }
          style={{ flex: 1 }}
        />
        {contactPhone ? (
          <Pressable onPress={() => openUrl(`tel:+967${row.phone.replace(/^0+/, "")}`)} style={styles.call}>
            <Phone size={19} color={colors.goldSoft} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  topBar: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingBottom: 10, backgroundColor: colors.bg, borderBottomWidth: 1, borderBottomColor: colors.line },
  topTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.muted },
  iconButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  gallery: { flexDirection: "row-reverse", gap: 8, paddingHorizontal: 16 },
  heroImage: { height: 245, borderRadius: radius.lg, backgroundColor: colors.panel },
  noImage: { minHeight: 64, borderRadius: radius.lg, backgroundColor: "rgba(212,175,55,0.08)", borderWidth: 1, borderColor: "rgba(212,175,55,0.25)", flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 14 },
  noImageBrand: { fontFamily: fonts.black, fontSize: 16, color: colors.goldSoft },
  noImageText: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.muted },
  body: { paddingHorizontal: 16, paddingTop: 16, gap: 12 },
  badges: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  title: { fontFamily: fonts.black, fontSize: 24, color: colors.text, textAlign: "right", lineHeight: 34 },
  price: { fontFamily: fonts.black, fontSize: 21, color: colors.goldSoft, textAlign: "right" },
  meta: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 12 },
  metaItem: { flexDirection: "row-reverse", alignItems: "center", gap: 4 },
  metaText: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint },
  sectionTitle: { fontFamily: fonts.black, fontSize: 16, color: colors.text, textAlign: "right" },
  description: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, textAlign: "right", lineHeight: 23 },
  row: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 12 },
  rowLabel: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.faint },
  rowValue: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.text, textAlign: "right", flex: 1 },
  profileHead: { flexDirection: "row-reverse", alignItems: "center", gap: 7 },
  docRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingVertical: 8 },
  docName: { fontFamily: fonts.medium, fontSize: 12, color: colors.goldSoft, flex: 1, textAlign: "right" },
  ratingHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  ratingSummary: { flexDirection: "row-reverse", alignItems: "center", gap: 4 },
  ratingNumber: { fontFamily: fonts.black, fontSize: 15, color: colors.goldSoft },
  ratingCount: { fontFamily: fonts.regular, fontSize: 10, color: colors.faint },
  ratingHint: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right" },
  starsRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10, justifyContent: "center", paddingVertical: 4 },
  thanks: { fontFamily: fonts.bold, fontSize: 11, color: colors.green, textAlign: "right" },
  bottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row-reverse", gap: 9, paddingHorizontal: 14, paddingTop: 11, backgroundColor: "rgba(18,22,133,0.97)", borderTopWidth: 1, borderTopColor: colors.line },
  call: { width: 52, height: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: "rgba(212,175,55,0.08)", alignItems: "center", justifyContent: "center" },
});
