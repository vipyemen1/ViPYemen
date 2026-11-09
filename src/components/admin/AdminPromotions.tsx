import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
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
  Search,
  Send,
  Store,
  UserRound,
  Pencil,
  Mail,
  Clock,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import { Badge, EmptyState, Input, Modal, Spinner } from "@/components/ui";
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
];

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
    `مرحباً ${item.publisher.name}، معك فريق ViP Yemen.\n` +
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
    `• الاسم: ${item.publisher.name}\n` +
    `• النشاط: ${sectionLabel(item.publisher.activity === "offers" ? "offers" : item.publisher.activity)}\n` +
    `• الهاتف: ${item.publisher.phone}\n` +
    (item.publisher.email ? `• البريد: ${item.publisher.email}\n` : "") +
    (item.publisher.address ? `• العنوان: ${item.publisher.address}\n` : "") +
    (item.publisher.location ? `• المنطقة: ${item.publisher.location}\n` : "") +
    `تم توجيهك إليها مباشرةً، ونبقى معك لمتابعة أي تفاصيل حتى إتمام الاتفاق.`
  );
}

function waLink(phone: string, text: string) {
  return whatsappLink(phone, text);
}

export function AdminPromotions({ token }: { token: string }) {
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editFor, setEditFor] = useState<Listing | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", email: "", address: "" });

  const data = useQuery(api.promotions.board, {
    token,
    category: category === "all" ? undefined : category,
    search: search.trim() || undefined,
  }) as BoardData | undefined;

  const markForwarded = useMutation(api.promotions.markForwarded);
  const replyToCustomer = useMutation(api.promotions.replyToCustomer);
  const updatePublisher = useMutation(api.promotions.updatePublisher);

  const grouped = useMemo(() => {
    const out = new Map<string, Listing[]>();
    for (const item of data?.listings ?? []) {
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
      name: item.publisher.name,
      phone: item.publisher.phone,
      email: item.publisher.email ?? "",
      address: item.publisher.address ?? "",
    });
  }

  async function saveEdit() {
    if (!editFor) return;
    setBusy(editFor._id);
    try {
      await updatePublisher({
        token,
        submissionId: editFor._id as never,
        name: form.name.trim(),
        phone: form.phone.trim(),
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

  const stats = data?.stats;

  return (
    <div className="space-y-5">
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
        <div className="flex flex-wrap gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم الناشر أو رقمه أو عنوان الإعلان…"
            className="h-9 w-72 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "إعلان منشور", value: stats?.publishedAds ?? 0, icon: Store },
          { label: "عرض ترويجي", value: stats?.offers ?? 0, icon: Building2 },
          { label: "جهة نشر", value: stats?.publishers ?? 0, icon: UserRound },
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
      ) : data.listings.length === 0 ? (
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
                return (
                  <div key={item._id} className="rounded-xl border border-ink-700/60 bg-ink-900/60 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold text-cream">{item.title}</span>
                          <Badge className={meta.cls}>{meta.label}</Badge>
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
                            {item.publisher.name}
                          </span>
                          <span className="flex items-center gap-1" dir="ltr">
                            <Phone className="h-3 w-3 text-gold-400" />
                            {item.publisher.phone}
                          </span>
                          {item.publisher.location && (
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3 text-gold-400" />
                              {item.publisher.location}
                            </span>
                          )}
                          {item.publisher.email && (
                            <span className="flex items-center gap-1">
                              <Mail className="h-3 w-3 text-gold-400" />
                              {item.publisher.email}
                            </span>
                          )}
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3 text-ink-400" />
                            {formatDateTime(item.publishedAt ?? item.createdAt)}
                          </span>
                        </div>
                        {item.publisher.address && (
                          <p className="mt-1 text-[11px] text-ink-400">العنوان: {item.publisher.address}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={waLink(
                            item.publisher.phone,
                            `مرحباً ${item.publisher.name}، معك فريق ViP Yemen بخصوص «${item.title}».`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="واتساب جهة النشر"
                          title="واتساب جهة النشر"
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#25d366] text-white transition-transform hover:scale-105"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                        <a
                          href={`tel:${item.publisher.phone.replace(/\s/g, "")}`}
                          aria-label="اتصال بجهة النشر"
                          title="اتصال"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600/70 text-ink-200 hover:border-gold-500/50"
                        >
                          <Phone className="h-4 w-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => copy(`${item.publisher.name} — ${item.publisher.phone}`, item._id)}
                          aria-label="نسخ بيانات الناشر"
                          title="نسخ بيانات الناشر"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600/70 text-ink-200 hover:border-gold-500/50"
                        >
                          {copied === item._id ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
                        </button>
                        {item.kind === "ad" && (
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            aria-label="تصحيح بيانات الناشر"
                            title="تصحيح بيانات الناشر"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600/70 text-ink-200 hover:border-gold-500/50"
                          >
                            <Pencil className="h-4 w-4" />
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
                        {item.requests.length === 0 ? (
                          <p className="text-[11px] text-ink-400">
                            لا طلبات بعد. كل عميل يضغط «اضغط هنا لطلب…» على هذا الإعلان يظهر هنا مع اسمه ورقمه
                            لتوجيهه إلى جهة النشر.
                          </p>
                        ) : (
                          item.requests.map((req) => {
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
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="اسم الشركة أو المتجر" />
          <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="رقم التواصل" dir="ltr" />
          <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="البريد الإلكتروني" dir="ltr" />
          <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="العنوان" />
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
    </div>
  );
}
