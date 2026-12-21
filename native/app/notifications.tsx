// @ts-nocheck — v6.31.0 user notifications (native app)
// Public notifications (audience "all" or the signed-in user) with Realtime.
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowRight, Bell } from "lucide-react-native";
import { getSupabase } from "@/lib/supabase";
import { Card, Screen } from "@/components/ui";
import { colors, fonts, radius } from "@/theme";

const PAGE_SIZE = 50;

export default function NotificationsRoute() {
  const router = useRouter();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [userId, setUserId] = useState("");
  const aliveRef = useRef(true);

  const load = useCallback(async () => {
    let sb;
    try { sb = getSupabase(); } catch (e) { setError(String(e?.message || e)); setRows([]); return; }
    setLoading(true);
    try {
      let uid = userId;
      if (!uid) {
        try { const { data } = await sb.auth.getUser(); uid = data?.user?.id || ""; if (uid) setUserId(uid); } catch { /* anon */ }
      }
      let q = sb.from("notifications").select("*").order("created_at", { ascending: false }).range(0, limit - 1);
      q = uid ? q.or(`target_type.eq.all,target_user_id.eq.${uid}`) : q.eq("target_type", "all");
      const { data, error: err } = await q;
      if (err) throw new Error(err.message);
      if (aliveRef.current) { setRows(data || []); setError(""); }
    } catch (e) {
      if (aliveRef.current) setError(String(e?.message || e));
    } finally { setLoading(false); }
  }, [limit, userId]);

  useEffect(() => { aliveRef.current = true; load(); return () => { aliveRef.current = false; }; }, [load]);

  useEffect(() => {
    let ch;
    const subs = [];
    try {
      const sb = getSupabase();
      ch = sb.channel(`user-notifications-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => { load(); })
        .subscribe();
    } catch { /* polling fallback below */ }
    const interval = setInterval(() => { if (!AppState.currentState || AppState.currentState === "active") load(); }, 45000);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") load(); });
    subs.push(sub);
    return () => {
      clearInterval(interval);
      try { ch?.unsubscribe?.(); } catch { /* ignore */ }
      subs.forEach((s) => { try { s.remove(); } catch { /* ignore */ } });
    };
  }, [load]);

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={10}>
          <ArrowRight size={21} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={styles.title}>الإشعارات</Text>
          <Text style={styles.subtitle}>قبول الإعلان والرفض والتنبيهات العامة — تصل فوراً</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.gold} />}
      >
        {error ? (
          <Card style={{ borderColor: colors.red }}>
            <Text style={styles.error}>تعذّر تحميل الإشعارات: {error}</Text>
            <Pressable onPress={load} style={styles.retry}><Text style={styles.retryText}>إعادة المحاولة</Text></Pressable>
          </Card>
        ) : null}

        {rows === null && !error ? <ActivityIndicator color={colors.gold} size="large" style={{ marginTop: 30 }} /> : null}

        {rows !== null && rows.length === 0 ? (
          <Card>
            <View style={{ alignItems: "center", gap: 8 }}>
              <Bell size={30} color={colors.gold} />
              <Text style={styles.empty}>لا توجد إشعارات بعد. ستظهر هنا عند نشر إعلانك أو إرسال تنبيه عام.</Text>
            </View>
          </Card>
        ) : null}

        {(rows || []).map((n) => (
          <Card key={n.id}>
            <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", gap: 8 }}>
              <Text style={styles.itemTitle}>{n.title}</Text>
              <Text style={styles.chip}>{n.category || "general"}</Text>
            </View>
            <Text style={styles.itemBody}>{n.message}</Text>
            <Text style={styles.itemDate}>{n.created_at ? new Date(n.created_at).toLocaleString("ar-YE") : ""}</Text>
          </Card>
        ))}

        {rows !== null && rows.length >= limit ? (
          <Pressable onPress={() => setLimit((v) => v + PAGE_SIZE)} style={styles.retry} disabled={loading}>
            <Text style={styles.retryText}>{loading ? "..." : "تحميل المزيد"}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.black, fontSize: 22, color: colors.text, textAlign: "right" },
  subtitle: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.faint, textAlign: "right", marginTop: 2 },
  content: { paddingHorizontal: 16, paddingBottom: 40, gap: 10 },
  error: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.red, textAlign: "right" },
  retry: { marginTop: 10, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingVertical: 10, alignItems: "center", backgroundColor: "rgba(212,175,55,0.08)" },
  retryText: { fontFamily: fonts.bold, fontSize: 12, color: colors.goldSoft },
  empty: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 22, color: colors.muted, textAlign: "center" },
  itemTitle: { flex: 1, fontFamily: fonts.black, fontSize: 14, color: colors.text, textAlign: "right" },
  chip: { fontFamily: fonts.bold, fontSize: 9.5, color: colors.goldSoft, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingHorizontal: 7, paddingVertical: 3, overflow: "hidden" },
  itemBody: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 22, color: colors.muted, textAlign: "right", marginTop: 6 },
  itemDate: { fontFamily: fonts.regular, fontSize: 9.5, color: colors.faint, textAlign: "right", marginTop: 6 },
});
