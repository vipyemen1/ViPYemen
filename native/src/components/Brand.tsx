import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import brandIcon from "../../assets/icon.png";
import { colors, fonts } from "@/theme";

/** Official ViP Yemen seal — the same artwork used by the website/app icon. */
export function LogoMark({ size = 54 }: { size?: number }) {
  return (
    <View
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.24),
        },
      ]}
    >
      <Image source={brandIcon} style={{ width: size, height: size }} contentFit="cover" />
    </View>
  );
}

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <View style={styles.row} accessible accessibilityRole="header">
      <View style={{ alignItems: "flex-end" }}>
        <Text style={[styles.name, compact && { fontSize: 18 }]}>
          ViP <Text style={styles.nameGold}>Yemen</Text>
        </Text>
        {!compact ? (
          <Text style={styles.sub}>توظيف · عقارات · تسويق · برمجيات</Text>
        ) : null}
      </View>
      <LogoMark size={compact ? 38 : 50} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 11 },
  mark: {
    overflow: "hidden",
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.55)",
  },
  name: { fontFamily: fonts.black, fontSize: 23, color: colors.text, letterSpacing: 0.2 },
  nameGold: { color: colors.goldSoft },
  sub: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.muted, marginTop: 2 },
});
