// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@/lib/backendShim";
import {
  Inbox,
  Search,
  MessageCircle,
  Phone,
  MapPin,
  Mail,
  Handshake,
  CheckCircle2,
  XCircle,
  StickyNote,
  Trash2,
  Copy,
  Check,
  ArrowLeftRight,
  UserRound,
  Store,
  ExternalLink,
  Clock,
} from "lucide-react";
import { api } from '@/lib/api';
import { Badge, EmptyState, Input, Modal, Select, Spinner, Textarea } from "@/components/ui";
import { getCategory } from "@/lib/categories";
import { formatDateTime, whatsappLink, cn } from "@/lib/utils";

const STATUS_META: Record<string, { label: string; cls: string }> = {
  new: { label: "جديد", cls: "border-gold-500/40 bg-gold-500/10 text-gold-300" },
  contacted: { label: "تم التواصل", cls: "border-sky-500/40 bg-sky-500/10 text-sky-300" },
  linked: { label: "تم الربط", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  closed: { label: "مُغلق", cls: "border-ink-600/60 bg-ink-800/60 text-ink-300" },
  declined: { label: "مرفوض", cls: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
};

const STATUS_FILTERS = [
  { value: "all", label: "الكل" },
  { value: "new", label: "جديد" },
  { value: "contacted", label: "تم التواصل" },
  { value: "linked", label: "تم الربط" },
  { value: "closed", label: "مُغلق" },
];

function meta(status: string) {
  return STATUS_META[status] ?? STATUS_META.new;
}

/** رسالة واتساب إلى صاحب الإعلان تنقل بيانات طالب الخدمة كاملة. */
function toAdvertiserMessage(r: any): string {
  return (
    `مرحباً ${r.advertiserName}، معك فريق ViP Yemen.\n` +
    `بخصوص إعلانك: «${r.submissionTitle}»\n` +
    `لدينا عميل مهتم فعلاً:\n` +
    `• الاسم: ${r.requesterName}\n` +
    `• الهاتف: ${r.requesterPhone}\n` +
    (r.requesterNote ? `• ملاحظته: ${r.requesterNote}\n` : "") +
    `نربطكما الآن للاتفاق مباشرة. يُرجى تأكيد توفّر الإعلان.`
  );
}

/** رسالة واتساب إلى الطالب تنقل بيانات المعلن وموقعه (الربط الفعلي). */
function toRequesterMessage(r: any): string {
  return (
    `مرحباً ${r.requesterName}، معك فريق ViP Yemen بخصوص طلبك على «${r.submissionTitle}».\n` +
    `بيانات المعلن:\n` +
    `• الاسم: ${r.advertiserName}\n` +
    `• الهاتف: ${r.advertiserPhone}\n` +
    (r.advertiserAddress ? `• العنوان: ${r.advertiserAddress}\n` : "") +
    (r.advertiserLocation ? `• المنطقة: ${r.advertiserLocation}\n` : "") +
    `تم ربطك مباشرةً بصاحب الإعلان — بالتوفيق، ونحن لمتابعة أي تفاصيل.`
  );
}

export function AdminRequests({ token }: { token: string }) {
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<any>(null);
  const [noteText, setNoteText] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  const stats = useQuery(api.requests.stats, { token });
  const rows = useQuery(api.requests.list, {
    token,
    status: status === "all" ? undefined : status,
    category: category === "all" ? undefined : category,
    search: search.trim() || undefined,
  });

  const setStatusMut = useMutation(api.requests.setStatus);
  const addNoteMut = useMutation(api.requests.addNote);
  const removeMut = useMutation(api.requests.remove);

  const categories = useMemo(
    () => ["jobs", "real_estate", "emarket", "software"].map((key) => ({ key, label: getCategory(key).shortLabel })),
    []
  );

  async function act(r: any, next: string, opts?: { method?: string; note?: string }) {
    setBusyId(r._id);
    try {
      await setStatusMut({
        token,
        id: r._id,
        status: next,
        linkMethod: opts?.method,
        note: opts?.note,
      });
    } catch (err: any) {
      alert(err?.message ?? "تعذّر تحديث الطلب");
    } finally {
      setBusyId(null);
    }
  }

  /** ربط الطالب بالمعلن: تفتح محادثة المعلن برسالة تحمل بيانات الطالب ثم تُسجَّل الحالة. */
  async function linkWithAdvertiser(r: any) {
    window.open(whatsappLink(r.advertiserPhone, toAdvertiserMessage(r)), "_blank", "noopener");
    await act(r, "linked", {
      method: "whatsapp",
      note: "تم ربط طالب الخدمة بالمعلن وفتح محادثة واتساب تحمل بيانات الطالب.",
    });
  }

  /** إرسال بيانات المعلن للطالب — إتمام الربط من الجهة الأخرى. */
  async function sendAdvertiserToRequester(r: any) {
    window.open(whatsappLink(r.requesterPhone, toRequesterMessage(r)), "_blank", "noopener");
    await act(r, "linked", {
      method: "whatsapp",
      note: "أُرسلت بيانات المعلن وموقعه إلى الطالب عبر واتساب.",
    });
  }

  async function copyPhone(phone: string, key: string) {
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(key);
      setTimeout(() => setCopied((v) => (v === key ? null : v)), 1500);
    } catch {
      /* المتصفح قد يمنع النسخ — الرقم ظاهر ويمكن تحديده يدوياً */
    }
  }

  async function saveNote() {
    if (!noteFor) return;
    setBusyId(noteFor._id);
    try {
      await addNoteMut({ token, id: noteFor._id, text: noteText.trim() });
      setNoteFor(null);
      setNoteText("");
    } catch (err: any) {
      alert(err?.message ?? "تعذّر حفظ الملاحظة");
    } finally {
      setBusyId(null);
    }
  }

  async function removeRequest(r: any) {
    if (!confirm("حذف هذا الطلب نهائياً من السجل؟")) return;
    setBusyId(r._id);
    try {
      await removeMut({ token, id: r._id });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* عدّادات الحالات */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { key: "pending", label: "طلبات جديدة", value: stats?.pending ?? 0, tone: "text-gold-300" },
          { key: "contacted", label: "تم التواصل", value: stats?.contacted ?? 0, tone: "text-sky-300" },
          { key: "linked", label: "تم الربط", value: stats?.linked ?? 0, tone: "text-emerald-300" },
          { key: "closed", label: "مغلقة", value: (stats?.closed ?? 0) + (stats?.declined ?? 0), tone: "text-ink-200" },
        ].map((s) => (
          <div key={s.key} className="card-surface px-3 py-2.5">
            <p className="text-[10px] font-bold text-ink-400">{s.label}</p>
            <p className={cn("mt-0.5 text-xl font-black", s.tone)}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* الفلاتر */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.value}
              onClick={() => setStatus(s.value)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                status === s.value
                  ? "bg-gold-500 text-ink-950"
                  : "border border-ink-600/60 text-ink-300 hover:border-gold-500/50"
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="!w-auto">
            <option value="all">كل الأقسام</option>
            {categories.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </Select>
          <div className="relative">
            <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث: طالب / معلن / إعلان / هاتف..."
              className="!pr-9"
            />
          </div>
        </div>
      </div>

      {!rows ? (
        <div className="flex justify-center py-16 text-gold-400">
          <Spinner className="h-8 w-8" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="لا توجد طلبات عملاء بعد"
          hint="يظهر هنا كل زائر يضغط «أنا أطلب هذا» على أي إعلان منشور — مع بيانات المعلن كاملة للربط الفوري."
        />
      ) : (
        <div className="space-y-3">
          {(rows as any[]).map((r) => {
            const cat = getCategory(r.category);
            const st = meta(r.status);
            const linked = r.status === "linked";
            return (
              <div key={r._id} className="card-surface overflow-hidden">
                {/* رأس الطلب */}
                <div className="flex flex-wrap items-center gap-2 border-b border-ink-700/50 px-4 py-2.5">
                  <Badge className={st.cls}>
                    <Clock className="h-3 w-3" />
                    {st.label}
                  </Badge>
                  <span className="text-[11px] font-bold text-ink-300">{formatDateTime(r.createdAt)}</span>
                  <Badge className="border-ink-600/60 bg-ink-800/60 text-[10px] text-ink-300">{cat.shortLabel}</Badge>
                  {r.price !== undefined && (
                    <Badge className="border-gold-500/30 bg-gold-500/10 text-gold-300">
                      {r.price.toLocaleString("ar-YE")} {r.currency ?? "YER"}
                    </Badge>
                  )}
                  {r.channel && (
                    <span className="text-[10px] font-semibold text-ink-500">
                      {r.channel === "web" ? "من الموقع" : r.channel === "native" ? "من التطبيق" : r.channel === "legacy" ? "تطبيق سابق" : r.channel}
                    </span>
                  )}
                  {r.handledBy && (
                    <span className="text-[10px] font-semibold text-ink-500">آخر متابعة: {r.handledBy}</span>
                  )}
                  <span className="mr-auto truncate text-xs font-extrabold text-cream">{r.submissionTitle}</span>
                </div>

                {/* طرفا العلاقة: الطالب ← → المعلن */}
                <div className="grid gap-0 md:grid-cols-[1fr_auto_1fr]">
                  {/* طالب الخدمة/السلعة */}
                  <div className="space-y-2 p-4">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-300">
                        <UserRound className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-wide text-ink-400">طالب الخدمة</p>
                        <p className="text-sm font-extrabold text-cream">{r.requesterName}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs" dir="ltr">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-gold-400" />
                      <a href={`tel:${r.requesterPhone}`} className="font-bold text-cream hover:text-gold-300">{r.requesterPhone}</a>
                      <button
                        onClick={() => copyPhone(r.requesterPhone, `req-${r._id}`)}
                        className="rounded p-1 text-ink-400 hover:text-gold-300"
                        title="نسخ الرقم"
                      >
                        {copied === `req-${r._id}` ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    {r.requesterNote && (
                      <p className="rounded-lg border border-ink-700/60 bg-ink-950/40 px-2.5 py-2 text-[11px] leading-relaxed text-ink-200">
                        «{r.requesterNote}»
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      <a
                        href={whatsappLink(r.requesterPhone, toRequesterMessage(r))}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => !linked && act(r, "linked", { method: "whatsapp", note: "أُرسلت بيانات المعلن إلى الطالب عبر واتساب من لوحة التحكم." })}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#25d366]/15 px-2.5 py-1.5 text-[11px] font-black text-[#4ade80] hover:bg-[#25d366]/25"
                        title="مراسلة الطالب على واتساب مع بيانات المعلن"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        واتساب الطالب
                      </a>
                      <button
                        onClick={() => act(r, "contacted", { note: "تم التواصل مع الطالب." })}
                        disabled={busyId === r._id}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        تم التواصل
                      </button>
                    </div>
                  </div>

                  {/* وصلة الربط */}
                  <div className="flex items-center justify-center border-y border-dashed border-ink-700/60 px-3 py-1 md:border-x md:border-y-0 md:py-0">
                    <span
                      className={cn(
                        "flex h-9 w-9 items-center justify-center rounded-full border",
                        linked
                          ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                          : "border-ink-600/60 bg-ink-800/60 text-ink-400"
                      )}
                      title={linked ? `تم الربط ${formatDateTime(r.linkedAt)}` : "لم يتم الربط بعد"}
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                    </span>
                  </div>

                  {/* المعلن */}
                  <div className="space-y-2 p-4">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-gold-500/30 bg-gold-500/10 text-gold-300">
                        <Store className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-wide text-ink-400">صاحب الإعلان</p>
                        <p className="text-sm font-extrabold text-cream">{r.advertiserName}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs" dir="ltr">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-gold-400" />
                      <a href={`tel:${r.advertiserPhone}`} className="font-bold text-cream hover:text-gold-300">{r.advertiserPhone}</a>
                      <button
                        onClick={() => copyPhone(r.advertiserPhone, `adv-${r._id}`)}
                        className="rounded p-1 text-ink-400 hover:text-gold-300"
                        title="نسخ الرقم"
                      >
                        {copied === `adv-${r._id}` ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    {(r.advertiserAddress || r.advertiserLocation) && (
                      <p className="flex items-start gap-1.5 text-[11px] text-ink-300">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-400" />
                        {[r.advertiserLocation, r.advertiserAddress].filter(Boolean).join(" — ")}
                      </p>
                    )}
                    {r.advertiserEmail && (
                      <p className="flex items-center gap-1.5 text-[11px] text-ink-300" dir="ltr">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-gold-400" />
                        {r.advertiserEmail}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() => linkWithAdvertiser(r)}
                        disabled={busyId === r._id}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-black transition-colors disabled:opacity-50",
                          linked
                            ? "border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                            : "bg-gold-500 text-ink-950 hover:bg-gold-400"
                        )}
                        title="فتح واتساب المعلن برسالة تحمل بيانات الطالب وتسجيل الربط"
                      >
                        <Handshake className="h-3.5 w-3.5" />
                        {linked ? "ربط مرة أخرى" : "ربط الطالب بالمعلن"}
                      </button>
                      <a
                        href={whatsappLink(r.advertiserPhone, toAdvertiserMessage(r))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#25d366]/15 px-2.5 py-1.5 text-[11px] font-black text-[#4ade80] hover:bg-[#25d366]/25"
                        title="واتساب المعلن بلا تغيير للحالة"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        واتساب المعلن
                      </a>
                      <button
                        onClick={() => sendAdvertiserToRequester(r)}
                        disabled={busyId === r._id}
                        className="inline-flex items-center gap-1 rounded-lg border border-ink-600/60 px-2.5 py-1.5 text-[11px] font-bold text-ink-200 hover:border-gold-500/50 hover:text-gold-300 disabled:opacity-50"
                        title="إرسال بيانات المعلن وموقعه إلى الطالب عبر واتساب"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        بيانات المعلن للطالب
                      </button>
                    </div>
                  </div>
                </div>

                {/* بقية إعلانات المعلن — الربط بالمالك الرئيسي */}
                {r.advertiserListings?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-ink-700/50 bg-gold-500/[0.03] px-4 py-2">
                    <span className="text-[10px] font-black text-ink-400">إعلانات أخرى لنفس المعلن:</span>
                    {r.advertiserListings.map((l: any) => (
                      <span key={l._id} className="chip !text-[10px]">
                        {l.title.slice(0, 40)}
                        {l.status === "sold" ? " · تم البيع" : ""}
                      </span>
                    ))}
                  </div>
                )}

                {/* أدوات الإدارة */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-ink-700/50 px-4 py-2.5">
                  <button
                    onClick={() => {
                      setNoteFor(r);
                      setNoteText("");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-ink-600/60 px-2.5 py-1.5 text-[11px] font-bold text-ink-200 hover:border-gold-500/50 hover:text-gold-300"
                  >
                    <StickyNote className="h-3.5 w-3.5" />
                    ملاحظة متابعة
                  </button>
                  <a
                    href={`/${r.category === "real_estate" ? "real-estate" : r.category}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-ink-600/60 px-2.5 py-1.5 text-[11px] font-bold text-ink-300 hover:border-gold-500/50 hover:text-gold-300"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    القسم على المنصة
                  </a>
                  <button
                    onClick={() => act(r, "closed", { note: "أُغلق الطلب بعد إتمام المتابعة." })}
                    disabled={busyId === r._id}
                    className="inline-flex items-center gap-1 rounded-lg border border-ink-600/60 px-2.5 py-1.5 text-[11px] font-bold text-ink-300 hover:border-gold-500/50 disabled:opacity-50"
                  >
                    إغلاق
                  </button>
                  <button
                    onClick={() => act(r, "declined", { note: "رُفض الطلب من الإدارة." })}
                    disabled={busyId === r._id}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    رفض
                  </button>
                  <button
                    onClick={() => removeRequest(r)}
                    disabled={busyId === r._id}
                    className="mr-auto inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"
                    title="حذف الطلب"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* سجل الملاحظات */}
                {r.notes?.length > 0 && (
                  <div className="space-y-1 border-t border-ink-700/50 bg-ink-950/30 px-4 py-2.5">
                    {[...r.notes]
                      .reverse()
                      .slice(0, 4)
                      .map((n: any, i: number) => (
                        <p key={i} className="text-[10.5px] leading-relaxed text-ink-300">
                          <span className="font-black text-gold-400">{n.by}</span>
                          <span className="text-ink-500"> · {formatDateTime(n.at)} · </span>
                          {n.text}
                        </p>
                      ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={!!noteFor} onClose={() => setNoteFor(null)} title="ملاحظة متابعة">
        <p className="mb-2 text-xs text-ink-300">
          {noteFor ? `الطلب: ${noteFor.requesterName} — «${noteFor.submissionTitle}»` : ""}
        </p>
        <Textarea
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          rows={4}
          placeholder="ماذا جرى في المتابعة؟ (مثال: تحدثت مع المعلن، سيحضر غداً…)"
        />
        <div className="mt-3 flex items-center justify-end gap-2">
          <button onClick={() => setNoteFor(null)} className="btn-ghost text-xs">
            إلغاء
          </button>
          <button
            onClick={saveNote}
            disabled={noteText.trim().length < 2 || busyId === noteFor?._id}
            className="btn-gold text-xs disabled:opacity-50"
          >
            حفظ الملاحظة
          </button>
        </div>
      </Modal>
    </div>
  );
}
