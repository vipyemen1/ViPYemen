// @ts-nocheck — V6.28.0 Supabase migration
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft, ArrowRight, Radio, ShieldCheck } from "lucide-react-native";
import { useResponsive } from "@/lib/responsive";
import { openUrl } from "@/lib/utils";
import { CHANNELS } from "@/lib/channels";
import { Card, Screen } from "@/components/ui";
import { Ownership } from "@/components/AppFooter";
import { colors, fonts, radius, shadow } from "@/theme";

export default function ChannelsScreen() {
  const router = useRouter();
  const { pagePadding, isTablet } = useResponsive();

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={10}>
          <ArrowRight size={21} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={styles.title}>قنوات المنصة</Text>
          <Text style={styles.subtitle}>كل القنوات الرسمية في مكان واحد</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: pagePadding, width: "100%", maxWidth: 1080, alignSelf: "center" },
        ]}
      >
        <Card style={styles.hero}>
          <View style={styles.heroIcon}>
            <Radio size={26} color={colors.gold} />
          </View>
          <Text style={styles.heroTitle}>تابع الجديد أولاً بأول</Text>
          <Text style={styles.heroText}>
            أخبار المنصة والعروض الحصرية وإعلانات التوظيف والعقارات تُنشر مباشرة عبر القنوات الرسمية
            المعتمدة أدناه.
          </Text>
          <View style={styles.trust}>
            <ShieldCheck size={13} color={colors.green} />
            <Text style={styles.trustText}>قنوات رسمية موثقة تابعة لمنصة ViP Yemen</Text>
          </View>
        </Card>

        <View style={styles.grid}>
          {CHANNELS.map((channel) => {
            const Icon = channel.icon;
            return (
              <Pressable
                key={channel.id}
                onPress={() => openUrl(channel.href)}
                accessibilityRole="link"
                accessibilityLabel={`${channel.name} — ${channel.cta}`}
                style={({ pressed }) => [
                  styles.channel,
                  { width: isTablet ? "31.6%" : "100%" },
                  pressed && { transform: [{ scale: 0.985 }] },
                ]}
              >
                <View style={styles.channelTop}>
                  <View style={[styles.channelIcon, { backgroundColor: channel.soft, borderColor: `${channel.color}55` }]}>
                    <Icon size={23} color={channel.color} />
                  </View>
                  <View style={styles.live}>
                    <View style={[styles.liveDot, { backgroundColor: colors.green }]} />
                    <Text style={styles.liveText}>رسمي</Text>
                  </View>
                </View>
                <Text style={styles.channelName}>{channel.name}</Text>
                <Text style={styles.channelText}>{channel.description}</Text>
                <View style={styles.channelFooter}>
                  <Text style={[styles.cta, { color: channel.color }]}>{channel.cta}</Text>
                  <ArrowLeft size={16} color={colors.faint} />
                </View>
              </Pressable>
            );
          })}
        </View>

        <Pressable onPress={() => openUrl("https://vi-p-yemen.vercel.app/channels")} style={styles.siteLink}>
          <ArrowLeft size={16} color={colors.gold} />
          <Text style={styles.siteLinkText}>عرض صفحة القنوات على الموقع</Text>
        </Pressable>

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
  hero: { gap: 9, alignItems: "flex-end", borderColor: colors.lineStrong },
  heroIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: "rgba(212,175,55,0.12)", alignItems: "center", justifyContent: "center" },
  heroTitle: { fontFamily: fonts.black, fontSize: 20, color: colors.text, textAlign: "right" },
  heroText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 22, color: colors.muted, textAlign: "right" },
  trust: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  trustText: { fontFamily: fonts.bold, fontSize: 10.5, color: colors.green },
  grid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 10 },
  channel: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 15, gap: 8, ...shadow.card },
  channelTop: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  channelIcon: { width: 48, height: 48, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  live: { flexDirection: "row-reverse", alignItems: "center", gap: 5, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 8, paddingVertical: 3 },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  liveText: { fontFamily: fonts.bold, fontSize: 9.5, color: colors.muted },
  channelName: { fontFamily: fonts.black, fontSize: 16, color: colors.text, textAlign: "right" },
  channelText: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 20, color: colors.muted, textAlign: "right", minHeight: 60 },
  channelFooter: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 },
  cta: { fontFamily: fonts.bold, fontSize: 11 },
  siteLink: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: "rgba(212,175,55,0.07)", borderRadius: radius.md, paddingVertical: 13 },
  siteLinkText: { fontFamily: fonts.bold, fontSize: 12, color: colors.goldSoft },
});
