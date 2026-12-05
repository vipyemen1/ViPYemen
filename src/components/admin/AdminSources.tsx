// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
/**
 * 🗂️ إدارة المصادر وإخفاء الهوية (Source Anonymity — القسم ١١)
 *
 * كل ما في هذه البطاقة بيانات داخلية: أسماء المتاجر/الصفحات/الشركات،
 * روابط المصادر الأصلية، وملاحظات المزامنة. لا يخرج أي منها إلى واجهات
 * المنصة أو التطبيق؛ الإشارة العامة الوحيدة هي "يتبع …" وتُفعَّل يدوياً
 * لكل منشور على حدة، والافتراضي هو الإخفاء الكامل.
 */
import { useState } from "react";
import { useAction, useMutation, useQuery } from "@/lib/backendShim";
import {
  EyeOff,
  Link2,
  Loader2,
  Plus,
  Trash2,
  RefreshCw,
  ShieldCheck,
  Search,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";
import { api } from '@/lib/api';
import { Badge, Button, Card, Input, Label, Select } from "@/components/ui";
import { useLang } from "@/lib/i18n";

type SourceRow = {
  _id: string;
  name: string;
  kind: string;
  category?: string;
  url?: string;
  notes?: string;
  active: boolean;
  syncFrequencyMinutes?: number;
  lastSyncAt?: number;
  createdAt: number;
};

type FoundRow = {
  _id: string;
  title: string;
  fullName: string;
  category: string;
  status: string;
  internalSourceRef: string | null;
  sourceUrl: string | null;
  showSourceBadge: boolean;
};

const KIND_LABELS: Record<string, string> = {
  platform: "منصة",
  page: "صفحة",
  store: "متجر",
  company: "شركة",
  whatsapp: "واتساب",
  facebook: "فيسبوك",
  telegram: "تيليجرام",
  other: "أخرى",
};

const CATEGORY_LABELS: Record<string, string> = {
  jobs: "التوظيف",
  real_estate: "العقارات",
  emarket: "التسويق الإلكتروني",
  offers: "العروض",
  all: "كل الأقسام",
};

export function AdminSources({ token }: { token: string }) {
  const { lang } = useLang();
  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);

  const sources = useQuery(api.sources.list, { token }) as SourceRow[] | undefined;
  const status = useQuery(api.sources.getAnonymityStatus, { token }) as
    | {
        sourcesTotal: number;
        sourcesActive: number;
        submissionsBound: number;
        submissionsWithBadge: number;
        adsBound: number;
        offersBound: number;
        publicExposure: number;
      }
    | undefined;

  const createSource = useMutation(api.sources.create);
  const updateSource = useMutation(api.sources.update);
  const removeSource = useMutation(api.sources.remove);
  const attach = useMutation(api.sources.attachToSubmission);
  // 🌐 محرك النسخ الآلي: مزامنة فورية لمصدر واحد أو للمصادر المستحقة كلها.
  const runIngest = useAction(api.ingest.syncNow);
  const engine = useQuery(api.ingest.status, { token }) as
    | {
        adapters: { key: string; label: string; hosts: string[]; category: string }[];
        excluded: { host: string; reason: string }[];
        catalog?: { size: number; auto: number; api: number; manual: number; facebookTokensEnv: string };
        sources: {
          _id: string;
          name: string;
          url?: string;
          adapter: string | null;
          reason: string | null;
          lastSyncAt?: number;
          lastSyncStatus?: string;
          lastFoundCount: number;
          lastAddedCount: number;
          syncFrequencyMinutes: number;
          mode?: "auto" | "api" | "manual";
          secretEnvVar?: string | null;
          notifyChatId?: string | null;
          blockedReason?: string | null;
        }[];
        caps: { perSource: number; perRun: number; visibleDaysWhileListed: number; visibleDaysAfterGone: number };
      }
    | undefined;

  const [name, setName] = useState("");
  const [kind, setKind] = useState("page");
  const [category, setCategory] = useState("all");
  const [url, setUrl] = useState("");
  const [syncMinutes, setSyncMinutes] = useState("0");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [badge, setBadge] = useState<Record<string, boolean>>({});
  // ⚙️ ضبط الأتمتة لكل مصدر: نمط التشغيل + مفتاح الـ API + محادثة إشعار البيع.
  const setAutomation = useMutation(api.sources.setAutomation);
  const [secretDraft, setSecretDraft] = useState<Record<string, string>>({});
  const [chatDraft, setChatDraft] = useState<Record<string, string>>({});

  async function handleAutomation(row: SourceRow, mode?: "auto" | "api" | "manual") {
    setBusy(`auto-${row._id}`);
    setMsg(null);
    try {
      await setAutomation({
        token,
        id: row._id as any,
        mode,
        secretEnvVar: secretDraft[row._id] ?? undefined,
        notifyChatId: chatDraft[row._id] ?? undefined,
      });
      setMsg({ ok: true, text: L(`حُفظت أتمتة «${row.name}».`, `Automation saved for "${row.name}".`) });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  // 🔎 بحث إداري مباشر — يعمل فقط بجملة من حرفين على الأقل (توفيراً للقراءات)
  const found = useQuery(
    api.sources.findSubmissions,
    search.trim().length >= 2 ? { token, search } : "skip",
  ) as FoundRow[] | undefined;

  async function handleCreate() {
    setBusy("create");
    setMsg(null);
    try {
      await createSource({
        token,
        name,
        kind,
        category,
        url: url.trim() || undefined,
        syncFrequencyMinutes: Number(syncMinutes) || 0,
      });
      setMsg({ ok: true, text: L("تمت إضافة المصدر إلى السجل الداخلي.", "Source added to the internal registry.") });
      setName("");
      setUrl("");
      setSyncMinutes("0");
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  async function handleToggle(row: SourceRow) {
    setBusy(row._id);
    setMsg(null);
    try {
      await updateSource({ token, id: row._id as any, active: !row.active });
      setMsg({
        ok: true,
        text: row.active
          ? L(`عُطّل المصدر «${row.name}» — لن تدخل مزامنته.`, `Source "${row.name}" disabled.`)
          : L(`فُعّل المصدر «${row.name}».`, `Source "${row.name}" enabled.`),
      });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  async function handleSync(row: SourceRow, minutes: number) {
    setBusy(row._id);
    setMsg(null);
    try {
      await updateSource({ token, id: row._id as any, syncFrequencyMinutes: minutes });
      setMsg({
        ok: true,
        text: minutes > 0
          ? L(`تكرار مزامنة «${row.name}»: كل ${minutes} دقيقة.`, `Sync frequency for "${row.name}": every ${minutes} min.`)
          : L(`أُوقفت المزامنة الآلية لـ «${row.name}».`, `Automatic sync disabled for "${row.name}".`),
      });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  async function handleRunNow(row: SourceRow) {
    setBusy(`run-${row._id}`);
    setMsg(null);
    try {
      const res = await runIngest({ token, sourceId: row._id as any });
      const first = res.results?.[0];
      setMsg({
        ok: Boolean(first && first.added >= 0),
        text: first
          ? L(
              `«${row.name}»: ${first.found} عنصراً لدى المصدر · ${first.added} جديد · ${first.gone} انتهى · ${first.archived} أُرشف في تيليجرام`,
              `"${row.name}": ${first.found} found · ${first.added} new · ${first.gone} gone · ${first.archived} archived`,
            )
          : L("لم تُنفّذ مزامنة.", "No sync ran."),
      });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  async function handleRunAll() {
    setBusy("run-all");
    setMsg(null);
    try {
      const res = await runIngest({ token });
      const total = (res.results ?? []).reduce(
        (acc: number, r: { added: number }) => acc + r.added,
        0,
      );
      setMsg({
        ok: true,
        text: res.ran === 0
          ? (res.note ?? L("لا مصدر مستحق الآن.", "No source due now."))
          : L(`شُغّلت مزامنة ${res.ran} مصدراً — ${total} منشوراً جديداً.`, `Synced ${res.ran} sources — ${total} new items.`),
      });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  async function handleRemove(row: SourceRow) {
    if (!confirm(L(`حذف المصدر «${row.name}» وفكّ ربط كل منشوراته؟`, `Delete source "${row.name}" and detach all items?`))) return;
    setBusy(row._id);
    setMsg(null);
    try {
      const res = await removeSource({ token, id: row._id as any });
      setMsg({
        ok: true,
        text: L(`حُذف المصدر وفُكّ ربط ${res.detached} عنصراً.`, `Source deleted, ${res.detached} items detached.`),
      });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  async function handleAttach(row: FoundRow) {
    const sourceId = picked[row._id];
    setBusy(row._id);
    setMsg(null);
    try {
      await attach({
        token,
        submissionId: row._id as any,
        sourceId: (sourceId || undefined) as any,
        showSourceBadge: badge[row._id] === true,
      });
      setMsg({
        ok: true,
        text: sourceId
          ? L("رُبط المنشور بمصدره الداخلي — لا يظهر في أي واجهة عامة.", "Item bound to its internal source — hidden from all public views.")
          : L("فُكّ ربط المنشور بمصدره الداخلي.", "Internal source unbound."),
      });
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message ?? String(e) });
    } finally {
      setBusy("");
    }
  }

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-start gap-3">
        <EyeOff className="mt-0.5 h-5 w-5 shrink-0 text-gold-400" />
        <div>
          <h3 className="font-semibold">{L("المصادر وإخفاء الهوية", "Sources & Anonymity")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {L(
              "أسماء المنصات والمتاجر والصفحات مخفية تماماً عن المستخدم النهائي. تظهر هنا وفي أرشيف تيليجرام فقط، ويمكن ربط أي منشور بمصدره أو تعديله أو حذفه في أي وقت.",
              "Platform, store and page names never reach end users. They live here and in the Telegram archive only — bind, edit or clear any item's source at any time.",
            )}
          </p>
        </div>
      </div>

      {status && (
        <div className="mb-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg border border-white/10 bg-white/5 p-2">
            <div className="text-muted-foreground">{L("مصادر", "Sources")}</div>
            <div className="font-semibold">
              {status.sourcesActive}/{status.sourcesTotal}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-white/5 p-2">
            <div className="text-muted-foreground">{L("منشورات مربوطة", "Bound items")}</div>
            <div className="font-semibold">{status.submissionsBound}</div>
          </div>
          <div className="rounded-lg border border-white/10 bg-white/5 p-2">
            <div className="text-muted-foreground">{L("إعلانات/عروض", "Ads / offers")}</div>
            <div className="font-semibold">{status.adsBound + status.offersBound}</div>
          </div>
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2">
            <div className="text-emerald-300">{L("ظاهرة للجمهور", "Public badges")}</div>
            <div className="font-semibold">{status.publicExposure}</div>
          </div>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <Label>{L("اسم المصدر (داخلي)", "Source name (internal)")}</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={L("متجر / صفحة / شركة", "Store / page / company")} />
        </div>
        <div>
          <Label>{L("النوع", "Kind")}</Label>
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            {Object.entries(KIND_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {lang === "ar" ? label : k}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>{L("القسم", "Category")}</Label>
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {lang === "ar" ? label : k}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label>{L("تكرار المزامنة (دقائق، 0 = يدوي)", "Sync frequency (min, 0 = manual)")}</Label>
          <Input
            type="number"
            min={0}
            value={syncMinutes}
            onChange={(e) => setSyncMinutes(e.target.value)}
            placeholder="0"
          />
        </div>
        <div className="sm:col-span-2">
          <Label>{L("الرابط الأصلي (اختياري)", "Original URL (optional)")}</Label>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" dir="ltr" />
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <Button onClick={handleCreate} disabled={busy === "create" || name.trim().length < 2}>
          {busy === "create" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {L("إضافة مصدر", "Add source")}
        </Button>
      </div>

      {msg && (
        <p className={`mt-3 text-xs ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>{msg.text}</p>
      )}

      {/* 🌐 محرك النسخ الآلي — حالة حيّة وتحكم فوري */}
      {engine && (
        <div className="mt-5 rounded-xl border border-white/10 bg-white/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              <RefreshCw className="h-4 w-4 text-gold-400" />
              {L("محرك النسخ الآلي", "Automation engine")}
            </h4>
            <Button
              className="px-2 py-1 text-xs"
              onClick={handleRunAll}
              disabled={busy === "run-all"}
            >
              {busy === "run-all" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {L("مزامنة الآن", "Sync now")}
            </Button>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            {L(
              `كتالوج ${engine.catalog?.size ?? 0} مصدراً: ${engine.catalog?.auto ?? 0} يعمل آلياً الآن · ${engine.catalog?.api ?? 0} جاهز بمجرد إضافة مفتاح API في أسرار المستودع · ${engine.catalog?.manual ?? 0} يدوي/مستثنى لحماية المنصة. يعمل كل ٣٠ دقيقة، حتى ${engine.caps.perSource} عنصراً لكل مصدر، ظهور ${engine.caps.visibleDaysWhileListed} يوماً ما دام الإعلان قائماً و${engine.caps.visibleDaysAfterGone} أيام بعد البيع.`,
              `Catalog of ${engine.catalog?.size ?? 0} sources: ${engine.catalog?.auto ?? 0} live · ${engine.catalog?.api ?? 0} ready once an API key is added · ${engine.catalog?.manual ?? 0} manual/excluded. Every 30 min, up to ${engine.caps.perSource} items per source, ${engine.caps.visibleDaysWhileListed} days while listed, ${engine.caps.visibleDaysAfterGone} after sold.`,
            )}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {engine.adapters.map((a) => (
              <Badge key={a.key} className="border-emerald-500/40 text-[10px] text-emerald-300">
                {a.label}
              </Badge>
            ))}
          </div>
          {engine.excluded.length > 0 && (
            <details className="mt-2 text-[11px] text-muted-foreground">
              <summary className="cursor-pointer">
                {L(
                  `${engine.excluded.length} مصدراً مستثنى من السحب الآلي (حماية من الحظر) — اضغط للأسباب`,
                  `${engine.excluded.length} sources excluded from scraping (ban protection) — click for reasons`,
                )}
              </summary>
              <ul className="mt-1 list-disc space-y-1 pr-5">
                {engine.excluded.map((e) => (
                  <li key={e.host} dir="auto">
                    <b dir="ltr">{e.host}</b>: {e.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <div className="mt-5 space-y-2">
        {sources === undefined && <p className="text-xs text-muted-foreground">{L("جارٍ التحميل…", "Loading…")}</p>}
        {sources?.length === 0 && (
          <p className="text-xs text-muted-foreground">{L("لا مصادر بعد — أضف أول مصدر داخلي.", "No sources yet.")}</p>
        )}
        {sources?.map((row) => (
          <div key={row._id} className="rounded-lg border border-white/10 bg-white/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium">{row.name}</span>
                  <Badge className="text-[10px]">{KIND_LABELS[row.kind] ?? row.kind}</Badge>
                  <Badge className="text-[10px]">{CATEGORY_LABELS[row.category ?? "all"] ?? row.category}</Badge>
                  {row.active ? (
                    <Badge className="border-emerald-500/40 text-[10px] text-emerald-300">{L("نشط", "Active")}</Badge>
                  ) : (
                    <Badge className="border-red-500/40 text-[10px] text-red-300">{L("معطّل", "Disabled")}</Badge>
                  )}
                </div>
                {row.url && (
                  <a
                    href={row.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="mt-1 block truncate text-[11px] text-gold-300/80 hover:underline"
                    dir="ltr"
                  >
                    {row.url}
                  </a>
                )}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {row.syncFrequencyMinutes
                    ? L(`مزامنة كل ${row.syncFrequencyMinutes} دقيقة`, `Sync every ${row.syncFrequencyMinutes} min`)
                    : L("مزامنة يدوية", "Manual sync")}
                </p>
                {engine?.sources.find((s) => s._id === row._id)?.lastSyncStatus && (
                  <p className="mt-1 text-[11px] text-emerald-400/90">
                    {engine.sources.find((s) => s._id === row._id)?.lastSyncStatus}
                  </p>
                )}
                {engine?.sources.find((s) => s._id === row._id)?.reason && (
                  <p className="mt-1 text-[11px] text-amber-400/90">
                    ⏸️ {engine.sources.find((s) => s._id === row._id)?.reason}
                  </p>
                )}
                {/* ⚙️ أتمتة المصدر: يعمل الآن / جاهز بمجرد إضافة المفتاح / يدوي */}
                {(() => {
                  const meta = engine?.sources.find((s) => s._id === row._id);
                  if (!meta) return null;
                  const mode = meta.mode ?? "manual";
                  const label =
                    mode === "auto"
                      ? L("🌐 يعمل آلياً الآن", "Live automation")
                      : mode === "api"
                        ? L(`🔑 جاهز بمجرد إضافة ${meta.secretEnvVar ?? "المفتاح"}`, `Ready once ${meta.secretEnvVar ?? "key"} is set`)
                        : L("✋ يدوي (أضف عرضك)", "Manual");
                  return (
                    <div className="mt-2 space-y-1.5 rounded-md border border-white/10 bg-black/20 p-2">
                      <p className="text-[11px] text-sky-300/90">{label}</p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Input
                          value={secretDraft[row._id] ?? meta.secretEnvVar ?? ""}
                          onChange={(e) => setSecretDraft((p) => ({ ...p, [row._id]: e.target.value }))}
                          placeholder={L("اسم متغير المفتاح (مثال FACEBOOK_PAGE_TOKENS)", "Secret env var name")}
                          className="h-7 max-w-[240px] text-[11px]"
                          dir="ltr"
                        />
                        <Input
                          value={chatDraft[row._id] ?? meta.notifyChatId ?? ""}
                          onChange={(e) => setChatDraft((p) => ({ ...p, [row._id]: e.target.value }))}
                          placeholder={L("إشعار البيع: @chat أو ID", "Sold notice chat")}
                          className="h-7 max-w-[200px] text-[11px]"
                          dir="ltr"
                        />
                        <Button
                          className="h-7 px-2 py-0 text-[11px]"
                          onClick={() => handleAutomation(row)}
                          disabled={busy === `auto-${row._id}`}
                        >
                          {busy === `auto-${row._id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : L("حفظ", "Save")}
                        </Button>
                      </div>
                    </div>
                  );
                })()}
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  className="px-2 py-1 text-xs"
                  onClick={() => handleRunNow(row)}
                  disabled={busy === `run-${row._id}` || !row.url}
                  title={L("سحب فوري من هذا المصدر", "Fetch from this source now")}
                >
                  {busy === `run-${row._id}` ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4 text-emerald-400" />
                  )}
                </Button>
                <Button
                  variant="ghost"
                  className="px-2 py-1 text-[10px]"
                  onClick={() => handleSync(row, row.syncFrequencyMinutes ? 0 : 180)}
                  disabled={busy === row._id}
                  title={L("تبديل تكرار المزامنة الآلية (٣ ساعات / يدوي)", "Toggle automatic frequency (3h / manual)")}
                >
                  ⏱
                </Button>
                <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => handleToggle(row)} disabled={busy === row._id}>
                  {row.active ? <ToggleRight className="h-4 w-4 text-emerald-400" /> : <ToggleLeft className="h-4 w-4" />}
                </Button>
                <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => handleRemove(row)} disabled={busy === row._id}>
                  <Trash2 className="h-4 w-4 text-red-400" />
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 border-t border-white/10 pt-4">
        <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <Link2 className="h-4 w-4 text-gold-400" />
          {L("ربط منشور بمصدره الداخلي", "Bind an item to its internal source")}
        </h4>
        <p className="mb-2 text-[11px] text-muted-foreground">
          {L(
            "الربط داخلي بالكامل. فعّل «إظهار الإشارة» فقط إذا أردت أن يظهر «يتبع …» للجمهور.",
            "Binding stays internal. Enable the badge only if you want a public “belongs to …” line.",
          )}
        </p>
        <div className="relative">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={L("ابحث بالعنوان أو الاسم أو الهاتف (حرفان على الأقل)", "Search title, name or phone (min 2 chars)")}
            className="pr-9"
          />
        </div>

        {search.trim().length >= 2 && (
          <div className="mt-3 space-y-2">
            {found === undefined && <p className="text-xs text-muted-foreground">{L("جارٍ البحث…", "Searching…")}</p>}
            {found?.length === 0 && <p className="text-xs text-muted-foreground">{L("لا نتائج.", "No results.")}</p>}
            {found?.map((row) => (
              <div key={row._id} className="rounded-lg border border-white/10 bg-white/5 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{row.title}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {row.fullName} · {CATEGORY_LABELS[row.category] ?? row.category} · {row.status}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px]">
                      {row.internalSourceRef ? (
                        <Badge className="border-gold-500/40 text-[10px] text-gold-300">
                          {L("المصدر", "Source")}: {row.internalSourceRef}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">{L("بلا مصدر", "No source")}</span>
                      )}
                      {row.showSourceBadge && (
                        <Badge className="text-[10px] text-emerald-300">{L("إشارة ظاهرة", "Public badge")}</Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={picked[row._id] ?? ""}
                      onChange={(e) => setPicked((p) => ({ ...p, [row._id]: e.target.value }))}
                      className="w-40"
                    >
                      <option value="">{L("— اختر مصدراً —", "— pick source —")}</option>
                      {sources
                        ?.filter((s) => s.active)
                        .map((s) => (
                          <option key={s._id} value={s._id}>
                            {s.name}
                          </option>
                        ))}
                    </Select>
                    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={badge[row._id] === true}
                        onChange={(e) => setBadge((b) => ({ ...b, [row._id]: e.target.checked }))}
                      />
                      {L("إظهار الإشارة", "Show badge")}
                    </label>
                    <Button
                      className="px-2 py-1 text-xs"
                      onClick={() => handleAttach(row)}
                      disabled={busy === row._id || !picked[row._id]}
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {L("ربط", "Bind")}
                    </Button>
                    <Button
                      className="px-2 py-1 text-xs"
                      variant="ghost"
                      onClick={() => {
                        setPicked((p) => ({ ...p, [row._id]: "" }));
                        void handleAttach(row);
                      }}
                      disabled={busy === row._id || !row.internalSourceRef}
                    >
                      {L("فكّ الربط", "Unbind")}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="mt-4 flex items-start gap-2 text-[11px] text-emerald-300/90">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {L(
            "مضمون تقنياً: حقول المصدر غير موجودة في أي إسقاط عام (قائمة بيضاء)، ويفحص CI عدم تسرّبها عند كل دفعة.",
            "Enforced in code: source fields are absent from every public projection (allow-list), and CI checks for leaks on each push.",
          )}
        </p>
      </div>
    </Card>
  );
}
