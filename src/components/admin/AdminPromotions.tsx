// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
import { useMemo, useState } from "react";
import { AdminListingsControl } from "./AdminListingsControl";
import { useAction, useMutation, useQuery } from "@/lib/backendShim";
import {
  Building2,
  CheckCircle2,
  Copy,
  Check,
  Handshake,
  Inbox,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  Store,
  UserRound,
  Pencil,
  Mail,
  Clock,
  ShieldCheck,
  XCircle,
  ExternalLink,
  BadgeCheck,
  FileDown,
  CheckCheck,
  Archive,
} from "lucide-react";
import { api } from '@/lib/api';
import { Badge, Button, Card, EmptyState, Input, Modal, Spinner } from "@/components/ui";
import { downloadContractPdf } from "@/lib/contractPdf";
import { getCategory } from "@/lib/categories";
import { cn, formatDateTime, formatPrice, whatsappLink } from "@/lib/utils";

interface Publisher {
  phone: string;
  name: string;
  email?: string;
  address?: string;
  location?: string;
  activity: string;
  sections: string[];
  listings: number;
  requests: number;
  newRequests: number;
  lastRequestAt?: number;
}

interface CustomerRequest {
  _id: string;
  requesterName: string;
  requesterPhone: string;
  requesterNote?: string;
  status: string;
  createdAt: number;
  linkedAt?: number;
  handledBy?: string;
}

interface PublisherContact {
  name: string;
  phones: string[];
  whatsapp?: string;
  email?: string;
  address?: string;
  location?: string;
  capturedFrom?: string;
  capturedAt?: number;
  evidenceUrl?: string;
}

interface ListingVerification {
  state: string;
  attempts: number;
  lastContactAt?: number;
  confirmedAt?: number;
  confirmedBy?: string;
  method?: string;
  note?: string;
  nextCheckAt?: number;
  graceUntil?: number;
  history: Array<{ at?: number; action?: string; by?: string; note?: string }>;
}

interface ContractSummary {
  _id: string;
  title: string;
  beneficiaryName: string;
  phone: string;
  amount: number;
  commission: number;
  currency: string;
  signature: string;
  signatureType: string;
  fingerprint?: { mode: string; credentialId?: string; verified: boolean };
  receiptNo?: string;
  serviceType?: string;
  commitmentText?: string;
  voiceDurationMs?: number;
  status: string;
  signedAt?: number;
  paidAt?: number;
  createdAt: number;
}

interface ContactMessage {
  _id: string;
  name: string;
  phone: string;
  message: string;
  channel?: string;
  status: string;
  createdAt: number;
}

interface Listing {
  kind: "ad" | "offer";
  _id: string;
  title: string;
  category: string;
  type: string;
  status: string;
  price?: number;
  currency?: string;
  createdAt: number;
  publishedAt?: number;
  liveUntil?: number;
  publisher: Publisher;
  contact: PublisherContact;
  verification: ListingVerification;
  contract?: ContractSummary;
  requestsTotal: number;
  requestsNew: number;
  requests: CustomerRequest[];
}

interface BoardData {
  stats: {
    listed: number;
    ads: number;
    publishedAds: number;
    offers: number;
    publishers: number;
    requests: number;
    newRequests: number;
    pendingPublishers: number;
    verified: number;
    needVerification: number;
    recheck: number;
    unavailable: number;
  };
  publishers: Publisher[];
  listings: Listing[];
}

const SECTIONS = [
  { key: "all", label: "كل الأقسام" },
  { key: "jobs", label: "التوظيف" },
  { key: "real_estate", label: "العقارات" },
  { key: "emarket", label: "التسويق الإلكتروني" },
  { key: "software", label: "البرمجيات" },
  { key: "offers", label: "العروض الترويجية" },
  { key: "ads", label: "الإعلانات الترويجية" },
];

