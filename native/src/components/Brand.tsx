import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { colors, fonts } from "@/theme";

export function LogoMark({ size = 54 }: { size?: number }) {
  return (
    <LinearGradient
      colors={[colors.goldSoft, colors.gold, colors.goldDark]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.mark, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <View style={[styles.inner, { width: size - 8, height: size - 8, borderRadius: (size - 8) / 2 }]}>
        <Text style={[styles.letter, { fontSize: size * 0.38 }]}>V</Text>
      </View>
    </LinearGradient>
  );
}

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <View style={styles.row}>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={[styles.name, compact && { fontSize: 18 }]}>ViP Yemen</Text>
        {!compact ? <Text style={styles.sub}>منصة التوظيف والتسويق والعقارات</Text> : null}
      </View>
      <LogoMark size={compact ? 38 : 50} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 11 },
  mark: { alignItems: "center", justifyContent: "center" },
  inner: { backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.18)" },
  letter: { fontFamily: fonts.black, color: colors.goldSoft },
  name: { fontFamily: fonts.black, fontSize: 23, color: colors.text, letterSpacing: 0.2 },
  sub: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.muted, marginTop: 2 },
});
