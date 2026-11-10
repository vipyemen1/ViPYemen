import { useState } from "react";
import { useMutation } from "convex/react";
import { BadgeCheck, Crown, MessageCircle, PlayCircle, Send } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Badge, Card, ShareButton } from "./ui";
import { whatsappLink } from "@/lib/utils";
import { useLang } from "@/lib/i18n";

export interface PublicOffer {
  _id: string;
  title: string;
  description: string;
  imageUrl?: string;
  videoUrl?: string;
  originalPrice?: number;
  offerPrice?: number;
  discountPercent?: number;
  isFeatured: boolean;
  createdAt: number;
}

const OFFER_SEND_LABEL: Record<"ar" | "en", string> = { ar: "إرسال", en: "Send" };

export function OfferCard({ offer }: { offer: PublicOffer }) {
  const { t, lang } = useLang();
  const requestOffer = useMutation(api.requests.createForOffer);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");

  const cta = lang === "ar" ? "اضغط هنا لطلب هذا العرض" : "Request this offer";

  async function submit() {
    setState("sending");
    try {
      await requestOffer({
        offerId: offer._id as never,
        name: name.trim(),
        phone: phone.trim(),
        note: note.trim() || undefined,
        channel: "web",
      });
      setState("done");
      setOpen(false);
      setName("");
      setPhone("");
      setNote("");
    } catch {
      setState("error");
    }
  }

  return (
    <Card
      className={`card-surface-hover flex h-full flex-col overflow-hidden ${
        offer.isFeatured ? "border-gold-500/50 shadow-[0_8px_40px_-12px_rgba(212,175,55,0.3)]" : ""
      }`}
    >
      {offer.imageUrl && (
        <a href={offer.imageUrl} target="_blank" rel="noopener noreferrer">
          <img
            src={offer.imageUrl}
            alt={offer.title}
            loading="lazy"
            decoding="async"
            width={640}
            height={352}
            className="aspect-[16/9] w-full object-cover"
          />
        </a>
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 min-w-0 text-base font-extrabold leading-snug text-cream">
            {offer.title}
          </h3>
          {offer.isFeatured && (
            <Badge className="shrink-0 border-gold-500/40 bg-gold-500/15 text-gold-300">
              <Crown className="h-3 w-3" />
              {t("featuredBadge")}
            </Badge>
          )}
        </div>
        <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-ink-300">{offer.description}</p>
        {offer.discountPercent ? (
          <div className="mt-3 flex items-center gap-3">
            <span className="flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs font-black text-rose-300">
              <BadgeCheck className="h-3.5 w-3.5" />
              {t("discount")} {offer.discountPercent}%
            </span>
          </div>
        ) : null}
        {offer.offerPrice !== undefined && (
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-xl font-black text-gold-300">
              {offer.offerPrice.toLocaleString("en-US")} {t("riyal")}
            </span>
            {offer.originalPrice !== undefined && (
              <span className="text-xs font-bold text-ink-400 line-through">
                {offer.originalPrice.toLocaleString("en-US")}
              </span>
            )}
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-stretch gap-2 pt-4">
          {offer.videoUrl && (
            <a
              href={offer.videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-ink-600/60 px-3 text-[11px] font-black text-ink-200 transition-colors hover:border-gold-500/50 hover:text-gold-300"
            >
              <PlayCircle className="h-3.5 w-3.5" />
              {t("watchVideo")}
            </a>
          )}
          <ShareButton title={offer.title} text={`${t("requestOffer")}: ${offer.title}`} className="h-11" />
          {/* 🟢 أيقونة واتساب فقط بلونها المميز */}
          <a
            href={whatsappLink("00967711780999", `${t("requestOffer")}: "${offer.title}" — ViP Yemen`)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("contactWhatsapp")}
            title={t("contactWhatsapp")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#25d366] text-white shadow-[0_4px_14px_-6px_rgba(37,211,102,0.8)] transition-transform hover:scale-105"
          >
            <MessageCircle className="h-5 w-5" />
          </a>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-gold-500 px-3 text-[12px] font-black text-ink-950 transition-colors hover:bg-gold-400"
          >
            <Send className="h-4 w-4" />
            {cta}
          </button>
        </div>

        {open && (
          <div className="mt-3 rounded-xl border border-gold-500/20 bg-gold-500/5 p-3">
            <p className="mb-2 text-[11px] leading-relaxed text-cream/70">
              {lang === "ar"
                ? "طلبك يصل إلى إدارة العروض في ViP Yemen وتُوجَّه فوراً إلى جهة العرض الرئيسية وتُتابع حتى إتمام الاتفاق."
                : "Your request reaches the ViP Yemen offers desk and is routed to the provider."}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === "ar" ? "اسمك" : "Your name"}
                className="h-9 rounded-lg border border-ink-700 bg-ink-900 px-3 text-xs text-cream outline-none focus:border-gold-500/60"
              />
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={lang === "ar" ? "رقم هاتفك" : "Your phone"}
                dir="ltr"
                className="h-9 rounded-lg border border-ink-700 bg-ink-900 px-3 text-xs text-cream outline-none focus:border-gold-500/60"
              />
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={lang === "ar" ? "رسالتك (اختياري)" : "Message (optional)"}
                className="h-9 rounded-lg border border-ink-700 bg-ink-900 px-3 text-xs text-cream outline-none focus:border-gold-500/60 sm:col-span-2"
              />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={submit}
                disabled={state === "sending" || name.trim().length < 2 || phone.replace(/\D/g, "").length < 7}
                className="rounded-lg bg-gold-500 px-3 py-1.5 text-[11px] font-black text-ink-950 disabled:opacity-50"
              >
                {state === "sending" ? "…" : OFFER_SEND_LABEL[lang]}
              </button>
              {state === "error" && (
                <span className="text-[11px] text-red-400">
                  {lang === "ar" ? "تعذّر الإرسال — تحقق من البيانات." : "Failed — check your details."}
                </span>
              )}
            </div>
          </div>
        )}
        {state === "done" && (
          <p className="mt-2 text-[11px] font-bold text-emerald-300">
            {lang === "ar" ? "✅ وصل طلبك — ستتواصل معك إدارة العروض." : "✅ Request received."}
          </p>
        )}
      </div>
    </Card>
  );
}