const VERIFY_META: Record<string, { label: string; cls: string }> = {
  pending: { label: "بانتظار التوثيق", cls: "border-amber-500/40 bg-amber-500/10 text-amber-300" },
  contacted: { label: "تم التواصل", cls: "border-sky-500/40 bg-sky-500/10 text-sky-300" },
  confirmed: { label: "موثّق ومتوفّر", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  recheck: { label: "يلزم إعادة تأكيد", cls: "border-orange-500/40 bg-orange-500/10 text-orange-300" },
  expired: { label: "انتهى توثيقه — مخفي", cls: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
  unavailable: { label: "غير متوفر — مخفي", cls: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
};

function verifyMeta(state: string) {
  return VERIFY_META[state] ?? VERIFY_META.pending;
}

const CAPTURE_LABEL: Record<string, string> = {
  source_ad: "مستخرجة آلياً من الإعلان الأصلي",
  client_form: "من استمارة العميل",
  admin_edit: "مصحّحة يدوياً من الإدارة",
  platform: "بيانات المنصة",
};

const VERIFY_FILTERS = [
  { key: "all", label: "الكل" },
  { key: "pending", label: "بانتظار التوثيق" },
  { key: "confirmed", label: "موثّقة" },
  { key: "unavailable", label: "غير متوفرة" },
];

const METHOD_LABEL: Record<string, string> = {
  whatsapp: "واتساب",
  call: "اتصال هاتفي",
  email: "بريد إلكتروني",
  visit: "زيارة ميدانية",
  source_reply: "رد المصدر",
};

const STATUS_META: Record<string, { label: string; cls: string }> = {
  new: { label: "جديد", cls: "border-gold-500/40 bg-gold-500/10 text-gold-300" },
  contacted: { label: "تم التواصل", cls: "border-sky-500/40 bg-sky-500/10 text-sky-300" },
  linked: { label: "تم التوجيه", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  closed: { label: "مُغلق", cls: "border-ink-600/60 bg-ink-800/60 text-ink-300" },
  declined: { label: "مرفوض", cls: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
};

function statusMeta(status: string) {
  return STATUS_META[status] ?? STATUS_META.new;
}

function sectionLabel(key: string) {
  if (key === "offers") return "العروض الترويجية";
  try {
    return getCategory(key).shortLabel;
  } catch {
    return key;
  }
}

/** رسالة التوجيه إلى جهة النشر الرئيسية — تحمل بيانات العميل وطلب الإعلان. */
function toPublisherMessage(item: Listing, req: CustomerRequest): string {
  return (
    `مرحباً ${item.contact.name}، معك فريق ViP Yemen.\n` +
    `لدينا عميل من طرفنا يريد هذا ${item.kind === "offer" ? "العرض" : "الإعلان"}: «${item.title}»\n` +
    `• اسم العميل: ${req.requesterName}\n` +
    `• هاتفه: ${req.requesterPhone}\n` +
    (req.requesterNote ? `• ملاحظته: ${req.requesterNote}\n` : "") +
    `نوجّهه إليكم مباشرةً الآن — يُرجى تأكيد توفّر ${item.kind === "offer" ? "العرض" : "الإعلان"} وسعر البيع النهائي.\n` +
    `— إدارة الإعلانات والعروض · ViP Yemen`
  );
}

/** رسالة الإدارة إلى العميل تحمل بيانات جهة النشر كاملة. */
function toCustomerMessage(item: Listing, req: CustomerRequest): string {
  return (
    `مرحباً ${req.requesterName}، معك إدارة الإعلانات والعروض في ViP Yemen بخصوص «${item.title}».\n` +
    `جهة النشر الرئيسية:\n` +
    `• الاسم: ${item.contact.name}\n` +
    `• النشاط: ${sectionLabel(item.publisher.activity === "offers" ? "offers" : item.publisher.activity)}\n` +
    `• الهاتف: ${(Array.isArray(item?.contact?.phones) ? item.contact.phones : []).join(" / ") || "—"}\n` +
    (item.contact.email ? `• البريد: ${item.contact.email}\n` : "") +
    (item.contact.address ? `• العنوان: ${item.contact.address}\n` : "") +
    (item.contact.location ? `• المنطقة: ${item.contact.location}\n` : "") +
    `تم توجيهك إليها مباشرةً، ونبقى معك لمتابعة أي تفاصيل حتى إتمام الاتفاق.`
  );
}

function waLink(phone: string, text: string) {
  return whatsappLink(phone, text);
}

export function AdminPromotions({ token }: { readonly token: string }) {
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editFor, setEditFor] = useState<Listing | null>(null);
  const [form, setForm] = useState({ name: "", phones: "", whatsapp: "", email: "", address: "" });
  const [verifyFilter, setVerifyFilter] = useState("all");
  const [verifyFor, setVerifyFor] = useState<Listing | null>(null);
  const [verifyForm, setVerifyForm] = useState({ method: "whatsapp", note: "", days: 45 });
  const [messageFilter, setMessageFilter] = useState("new");
  const [messageBusy, setMessageBusy] = useState<string | null>(null);
  const [pullBusy, setPullBusy] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [lastPull, setLastPull] = useState<string | null>(null);
  const [pulledCount, setPulledCount] = useState(0);
  const [publishedCount, setPublishedCount] = useState(0);
  const [lastMsgId, setLastMsgId] = useState<number | null>(null);
  const [promoTgError, setPromoTgError] = useState('');
  const runIngest = useAction(api.ingest.syncNow);
  const publishManual = useAction(api.channels.publishManual);

  const data = useQuery(api.promotions.board, {
    token,
    category: category === "all" ? undefined : category,
    search: search.trim() || undefined,
    verification: verifyFilter === "all" ? undefined : verifyFilter,
  }) as BoardData | undefined;

  const allMessages = useQuery(api.requests.listContactMessages, { token }) as
    | ContactMessage[]
    | undefined;
  const messages = useMemo(
    () =>
      (Array.isArray(allMessages) ? allMessages : []).filter(
        (m) => messageFilter === "all" || m.status === messageFilter
      ),
    [allMessages, messageFilter]
  );
  const setMessageStatus = useMutation(api.requests.setContactMessageStatus);
  const markForwarded = useMutation(api.promotions.markForwarded);
  const replyToCustomer = useMutation(api.promotions.replyToCustomer);
  const savePublisher = useMutation(api.promotions.savePublisher);
  const recordVerification = useMutation(api.promotions.recordVerification);
  const runSweep = useMutation(api.promotions.runVerificationSweep);

  const grouped = useMemo(() => {
    const out = new Map<string, Listing[]>();
    for (const item of (Array.isArray(data?.listings) ? data.listings : [])) {
      const arr = out.get(item.category) ?? [];
      arr.push(item);
      out.set(item.category, arr);
    }
    return [...out.entries()];
  }, [data?.listings]);

  async function copy(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      /* المتصفح قد يمنع النسخ — الرابط المباشر يبقى متاحاً */
    }
  }

  async function forward(item: Listing, req: CustomerRequest) {
    window.open(waLink(item.publisher.phone, toPublisherMessage(item, req)), "_blank", "noopener");
    setBusy(req._id);
    try {
      await markForwarded({ token, requestId: req._id as never, method: "whatsapp" });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "تعذّر تسجيل التوجيه");
    } finally {
      setBusy(null);
    }
  }

  async function replyCustomer(item: Listing, req: CustomerRequest) {
    window.open(waLink(req.requesterPhone, toCustomerMessage(item, req)), "_blank", "noopener");
    setBusy(req._id);
    try {
      await replyToCustomer({
        token,
        requestId: req._id as never,
        text: `أُرسلت بيانات جهة النشر إلى العميل ${req.requesterName} عبر واتساب.`,
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "تعذّر تسجيل الرد");
    } finally {
      setBusy(null);
    }
  }

  function openEdit(item: Listing) {
    setEditFor(item);
    setForm({
      name: item.contact.name,
      phones: (Array.isArray(item?.contact?.phones) ? item.contact.phones : []).join(", "),
      whatsapp: item.contact.whatsapp ?? "",
      email: item.contact.email ?? "",
      address: item.contact.address ?? "",
    });
  }

  async function saveEdit() {
    if (!editFor) return;
    setBusy(editFor._id);
    try {
      await savePublisher({
        token,
        kind: editFor.kind,
        id: editFor._id,
        name: form.name.trim(),
        phones: form.phones.trim(),
        whatsapp: form.whatsapp.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
      });
      setEditFor(null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "تعذّر حفظ بيانات الناشر");
    } finally {
      setBusy(null);
    }
  }

  async function logContact(item: Listing) {
    setBusy(item._id);
    try {
      await recordVerification({
        token,
        kind: item.kind,
        id: item._id,
        action: "contact",
        method: "whatsapp",
        note: "تم التواصل مع جهة النشر وتسجيل المحاولة.",
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "تعذّر تسجيل التواصل");
    } finally {
      setBusy(null);
    }
  }

  function openVerify(item: Listing) {
    setVerifyFor(item);
    setVerifyForm({ method: "whatsapp", note: "", days: 45 });
  }

  async function submitVerify() {
    if (!verifyFor) return;
    setBusy(verifyFor._id);
    try {
      await recordVerification({
        token,
        kind: verifyFor.kind,
        id: verifyFor._id,
        action: "confirm",
        method: verifyForm.method,
        note: verifyForm.note.trim(),
        days: verifyForm.days,
      });
      setVerifyFor(null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "تعذّر تأكيد التوثيق");
    } finally {
      setBusy(null);
    }
  }

  async function markUnavailable(item: Listing) {
    if (!window.confirm(`تأكيد إخفاء «${item.title}» لأنه لم يعد متوفراً؟ سيُوقف فوراً عن واجهات المنصة.`)) return;
    setBusy(item._id);
    try {
      await recordVerification({
        token,
        kind: item.kind,
        id: item._id,
        action: "unavailable",
        method: "whatsapp",
        note: "أكّدت جهة النشر انتهاء الإعلان/نفاد المنتج.",
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "تعذّر تنفيذ الإجراء");
    } finally {
      setBusy(null);
    }
  }

  async function reopen(item: Listing) {
    setBusy(item._id);
    try {
      await recordVerification({
        token,
        kind: item.kind,
        id: item._id,
        action: "reopen",
        method: "whatsapp",
        note: "إعادة فتح التوثيق للتحقق من جديد.",
      });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "تعذّر إعادة الفتح");
    } finally {
      setBusy(null);
    }
  }

  const stats = data?.stats;
  const newMessages = (allMessages ?? []).filter((m) => m.status === "new").length;

  async function updateMessage(id: string, status: string) {
    setMessageBusy(id);
    try {
      await setMessageStatus({ token, id: id as never, status });
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "تعذّر تحديث الرسالة");
    } finally {
      setMessageBusy(null);
    }
  }

  async function pullPromotionsNow() {
    setPullBusy(true); setPromoTgError('');
    try {
      const res = await runIngest({ token });
      const total = (res?.results ?? []).reduce((a: number, r: any) => a + (Number(r?.inserted) || 0), 0);
      setPulledCount((p) => p + total);
      setLastPull(new Date().toISOString());
    } catch (e: any) {
      setPromoTgError(String(e?.message || e));
    } finally { setPullBusy(false); }
  }
  async function publishPromotionsToTelegram() {
    setPublishBusy(true); setPromoTgError('');
    try {
      const res = await publishManual({ token, text: 'VIP Yemen - promotional sync - OK' });
      setPublishedCount((p) => p + 1);
      setLastMsgId(res?.message_id ?? null);
    } catch (e: any) {
      setPromoTgError(String(e?.message || e));
    } finally { setPublishBusy(false); }
  }

  return (
    <div className="space-y-5">
      <AdminListingsControl token={token} />
      <div className="border-t border-ink-700/60 pt-4" />
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-cream">سحب الإعلانات من المواقع المدمجة + نشر تلغرام</h3>
            <p className="mt-1 text-[11px] text-ink-300">
              آخر سحب: {lastPull ? new Date(lastPull).toLocaleString() : 'لم يتم'} • Pulled: {pulledCount} • Published: {publishedCount} {lastMsgId ? `• message_id: ${lastMsgId}` : ''}
            </p>
            {promoTgError && <p className="mt-1 text-[11px] text-rose-300">{promoTgError}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pullBusy} onClick={pullPromotionsNow}>{pullBusy ? '...' : 'سحب الآن'}</Button>
            <Button disabled={publishBusy} onClick={publishPromotionsToTelegram}>{publishBusy ? '...' : 'نشر في تلجرام الآن'}</Button>
          </div>
        </div>
      </Card>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-cream">
            <Handshake className="h-5 w-5 text-gold-300" />
            إدارة الإعلانات والعروض
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-300">
            مركز موحّد لكل ما نُشر على واجهات المنصة: جهة النشر الرئيسية وبياناتها وأرقام التواصل، وطلبات
            العملاء الواردة على كل إعلان أو عرض، وتوجيه العميل إلى الناشر برسالة واتساب جاهزة تُسجَّل تلقائياً.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو الرقم أو البريد أو عنوان الإعلان…"
            className="h-9 w-72 text-xs"
          />
          <button
            type="button"
            disabled={busy === "sweep"}
            onClick={async () => {
              setBusy("sweep");
              try {
                const res = (await runSweep({ token })) as { initialized: number; hidden: number };
                alert(
                  `فحص التوثيق: ${res.initialized} إعلاناً بدأ مهلة توثيقه، ${res.hidden} أُخفي لعدم التأكيد.`
                );
              } catch (err: unknown) {
                alert(err instanceof Error ? err.message : "تعذّر تشغيل فحص التوثيق");
              } finally {
                setBusy(null);
              }
            }}
            className="rounded-lg border border-gold-500/40 bg-gold-500/10 px-3 py-2 text-[11px] font-black text-gold-300 disabled:opacity-50"
          >
            فحص التوثيق الآن
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "إعلان منشور", value: stats?.publishedAds ?? 0, icon: Store },
          { label: "عرض ترويجي", value: stats?.offers ?? 0, icon: Building2 },
          { label: "بانتظار التوثيق", value: stats?.needVerification ?? 0, icon: Clock },
          { label: "موثّق ومتوفر", value: stats?.verified ?? 0, icon: ShieldCheck },
          { label: "غير متوفر/منتهي", value: stats?.unavailable ?? 0, icon: XCircle },
          { label: "طلب بانتظار التوجيه", value: stats?.newRequests ?? 0, icon: Inbox },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-ink-700/60 bg-ink-900/60 p-3">
            <div className="flex items-center gap-2 text-[11px] font-bold text-ink-300">
              <s.icon className="h-3.5 w-3.5 text-gold-300" />
              {s.label}
            </div>
            <div className="mt-1 text-xl font-black text-cream">{s.value}</div>
          </div>
        ))}
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-black text-cream">
              <Inbox className="h-4 w-4 text-gold-300" />
              صندوق «تواصل سريع» — تذييل المنصة والتطبيق
              {newMessages > 0 && (
                <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-black text-rose-300">
                  {newMessages} جديد
                </span>
              )}
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-300">
              كل رسالة تصل من العميل مرة واحدة كل 24 ساعة بعد التحقق من رقم هاتفه، وتظهر هنا وفي
              الإشعارات. رُدّ عبر واتساب أو الاتصال، ثم علّمها «تمت المعالجة».
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { key: "new", label: "جديدة" },
              { key: "handled", label: "تمت المعالجة" },
              { key: "all", label: "الكل" },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setMessageFilter(f.key)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[10px] font-black",
                  messageFilter === f.key
                    ? "border-gold-500/60 bg-gold-500/15 text-gold-200"
                    : "border-ink-700/60 bg-ink-900/60 text-ink-300"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {!allMessages ? (
          <div className="flex justify-center py-5"><Spinner /></div>
        ) : messages.length === 0 ? (
          <p className="mt-3 rounded-lg border border-ink-700/50 bg-ink-950/40 p-3 text-[11px] text-ink-400">
            لا توجد رسائل في هذا التصنيف بعد.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {messages.map((m) => (
              <div key={m._id} className="rounded-xl border border-ink-700/60 bg-ink-950/40 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-cream">{m.name}</span>
                      <a href={`tel:${m.phone}`} dir="ltr" className="text-[11px] font-bold text-sky-300 hover:underline">
                        <Phone className="mr-1 inline h-3 w-3" />{m.phone}
                      </a>
                      <Badge className={m.status === "new" ? "border-gold-500/40 bg-gold-500/10 text-gold-300" : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"}>
                        {m.status === "new" ? "جديدة" : m.status === "archived" ? "مؤرشفة" : "تمت المعالجة"}
                      </Badge>
                      <span className="text-[10px] text-ink-400">{formatDateTime(m.createdAt)}</span>
                      {m.channel && <span className="text-[10px] text-ink-500">· {m.channel}</span>}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-ink-200">{m.message}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={waLink(m.phone, `مرحباً ${m.name}، معك إدارة ViP Yemen بخصوص رسالتك: "${m.message.slice(0, 180)}"`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#25d366] px-2.5 py-1.5 text-[10px] font-black text-white"
                    >
                      <MessageCircle className="h-3 w-3" /> واتساب
                    </a>
                    {m.status === "new" && (
                      <button
                        type="button"
                        disabled={messageBusy === m._id}
                        onClick={() => updateMessage(m._id, "handled")}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-black text-emerald-300 disabled:opacity-50"
                      >
                        <CheckCheck className="h-3 w-3" /> تمت المعالجة
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={messageBusy === m._id}
                      onClick={() => updateMessage(m._id, "archived")}
                      title="أرشفة الرسالة"
                      className="rounded-lg border border-ink-600/70 p-1.5 text-ink-300 hover:text-cream disabled:opacity-50"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-black text-ink-400">التوثيق:</span>
        {VERIFY_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setVerifyFilter(f.key)}
            className={cn(
              "rounded-lg border px-2.5 py-1 text-[10px] font-black transition-colors",
              verifyFilter === f.key
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                : "border-ink-700/60 bg-ink-900/60 text-ink-400 hover:border-emerald-500/30"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setCategory(s.key)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-[11px] font-black transition-colors",
              category === s.key
                ? "border-gold-500/60 bg-gold-500/15 text-gold-200"
                : "border-ink-700/60 bg-ink-900/60 text-ink-300 hover:border-gold-500/30"
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      {!data ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : (data.listings ?? []).length === 0 ? (
        <EmptyState title="لا نتائج مطابقة" hint="جرّب قسماً آخر أو امسح كلمة البحث." />
      ) : (
        <div className="space-y-6">
          {grouped.map(([key, items]) => (
            <section key={key} className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-black text-gold-200">
                {sectionLabel(key)}
                <span className="rounded-md bg-ink-800/80 px-1.5 py-0.5 text-[10px] text-ink-300">{items.length}</span>
              </h3>
              {items.map((item) => {
                const open = expanded === item._id;
                const meta = statusMeta(item.status);
                const verification = item?.verification && typeof item.verification === "object" ? item.verification : { state: "pending", attempts: 0, history: [] };
                const verificationHistory = Array.isArray(verification.history) ? verification.history : [];
                const vm = verifyMeta(verification.state || "pending");
                const contact = item?.contact && typeof item.contact === "object" ? item.contact : { name: "غير محددة", phones: [] as string[] };
                const contactPhones = Array.isArray(contact.phones) ? contact.phones : [];
                const itemRequests = Array.isArray(item?.requests) ? item.requests : [];
                const primaryPhone = (contactPhones)[0] ?? "";
                return (
                  <div key={item._id} className="rounded-xl border border-ink-700/60 bg-ink-900/60 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold text-cream">{item.title}</span>
                          <Badge className={meta.cls}>{meta.label}</Badge>
                          <Badge className={vm.cls}>
                            <ShieldCheck className="mr-1 h-3 w-3" />
                            {vm.label}
                          </Badge>
                          {item.requestsNew > 0 && (
                            <Badge className="border-rose-500/40 bg-rose-500/10 text-rose-300">
                              {item.requestsNew} طلب جديد
                            </Badge>
                          )}
                          {item.price !== undefined && (
                            <Badge className="border-gold-500/30 bg-gold-500/10 text-gold-300">
                              {formatPrice(item.price, item.currency)}
                            </Badge>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-300">
                          <span className="flex items-center gap-1 font-bold text-cream/80">
                            <Store className="h-3 w-3 text-gold-400" />
                            {contact.name}
                          </span>
                          <span className="flex items-center gap-1" dir="ltr">
                            <Phone className="h-3 w-3 text-gold-400" />
                            {contactPhones.join(" · ") || "لا رقم في الإعلان الأصلي"}
                          </span>
                          {contact.whatsapp && (
                            <span className="flex items-center gap-1 text-[#25d366]" dir="ltr">
                              <MessageCircle className="h-3 w-3" />
                              {contact.whatsapp}
                            </span>
                          )}
                          {contact.location && (
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3 text-gold-400" />
                              {contact.location}
                            </span>
                          )}
                          {contact.email && (
                            <a href={`mailto:${contact.email}`} className="flex items-center gap-1 hover:text-gold-300">
                              <Mail className="h-3 w-3 text-gold-400" />
                              {contact.email}
                            </a>
                          )}
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3 text-ink-400" />
                            {formatDateTime(item.publishedAt ?? item.createdAt)}
                          </span>
                        </div>
                        {contact.address && (
                          <p className="mt-1 text-[11px] text-ink-400">العنوان: {contact.address}</p>
                        )}
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-ink-400">
                          <span className="rounded bg-ink-800/70 px-1.5 py-0.5">
                            {CAPTURE_LABEL[contact.capturedFrom ?? ""] ?? "بيانات غير مكتملة"}
                            {contact.capturedAt ? ` · ${formatDateTime(contact.capturedAt)}` : ""}
                          </span>
                          {verification.confirmedAt && (
                            <span className="text-emerald-300/80">
                              آخر تأكيد: {verification.confirmedBy ?? "الإدارة"} ·{" "}
                              {formatDateTime(verification.confirmedAt)}
                            </span>
                          )}
                          {verification.nextCheckAt && (
                            <span>إعادة التأكيد: {formatDateTime(verification.nextCheckAt)}</span>
                          )}
                          {contact.evidenceUrl && (
                            <a
                              href={contact.evidenceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-gold-300/90 hover:text-gold-200"
                            >
                              <ExternalLink className="h-3 w-3" /> الإعلان الأصلي (دليل)
                            </a>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={waLink(
                            contact.whatsapp ?? primaryPhone,
                            `مرحباً ${contact.name}، معك فريق ViP Yemen بخصوص «${item.title}».\n` +
                              `نرجو تأكيد أن الإعلان ما زال قائماً وأن ${item.kind === "offer" ? "العرض" : "المنتج/الخدمة"} متوفر فعلاً.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="واتساب جهة النشر"
                          title="واتساب جهة النشر — للتحقق من توفر الإعلان"
                          className={cn(
                            "flex h-8 w-8 items-center justify-center rounded-lg bg-[#25d366] text-white transition-transform hover:scale-105",
                            !primaryPhone && "pointer-events-none opacity-40"
                          )}
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                        <a
                          href={`tel:${primaryPhone}`}
                          aria-label="اتصال بجهة النشر"
                          title="اتصال"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600/70 text-ink-200 hover:border-gold-500/50"
                        >
                          <Phone className="h-4 w-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            copy(
                              [
                                contact.name,
                                contactPhones.join(" / "),
                                contact.whatsapp ? `واتساب: ${contact.whatsapp}` : "",
                                contact.email ? `البريد: ${contact.email}` : "",
                                contact.address ? `العنوان: ${contact.address}` : "",
                              ]
                                .filter(Boolean)
                                .join("\n"),
                              item._id
                            )
                          }
                          aria-label="نسخ بيانات الناشر"
                          title="نسخ بيانات الناشر"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600/70 text-ink-200 hover:border-gold-500/50"
                        >
                          {copied === item._id ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
                        </button>
                        {item.contract && (item.contract.status === "signed" || item.contract.status === "paid") && (
                          <button
                            type="button"
                            onClick={() => {
                              void downloadContractPdf(item.contract!).catch((err) =>
                                alert(err instanceof Error ? err.message : "تعذّر تنزيل سند PDF")
                              );
                            }}
                            aria-label="تنزيل وثيقة التوثيق PDF"
                            title="PDF — تنزيل وثيقة التوثيق الموقّعة بالبصمة"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-gold-500/50 bg-gold-500/10 text-gold-300 hover:bg-gold-500/20"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          aria-label="تصحيح بيانات الناشر"
                          title="تصحيح بيانات جهة النشر"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600/70 text-ink-200 hover:border-gold-500/50"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {verification.state !== "confirmed" && (
                          <button
                            type="button"
                            disabled={busy === item._id}
                            onClick={() => logContact(item)}
                            title="تسجيل أن الإدارة تواصلت مع جهة النشر"
                            className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2 py-1.5 text-[10px] font-black text-sky-300 disabled:opacity-50"
                          >
                            تم التواصل
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy === item._id}
                          onClick={() => openVerify(item)}
                          title="تأكيد التوفر وتوثيق الإعلان"
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-[10px] font-black text-white disabled:opacity-50"
                        >
                          <BadgeCheck className="h-3.5 w-3.5" />
                          {verification.state === "confirmed" ? "تجديد التأكيد" : "تأكيد التوفر"}
                        </button>
                        {verification.state === "confirmed" || verification.state === "contacted" || verification.state === "pending" ? (
                          <button
                            type="button"
                            disabled={busy === item._id}
                            onClick={() => markUnavailable(item)}
                            title="لم يعد متوفراً — إخفاء فوري"
                            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1.5 text-[10px] font-black text-rose-300 disabled:opacity-50"
                          >
                            غير متوفر
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy === item._id}
                            onClick={() => reopen(item)}
                            className="rounded-lg border border-gold-500/40 bg-gold-500/10 px-2 py-1.5 text-[10px] font-black text-gold-300 disabled:opacity-50"
                          >
                            إعادة فتح
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpanded(open ? null : item._id)}
                          className="rounded-lg border border-gold-500/40 bg-gold-500/10 px-2.5 py-1.5 text-[11px] font-black text-gold-300 hover:bg-gold-500/20"
                        >
                          {item.requestsTotal > 0 ? `الطلبات (${item.requestsTotal})` : "لا طلبات"}
                        </button>
                      </div>
                    </div>

                    {open && (
                      <div className="mt-3 space-y-2 border-t border-ink-700/50 pt-3">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="rounded-lg border border-ink-700/50 bg-ink-950/40 p-2.5">
                            <div className="text-[10px] font-black text-gold-300">ملف جهة النشر والتوثيق</div>
                            <p className="mt-1 text-[11px] leading-relaxed text-ink-300">
                              الاسم: <span className="text-cream">{contact.name}</span> · الأرقام:{" "}
                              <span dir="ltr">{contactPhones.join(" / ") || "—"}</span>
                              {contact.whatsapp ? ` · واتساب: ${contact.whatsapp}` : ""}
                              {contact.email ? ` · بريد: ${contact.email}` : ""}
                              {contact.address ? ` · عنوان: ${contact.address}` : ""}
                            </p>
                            <p className="mt-1 text-[10px] text-ink-400">
                              المصدر: {CAPTURE_LABEL[contact.capturedFrom ?? ""] ?? "غير محدد"} · الحالة:{" "}
                              {vm.label} · محاولات التواصل: {verification.attempts}
                              {verification.method ? ` · الوسيلة: ${METHOD_LABEL[verification.method] ?? verification.method}` : ""}
                            </p>
                            {verification.note && (
                              <p className="mt-1 text-[10px] text-ink-300">ملاحظة التوثيق: {verification.note}</p>
                            )}
                          </div>
                          <div className="rounded-lg border border-ink-700/50 bg-ink-950/40 p-2.5">
                            <div className="text-[10px] font-black text-gold-300">سجل التوثيق (الأحدث)</div>
                            {verificationHistory.length === 0 ? (
                              <p className="mt-1 text-[10px] text-ink-400">لا سجل بعد.</p>
                            ) : (
                              <ul className="mt-1 space-y-0.5 text-[10px] text-ink-300">
                                {[...verificationHistory].reverse().map((h, i) => (
                                  <li key={`${h.at ?? i}-${i}`}>
                                    • {h.note || h.action || "تحديث"}
                                    {h.by ? ` — ${h.by}` : ""}
                                    {h.at ? ` (${formatDateTime(h.at)})` : ""}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>

                        {itemRequests.length === 0 ? (
                          <p className="text-[11px] text-ink-400">
                            لا طلبات بعد. كل عميل يضغط «اضغط هنا لطلب…» على هذا الإعلان يظهر هنا مع اسمه ورقمه
                            لتوجيهه إلى جهة النشر.
                          </p>
                        ) : (
                          itemRequests.map((req) => {
                            const rm = statusMeta(req.status);
                            return (
                              <div key={req._id} className="rounded-lg border border-ink-700/50 bg-ink-950/40 p-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                    <span className="font-black text-cream">{req.requesterName}</span>
                                    <span dir="ltr" className="text-ink-200">
                                      {req.requesterPhone}
                                    </span>
                                    <Badge className={rm.cls}>{rm.label}</Badge>
                                    <span className="text-ink-400">{formatDateTime(req.createdAt)}</span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={busy === req._id}
                                      onClick={() => forward(item, req)}
                                      className="inline-flex items-center gap-1.5 rounded-lg bg-gold-500 px-2.5 py-1.5 text-[11px] font-black text-ink-950 disabled:opacity-50"
                                    >
                                      <Send className="h-3.5 w-3.5" />
                                      وجّه العميل للناشر
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy === req._id}
                                      onClick={() => replyCustomer(item, req)}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-black text-emerald-300 disabled:opacity-50"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      أرسل بيانات الناشر للعميل
                                    </button>
                                  </div>
                                </div>
                                {req.requesterNote && (
                                  <p className="mt-1 text-[11px] text-ink-300">«{req.requesterNote}»</p>
                                )}
                                {req.handledBy && (
                                  <p className="mt-1 text-[10px] text-ink-400">آخر متابعة: {req.handledBy}</p>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}

      <Modal open={!!editFor} onClose={() => setEditFor(null)} title="تصحيح بيانات جهة النشر">
        <div className="space-y-2">
          <p className="text-[11px] leading-relaxed text-ink-300">
            التصحيح يُحدّث الإعلان **ولقطة الطلبات المفتوحة** حتى تُوجَّه عملاء جدد إلى الرقم والعنوان الصحيحين.
          </p>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="اسم الجهة أو المتجر" />
          <Input
            value={form.phones}
            onChange={(e) => setForm({ ...form, phones: e.target.value })}
            placeholder="أرقام الهاتف — مفصولة بفاصلة"
            dir="ltr"
          />
          <Input
            value={form.whatsapp}
            onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
            placeholder="رقم الواتساب"
            dir="ltr"
          />
          <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="البريد الإلكتروني" dir="ltr" />
          <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="العنوان الكامل" />
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setEditFor(null)} className="rounded-lg border border-ink-600/70 px-3 py-1.5 text-xs font-bold text-ink-200">
              إلغاء
            </button>
            <button
              type="button"
              onClick={saveEdit}
              disabled={busy === editFor?._id}
              className="rounded-lg bg-gold-500 px-3 py-1.5 text-xs font-black text-ink-950 disabled:opacity-50"
            >
              حفظ
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!verifyFor} onClose={() => setVerifyFor(null)} title="توثيق الإعلان وتأكيد التوفر">
        <div className="space-y-2">
          <p className="text-[11px] leading-relaxed text-ink-300">
            لا يُعدّ الإعلان موثّقاً إلا بعد تأكيد فعلي من جهة النشر أن الإعلان قائم وأن المنتج/الخدمة/العرض
            متوفر. يُسجَّل هنا من أكّد وبأي وسيلة، ويُعاد التأكيد تلقائياً بعد المدة المحددة.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(METHOD_LABEL).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setVerifyForm({ ...verifyForm, method: key })}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[10px] font-black",
                  verifyForm.method === key
                    ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                    : "border-ink-700/60 text-ink-300"
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <Input
            value={verifyForm.note}
            onChange={(e) => setVerifyForm({ ...verifyForm, note: e.target.value })}
            placeholder="ما قاله الناشر بالحرف (مثال: الإعلان قائم والسعر ٢٥ مليوناً)"
          />
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-ink-300">إعادة التأكيد بعد</span>
            <Input
              type="number"
              value={String(verifyForm.days)}
              onChange={(e) => setVerifyForm({ ...verifyForm, days: Number(e.target.value) || 45 })}
              className="h-8 w-20 text-xs"
              dir="ltr"
            />
            <span className="text-[11px] text-ink-300">يوماً</span>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setVerifyFor(null)}
              className="rounded-lg border border-ink-600/70 px-3 py-1.5 text-xs font-bold text-ink-200"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={submitVerify}
              disabled={busy === verifyFor?._id}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-black text-white disabled:opacity-50"
            >
              تأكيد التوفر
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
