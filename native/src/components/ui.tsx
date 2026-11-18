import { ReactNode, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Check, ChevronDown, X } from "lucide-react-native";
import { colors, fonts, radius, shadow } from "@/theme";

export function Screen({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, style]}>
      <LinearGradient
        pointerEvents="none"
        colors={[colors.bg, colors.bgDeep, colors.bg]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.ambientGlow} />
      {children}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Badge({
  label,
  color = colors.gold,
  background = "rgba(212,175,55,0.13)",
  icon,
}: {
  label: string;
  color?: string;
  background?: string;
  icon?: ReactNode;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: background, borderColor: `${color}44` }]}>
      {icon}
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

export function GoldButton({
  label,
  onPress,
  icon,
  loading,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.goldButton,
        style,
        (disabled || loading) && { opacity: 0.55 },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {loading ? <ActivityIndicator color={colors.bg} /> : icon}
      <Text style={styles.goldButtonText}>{label}</Text>
    </Pressable>
  );
}

export function GhostButton({
  label,
  onPress,
  icon,
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: ReactNode;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.ghostButton, style, pressed && { opacity: 0.75 }]}
    >
      {icon}
      <Text style={styles.ghostButtonText}>{label}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  required,
  containerStyle,
  ...props
}: TextInputProps & { label: string; hint?: string; required?: boolean; containerStyle?: ViewStyle }) {
  return (
    <View style={[styles.fieldWrap, containerStyle]}>
      <Text style={styles.fieldLabel}>
        {label}
        {required ? <Text style={{ color: colors.gold }}> *</Text> : null}
      </Text>
      <TextInput
        {...props}
        placeholderTextColor={colors.faint}
        style={[styles.input, props.multiline && styles.inputMultiline, props.style]}
        textAlignVertical={props.multiline ? "top" : "center"}
      />
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function PickerField({
  label,
  value,
  options,
  onChange,
  placeholder = "اختر…",
  required,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>
        {label}
        {required ? <Text style={{ color: colors.gold }}> *</Text> : null}
      </Text>
      <Pressable onPress={() => setOpen(true)} style={styles.select}>
        <ChevronDown size={18} color={colors.faint} />
        <Text style={[styles.selectText, !value && { color: colors.faint }]}>
          {value || placeholder}
        </Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setOpen(false)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setOpen(false)} hitSlop={12}>
                <X size={22} color={colors.muted} />
              </Pressable>
              <Text style={styles.modalTitle}>{label}</Text>
            </View>
            <ScrollView style={{ maxHeight: 440 }}>
              {options.map((option) => {
                const active = option === value;
                return (
                  <Pressable
                    key={option}
                    onPress={() => {
                      onChange(option);
                      setOpen(false);
                    }}
                    style={[styles.modalRow, active && { backgroundColor: "rgba(212,175,55,0.10)" }]}
                  >
                    {active ? <Check size={18} color={colors.gold} /> : <View style={{ width: 18 }} />}
                    <Text style={[styles.modalRowText, active && { color: colors.goldSoft }]}>{option}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export function ChoiceChips({
  options,
  value,
  onChange,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
  onAction,
}: {
  title: string;
  subtitle?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHeader}>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : (
        <View />
      )}
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <Card style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </Card>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  ambientGlow: {
    position: "absolute",
    top: -180,
    right: -140,
    width: 360,
    height: 360,
    borderRadius: 180,
    backgroundColor: "rgba(212,175,55,0.08)",
  },
  card: {
    backgroundColor: colors.panel,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    ...shadow.card,
  },
  badge: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 11 },
  goldButton: {
    minHeight: 52,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    backgroundColor: colors.gold,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    ...shadow.gold,
  },
  goldButtonText: { fontFamily: fonts.black, fontSize: 15, color: colors.bg },
  ghostButton: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: "rgba(212,175,55,0.08)",
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  ghostButtonText: { fontFamily: fonts.bold, fontSize: 13, color: colors.goldSoft },
  fieldWrap: { gap: 7 },
  fieldLabel: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.text, textAlign: "right" },
  fieldHint: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right" },
  input: {
    minHeight: 48,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bgDeep,
    color: colors.text,
    paddingHorizontal: 13,
    fontFamily: fonts.regular,
    fontSize: 14,
    textAlign: "right",
  },
  inputMultiline: { minHeight: 104, paddingTop: 12 },
  select: {
    minHeight: 48,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bgDeep,
    paddingHorizontal: 13,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
  },
  selectText: { flex: 1, textAlign: "right", fontFamily: fonts.regular, fontSize: 14, color: colors.text },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.72)", justifyContent: "flex-end", padding: 14 },
  modalCard: { backgroundColor: colors.panel, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, maxHeight: "80%" },
  modalHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  modalTitle: { fontFamily: fonts.black, fontSize: 16, color: colors.text },
  modalRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingVertical: 14, paddingHorizontal: 10, borderRadius: 10 },
  modalRowText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text, flex: 1, textAlign: "right", marginRight: 10 },
  chips: { flexDirection: "row-reverse", gap: 8, paddingVertical: 2 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line },
  chipActive: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { fontFamily: fonts.bold, fontSize: 12, color: colors.muted },
  chipTextActive: { color: colors.bg },
  sectionHeader: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10, marginBottom: 12 },
  sectionTitle: { fontFamily: fonts.black, fontSize: 19, color: colors.text, textAlign: "right" },
  sectionSubtitle: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.muted, textAlign: "right", marginTop: 2 },
  sectionAction: { fontFamily: fonts.bold, fontSize: 12, color: colors.gold },
  empty: { alignItems: "center", paddingVertical: 30, gap: 5 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.text },
  emptyBody: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted, textAlign: "center" },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 14 },
});
