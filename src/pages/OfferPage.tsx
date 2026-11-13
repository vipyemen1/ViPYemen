import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowRight,
  BadgePercent,
  CheckCircle2,
  Clock3,
  ImageOff,
  MessageCircle,
  Send,
  Share2,
  ShoppingBag,
  X,
} from "lucide-react";
import { api } from "../convex/_generated/api";
import { useSnapshotQuery } from "@/lib/snapshot";
import { OfferCard, type PublicOffer } from "@/components/OfferCard";
import { EmptyState, Spinner } from "@/components/ui";
import { useLang } from "@/lib/i18n";
import { useSeo } from "@/lib/seo";
import { PLATFORM_WHATSAPP_LINK } from "@/lib/utils";
import { formatCountdown, useCountdown } from "@/lib/useCountdown";
import { RatingForm, RatingStars } from "@/components/Rating";
import { TranslateBlock } from "@/components/TranslateBlock";
import { ratingsSummaryRef } from "@/lib/ratings";

function channel(): string {
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return cap?.isNativePlatform?.() ? "native" : "web";
  } catch {
    return "web";
  }
}

export function OfferPage() {
  const { id } = useParams<{ id: string }>();
  const { lang } = useLang();
  const ar = lang === "ar";
  const offers = useSnapshotQuery("offers.published", api.offers.listPublished);
  const rows = useMemo(() => (offers ? (offers as unknown as PublicOffer[]) : []), [offers]);
  const offer = rows.find((o) => o._id === id);

  useSeo({
    title: offer ? `${offer.title} — عروض ViP Yemen` : "عرض — ViP Yemen",
    description: offer ? `${offer.title} — ${offer.description.slice(0, 130)}` : "تفاصيل العرض على ViP Yemen.",
  });

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [imgFailed, setImgFailed] = useState(false);
  const [shared, setShared] = useState(false);
  const createRequest = useMutation(api.requests.createForOffer);
  const { remaining, expired } = useCountdown(offer?.platformExpiresAt);
  const rating = useQuery(ratingsSummaryRef, { subjectType: "offer", subjectId: id ?? "" });

  if (!offers && !offer) {
    return (
      <div className="flex justify-center py-24 text-gold-400">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (!offer) {
    return (
      <div className="container-app py-20">
        <EmptyState
          title={ar ? "العرض غير موجود أو انتهت مدته" : "Offer not found or expired"}
          hint={ar ? "تصفّح بقية العروض المتاحة." : "Browse other available offers."}
        />
        <div className="mt-6 flex justify-center">
          <Link to="/offers" className="btn-gold">
            <ArrowRight className="h-4 w-4" /> {ar ? "العودة إلى العروض" : "Back to offers"}
          </Link>
        </div>
      </div>
    );
  }

  const discount =
    offer.discountPercent ??
    (offer.originalPrice && offer.offerPrice && offer.originalPrice > offer.offerPrice
      ? Math.round((1 - offer.offerPrice / offer.originalPrice) * 100)
      : undefined);
  const waText = `${PLATFORM_WHATSAPP_LINK}?text=${encodeURIComponent(
    ar ? `أريد طلب العرض «${offer.title}» — ViP Yemen` : `I want to order "${offer.title}" — ViP Yemen`
  )}`;
  const related = rows.filter((o) => o._id !== offer._id).slice(0, 3);

  async function submit() {
    if (name.trim().length < 2) {
      setError(ar ? "يرجى كتابة الاسم." : "Please enter your name.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 7) {
      setError(ar ? "يرجى إدخال رقم هاتف صحيح." : "Please enter a valid phone.");
      return;
    }
    setError("");
    setState("sending");
    try {
      await createRequest({
        offerId: offer!._id as never,
        name: name.trim(),
        phone: phone.trim(),
        note: note.trim() || undefined,
        channel: channel(),
      });
      setState("done");
      setName("");
      setPhone("");
      setNote("");
    } catch {
      setState("error");
    }
  }

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: offer!.title, url: window.location.href });
      else await navigator.clipboard.writeText(window.location.href);
      setShared(true);
      window.setTimeout(() => setShared(false), 2000);
    } catch {
      /* cancelled */
    }
  }

  return (
    <div className="animate-fade-up pb-28">
      <div className="border-b border-ink-700/40">
        <div className="container-app flex items-center gap-2 py-4 text-xs font-semibold text-ink-400">
          <Link to="/offers" className="hover:text-gold-300">{ar ? "العروض" : "Offers"}</Link>
          <span>/</span>
          <span className="line-clamp-1 text-ink-200">{offer.title}</span>
        </div>
      </div>

      <div className="container-app grid gap-8 py-6 sm:py-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div>
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-ink-700/50 bg-ink-900">
            {offer.imageUrl && !imgFailed ? (
              <img src={offer.imageUrl} alt={offer.title} onError={() => setImgFailed(true)} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-400">
                <ImageOff className="h-9 w-9" />
                <span className="text-xs font-bold">{ar ? "لا توجد صورة" : "No photo"}</span>
              </div>
            )}
            {discount ? (
              <span className="absolute right-3 top-3 rounded-full border border-rose-400/40 bg-rose-500/90 px-3 py-1.5 text-sm font-black text-white shadow-lg">
                -{discount}%
              </span>
            ) : null}
          </div>

          {offer.videoUrl && (
            <a href={offer.videoUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost mt-3 w-fit">
              {ar ? "مشاهدة الفيديو" : "Watch video"}
            </a>
          )}

          <section className="mt-5 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-5">
            <h1 className="text-xl font-black leading-snug text-cream">{offer.title}</h1>
            <div className="mt-2">
              <RatingStars summary={rating} />
            </div>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-200">{offer.description}</p>
          </section>

          <div className="mt-4">
            <TranslateBlock title={offer.title} description={offer.description ?? ""} />
            <RatingForm subjectType="offer" subjectId={offer._id} />
          </div>

          {offer.platformExpiresAt && (
            <div className={`mt-4 flex items-center gap-2 rounded-2xl border p-4 text-sm font-bold ${expired ? "border-ink-600/50 bg-ink-900/40 text-ink-300" : "border-amber-500/30 bg-amber-500/10 text-amber-200"}`}>
              <Clock3 className="h-4 w-4" />
              {expired
                ? ar ? "انتهت مدة هذا العرض" : "This offer has ended"
                : ar ? `ينتهي العرض خلال ${formatCountdown(remaining)}` : `Ends in ${formatCountdown(remaining)}`}
            </div>
          )}
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-gold-500/25 bg-gradient-to-b from-ink-900 to-ink-950 p-5 shadow-xl">
            {offer.offerPrice !== undefined ? (
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-2xl font-black text-gold-300">
                  {offer.offerPrice.toLocaleString("en-US")} {ar ? "ريال" : "YER"}
                </span>
                {offer.originalPrice !== undefined && offer.originalPrice > offer.offerPrice && (
                  <span className="text-sm font-bold text-ink-400 line-through">
                    {offer.originalPrice.toLocaleString("en-US")}
                  </span>
                )}
              </div>
            ) : (
              <p className="text-lg font-black text-gold-300">{ar ? "السعر عند الطلب" : "Price on request"}</p>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              {discount ? (
                <span className="chip !border-rose-500/40 !bg-rose-500/10 !text-rose-300">
                  <BadgePercent className="h-3.5 w-3.5" /> {discount}% {ar ? "خصم" : "off"}
                </span>
              ) : null}
              {offer.isFeatured && <span className="chip !border-gold-500/40 !bg-gold-500/10 !text-gold-300">{ar ? "عرض مميّز" : "Featured"}</span>}
            </div>

            <button
              type="button"
              onClick={() => setOpen(true)}
              disabled={expired}
              className="btn-gold mt-5 w-full disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ShoppingBag className="h-4 w-4" />
              {expired ? (ar ? "انتهى العرض" : "Offer ended") : ar ? "اطلب هذا العرض الآن" : "Order this offer now"}
            </button>
            <a
              href={waText}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-extrabold text-emerald-300 hover:bg-emerald-500/20"
            >
              <MessageCircle className="h-4 w-4" />
              {ar ? "اسأل عن العرض على واتساب" : "Ask about the offer on WhatsApp"}
            </a>
            <button type="button" onClick={share} className="btn-ghost mt-2 w-full">
              <Share2 className="h-4 w-4" />
              {shared ? (ar ? "تم نسخ الرابط" : "Link copied") : ar ? "مشاركة العرض" : "Share offer"}
            </button>
            <p className="mt-3 text-center text-[10px] leading-relaxed text-ink-400">
              {ar ? "الطلب يصل إلى إدارة العروض في VIP Yemen ويُوجَّه لجهة العرض بعد التأكيد." : "Orders reach the ViP Yemen offers desk and are routed after confirmation."}
            </p>
          </div>
        </aside>
      </div>

      {related.length > 0 && (
        <div className="container-app pb-8">
          <h2 className="mb-4 text-lg font-extrabold text-cream">{ar ? "عروض أخرى" : "More offers"}</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {related.map((o) => <OfferCard key={o._id} offer={o} />)}
          </div>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gold-500/25 bg-ink-950/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2">
          <button type="button" onClick={() => setOpen(true)} disabled={expired} className="btn-gold flex-1 disabled:opacity-50">
            <ShoppingBag className="h-4 w-4" />
            {expired ? (ar ? "انتهى العرض" : "Ended") : ar ? "اطلب هذا العرض الآن" : "Order this offer"}
          </button>
          <a
            href={waText}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={ar ? "واتساب" : "WhatsApp"}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
          >
            <MessageCircle className="h-5 w-5" />
          </a>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-4 sm:items-center" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-gold-500/25 bg-ink-950 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-cream">{ar ? "طلب العرض" : "Order offer"}</h2>
                <p className="mt-1 text-xs text-ink-400">{offer.title}</p>
              </div>
              <button
                type="button"
                onClick={() => { setOpen(false); setState("idle"); setError(""); }}
                aria-label={ar ? "إغلاق" : "Close"}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600/60 text-ink-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {state === "done" ? (
              <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-300" />
                <p className="mt-2 text-sm font-extrabold text-emerald-200">{ar ? "تم استلام طلبك" : "Order received"}</p>
                <p className="mt-1 text-xs text-ink-300">{ar ? "ستتواصل معك إدارة العروض لتأكيد الطلب." : "The offers desk will contact you to confirm."}</p>
                <button type="button" onClick={() => { setOpen(false); setState("idle"); }} className="btn-ghost mx-auto mt-4">
                  {ar ? "إغلاق" : "Close"}
                </button>
              </div>
            ) : (
              <>
                <label className="mt-4 block text-xs font-bold text-ink-300">
                  {ar ? "الاسم" : "Name"} *
                  <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-sm text-cream outline-none focus:border-gold-500/60" />
                </label>
                <label className="mt-3 block text-xs font-bold text-ink-300">
                  {ar ? "رقم الهاتف / واتساب" : "Phone / WhatsApp"} *
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" inputMode="tel" className="mt-1 w-full rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-left text-sm text-cream outline-none focus:border-gold-500/60" placeholder="7XXXXXXXX" />
                </label>
                <label className="mt-3 block text-xs font-bold text-ink-300">
                  {ar ? "ملاحظة (اختياري)" : "Note (optional)"}
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="mt-1 w-full resize-none rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-sm text-cream outline-none focus:border-gold-500/60" />
                </label>
                {error && <p className="mt-2 text-xs font-bold text-rose-300">{error}</p>}
                {state === "error" && <p className="mt-2 text-xs font-bold text-rose-300">{ar ? "تعذّر الإرسال. حاول مجدداً." : "Could not send. Try again."}</p>}
                <button type="button" onClick={submit} disabled={state === "sending"} className="btn-gold mt-4 w-full disabled:opacity-60">
                  {state === "sending" ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                  {state === "sending" ? (ar ? "جارٍ الإرسال…" : "Sending…") : ar ? "إرسال الطلب" : "Send order"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
