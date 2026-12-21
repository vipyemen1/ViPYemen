import { useState } from "react";
import { useMutation } from "@/lib/backendShim";
import { MessageCircle, Phone, BadgeCheck, ImageIcon, FileText, CheckCircle2, Send } from "lucide-react";
import { api } from '@/lib/api';
import { Badge, Card, ShareButton } from "./ui";
import { getCategory, getType, TYPE_ICONS, PRODUCT_ICONS } from "@/lib/categories";
import { formatPrice, whatsappLink } from "@/lib/utils";
import { liveStateClass, liveStateLabel } from "@/lib/liveLabels";
import { useLang } from "@/lib/i18n";
import { TranslateBlock } from "./TranslateBlock";
import { stripDuplicateTitle } from "@/lib/listingQuality";

export interface PublicSubmission {
  _id: string;
  _creationTime: number;
  category: string;
  type: string;
  status: string;
  title: string;
  description?: string;
  fullName: string;
  phone: string;
  address?: string;
  price?: number;
  currency?: string;
  fields: Record<string, string>;
  attachments: { name: string; kind: string; url: string | null }[];
  phoneVerified: boolean;
  sourceUrl?: string | null;
  sourceName?: string | null;
  emailVerified?: boolean;
  publishedAt?: number;
  soldAt?: number;
  createdAt: number;
  /**
   * إشارة اختيارية "يتبع …" — لا تُرسل من الخادم إلا إذا فعّلها المسؤول
   * صراحةً للمنشور (القسم ١١.٢). غيابها هو الوضع الافتراضي: لا إشارة للمصدر.
   */
  sourceBadge?: string | null;
}

const SEND_LABEL: Record<"ar" | "en", string> = { ar: "إرسال", en: "Send" };

