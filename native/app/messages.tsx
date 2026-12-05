// @ts-nocheck — V6.28.0 Supabase migration
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation } from "@/lib/hooks";
import { useOptionalQuery } from "@/lib/useOptionalQuery";
import { ArrowRight, LockKeyhole, MessageCircle, Send, ShieldCheck } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { useResponsive } from "@/lib/responsive";
import { openUrl } from "@/lib/utils";
import { Card, Screen } from "@/components/ui";
import { colors, fonts, radius } from "@/theme";

export default function MessagesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { pagePadding } = useResponsive();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === "string" ? params.token : "";

  const conversation = useOptionalQuery(api.chat.getConversation, token ? { token } : "skip") as any;
  const sendMessage = useMutation(api.chat.sendMessage);
  const markRead = useMutation(api.chat.markRead);

  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef<any>(null);

  useEffect(() => {
    if (!token || !conversation || conversation.unread <= 0) return;
    void markRead({ token }).catch(() => {});
  }, [token, conversation?.unread, markRead]);

  async function send() {
    const text = body.trim();
    if (!text || !token) return;
    setBusy(true);
    setError("");
    try {
      await sendMessage({ token, body: text });
      setBody("");
    } catch (e: any) {
      setError(e?.message || "تعذّر إرسال الرسالة.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={10}>
          <ArrowRight size={21} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={styles.title}>المحادثات</Text>
          <Text style={styles.subtitle}>محادثة توافق خاصة بين طرفي المطابقة</Text>
        </View>
      </View>

      {!token ? (
        <View style={[styles.center, { paddingHorizontal: pagePadding }]}>
          <LockKeyhole size={38} color={colors.gold} />
          <Text style={styles.emptyTitle}>رابط المحادثة مطلوب</Text>
          <Text style={styles.emptyText}>
            افتح الرابط الخاص الذي وصلك من المنصة، أو تواصل مع الإدارة للحصول على رابط جديد.
          </Text>
          <Pressable onPress={() => openUrl("https://wa.me/967711780999")} style={styles.support}>
            <MessageCircle size={16} color={colors.green} />
            <Text style={styles.supportText}>تواصل مع الإدارة</Text>
          </Pressable>
        </View>
      ) : conversation === undefined ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.gold} size="large" />
        </View>
      ) : conversation === null ? (
        <View style={[styles.center, { paddingHorizontal: pagePadding }]}>
          <LockKeyhole size={38} color={colors.red} />
          <Text style={styles.emptyTitle}>الرابط غير صالح أو انتهت صلاحيته</Text>
          <Text style={styles.emptyText}>روابط المحادثة صالحة 30 يوماً. اطلب من الإدارة رابطاً جديداً.</Text>
          <Pressable onPress={() => openUrl("https://wa.me/967711780999")} style={styles.support}>
            <MessageCircle size={16} color={colors.green} />
            <Text style={styles.supportText}>تواصل مع الإدارة</Text>
          </Pressable>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={8}
        >
          <View style={[styles.meta, { paddingHorizontal: pagePadding }]}>
            <View style={styles.metaRow}>
              <ShieldCheck size={14} color={colors.green} />
              <Text style={styles.metaTrust}>محادثة مطابقة خاصة — لا تشارك بياناتك خارجها</Text>
            </View>
            <Text style={styles.metaTitle}>محادثة مع {conversation.otherName}</Text>
            <Text style={styles.metaSub}>
              أنت: {conversation.displayName} · صالحة حتى{" "}
              {new Date(conversation.expiresAt).toLocaleDateString("ar-YE")}
            </Text>
          </View>

          <Card style={styles.chat}>
            <ScrollView
              ref={scrollRef}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
              contentContainerStyle={styles.messages}
              showsVerticalScrollIndicator={false}
            >
              {conversation.messages.length === 0 ? (
                <Text style={styles.startHint}>
                  ابدأ المحادثة بسؤال واضح ومحدد. لا ترسل أرقاماً أو بيانات حساسة قبل التأكد من الطرف الآخر.
                </Text>
              ) : (
                conversation.messages.map((message: any) => {
                  const mine = message.role === conversation.role;
                  return (
                    <View
                      key={message._id}
                      style={[styles.bubbleWrap, { justifyContent: mine ? "flex-end" : "flex-start" }]}
                    >
                      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                        <Text style={[styles.bubbleText, mine && { color: colors.bg }]}>{message.body}</Text>
                        <Text style={[styles.bubbleTime, mine && { color: "rgba(18,22,133,0.65)" }]}>
                          {new Date(message.createdAt).toLocaleTimeString("ar-YE", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            <View style={styles.composer}>
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={styles.composerRow}>
                <TextInput
                  value={body}
                  onChangeText={setBody}
                  placeholder="اكتب رسالتك هنا…"
                  placeholderTextColor={colors.faint}
                  multiline
                  maxLength={1200}
                  style={styles.input}
                  textAlign="right"
                />
                <Pressable
                  onPress={() => void send()}
                  disabled={!body.trim() || busy}
                  style={[styles.send, (!body.trim() || busy) && { opacity: 0.5 }]}
                >
                  {busy ? <ActivityIndicator color={colors.bg} size="small" /> : <Send size={17} color={colors.bg} />}
                </Pressable>
              </View>
              <Text style={styles.composerHint}>
                لا تشارك كلمات المرور أو رموز التحقق. المنصة لا تطلبها في المحادثة.
              </Text>
            </View>
          </Card>
          <View style={{ height: Math.max(insets.bottom, 10) }} />
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.black, fontSize: 22, color: colors.text, textAlign: "right" },
  subtitle: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right", marginTop: 2 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  emptyTitle: { fontFamily: fonts.black, fontSize: 17, color: colors.text, textAlign: "center" },
  emptyText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 22, color: colors.muted, textAlign: "center" },
  support: { flexDirection: "row-reverse", alignItems: "center", gap: 7, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 11, backgroundColor: "rgba(212,175,55,0.08)", marginTop: 5 },
  supportText: { fontFamily: fonts.bold, fontSize: 12, color: colors.goldSoft },
  meta: { gap: 3, paddingBottom: 10 },
  metaRow: { flexDirection: "row-reverse", alignItems: "center", gap: 5 },
  metaTrust: { fontFamily: fonts.bold, fontSize: 10, color: colors.green },
  metaTitle: { fontFamily: fonts.black, fontSize: 17, color: colors.text, textAlign: "right" },
  metaSub: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right" },
  chat: { flex: 1, padding: 0, overflow: "hidden" },
  messages: { padding: 13, gap: 8, flexGrow: 1 },
  startHint: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 21, color: colors.muted, textAlign: "center", borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgDeep, padding: 14 },
  bubbleWrap: { flexDirection: "row" },
  bubble: { maxWidth: "86%", borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleMine: { backgroundColor: colors.gold },
  bubbleOther: { backgroundColor: colors.panelAlt, borderWidth: 1, borderColor: colors.line },
  bubbleText: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 22, color: colors.text, textAlign: "right" },
  bubbleTime: { fontFamily: fonts.regular, fontSize: 8.5, color: colors.faint, textAlign: "left", marginTop: 3 },
  composer: { borderTopWidth: 1, borderTopColor: colors.line, padding: 10, gap: 6, backgroundColor: colors.bgDeep },
  composerRow: { flexDirection: "row-reverse", alignItems: "flex-end", gap: 7 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, color: colors.text, paddingHorizontal: 12, paddingTop: 11, fontFamily: fonts.regular, fontSize: 13 },
  send: { width: 44, height: 44, borderRadius: radius.sm, backgroundColor: colors.gold, alignItems: "center", justifyContent: "center" },
  error: { fontFamily: fonts.bold, fontSize: 10.5, color: colors.red, textAlign: "right" },
  composerHint: { fontFamily: fonts.regular, fontSize: 9, color: colors.faint, textAlign: "right" },
});
