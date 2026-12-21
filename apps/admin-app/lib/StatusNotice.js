import { View, Text, Pressable } from 'react-native';
import { ui, C } from './ui';

/** Clear inline error state with a retry button. */
export function ErrorState({ message, onRetry }) {
  if (!message) return null;
  return (
    <View style={[ui.card, { borderColor: C.danger }]}>
      <Text style={ui.error}>تعذّر تحميل البيانات: {String(message)}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} accessibilityRole="button" style={[ui.smallBtn, { marginTop: 8 }]}>
          <Text style={ui.smallBtnText}>إعادة المحاولة</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Clear inline empty state. */
export function EmptyState({ text }) {
  return (
    <View style={ui.card}>
      <Text style={[ui.muted, { textAlign: 'center' }]}>{text}</Text>
    </View>
  );
}