export function SubmissionCard({ item }: { item: PublicSubmission }) {
  const { t, tField, tOption, lang } = useLang();
  const category = getCategory(item.category);
  const typeConfig = getType(category, item.type);
  const isSold = item.status === "sold";
  const TypeIcon = TYPE_ICONS[item.type] ?? category.icon;
  // 📩 طلب تواصل: للإعلانات المنشورة من المصادر (بلا رقم هاتف عام) يصل الطلب
  // إلى الإدارة لتُنسّقه مع صاحب الإعلان — بلا كشف هوية المصدر (القسم ١١).
  const requestContact = useMutation(api.requests.create);
  const [askOpen, setAskOpen] = useState(false);
  const [askName, setAskName] = useState("");
  const [askPhone, setAskPhone] = useState("");
  const [askNote, setAskNote] = useState("");
  const [askState, setAskState] = useState<"idle" | "sending" | "done" | "error">("idle");
  // 🛒 زر «أنا أطلب هذا» على **كل** إعلان منشور (وظيفة/عقار/منتج/خدمة) —
  // الطلب يصل إلى لوحة التحكم مع بيانات صاحب الإعلان ليربط الطالب به مباشرة.
  const canRequest = !isSold;
  // 🎯 نص زر الطلب بحسب نوع الإعلان — كما يظهر للزائر في كل قسم.
  const ASK_LABELS: Record<"ar" | "en", Record<string, string>> = {
    ar: {
      real_estate: "اضغط هنا لطلب العقار",
      emarket: "اضغط هنا لطلب المنتج",
      software: "اضغط هنا لطلب الخدمة",
      seeker: "اضغط هنا لتوظيف المتقدم",
      job: "اضغط هنا لطلب الوظيفة",
    },
    en: {
      real_estate: "Request this property",
      emarket: "Request this product",
      software: "Request this service",
      seeker: "Hire this candidate",
      job: "Request this job",
    },
  };
  const jobKind = item.type === "seeker" ? "seeker" : "job";
  const askKind = ASK_LABELS[lang][item.category] ? item.category : jobKind;
  const askLabel = ASK_LABELS[lang][askKind] ?? ASK_LABELS[lang].job;

  async function submitAsk() {
    setAskState("sending");
    try {
      await requestContact({
        submissionId: item._id as never,
        name: askName.trim(),
        phone: askPhone.trim(),
        note: askNote.trim() || undefined,
        channel:
          typeof window !== "undefined" &&
          (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
            ? "native"
            : "web",
      });
      setAskState("done");
      setAskOpen(false);
      setAskName("");
      setAskPhone("");
      setAskNote("");
    } catch {
      setAskState("error");
    }
  }

  return (
    <Card
      className={`card-surface-hover relative flex h-full flex-col overflow-hidden p-5 ${
        isSold ? "opacity-80" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gold-500/30 bg-gold-500/10 text-gold-300">
            <TypeIcon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="line-clamp-2 break-words text-sm font-extrabold leading-snug text-cream">
              {item.title}
            </h3>
            {item.sourceUrl && (
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-gold-300 underline decoration-gold-500/40 hover:text-gold-200"
              >
                {lang === "ar" ? "عرض المصدر الأصلي ↗" : "View original source ↗"}
              </a>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge className="border-ink-600/60 bg-ink-800/60 text-ink-200">{tField(item.category, item.type, "label")}</Badge>
              {/* الحالة الحية على الواجهة: شاغرة / تم التوظيف · متاح / تم البيع */}
              <Badge className={liveStateClass(item.category, item.status)}>
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
                {liveStateLabel(item.category, item.status, lang)}
              </Badge>
              {item.sourceBadge && (
                <Badge className="border-ink-600/60 bg-ink-800/60 text-[10px] text-ink-300">
                  {item.sourceBadge}
                </Badge>
              )}
              {category.key === "emarket" && item.phoneVerified && (
                <Badge className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-300">
                  {lang === "ar" ? "بائع موثّق" : "Verified seller"}
                </Badge>
              )}
              {category.key === "emarket" && (
                <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-300">
                  {item.fields?.productType ? tOption(item.fields.productType) : t("optGoods")}
                </Badge>
              )}
              {item.price !== undefined && (
                <Badge className="border-gold-500/30 bg-gold-500/10 text-gold-300">
                  {formatPrice(item.price, item.currency)}
                </Badge>
              )}
            </div>
          </div>
        </div>
        {isSold && (
          <div className="flex flex-col items-center gap-1">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-sky-500/15 text-sky-300">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <span className="text-[10px] font-black text-sky-300">{t("sold")}</span>
          </div>
        )}
      </div>

      {stripDuplicateTitle(item.description, item.title) && (
        <p className="mt-3 line-clamp-3 text-[13px] leading-relaxed text-ink-300">{stripDuplicateTitle(item.description, item.title)}</p>
      )}

      {typeConfig.fields.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {typeConfig.fields.map((f) => {
            const val = item.fields?.[f.name];
            if (!val) return null;
            return (
              <span key={f.name} className="chip">
                {tField(item.category, item.type, f.name)}: <b className="text-cream">{tOption(val)}</b>
              </span>
            );
          })}
          {item.address && (
            <span className="chip">
              {t("addressLabel").replace(" *", "").replace(" / City", "").replace(" / المدينة", "")}: <b className="text-cream">{item.address}</b>
            </span>
          )}
        </div>
      )}

      {/* 🖼️ صورة مصغّرة للمنشورات المنسوخة آلياً: تُعرض من رابط المصدر مباشرةً
          (لا تُخزَّن في تخزين المنصة → لا استهلاك لحصة الملفات). */}
      {item.attachments.length === 0 && item.fields?.imageUrl && (
        <div className="mt-3">
          <img
            src={item.fields.imageUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            width={96}
            height={96}
            sizes="96px"
            className="h-24 w-24 rounded-lg border border-white/10 object-cover"
          />
        </div>
      )}

      {item.attachments.length === 0 && !item.fields?.imageUrl && !(Array.isArray((item.fields as any)?.images) && (item.fields as any).images.length > 0) && (
        <div className="mt-3 flex items-center justify-between rounded-xl border border-gold-500/25 bg-gradient-to-l from-ink-900 via-ink-800 to-ink-900 px-3 py-2">
          <span className="text-xs font-black text-gold-300">ViP Yemen</span>
          <span className="text-[10.5px] font-bold text-ink-300">{category.shortLabel}</span>
        </div>
      )}

      {item.attachments.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {item.attachments.map((a, i) =>
            a.kind === "image" && a.url ? (
              <a key={i} href={a.url} target="_blank" rel="noopener noreferrer">
                <img
                  src={a.url}
                  alt={a.name}
                  loading="lazy"
                  decoding="async"
                  width={64}
                  height={64}
                  sizes="64px"
                  className="h-16 w-16 rounded-lg border border-ink-600/50 object-cover transition-transform hover:scale-105"
                />
              </a>
            ) : (
              <a
                key={i}
                href={a.url ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-lg border border-ink-600/50 bg-ink-800/60 px-2.5 py-1.5 text-[11px] font-bold text-ink-200 transition-colors hover:border-gold-500/50"
              >
                {a.kind === "image" ? <ImageIcon className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                {a.name}
              </a>
            )
          )}
        </div>
      )}

      <TranslateBlock
        title={item.title}
        description={item.description ?? ""}
        extra={[item.fields?.requirements, item.fields?.qualifications, item.fields?.skills]
          .filter(Boolean)
          .join("\n")}
        compact
      />

      <div className="mt-auto space-y-2 border-t border-ink-700/50 pt-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-300">
          <span className="font-bold text-cream">{item.fullName}</span>
          {item.phoneVerified && (
            <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-300">
              <BadgeCheck className="h-3.5 w-3.5" />
              {t("verifiedNumber")}
            </span>
          )}
          {item.emailVerified && (
            <span className="flex items-center gap-1 text-[10px] font-bold text-sky-300">
              <BadgeCheck className="h-3.5 w-3.5" />
              {lang === "ar" ? "بريد موثّق" : "Verified email"}
            </span>
          )}
          {typeConfig.showPhoneOnCard && item.phone && (
            <span className="flex items-center gap-1 text-[11px]" dir="ltr">
              <Phone className="h-3 w-3 text-gold-400" />
              {item.phone}
            </span>
          )}
        </div>
        <div className="flex items-stretch gap-2">
          {/* 🟢 أيقونة واتساب فقط بلونها المميز (بلا نص) — كما طُلب */}
          <a
            href={whatsappLink(
              typeConfig.showPhoneOnCard && item.phone ? item.phone : "00967711780999",
              `${t("contactWhatsapp")}: "${item.title}" — ViP Yemen`
            )}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("contactWhatsapp")}
            title={t("contactWhatsapp")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#25d366] text-white shadow-[0_4px_14px_-6px_rgba(37,211,102,0.8)] transition-transform hover:scale-105"
          >
            <MessageCircle className="h-5 w-5" />
          </a>
          <ShareButton title={item.title} text={item.title} className="h-11" />
          {canRequest ? (
            <button
              type="button"
              onClick={() => setAskOpen((v) => !v)}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-gold-500 px-3 text-[12px] font-black text-ink-950 transition-colors hover:bg-gold-400"
            >
              <Send className="h-4 w-4" />
              {askLabel}
            </button>
          ) : (
            <span className="flex h-11 flex-1 items-center justify-center rounded-lg border border-ink-600/60 text-[12px] font-black text-ink-300">
              {lang === "ar" ? "تم إغلاق هذا الإعلان" : "Closed"}
            </span>
          )}
        </div>
        {canRequest && (
          <p className="text-[10px] leading-relaxed text-ink-400">
            {lang === "ar"
              ? "طلبـك يذهب إلى إدارة الإعلانات والعروض في ViP Yemen وتُربط مباشرةً بجهة النشر الرئيسية."
              : "Your request reaches the ViP Yemen ads & offers desk and is routed straight to the publisher."}
          </p>
        )}
      </div>

      {canRequest && askOpen && (
        <div className="mt-3 rounded-xl border border-gold-500/20 bg-gold-500/5 p-3">
          <p className="mb-2 text-[11px] text-cream/70">
            {lang === "ar"
              ? "اترك اسمك ورقمك: يربطك فريق ViP Yemen مباشرةً بصاحب هذا الإعلان (هاتف/واتساب) ويبقى الطلب متابعاً حتى إتمام الاتفاق."
              : "Leave your name and phone — our team connects you directly with the advertiser and follows the request until it is settled."}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              value={askName}
              onChange={(e) => setAskName(e.target.value)}
              placeholder={lang === "ar" ? "اسمك" : "Your name"}
              className="h-9 rounded-lg border border-ink-700 bg-ink-900 px-3 text-xs text-cream outline-none focus:border-gold-500/60"
            />
            <input
              value={askPhone}
              onChange={(e) => setAskPhone(e.target.value)}
              placeholder={lang === "ar" ? "رقم هاتفك" : "Your phone"}
              dir="ltr"
              className="h-9 rounded-lg border border-ink-700 bg-ink-900 px-3 text-xs text-cream outline-none focus:border-gold-500/60"
            />
            <input
              value={askNote}
              onChange={(e) => setAskNote(e.target.value)}
              placeholder={lang === "ar" ? "رسالتك (اختياري)" : "Message (optional)"}
              className="h-9 rounded-lg border border-ink-700 bg-ink-900 px-3 text-xs text-cream outline-none focus:border-gold-500/60 sm:col-span-2"
            />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={submitAsk}
              disabled={askState === "sending" || askName.trim().length < 2 || askPhone.replace(/\D/g, "").length < 7}
              className="rounded-lg bg-gold-500 px-3 py-1.5 text-[11px] font-black text-ink-950 disabled:opacity-50"
            >
              {askState === "sending" ? "…" : SEND_LABEL[lang]}
            </button>
            {askState === "error" && (
              <span className="text-[11px] text-red-400">
                {lang === "ar" ? "تعذّر الإرسال — تحقق من البيانات." : "Failed — check your details."}
              </span>
            )}
          </div>
        </div>
      )}
      {askState === "done" && (
        <p className="mt-2 text-[11px] font-bold text-emerald-300">
          {lang === "ar" ? "✅ وصل طلبك — ستتواصل معك الإدارة وتصلك بيانات المعلن." : "✅ Request received."}
        </p>
      )}
    </Card>
  );
}
