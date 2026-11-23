import { ReactNode, useEffect, useState } from "react";
import { Pressable, StyleProp, StyleSheet, Text, TextStyle, View } from "react-native";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import {
  Download,
  FileText,
  Globe2,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  Smartphone,
} from "lucide-react-native";
import { Brand } from "./Brand";
import {
  APK_PURE_URL,
  colors,
  fonts,
  PLATFORM_EMAIL,
  PLATFORM_PHONE,
  PLATFORM_WHATSAPP,
  radius,
  RENDER_SITE_URL,
  SITE_URL,
} from "@/theme";
import { STORE_LINKS, loadRemoteStores, primaryStoreUrl, type StoreLink } from "@/lib/storeLinks";
import { openUrl } from "@/lib/utils";

export const OWNERSHIP_TEXT =
  "© 2026 ViP Yemen — جميع الحقوق محفوظة للمهندس علي درهم الدحان.";

/** One ownership line used everywhere, so legal text can never drift. */
export function Ownership({ style }: { style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.ownership, style]}>{OWNERSHIP_TEXT}</Text>;
}

function FooterLink({
  icon,
  label,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [styles.link, pressed && { backgroundColor: "rgba(212,175,55,0.14)" }]}
    >
      {icon}
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

export function AppFooter() {
  const router = useRouter();
  const version = Constants.expoConfig?.version || "6.20.5";
  // القائمة تأتي من لوحة التحكم عند توفرها (/api/public-settings) وتعود إلى
  // القائمة المضمّنة عند أي فشل — فيتغيّر متجر التوجيه بلا تحديث التطبيق.
  const [stores, setStores] = useState<StoreLink[]>(STORE_LINKS);
  useEffect(() => {
    let alive = true;
    loadRemoteStores()
      .then((rows) => {
        if (alive && rows.length) setStores(rows);
      })
      .catch(() => {
        /* الافتراضي المضمّن يكفي */
      });
    return () => {
      alive = false;
    };
  }, []);
  const appsUrl = primaryStoreUrl(stores);

  return (
    <View style={styles.footer}>
      <View style={styles.top}>
        <Brand compact />
        <Text style={styles.description}>
          منصة يمنية واحدة للوظائف والعقارات والسوق الإلكتروني والخدمات البرمجية.
        </Text>
      </View>

      <View style={styles.contact}>
        <Text style={styles.contactTitle}>تواصل معنا</Text>
        <View style={styles.links}>
          <FooterLink
            icon={<MessageCircle size={15} color={colors.green} />}
            label="واتساب · 711780999"
            onPress={() => openUrl(`https://wa.me/${PLATFORM_WHATSAPP}`)}
          />
          <FooterLink
            icon={<Phone size={15} color={colors.blue} />}
            label="اتصال · 773597404"
            onPress={() => openUrl(`tel:${PLATFORM_PHONE}`)}
          />
        </View>
        <Pressable
          onPress={() => openUrl(`mailto:${PLATFORM_EMAIL}`)}
          accessibilityRole="link"
          accessibilityLabel={`البريد الإلكتروني ${PLATFORM_EMAIL}`}
          style={({ pressed }) => [styles.email, pressed && { backgroundColor: "rgba(212,175,55,0.14)" }]}
        >
          <Mail size={14} color={colors.gold} />
          <Text style={styles.emailText} selectable>
            {PLATFORM_EMAIL}
          </Text>
        </Pressable>
      </View>

      <View style={styles.links}>
        <FooterLink
          icon={<Globe2 size={15} color={colors.blue} />}
          label="الموقع"
          onPress={() => openUrl(SITE_URL)}
        />
        <FooterLink
          icon={<Globe2 size={15} color={colors.green} />}
          label="الموقع الثاني"
          onPress={() => openUrl(RENDER_SITE_URL)}
        />
        <FooterLink
          icon={<Download size={15} color={colors.gold} />}
          label="أحدث إصدار"
          onPress={() => openUrl(APK_PURE_URL)}
        />
        <FooterLink
          icon={<Smartphone size={15} color={colors.gold} />}
          label="التطبيقات"
          onPress={() => openUrl(appsUrl)}
        />
        <FooterLink
          icon={<ShieldCheck size={15} color={colors.green} />}
          label="الخصوصية"
          onPress={() => router.push("/privacy" as any)}
        />
        <FooterLink
          icon={<FileText size={15} color={colors.muted} />}
          label="الشروط"
          onPress={() => router.push("/terms" as any)}
        />
      </View>

      <View style={styles.divider} />
      <Ownership />
      <Text style={styles.version}>الإصدار {version}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    marginTop: 22,
    marginBottom: 18,
    padding: 18,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "rgba(13,16,95,0.78)",
    gap: 13,
  },
  top: { gap: 9, alignItems: "flex-end" },
  description: {
    fontFamily: fonts.regular,
    fontSize: 11.5,
    lineHeight: 21,
    color: colors.muted,
    textAlign: "right",
  },
  contact: {
    gap: 9,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: "rgba(212,175,55,0.06)",
    padding: 12,
  },
  contactTitle: {
    fontFamily: fonts.black,
    fontSize: 12.5,
    color: colors.goldSoft,
    textAlign: "right",
  },
  email: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 7,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "rgba(255,255,255,0.04)",
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  emailText: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.text,
    textAlign: "left",
  },
  links: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 7 },
  link: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "rgba(255,255,255,0.04)",
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  linkText: { fontFamily: fonts.bold, fontSize: 10.5, color: colors.text },
  divider: { height: 1, backgroundColor: colors.line },
  ownership: {
    fontFamily: fonts.regular,
    fontSize: 10.5,
    lineHeight: 19,
    color: colors.faint,
    textAlign: "center",
  },
  version: { fontFamily: fonts.bold, fontSize: 10, color: colors.goldSoft, textAlign: "center" },
});
