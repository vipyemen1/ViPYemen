// @ts-nocheck — v6.31.0 user notifications (web + PWA)
// Reads public notifications (audience "all" or the signed-in user). Realtime
// subscription refreshes the list instantly when an admin publishes something.
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, RefreshCw } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useLang } from "@/lib/i18n";
import { Spinner } from "@/components/ui";

const PAGE_SIZE = 50;

export function NotificationsPage() {
  const { lang } = useLang();
  const ar = lang === "ar";
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [userId, setUserId] = useState("");
  const aliveRef = useRef(true);

  const load = useCallback(async () => {
    const client = supabase.client;
    if (!client) { setError(ar ? "خدمة البيانات غير مفعّلة" : "Data service is not configured"); setRows([]); return; }
    setLoading(true);
    try {
      let uid = userId;
      if (!uid) {
        try { const { data } = await client.auth.getUser(); uid = data?.user?.id || ""; if (uid) setUserId(uid); } catch { /* anon */ }
      }
      let q = client.from("notifications").select("*").order("created_at", { ascending: false }).range(0, limit - 1);
      q = uid ? q.or(`target_type.eq.all,target_user_id.eq.${uid}`) : q.eq("target_type", "all");
      const { data, error: err } = await q;
      if (err) throw new Error(err.message);
      if (aliveRef.current) { setRows(data || []); setError(""); }
    } catch (e) {
      if (aliveRef.current) setError(String(e?.message || e));
    } finally { setLoading(false); }
  }, [limit, userId, ar]);

  useEffect(() => {
    aliveRef.current = true;
    void load();
    return () => { aliveRef.current = false; };
  }, [load]);

  useEffect(() => {
    const client = supabase.client;
    if (!client) return undefined;
    let ch;
    try {
      ch = client.channel(`user-notifications-${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => { void load(); })
        .subscribe();
    } catch { /* polling below still works */ }
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 45000);
    return () => { window.clearInterval(timer); try { ch?.unsubscribe?.(); } catch { /* ignore */ } };
  }, [load]);

  return (
    <main className="container-app max-w-3xl py-8">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-cream">
            <Bell className="h-5 w-5 text-gold-400" />
            {ar ? "الإشعارات" : "Notifications"}
          </h1>
          <p className="mt-1 text-xs text-ink-300">
            {ar ? "تظهر هنا إشعارات المنصة فوراً (قبول الإعلان، الرفض، التنبيهات العامة)." : "Platform notifications appear here instantly."}
          </p>
        </div>
        <button onClick={() => void load()} className="btn-ghost !px-3 !py-2 text-xs" disabled={loading}>
          <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
          {ar ? "تحديث" : "Refresh"}
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-bold text-rose-300" role="alert">
          {ar ? "تعذّر تحميل الإشعارات: " : "Could not load notifications: "}{error}
          <button onClick={() => void load()} className="btn-ghost mr-2 !px-2 !py-1 text-[11px]">{ar ? "إعادة المحاولة" : "Retry"}</button>
        </div>
      )}

      {rows === null && !error && (
        <div className="flex justify-center py-16 text-gold-400"><Spinner className="h-8 w-8" /></div>
      )}

      {rows !== null && rows.length === 0 && (
        <div className="card-surface p-8 text-center text-sm text-ink-300">
          {ar ? "لا توجد إشعارات بعد. ستظهر هنا عند نشر إعلانك أو إرسال تنبيه عام." : "No notifications yet."}
        </div>
      )}

      <div className="space-y-3">
        {(rows || []).map((n) => (
          <article key={n.id} className="card-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-sm font-extrabold text-cream">{n.title}</h2>
              <span className="chip shrink-0">{n.category || "general"}</span>
            </div>
            <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-ink-200">{n.message}</p>
            <p className="mt-2 text-[10px] text-ink-500">
              {n.created_at ? new Date(n.created_at).toLocaleString(ar ? "ar-YE" : "en-GB") : ""}
            </p>
          </article>
        ))}
      </div>

      {rows !== null && rows.length >= limit && (
        <div className="mt-5 text-center">
          <button onClick={() => setLimit((v) => v + PAGE_SIZE)} className="btn-ghost" disabled={loading}>
            {ar ? "تحميل المزيد" : "Load more"}
          </button>
        </div>
      )}
    </main>
  );
}
