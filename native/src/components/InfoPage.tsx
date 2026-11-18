import { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowRight } from "lucide-react-native";
import { Screen } from "./ui";
import { Ownership } from "./AppFooter";
import { colors, fonts } from "@/theme";
import { useResponsive } from "@/lib/responsive";

export function InfoPage({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const { pagePadding } = useResponsive();
  return (
    <Screen>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={10}>
          <ArrowRight size={21} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
      </View>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: pagePadding, width: "100%", maxWidth: 760, alignSelf: "center" },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {children}
        <Ownership />
      </ScrollView>
    </Screen>
  );
}

export function InfoBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>{title}</Text>
      <Text style={styles.blockText}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.black, fontSize: 22, color: colors.text, textAlign: "right" },
  subtitle: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right", marginTop: 2 },
  content: { paddingBottom: 32, gap: 16 },
  block: { gap: 5 },
  blockTitle: { fontFamily: fonts.black, fontSize: 15.5, color: colors.goldSoft, textAlign: "right" },
  blockText: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.muted, textAlign: "right", lineHeight: 24 },
});
