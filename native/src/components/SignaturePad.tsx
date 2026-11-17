import { useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Base64 } from "js-base64";
import { RotateCcw } from "lucide-react-native";
import { colors, fonts, radius } from "@/theme";

function svgFor(paths: string[]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 300 150"><rect width="300" height="150" fill="none"/><g fill="none" stroke="#D4AF37" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${paths
    .filter(Boolean)
    .map((d) => `<path d="${d}"/>`)
    .join("")}</g></svg>`;
}

export function SignaturePad({
  onChange,
  disabled,
}: {
  onChange: (dataUrl: string) => void;
  disabled?: boolean;
}) {
  const [paths, setPaths] = useState<string[]>([]);
  const pathsRef = useRef<string[]>([]);
  const current = useRef("");

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onPanResponderGrant: (event) => {
        const { locationX, locationY } = event.nativeEvent;
        current.current = `M${locationX.toFixed(1)} ${locationY.toFixed(1)}`;
        pathsRef.current = [...pathsRef.current, current.current];
        setPaths([...pathsRef.current]);
      },
      onPanResponderMove: (event) => {
        const { locationX, locationY } = event.nativeEvent;
        current.current += ` L${locationX.toFixed(1)} ${locationY.toFixed(1)}`;
        const copy = [...pathsRef.current];
        copy[copy.length - 1] = current.current;
        pathsRef.current = copy;
        setPaths(copy);
      },
      onPanResponderRelease: () => {
        onChange(pathsRef.current.length ? `data:image/svg+xml;base64,${Base64.encode(svgFor(pathsRef.current))}` : "");
      },
      onPanResponderTerminate: () => {
        onChange(pathsRef.current.length ? `data:image/svg+xml;base64,${Base64.encode(svgFor(pathsRef.current))}` : "");
      },
    })
  ).current;

  function clear() {
    pathsRef.current = [];
    current.current = "";
    setPaths([]);
    onChange("");
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Pressable onPress={clear} hitSlop={10} style={styles.clear}>
          <RotateCcw size={13} color={colors.muted} />
          <Text style={styles.clearText}>مسح</Text>
        </Pressable>
        <Text style={styles.label}>ارسم توقيعك هنا</Text>
      </View>
      <View {...pan.panHandlers} style={styles.pad}>
        <Svg width="100%" height="100%" viewBox="0 0 300 150">
          {paths.map((d, index) => (
            <Path
              key={`${index}-${d.length}`}
              d={d}
              fill="none"
              stroke={colors.gold}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </Svg>
        {paths.length === 0 ? <Text style={styles.hint}>التوقيع بالإصبع أو القلم</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  header: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.text },
  clear: { flexDirection: "row-reverse", alignItems: "center", gap: 4 },
  clearText: { fontFamily: fonts.medium, fontSize: 10, color: colors.muted },
  pad: { height: 150, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.bgDeep, overflow: "hidden", justifyContent: "center" },
  hint: { position: "absolute", alignSelf: "center", fontFamily: fonts.regular, fontSize: 11, color: colors.faint },
});
