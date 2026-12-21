// @ts-nocheck — V6.28.0 Supabase migration
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import {
  ArrowLeft,
  Briefcase,
  ChevronLeft,
  Code2,
  CreditCard,
  Download,
  FileText,
  Globe,
  Home,
  Info,
  LockKeyhole,
  MessageCircle,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Store,
} from "lucide-react-native";
import { Brand } from "@/components/Brand";
import { AppFooter } from "@/components/AppFooter";
import { Badge, Card, Screen } from "@/components/ui";
import {
  APK_PURE_URL,
  colors,
  fonts,
  radius,
  RENDER_SITE_URL,
  SITE_URL,
  PLATFORM_WHATSAPP,
} from "@/theme";
import { openUrl } from "@/lib/utils";
import { checkForOtaUpdate, applyOtaUpdate } from "@/lib/updates";
import { runCleanup, getCacheSize, getLastCleanup } from "@/lib/cleanup";
import { startRemoteConfigSync } from "@/lib/remoteConfig";
import { useResponsive } from "@/lib/responsive";

const LINKS = [
  { icon: Radio, label: "الإشعارات", path: "/notifications", color: colors.gold },
  { icon: Radio, label: "قنوات المنصة", path: "/channels", color: colors.blue },
  { icon: Search, label: "البحث الشامل", path: "/search", color: colors.gold },
  { icon: Briefcase, label: "تصفح الوظائف", path: "/(tabs)/jobs", color: colors.blue },
  { icon: Home, label: "تصفح العقارات", path: "/(tabs)/estate", color: colors.green },
  { icon: ShoppingBag, label: "تصفح السوق", path: "/(tabs)/market", color: colors.amber },
  { icon: Code2, label: "البرمجيات والخدمات", path: "/(tabs)/software", color: colors.violet },
  { icon: Store, label: "العروض والخصومات", path: "/offers", color: colors.gold },
  { icon: CreditCard, label: "المدفوعات وسندات الدفع", path: "/payment", color: colors.green },
  { icon: ShieldAlert, label: "وضع الطوارئ", path: "/emergency", color: colors.red },
  { icon: Store, label: "الإدارة على الويب", url: `${SITE_URL}/admin`, color: colors.text },
  { icon: Globe, label: "الموقع الرسمي", url: SITE_URL, color: colors.blue },
  { icon: Globe, label: "الموقع الثاني", url: RENDER_SITE_URL, color: colors.green },
  { icon: Download, label: "أحدث إصدار (APKPure)", url: APK_PURE_URL, color: colors.gold },
  { icon: MessageCircle, label: "تواصل واتساب", url: `https://wa.me/${PLATFORM_WHATSAPP}`, color: colors.green },
  { icon: Info, label: "عن المنصة", path: "/about", color: colors.gold },
  { icon: LockKeyhole, label: "سياسة الخصوصية", url: "https://vipyemen1.github.io/ViPYemen/privacy-policy.html", color: colors.green },
  { icon: Trash2, label: "حذف البيانات", path: "/data-deletion", color: colors.amber },
  { icon: FileText, label: "الشروط والأحكام", path: "/terms", color: colors.muted },
];

export default function MoreTab() {
  const router = useRouter();
  const { pagePadding } = useResponsive();
  const version = Constants.expoConfig?.version || "6.20.5";
  const [updateMsg, setUpdateMsg] = useState("");
  const [cleanupMsg, setCleanupMsg] = useState("");
  useEffect(() => { startRemoteConfigSync(); }, []);

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: pagePadding, width: "100%", maxWidth: 820, alignSelf: "center" },
        ]}
        showsVerticalScrollIndicator={false}
      >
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

        <Pressable onPress={() => openUrl(APK_PURE_URL)} style={styles.releaseCard}>
          <View style={styles.releaseIcon}>
            <Store size={21} color={colors.gold} />
          </View>
          <View style={styles.releaseBody}>
            <Text style={styles.releaseTitle}>أحدث إصدار — APKPure</Text>
            <Text style={styles.releaseText} numberOfLines={2}>
              اضغط للتحميل من متجر APKPure — com.vip.yemen
            </Text>
          </View>
          <ArrowLeft size={17} color={colors.gold} />
        </Pressable>

        <Card style={{ padding: 12, gap: 8 }}>
          <Text style={styles.sectionTitle}>التحديث والتخزين</Text>
          <Pressable onPress={async () => {
            setUpdateMsg("جاري التحقق...");
            const r = await checkForOtaUpdate();
            if (r.downloaded) { setUpdateMsg("تم تنزيل تحديث — إعادة تشغيل..."); await applyOtaUpdate(); }
            else setUpdateMsg(r.message);
          }} style={styles.row}>
            <Text style={styles.rowLabel}>التحقق من التحديث</Text>
          </Pressable>
          {updateMsg ? <Text style={styles.rowLabel}>{updateMsg}</Text> : null}
          <Pressable onPress={async () => {
            setCleanupMsg("جاري التنظيف...");
            const sz = await getCacheSize();
            const r = await runCleanup("manual");
            setCleanupMsg(`حرّر ${(r.freedBytes/1024/1024).toFixed(1)}MB · أزال ${r.filesRemoved} ملف · حجم قبل: ${(sz/1024/1024).toFixed(1)}MB`);
          }} style={styles.row}>
            <Text style={styles.rowLabel}>تنظيف التخزين الآن</Text>
          </Pressable>
          {cleanupMsg ? <Text style={styles.rowLabel}>{cleanupMsg}</Text> : null}
        </Card>
        <AppFooter />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 10, paddingBottom: 32, gap: 14 },
  brandCard: { gap: 12 },
  brandMeta: { flexDirection: "row-reverse", gap: 6, flexWrap: "wrap" },
  brandText: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.muted, textAlign: "right", lineHeight: 21 },
  sectionTitle: { fontFamily: fonts.black, fontSize: 17, color: colors.text, textAlign: "right", marginTop: 6 },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingHorizontal: 13, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.line },
  rowIcon: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  rowLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.text, textAlign: "right" },
  releaseCard: { flexDirection: "row-reverse", alignItems: "center", gap: 10, backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.lineStrong, padding: 15 },
  releaseIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(212,175,55,0.10)" },
  releaseBody: { flex: 1, minWidth: 0, alignItems: "flex-end" },
  releaseTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.goldSoft, textAlign: "right" },
  releaseText: { fontFamily: fonts.regular, fontSize: 10, color: colors.faint, textAlign: "right", marginTop: 2, lineHeight: 16 },
});
