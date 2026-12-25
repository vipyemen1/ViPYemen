// @ts-nocheck — V6.30.9 Supabase admin shim; every action below is a real handler.
import { useEffect, useState } from "react";
import { useMutation, useQuery_experimental } from "@/lib/backendShim";
import { api } from "@/lib/api";
import { Button, Card, Input, Label, Spinner } from "@/components/ui";
import { useLang } from "@/lib/i18n";

type SourceRow = {
  id: string; name: string; url: string; category: string; type: string;
  is_active: boolean; mixed?: boolean; http_status?: number | null; feed_items?: number | null;
  proof_note?: string | null; inactive_reason?: string | null;
  last_run_at?: string | null; last_status?: string | null; fail_count?: number | null;
};
type PendingRow = {
  id: string; title: string; description?: string; category: string; city?: string;
  source_url?: string; source_name?: string; created_at?: string;
};
type LogRow = {
  id: string; source_id?: string; run_at?: string; fetched?: number; inserted?: number;
  published?: number; pending?: number; rejected?: number;
  skipped_duplicate?: number; blocked?: number; telegram_posted?: number; telegram_errors?: number; error?: string | null;
};

export function AdminSources({ token }: { token: string }) {
  const { lang } = useLang();
  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);

  const statusQ = useQuery_experimental({ query: api.ingest.status, args: { token } });
  const healthQ = useQuery_experimental({ query: api.channelPush.getChannelHealth, args: { token } });
  const pendingQ = useQuery_experimental({ query: api.ingest.listPending, args: { token } });

  const anonymityQ = useQuery_experimental({ query: api.sources.getAnonymityStatus, args: { token } });
  const updateAnonymity = useMutation(api.sources.updateAnonymity);
  const [anonDraft, setAnonDraft] = useState({ enabled: true, hide_source_name: true, hide_source_url: true, display_label: "مصدر موثوق" });
  const syncNow = useMutation(api.ingest.syncNow);
  const reviewPending = useMutation(api.ingest.reviewPending);
  const addBlocklist = useMutation(api.ingest.addBlocklist);
  const removeBlocklist = useMutation(api.ingest.removeBlocklist);
  const createSource = useMutation(api.sources.create);
  const updateSource = useMutation(api.sources.update);
  const removeSource = useMutation(api.sources.remove);
  const setAutomation = useMutation(api.sources.setAutomation);

  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [keyword, setKeyword] = useState("");
  const [newSource, setNewSource] = useState({ name: "", url: "", category: "jobs", type: "rss" });

  const data = statusQ.status === "success" ? statusQ.data : undefined;
  const sources: SourceRow[] = Array.isArray(data?.sources) ? data.sources : [];
  const logs: LogRow[] = Array.isArray(data?.logs) ? data.logs : [];
  const blocklist: { keyword: string; reason?: string }[] = Array.isArray(data?.blocklist) ? data.blocklist : [];
  const pending: PendingRow[] = pendingQ.status === "success" && Array.isArray(pendingQ.data) ? pendingQ.data : [];
  const health = healthQ.status === "success" ? healthQ.data : undefined;

  useEffect(() => {
    if (statusQ.status === "error") setMsg({ ok: false, text: statusQ.error?.message || "تعذّر تحميل المصادر" });
  }, [statusQ.status]);

  useEffect(() => {
    if (anonymityQ.status !== "success" || !anonymityQ.data) return;
    const d: any = anonymityQ.data;
    setAnonDraft({
      enabled: d.enabled !== false,
      hide_source_name: d.hide_source_name !== false,
      hide_source_url: d.hide_source_url !== false,
      display_label: d.display_label || "مصدر موثوق",
    });
  }, [anonymityQ.status]);

  async function saveAnonymity() {
    setBusy("anon");
    setMsg(null);
    try {
      await updateAnonymity({ token, ...anonDraft });
      setMsg({ ok: true, text: L("حُفظ إعداد إخفاء الهوية.", "Anonymity settings saved.") });
    } catch (e) { reportError(e); } finally { setBusy(""); }
  }

  function reportError(e: any) {
    setMsg({ ok: false, text: e?.message || String(e) });
  }

  async function runAll() {
    setBusy("sync");
    setMsg(null);
    try {
      const res = await syncNow({ token });
      if (res?.ok === false) throw new Error(res.error || "فشل التشغيل");
      const t = res?.totals || {};
      setMsg({
        ok: true,
        text: L(
          `شُغّل ${res?.sources ?? 0} مصدراً — جديد ${t.inserted ?? 0} · منشور ${t.published ?? 0} · مراجعة ${t.pending ?? 0} · مرفوض ${t.rejected ?? 0} · مكرر ${t.skipped_duplicate ?? 0} · محظور ${t.blocked ?? 0} · تيليجرام ${t.telegram_posted ?? 0} (أخطاء ${t.telegram_errors ?? 0})`,
          `Ran ${res?.sources ?? 0} sources — new ${t.inserted ?? 0} · published ${t.published ?? 0} · review ${t.pending ?? 0} · rejected ${t.rejected ?? 0} · duplicate ${t.skipped_duplicate ?? 0} · blocked ${t.blocked ?? 0} · telegram ${t.telegram_posted ?? 0} (errors ${t.telegram_errors ?? 0})`,
        ),
      });
      statusQ.status; // refresh is triggered by realtime/query retry; reload below
      window.setTimeout(() => window.location.reload(), 800);
    } catch (e) { reportError(e); } finally { setBusy(""); }
  }

  async function toggleSource(row: SourceRow) {
    setBusy(row.id);
    try {
      await updateSource({ token, id: row.id, isActive: !row.is_active });
      setMsg({ ok: true, text: L(`تم ${row.is_active ? "تعطيل" : "تفعيل"} «${row.name}».`, `Source ${row.is_active ? "disabled" : "enabled"}.`) });
    } catch (e) { reportError(e); } finally { setBusy(""); }
  }

  async function toggleAutomation(row: SourceRow) {
    setBusy(`a-${row.id}`);
    try {
      await setAutomation({ token, id: row.id, enabled: !row.is_active });
      setMsg({ ok: true, text: L("حُفظت حالة المصدر.", "Source state saved.") });
    } catch (e) { reportError(e); } finally { setBusy(""); }
  }

  async function remove(row: SourceRow) {
    if (!window.confirm(L(`حذف المصدر «${row.name}»؟`, `Delete source "${row.name}"?`))) return;
    setBusy(row.id);
    try {
      await removeSource({ token, id: row.id });
      setMsg({ ok: true, text: L("حُذف المصدر.", "Source deleted.") });
    } catch (e) { reportError(e); } finally { setBusy(""); }
  }

  async function addSource() {
    if (!newSource.name.trim() || !newSource.url.trim()) return;
    setBusy("create");
    try {
      await createSource({ token, name: newSource.name.trim(), url: newSource.url.trim(), category: newSource.category, type: newSource.type });
      setNewSource({ name: "", url: "", category: "jobs", type: "rss" });
      setMsg({ ok: true, text: L("أُضيف المصدر.", "Source added.") });
    } catch (e) { reportError(e); } finally { setBusy(""); }
  }

  async function review(row: PendingRow, decision: "approve" | "reject" | "delete") {
    setBusy(`p-${row.id}`);
    try {
      const res = await reviewPending({ token, id: row.id, decision });
      const tg = res?.telegram;
      setMsg({
        ok: true,
        text: decision === "approve"
          ? L(
              `نُشر «${row.title}». تيليجرام: ${tg?.ok ? `رسالة ${tg.message_id}` : `لم يُرسل — ${tg?.error || "راجع حالة تيليجرام"}`}`,
              `Published "${row.title}". Telegram: ${tg?.ok ? `message ${tg.message_id}` : `not sent — ${tg?.error || "check Telegram status"}`}`,
            )
          : decision === "reject"
            ? L("رُفض الإعلان وأُخفي من المستخدم.", "Listing rejected and hidden from users.")
            : L("حُذف الإعلان نهائياً.", "Listing deleted."),
      });
    } catch (e) { reportError(e); } finally { setBusy(""); }
  }

  async function addKeyword() {
    const k = keyword.trim();
    if (!k) return;
    setBusy("kw");
    try {
      await addBlocklist({ token, keyword: k, reason: "manual" });
      setKeyword("");
      setMsg({ ok: true, text: L("أُضيفت كلمة الحظر.", "Block keyword added.") });
    } catch (e) { reportError(e); } finally { setBusy(""); }
  }

  async function removeKeyword(k: string) {
    setBusy(`kw-${k}`);
    try {
      await removeBlocklist({ token, keyword: k });
      setMsg({ ok: true, text: L("حُذفت كلمة الحظر.", "Block keyword removed.") });
    } catch (e) { reportError(e); } finally { setBusy(""); }
  }

  const statusColor = (row: SourceRow) =>
    !row.is_active ? "border-ink-600 text-ink-400"
      : row.last_status === "ok" ? "border-emerald-500/40 text-emerald-300"
        : row.last_status ? "border-amber-500/40 text-amber-300" : "border-sky-500/40 text-sky-300";

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-cream">{L("مصادر السحب الآلي", "Auto-ingest sources")}</h3>
            <p className="mt-1 text-[11px] text-ink-400">
              {L("مصادر رسمية فقط (RSS/Sitemap/API). كل 6 ساعات، 20 عنصراً جديداً لكل مصدر.", "Official sources only (RSS/Sitemap/API). Every 6 hours, 20 new items per source.")}
            </p>
          </div>
          <Button loading={busy === "sync"} onClick={runAll}>{L("تشغيل السحب الآن", "Run ingest now")}</Button>
        </div>
        {msg && <p className={`mt-2 text-xs font-bold ${msg.ok ? "text-emerald-300" : "text-rose-300"}`}>{msg.text}</p>}
      </Card>

      <Card className="p-4">
        <h3 className="mb-2 text-sm font-black text-cream">{L("حالة تيليجرام", "Telegram status")}</h3>
        {healthQ.status === "pending" && <Spinner className="h-5 w-5" />}
        {healthQ.status === "error" && (
          <p className="text-xs font-bold text-rose-300">
            {healthQ.error?.message || "تعذّر فحص القناة"}
          </p>
        )}
        {health && (
          <div className="space-y-1 text-[12px] text-ink-200">
            {health.ok === false ? (
              <p className="font-bold text-rose-300">{L("الخطأ", "Error")}: {health.error || "TELEGRAM_ERROR"}</p>
            ) : (
              <>
                <p>{L("القناة", "Channel")}: <b className="text-cream">{health.title || health.username || health.channel_id || "—"}</b> <span className="text-ink-400" dir="ltr">{health.channel_id ? `(${health.channel_id})` : ""}</span></p>
                <p>{L("المعرف المستعمل", "Channel id used")}: <span className="text-cream" dir="ltr">{health.last_check?.channel_id || health.channel_id || "—"}</span> · {L("المصدر", "Source")}: <span className="text-cream" dir="ltr">{health.last_check?.channel_source || health.channel_source || "—"}</span></p>
                <p>{L("البوت مشرف؟", "Bot is admin?")}: <b className={health.is_admin ? "text-emerald-300" : "text-rose-300"}>{health.is_admin ? L("نعم", "Yes") : L("لا", "No")}</b> <span className="text-ink-400">({health.bot_status || "unknown"})</span></p>
              </>
            )}
            <p>{L("آخر رسالة ناجحة", "Last success")}: <span dir="ltr">{health.last_success ? `#${health.last_success.message_id} — ${health.last_success.at}` : "—"}</span></p>
            <p className="text-rose-300">{L("آخر خطأ", "Last error")}: <span dir="ltr">{health.last_error?.text || "—"}</span></p>
            {health.ok === false && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-300">
                {L("إن ظهر chat not found: صحّح TELEGRAM_CHANNEL_ID في Supabase Edge Function Secrets، وتأكد أن البوت مشرف في القناة. لا تضع التوكن في أي عميل.", "If you see chat not found: fix TELEGRAM_CHANNEL_ID in Supabase Edge Function Secrets, and make the bot an admin in the channel. Never put the token in a client.")}
              </p>
            )}
          </div>
        )}
      </Card>

      <Card className="p-4">
        <h3 className="mb-2 text-sm font-black text-cream">{L("طلبات بانتظار المراجعة", "Pending review")} ({pending.length})</h3>
        {pending.length === 0 ? (
          <p className="text-xs text-ink-400">{L("لا توجد طلبات معلّقة.", "No pending items.")}</p>
        ) : (
          <div className="space-y-2">
            {pending.map((row) => (
              <div key={row.id} className="rounded-xl border border-ink-700/60 bg-ink-900/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-black text-cream">{row.title}</p>
                    <p className="mt-0.5 text-[10px] text-ink-400" dir="ltr">{row.id} · {row.category} · {row.source_name || row.city || ""}</p>
                    {row.source_url && <a href={row.source_url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-gold-300 underline" dir="ltr">{row.source_url}</a>}
                  </div>
                  <div className="flex gap-1.5">
                    <Button className="!px-2 !py-1 text-[11px]" loading={busy === `p-${row.id}`} onClick={() => review(row, "approve")}>{L("قبول ونشر", "Approve")}</Button>
                    <Button variant="ghost" className="!px-2 !py-1 text-[11px]" onClick={() => review(row, "reject")}>{L("رفض", "Reject")}</Button>
                    <Button variant="ghost" className="!px-2 !py-1 text-[11px]" onClick={() => review(row, "delete")}>{L("حذف", "Delete")}</Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-cream">{L("المصادر المعتمدة", "Approved sources")} ({sources.length})</h3>
          {statusQ.status === "pending" && <Spinner className="h-4 w-4" />}
        </div>
        <div className="space-y-2">
          {sources.map((row) => (
            <div key={row.id} className="rounded-xl border border-ink-700/60 bg-ink-900/40 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-black text-cream">{row.name} <span className="text-[10px] text-ink-400">· {row.category} · {row.type}{row.mixed ? " · مختلط" : ""}</span></p>
                  <p className="mt-0.5 truncate text-[10px] text-ink-400" dir="ltr">{row.url}</p>
                  <p className="mt-1 text-[10px] text-ink-300">
                    HTTP {row.http_status ?? "—"} · {L("عناصر", "items")} {row.feed_items ?? "—"} · {L("آخر تشغيل", "last run")}: <span dir="ltr">{row.last_run_at || "—"}</span>
                    {row.last_status ? ` · ${row.last_status}` : ""}
                  </p>
                  {row.inactive_reason && <p className="mt-1 text-[10px] font-bold text-amber-300">{L("سبب التعطيل", "Inactive reason")}: {row.inactive_reason}</p>}
                  {row.proof_note && <p className="mt-0.5 text-[10px] text-ink-400">{row.proof_note}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusColor(row)}`}>{row.is_active ? L("نشط", "Active") : L("معطّل", "Inactive")}</span>
                  <Button variant="ghost" className="!px-2 !py-1 text-[10px]" loading={busy === row.id || busy === `a-${row.id}`} onClick={() => toggleSource(row)}>{row.is_active ? L("تعطيل", "Disable") : L("تفعيل", "Enable")}</Button>
                  <Button variant="ghost" className="!px-2 !py-1 text-[10px]" loading={busy === `a-${row.id}`} onClick={() => toggleAutomation(row)}>{L("أتمتة", "Automation")}</Button>
                  <Button variant="ghost" className="!px-2 !py-1 text-[10px]" onClick={() => remove(row)}>{L("حذف", "Delete")}</Button>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          <Input placeholder={L("اسم المصدر", "Name")} value={newSource.name} onChange={(e) => setNewSource({ ...newSource, name: e.target.value })} />
          <Input placeholder="https://…" dir="ltr" className="sm:col-span-2" value={newSource.url} onChange={(e) => setNewSource({ ...newSource, url: e.target.value })} />
          <select className="input-app" value={newSource.category} onChange={(e) => setNewSource({ ...newSource, category: e.target.value })}>
            <option value="jobs">jobs</option>
            <option value="real_estate">real_estate</option>
            <option value="e_marketing">e_marketing</option>
          </select>
          <select className="input-app" value={newSource.type} onChange={(e) => setNewSource({ ...newSource, type: e.target.value })}>
            <option value="rss">rss</option>
            <option value="sitemap">sitemap</option>
            <option value="api">api</option>
          </select>
        </div>
        <Button className="mt-2 !py-1.5 text-xs" loading={busy === "create"} onClick={addSource}>{L("إضافة مصدر", "Add source")}</Button>
      </Card>

      <Card className="p-4">
        <h3 className="mb-2 text-sm font-black text-cream">{L("كلمات الحظر", "Block keywords")} ({blocklist.length})</h3>
        <div className="mb-2 flex gap-2">
          <Input placeholder={L("كلمة محظورة", "Blocked keyword")} value={keyword} onChange={(e) => setKeyword(e.target.value)} />
          <Button loading={busy === "kw"} onClick={addKeyword}>{L("إضافة", "Add")}</Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {blocklist.map((b) => (
            <button key={b.keyword} onClick={() => removeKeyword(b.keyword)} title={L("اضغط للحذف", "Click to remove")}
              className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20">
              {b.keyword} ✕
            </button>
          ))}
          {blocklist.length === 0 && <p className="text-xs text-ink-400">{L("لا توجد كلمات حظر.", "No block keywords.")}</p>}
        </div>
      </Card>

      <Card className="p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-black text-cream">{L("إخفاء الهوية", "Anonymity")}</h3>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${anonymityQ.status === "success" && (anonymityQ.data as any)?.configured ? "border-emerald-500/40 text-emerald-300" : "border-amber-500/40 text-amber-300"}`}>
            {anonymityQ.status === "success" && (anonymityQ.data as any)?.configured ? L("مضبوط في app_config/anonymity", "Configured in app_config/anonymity") : L("غير مضبوط", "Not configured")}
          </span>
        </div>
        <div className="mb-2 flex flex-wrap gap-2">
          <Button variant={anonDraft.enabled ? undefined : "ghost"} className="!py-1.5 text-[11px]" onClick={() => setAnonDraft({ ...anonDraft, enabled: !anonDraft.enabled })}>{anonDraft.enabled ? L("مفعّل", "Enabled") : L("معطّل", "Disabled")}</Button>
          <Button variant={anonDraft.hide_source_name ? undefined : "ghost"} className="!py-1.5 text-[11px]" onClick={() => setAnonDraft({ ...anonDraft, hide_source_name: !anonDraft.hide_source_name })}>{L("إخفاء اسم المصدر", "Hide source name")}</Button>
          <Button variant={anonDraft.hide_source_url ? undefined : "ghost"} className="!py-1.5 text-[11px]" onClick={() => setAnonDraft({ ...anonDraft, hide_source_url: !anonDraft.hide_source_url })}>{L("إخفاء رابط المصدر", "Hide source URL")}</Button>
        </div>
        <Label>{L("الاسم البديل الظاهر للمستخدم", "Public display label")}</Label>
        <Input value={anonDraft.display_label} onChange={(e) => setAnonDraft({ ...anonDraft, display_label: e.target.value })} />
        <Button className="mt-2 !py-1.5 text-xs" loading={busy === "anon"} onClick={saveAnonymity}>{L("حفظ إعداد إخفاء الهوية", "Save anonymity settings")}</Button>
      </Card>

      <Card className="p-4">
        <h3 className="mb-2 text-sm font-black text-cream">{L("سجل السحب", "Ingest log")}</h3>
        {logs.length === 0 ? (
          <p className="text-xs text-ink-400">{L("لا توجد عمليات سحب بعد.", "No ingest runs yet.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-ink-200">
              <thead className="text-ink-400">
                <tr>
                  <th className="p-1 text-right">run_at</th><th className="p-1">fetched</th><th className="p-1">new</th><th className="p-1">published</th><th className="p-1">pending</th><th className="p-1">rejected</th>
                  <th className="p-1">dup</th><th className="p-1">blocked</th><th className="p-1">tg</th><th className="p-1 text-right">error</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-t border-ink-800">
                    <td className="p-1" dir="ltr">{l.run_at ? new Date(l.run_at).toLocaleString() : "—"}</td>
                    <td className="p-1 text-center">{l.fetched ?? 0}</td>
                    <td className="p-1 text-center">{l.inserted ?? 0}</td>
                    <td className="p-1 text-center">{l.published ?? 0}</td>
                    <td className="p-1 text-center">{l.pending ?? 0}</td>
                    <td className="p-1 text-center">{l.rejected ?? 0}</td>
                    <td className="p-1 text-center">{l.skipped_duplicate ?? 0}</td>
                    <td className="p-1 text-center">{l.blocked ?? 0}</td>
                    <td className="p-1 text-center">{l.telegram_posted ?? 0}/{l.telegram_errors ?? 0}</td>
                    <td className="p-1 text-rose-300" dir="ltr">{l.error || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
