import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import {
  ArrowLeft,
  Briefcase,
  ChevronLeft,
  Code2,
  FileText,
  Globe,
  Home,
  Info,
  LockKeyhole,
  MessageCircle,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
} from "lucide-react-native";
import { Brand } from "@/components/Brand";
import { Badge, Card, Screen } from "@/components/ui";
import { colors, fonts, radius, RELEASES_URL, SITE_URL, PLATFORM_WHATSAPP } from "@/theme";
import { openUrl } from "@/lib/utils";

const LINKS = [
  { icon: Sparkles, label: "العروض والخصومات", path: "/offers", color: colors.gold },
  { icon: Briefcase, label: "إضافة إعلان توظيف", path: "/submit/jobs", color: colors.blue },
  { icon: Home, label: "إضافة إعلان عقاري", path: "/submit/real_estate", color: colors.green },
  { icon: ShoppingBag, label: "إضافة منتج للسوق", path: "/submit/emarket", color: colors.amber },
  { icon: Code2, label: "طلب خدمة برمجية", path: "/submit/software", color: colors.violet },
  { icon: Store, label: "الإدارة على الويب", url: `${SITE_URL}/admin`, color: colors.text },
  { icon: Globe, label: "الموقع الرسمي", url: SITE_URL, color: colors.blue },
  { icon: MessageCircle, label: "تواصل واتساب", url: `https://wa.me/${PLATFORM_WHATSAPP}`, color: colors.green },
  { icon: Info, label: "عن المنصة", path: "/about", color: colors.gold },
  { icon: LockKeyhole, label: "سياسة الخصوصية", path: "/privacy", color: colors.green },
  { icon: FileText, label: "الشروط والأحكام", path: "/terms", color: colors.muted },
];

export default function MoreTab() {
  const router = useRouter();
  const version = Constants.expoConfig?.version || "6.20.0";

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={styles.brandCard}>
          <Brand />
          <View style={styles.brandMeta}>
            <Badge label={`نسخة ${version}`} color={colors.gold} />
            <Badge label="تطبيق أصلي" color={colors.green} background={colors.greenSoft} icon={<ShieldCheck size={11} color={colors.green} />} />
          </View>
          <Text style={styles.brandText}>
            تطبيق ViP Yemen الأصلي — نفس بيانات المنصة، بواجهة native سريعة، ويعمل دون إنترنت بعد أول فتح.
          </Text>
        </Card>

        <Text style={styles.sectionTitle}>الخدمات والوصول</Text>
        <Card style={{ padding: 0, overflow: "hidden" }}>
          {LINKS.map((item, index) => {
            const Icon = item.icon;
            return (
              <Pressable
                key={item.label}
                onPress={() => (item.path ? router.push(item.path as any) : item.url && openUrl(item.url))}
                style={({ pressed }) => [styles.row, index < LINKS.length - 1 && styles.rowBorder, pressed && { backgroundColor: "rgba(255,255,255,0.03)" }]}
              >
                <ChevronLeft size={17} color={colors.faint} />
                <Text style={styles.rowLabel}>{item.label}</Text>
                <View style={[styles.rowIcon, { backgroundColor: `${item.color}15` }]}>
                  <Icon size={18} color={item.color} />
                </View>
              </Pressable>
            );
          })}
        </Card>

        <Pressable onPress={() => openUrl(RELEASES_URL)} style={styles.releaseCard}>
          <ArrowLeft size={17} color={colors.gold} />
          <View style={{ flex: 1, alignItems: "flex-end" }}>
            <Text style={styles.releaseTitle}>أحدث الإصدارات</Text>
            <Text style={styles.releaseText}>تحميل APK وAAB وملفات التثبيت الرسمية</Text>
          </View>
          <Store size={21} color={colors.gold} />
        </Pressable>

        <Text style={styles.ownership}>
          © 2026 ViP Yemen — جميع الحقوق محفوظة للمهندس علي درهم الدحان.
        </Text>
        <Text style={styles.license}>الحزمة الرسمية: com.vip.yemen</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 32, gap: 14 },
  brandCard: { gap: 12 },
  brandMeta: { flexDirection: "row-reverse", gap: 6, flexWrap: "wrap" },
  brandText: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.muted, textAlign: "right", lineHeight: 21 },
  sectionTitle: { fontFamily: fonts.black, fontSize: 17, color: colors.text, textAlign: "right", marginTop: 6 },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingHorizontal: 13, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  rowIcon: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  rowLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.text, textAlign: "right" },
  releaseCard: { flexDirection: "row-reverse", alignItems: "center", gap: 10, backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.lineStrong, padding: 15 },
  releaseTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.goldSoft, textAlign: "right" },
  releaseText: { fontFamily: fonts.regular, fontSize: 10, color: colors.faint, textAlign: "right", marginTop: 2 },
  ownership: { fontFamily: fonts.regular, fontSize: 9.5, color: colors.faint, textAlign: "center", marginTop: 10, lineHeight: 17 },
  license: { fontFamily: fonts.regular, fontSize: 9, color: colors.faint, textAlign: "center" },
});
