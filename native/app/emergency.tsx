// @ts-nocheck — V6.28.0 Supabase migration
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowRight, Mail, MessageCircle, Phone, ShieldAlert } from "lucide-react-native";
import { useResponsive } from "@/lib/responsive";
import { openUrl } from "@/lib/utils";
import { Card, Screen } from "@/components/ui";
import { Ownership } from "@/components/AppFooter";
import { colors, fonts, radius } from "@/theme";

export default function EmergencyScreen() {
  const router = useRouter();
  const { pagePadding } = useResponsive();

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={10}>
          <ArrowRight size={21} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={styles.title}>وضع الطوارئ</Text>
          <Text style={styles.subtitle}>قنوات التواصل المباشرة عند تعذّر فتح المنصة</Text>
        </View>
      </View>

      <View style={{ flex: 1, paddingHorizontal: pagePadding, justifyContent: "center" }}>
        <Card style={styles.card}>
          <View style={styles.icon}>
            <ShieldAlert size={30} color={colors.gold} />
          </View>
          <Text style={styles.heading}>وضع الطوارئ</Text>
          <Text style={styles.text}>
            إذا تعذّر فتح المنصة، تواصل معنا مباشرة عبر القنوات الرسمية أدناه. خدماتنا تعمل حتى عند
            تعطل أي مزود.
          </Text>

          <Pressable
            onPress={() =>
              openUrl(
                `https://wa.me/967711780999?text=${encodeURIComponent(
                  "مرحباً، أتواصل مع منصة ViP Yemen"
                )}`
              )
            }
            style={[styles.contact, { borderColor: "rgba(37,211,102,0.4)", backgroundColor: "rgba(37,211,102,0.08)" }]}
          >
            <MessageCircle size={22} color={colors.green} />
            <View style={styles.contactBody}>
              <Text style={styles.contactLabel}>واتساب فقط — محادثة</Text>
              <Text style={styles.contactValue}>+967 711 780 999</Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => openUrl("tel:+967773597404")}
            style={[styles.contact, { borderColor: "rgba(56,132,255,0.4)", backgroundColor: "rgba(56,132,255,0.08)" }]}
          >
            <Phone size={22} color={colors.blue} />
            <View style={styles.contactBody}>
              <Text style={styles.contactLabel}>اتصال هاتفي فقط</Text>
              <Text style={styles.contactValue}>+967 773 597 404</Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => openUrl("mailto:ViPYemen1@outlook.com")}
            style={[styles.contact, { borderColor: "rgba(212,175,55,0.4)", backgroundColor: "rgba(212,175,55,0.08)" }]}
          >
            <Mail size={22} color={colors.gold} />
            <View style={styles.contactBody}>
              <Text style={styles.contactLabel}>البريد الإلكتروني</Text>
              <Text style={styles.contactValue}>ViPYemen1@outlook.com</Text>
            </View>
          </Pressable>

          <Text style={styles.footer}>صنعاء، اليمن · السبت – الخميس، 9 صباحاً – 9 مساءً</Text>
        </Card>
        <Ownership />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.black, fontSize: 22, color: colors.text, textAlign: "right" },
  subtitle: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right", marginTop: 2 },
  card: { alignItems: "center", gap: 10, borderColor: colors.lineStrong, paddingVertical: 22 },
  icon: { width: 62, height: 62, borderRadius: 31, backgroundColor: "rgba(212,175,55,0.12)", borderWidth: 1, borderColor: colors.lineStrong, alignItems: "center", justifyContent: "center" },
  heading: { fontFamily: fonts.black, fontSize: 21, color: colors.text },
  text: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 22, color: colors.muted, textAlign: "center" },
  contact: { width: "100%", flexDirection: "row-reverse", alignItems: "center", gap: 11, borderWidth: 1, borderRadius: radius.md, padding: 13 },
  contactBody: { flex: 1, alignItems: "flex-end", gap: 2 },
  contactLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.muted },
  contactValue: { fontFamily: fonts.black, fontSize: 15, color: colors.text, writingDirection: "ltr" },
  footer: { fontFamily: fonts.regular, fontSize: 10, color: colors.faint, textAlign: "center", marginTop: 4 },
});
