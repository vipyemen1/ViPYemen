import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { isQueryFailure, useMutation } from "@/lib/backendShim";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Flag,
  Heart,
  ImageOff,
  MapPin,
  Maximize2,
  MessageCircle,
  Send,
  Share2,
  X,
} from "lucide-react";
import { api } from '@/lib/api';
import { useOptionalQuery, useSnapshotQuery } from "@/lib/snapshot";
import type { PublicSubmission } from "@/components/SubmissionCard";
import { RealEstateCard } from "@/components/RealEstateCard";
import { EmptyState, Spinner } from "@/components/ui";
import { useLang } from "@/lib/i18n";
import { useSeo } from "@/lib/seo";
import { PLATFORM_WHATSAPP_LINK, whatsappLink, timeAgo } from "@/lib/utils";
import {
  amountText,
  coverImage,
  locationOf,
  normalizeDigits,
  numericField,
  pricePerM2,
  purposeLabel,
  purposeOf,
} from "@/lib/property";
import { useStoredIds, toggleList } from "@/lib/propertyLists";
import { RatingForm, RatingStars } from "@/components/Rating";
import { TranslateBlock } from "@/components/TranslateBlock";
import { PropertyMap } from "@/components/PropertyMap";
import { ScrollableDialog } from "@/components/ScrollableDialog";
import { ratingsSummaryRef } from "@/lib/ratings";

function requestChannel(): string {
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return cap?.isNativePlatform?.() ? "native" : "web";
  } catch {
    return "web";
  }
}

export function PropertyPage() {
  const { id } = useParams<{ id: string }>();
  const { lang } = useLang();
  const ar = lang === "ar";
  const published = useSnapshotQuery("subm.all.real_estate", api.submissions.listPublished, {
    category: "real_estate",
  });
  const publishedError = isQueryFailure(published) ? published.error : null;
  const rows = useMemo(() => (Array.isArray(published) ? (published as unknown as PublicSubmission[]) : []), [published]);
  const item = rows.find((r) => r._id === id);

  useSeo({
    title: item ? `${item.title} — عقارات ViP Yemen` : "عقار — ViP Yemen",
    description: item
      ? `${item.title} — ${item.fields?.district ?? item.address ?? ""} · ${item.description?.slice(0, 120) ?? ""}`
      : "تفاصيل العقار على منصة ViP Yemen.",
  });

  const [imgIndex, setImgIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const touchX = useRef<number | null>(null);
  const [copied, setCopied] = useState<"phone" | "link" | null>(null);
  const [shareState, setShareState] = useState<"idle" | "done" | "error">("idle");
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderName, setOrderName] = useState("");
  const [orderPhone, setOrderPhone] = useState("");
  const [orderNote, setOrderNote] = useState("");
  const [orderState, setOrderState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [orderError, setOrderError] = useState("");
  const createRequest = useMutation(api.requests.create);
  const favorites = useStoredIds("favorites");
  const rating = useOptionalQuery(ratingsSummaryRef, {
    subjectType: "submission",
    subjectId: id ?? "",
  });

  const images = useMemo(() => {
    if (!item) return [];
    const urls = item.attachments.map((a) => a.url).filter((u): u is string => Boolean(u));
    const cover = coverImage(item);
    const all = cover ? [cover, ...urls] : urls;
    return Array.from(new Set(all));
  }, [item]);

  useEffect(() => {
    setImgIndex(0);
  }, [item?._id]);

  if (published === undefined && !item) {
    return (
      <div className="flex justify-center py-24 text-gold-400">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (publishedError) {
    return (
      <div className="container-app py-20">
        <EmptyState title={publishedError} hint={ar ? "تعذّر تحميل العقارات من Supabase." : "Properties could not be loaded from Supabase."} />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="container-app py-20">
        <EmptyState
          title={ar ? "العقار غير موجود أو لم يعد منشوراً" : "Property not found or no longer published"}
          hint={ar ? "قد يكون انتهت مدة الإعلان. تصفّح بقية العقارات المتاحة." : "The listing may have expired. Browse other properties."}
        />
        <div className="mt-6 flex justify-center">
          <Link to="/real-estate" className="btn-gold">
            <ArrowRight className="h-4 w-4" />
            {ar ? "العودة إلى العقارات" : "Back to properties"}
          </Link>
        </div>
      </div>
    );
  }

  const sold = item.status === "sold";
  const purpose = purposeOf(item);
  const area = numericField(item, "area");
  const rooms = numericField(item, "rooms");
  const floors = numericField(item, "floors");
  const baths = numericField(item, "bathrooms");
  const perM2 = pricePerM2(item);
  const district = locationOf(item);
  const isOwner = item.type === "owner";
  const isSaved = favorites.includes(item._id);
  const shareUrl = typeof window !== "undefined" ? window.location.href : "";

  const waText = ar
    ? `مرحباً، بخصوص إعلان «${item.title}» على منصة ViP Yemen (${district}). أريد التأكد من توفره وتفاصيله.`
    : `Hello, regarding "${item.title}" on ViP Yemen (${district}). I would like to confirm availability and details.`;
  const advertiserWa = isOwner && item.phone ? whatsappLink(item.phone, waText) : null;
  const platformWa = `${PLATFORM_WHATSAPP_LINK}?text=${encodeURIComponent(waText)}`;

  const specRows = [
    item.fields?.propertyType ? { label: ar ? "نوع العقار" : "Property type", value: item.fields.propertyType } : null,
    purpose ? { label: ar ? "الغرض" : "Purpose", value: purposeLabel(purpose, lang) } : null,
    area ? { label: ar ? "المساحة" : "Area", value: `${area.toLocaleString("en-US")} ${ar ? "م²" : "m²"}` } : null,
    rooms ? { label: ar ? "الغرف" : "Rooms", value: String(rooms) } : null,
    floors ? { label: ar ? "الطوابق" : "Floors", value: String(floors) } : null,
    baths ? { label: ar ? "الحمامات" : "Bathrooms", value: String(baths) } : null,
    district ? { label: ar ? "الحي / المدينة" : "District / City", value: district } : null,
    item.price ? { label: ar ? "السعر" : "Price", value: amountText(item.price, item.currency, lang) } : null,
    perM2 ? { label: ar ? "سعر المتر" : "Price per m²", value: `${perM2.toLocaleString("en-US")} ${item.currency === "usd" ? "$" : ar ? "ريال" : "YER"}` } : null,
  ].filter((r): r is { label: string; value: string } => Boolean(r));

  const similar = rows
    .filter((r) => r._id !== item._id && district && locationOf(r).includes(district))
    .slice(0, 3);

  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: item!.title, text: item!.title, url: shareUrl });
        setShareState("done");
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setShareState("done");
        setCopied("link");
      }
    } catch {
      setShareState("error");
    }
    window.setTimeout(() => setShareState("idle"), 2500);
  }

  async function copyPhone() {
    try {
      await navigator.clipboard.writeText(item!.phone);
      setCopied("phone");
      window.setTimeout(() => setCopied(null), 2500);
    } catch {
      setCopied(null);
    }
  }

  function closeOrder() {
    setOrderOpen(false);
    setOrderState("idle");
    setOrderError("");
  }

  async function submitOrder() {
    if (orderName.trim().length < 2) {
      setOrderError(ar ? "يرجى كتابة الاسم (حرفان على الأقل)." : "Please enter your name (min 2 characters).");
      return;
    }
    const digits = normalizeDigits(orderPhone).replace(/\D/g, "");
    if (digits.length < 7) {
      setOrderError(ar ? "يرجى إدخال رقم هاتف صحيح." : "Please enter a valid phone number.");
      return;
    }
    setOrderError("");
    setOrderState("sending");
    try {
      await createRequest({
        submissionId: item!._id as never,
        name: orderName.trim(),
        phone: orderPhone.trim(),
        note: orderNote.trim() || undefined,
        channel: requestChannel(),
      });
      setOrderState("done");
    } catch {
      setOrderState("error");
    }
  }

  return (
    <div className="animate-fade-up pb-28">
      {/* المسار */}
      <div className="border-b border-ink-700/40">
        <div className="container-app flex items-center gap-2 py-4 text-xs font-semibold text-ink-400">
          <Link to="/real-estate" className="transition-colors hover:text-gold-300">
            {ar ? "العقارات" : "Real Estate"}
          </Link>
          <span>/</span>
          <span className="line-clamp-1 text-ink-200">{item.title}</span>
        </div>
      </div>

      <div className="container-app py-6 sm:py-8">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          {/* المعرض */}
          <div>
            <div
              className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-ink-700/50 bg-ink-900"
              onTouchStart={(e) => {
                touchX.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (touchX.current === null || images.length < 2) return;
                const dx = (e.changedTouches[0]?.clientX ?? 0) - touchX.current;
                touchX.current = null;
                if (Math.abs(dx) < 40) return;
                setImgIndex((i) =>
                  dx > 0 ? (i - 1 + images.length) % images.length : (i + 1) % images.length
                );
              }}
            >
              {images.length > 0 ? (
                <button type="button" onClick={() => setZoom(true)} className="group h-full w-full" aria-label={ar ? "تكبير الصورة" : "Zoom photo"}>
                  <img src={images[imgIndex]} alt={`${item.title} — ${imgIndex + 1}`} className="h-full w-full object-cover" />
                  <span className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-ink-950/70 px-2.5 py-1 text-[11px] font-black text-white backdrop-blur">
                    <Maximize2 className="h-3 w-3" /> {imgIndex + 1} / {images.length}
                  </span>
                </button>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-400">
                  <ImageOff className="h-9 w-9" />
                  <span className="text-xs font-bold">{ar ? "لا توجد صور لهذا العقار" : "No photos for this property"}</span>
                </div>
              )}

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setImgIndex((i) => (i - 1 + images.length) % images.length)}
                    aria-label={ar ? "السابق" : "Previous"}
                    className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-ink-950/70 text-white backdrop-blur transition-colors hover:bg-gold-500 hover:text-ink-950"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setImgIndex((i) => (i + 1) % images.length)}
                    aria-label={ar ? "التالي" : "Next"}
                    className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-ink-950/70 text-white backdrop-blur transition-colors hover:bg-gold-500 hover:text-ink-950"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                </>
              )}

              <div className="absolute left-3 top-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => toggleList("favorites", item._id)}
                  aria-label={isSaved ? (ar ? "إزالة من المفضلة" : "Remove from favorites") : ar ? "حفظ" : "Save"}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border shadow-lg backdrop-blur ${
                    isSaved ? "border-rose-400/50 bg-rose-500/20 text-rose-300" : "border-white/20 bg-ink-950/55 text-white"
                  }`}
                >
                  <Heart className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={share}
                  aria-label={ar ? "مشاركة" : "Share"}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-ink-950/55 text-white shadow-lg backdrop-blur"
                >
                  {shareState === "done" ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {images.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {images.map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setImgIndex(i)}
                    className={`h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${
                      i === imgIndex ? "border-gold-500" : "border-transparent opacity-70 hover:opacity-100"
                    }`}
                  >
                    <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            {/* 📱 معلومات العقار الأساسية أولاً على الجوال — قبل الوصف والمواصفات */}
            <section className="mt-4 rounded-2xl border border-gold-500/25 bg-gradient-to-b from-ink-900 to-ink-950 p-5 lg:hidden">
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-black ${
                    sold
                      ? "border-ink-500/40 bg-ink-800 text-ink-300"
                      : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {sold ? (ar ? "تم البيع" : "Sold") : ar ? "متاح" : "Available"}
                </span>
                <span className="text-[11px] font-bold text-ink-400">{purposeLabel(purpose, lang)}</span>
              </div>
              <h1 className="mt-3 text-xl font-black leading-snug text-cream">{item.title}</h1>
              <div className="mt-2"><RatingStars summary={rating} /></div>
              <p className="mt-3 text-2xl font-black text-gold-300">
                {item.price ? amountText(item.price, item.currency, lang) : ar ? "السعر عند التواصل" : "Price on request"}
              </p>
              {district && (
                <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-ink-300">
                  <MapPin className="h-3.5 w-3.5 text-gold-500/80" /> {district}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {area && <span className="chip">{area.toLocaleString("en-US")} {ar ? "م²" : "m²"}</span>}
                {rooms && <span className="chip">{rooms} {ar ? "غرف" : "rooms"}</span>}
                {floors && <span className="chip">{floors} {ar ? "طوابق" : "floors"}</span>}
                {baths && <span className="chip">{baths} {ar ? "حمامات" : "baths"}</span>}
              </div>
              <button
                type="button"
                onClick={() => setOrderOpen(true)}
                disabled={sold}
                className="btn-gold mt-4 w-full disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {sold ? (ar ? "تم البيع" : "Sold") : ar ? "اطلب العقار عبر VIP Yemen" : "Order property via VIP Yemen"}
              </button>
              <a
                href={advertiserWa ?? platformWa}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-extrabold text-emerald-300"
              >
                <MessageCircle className="h-4 w-4" />
                {advertiserWa ? (ar ? "تواصل مع المعلن عبر واتساب" : "Chat advertiser on WhatsApp") : ar ? "تواصل مع فريق VIP Yemen عبر واتساب" : "Chat VIP Yemen team on WhatsApp"}
              </a>
            </section>

            {/* الوصف */}
            {item.description && (
              <section className="mt-6 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-5">
                <h2 className="text-base font-extrabold text-cream">{ar ? "وصف العقار" : "Description"}</h2>
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-200">{item.description}</p>
              </section>
            )}

            <PropertyMap
              latitude={item.fields?.latitude}
              longitude={item.fields?.longitude}
              label={item.title}
              lang={lang}
            />

            {/* المواصفات */}
            <section className="mt-4 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-5">
              <h2 className="text-base font-extrabold text-cream">{ar ? "المواصفات الكاملة" : "Full specs"}</h2>
              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {specRows.map((row) => (
                  <div key={row.label} className="rounded-xl border border-ink-700/50 bg-ink-950/40 p-3">
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-ink-400">{row.label}</dt>
                    <dd className="mt-1 break-words text-sm font-extrabold text-cream">{row.value}</dd>
                  </div>
                ))}
              </dl>
              {item.fields?.documents && (
                <div className="mt-4 rounded-xl border border-ink-700/50 bg-ink-950/40 p-3">
                  <p className="text-[10px] font-bold text-ink-400">{ar ? "الأوراق والمستندات" : "Documents"}</p>
                  <p className="mt-1 whitespace-pre-line text-sm text-ink-200">{item.fields.documents}</p>
                </div>
              )}
            </section>

            <div className="mt-4">
              <TranslateBlock title={item.title} description={item.description ?? ""} />
              <RatingForm subjectType="submission" subjectId={item._id} />
            </div>

            {/* المعلن */}
            <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold-500/25 bg-gold-500/5 p-5">
              <div>
                <p className="text-[10px] font-bold text-ink-400">{ar ? "جهة النشر" : "Published by"}</p>
                <p className="mt-1 flex items-center gap-2 text-sm font-extrabold text-cream">
                  {item.fullName}
                  {item.phoneVerified && <BadgeCheck className="h-4 w-4 text-emerald-300" />}
                </p>
                <p className="mt-1 flex items-center gap-1 text-xs text-ink-300">
                  <Clock className="h-3.5 w-3.5" /> {timeAgo(item.publishedAt ?? item.createdAt)}
                </p>
              </div>
              {district && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(district)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-ghost"
                >
                  <MapPin className="h-4 w-4" /> {ar ? "عرض الموقع على الخريطة" : "View on map"}
                </a>
              )}
            </section>
          </div>

          {/* بطاقة الطلب */}
          <aside className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
            <div className="rounded-2xl border border-gold-500/25 bg-gradient-to-b from-ink-900 to-ink-950 p-5 shadow-xl">
              <div className="flex items-start justify-between gap-2">
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-black ${sold ? "border-ink-500/40 bg-ink-800 text-ink-300" : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"}`}>
                  {sold ? (ar ? "تم البيع" : "Sold") : ar ? "متاح" : "Available"}
                </span>
                <span className="text-[11px] font-bold text-ink-400">{purposeLabel(purpose, lang)}</span>
              </div>

              <p className="mt-4 text-2xl font-black text-gold-300">
                {item.price ? amountText(item.price, item.currency, lang) : ar ? "السعر عند التواصل" : "Price on request"}
              </p>
              {perM2 && (
                <p className="mt-1 text-[11px] font-semibold text-ink-400">
                  {ar ? "سعر المتر" : "Per m²"}: {perM2.toLocaleString("en-US")} {item.currency === "usd" ? "$" : ar ? "ريال" : "YER"}
                </p>
              )}

              <h1 className="mt-3 text-lg font-extrabold leading-snug text-cream">{item.title}</h1>
              <div className="mt-2">
                <RatingStars summary={rating} />
              </div>
              {district && (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-ink-300">
                  <MapPin className="h-3.5 w-3.5 text-gold-500/80" /> {district}
                </p>
              )}

              <button
                type="button"
                onClick={() => setOrderOpen(true)}
                disabled={sold}
                className="btn-gold mt-5 w-full disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {sold ? (ar ? "تم البيع" : "Sold") : ar ? "اطلب العقار عبر VIP Yemen" : "Order property via VIP Yemen"}
              </button>

              <a
                href={advertiserWa ?? platformWa}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-extrabold text-emerald-300 transition-colors hover:bg-emerald-500/20"
              >
                <MessageCircle className="h-4 w-4" />
                {advertiserWa
                  ? ar ? "تواصل مع المعلن عبر واتساب" : "Chat advertiser on WhatsApp"
                  : ar ? "تواصل مع فريق VIP Yemen عبر واتساب" : "Chat VIP Yemen team on WhatsApp"}
              </a>

              <div className="mt-2 grid grid-cols-2 gap-2">
                {isOwner && item.phone && (
                  <button type="button" onClick={copyPhone} className="btn-ghost w-full !px-2 text-[11px]">
                    {copied === "phone" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === "phone" ? (ar ? "تم النسخ" : "Copied") : ar ? "نسخ رقم المعلن" : "Copy number"}
                  </button>
                )}
                <a
                  href={`${PLATFORM_WHATSAPP_LINK}?text=${encodeURIComponent(
                    ar
                      ? `بلاغ عن إعلان غير صحيح: «${item.title}» — ${shareUrl}`
                      : `Report a false listing: "${item.title}" — ${shareUrl}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-ghost w-full !px-2 text-[11px]"
                >
                  <Flag className="h-3.5 w-3.5" /> {ar ? "الإبلاغ عن إعلان" : "Report listing"}
                </a>
              </div>

              <p className="mt-3 text-center text-[10px] leading-relaxed text-ink-400">
                {ar
                  ? "الطلب يصل إلى إدارة VIP Yemen للتأكد من توفر العقار قبل الربط مع صاحبه."
                  : "Your order reaches ViP Yemen management to confirm availability before connecting you."}
              </p>
            </div>
          </aside>
        </div>

        {/* عقارات مشابهة */}
        {similar.length > 0 && (
          <section className="mt-12">
            <h2 className="mb-4 text-lg font-extrabold text-cream">
              {ar ? "عقارات مشابهة في نفس المنطقة" : "Similar properties in the same district"}
            </h2>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {similar.map((s) => (
                <RealEstateCard key={s._id} item={s} />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* شريط الطلب الثابت */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gold-500/25 bg-ink-950/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2">
          <button
            type="button"
            onClick={() => setOrderOpen(true)}
            disabled={sold}
            className="btn-gold flex-1 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {sold ? (ar ? "تم البيع" : "Sold") : ar ? "اطلب العقار عبر VIP Yemen" : "Order via VIP Yemen"}
          </button>
          <a
            href={advertiserWa ?? platformWa}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={ar ? "واتساب" : "WhatsApp"}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
          >
            <MessageCircle className="h-5 w-5" />
          </a>
        </div>
      </div>

      {/* نافذة الطلب — Portal يمنع خروجها عن الشاشة في أي موضع تمرير */}
      <ScrollableDialog
        open={orderOpen}
        onClose={closeOrder}
        title={ar ? "طلب العقار عبر VIP Yemen" : "Order via ViP Yemen"}
        subtitle={item.title}
        closeLabel={ar ? "إغلاق" : "Close"}
      >
            {orderState === "done" ? (
              <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-300" />
                <p className="mt-2 text-sm font-extrabold text-emerald-200">
                  {ar ? "تم استلام طلبك بنجاح" : "Request received"}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-300">
                  {ar
                    ? "سيتواصل معك فريق VIP Yemen لتأكيد توفر العقار وربطك بصاحبه."
                    : "The ViP Yemen team will contact you to confirm availability and connect you with the owner."}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOrderOpen(false);
                    setOrderState("idle");
                    setOrderName("");
                    setOrderPhone("");
                    setOrderNote("");
                  }}
                  className="btn-ghost mx-auto mt-4"
                >
                  {ar ? "إغلاق" : "Close"}
                </button>
              </div>
            ) : (
              <>
                <label className="mt-4 block text-xs font-bold text-ink-300">
                  {ar ? "الاسم" : "Name"} *
                  <input
                    value={orderName}
                    onChange={(e) => setOrderName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-sm text-cream outline-none focus:border-gold-500/60"
                    placeholder={ar ? "اسمك الكامل" : "Your full name"}
                  />
                </label>
                <label className="mt-3 block text-xs font-bold text-ink-300">
                  {ar ? "رقم الهاتف / واتساب" : "Phone / WhatsApp"} *
                  <input
                    value={orderPhone}
                    onChange={(e) => setOrderPhone(e.target.value)}
                    inputMode="tel"
                    dir="ltr"
                    className="mt-1 w-full rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-left text-sm text-cream outline-none focus:border-gold-500/60"
                    placeholder="7XXXXXXXX"
                  />
                </label>
                <label className="mt-3 block text-xs font-bold text-ink-300">
                  {ar ? "ملاحظة (اختياري)" : "Note (optional)"}
                  <textarea
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    rows={2}
                    className="mt-1 w-full resize-none rounded-xl border border-ink-600/60 bg-ink-900/70 px-3 py-2.5 text-sm text-cream outline-none focus:border-gold-500/60"
                    placeholder={ar ? "أي تفاصيل تريد إضافتها" : "Anything else"}
                  />
                </label>

                {orderError && <p className="mt-2 text-xs font-bold text-rose-300">{orderError}</p>}
                {orderState === "error" && (
                  <p className="mt-2 text-xs font-bold text-rose-300">
                    {ar ? "تعذّر إرسال الطلب. تحقق من الاتصال وحاول مجدداً." : "Could not send. Check your connection and try again."}
                  </p>
                )}

                <button
                  type="button"
                  onClick={submitOrder}
                  disabled={orderState === "sending"}
                  className="btn-gold mt-4 w-full disabled:opacity-60"
                >
                  {orderState === "sending" ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                  {orderState === "sending" ? (ar ? "جارٍ الإرسال…" : "Sending…") : ar ? "إرسال الطلب" : "Send request"}
                </button>
              </>
            )}
      </ScrollableDialog>

      {/* تكبير الصورة */}
      {zoom && images.length > 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4" role="dialog" aria-modal="true">
          <button
            type="button"
            onClick={() => setZoom(false)}
            aria-label={ar ? "إغلاق" : "Close"}
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <img src={images[imgIndex]} alt={item.title} className="max-h-full max-w-full object-contain" />
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setImgIndex((i) => (i - 1 + images.length) % images.length)}
                className="absolute right-4 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white"
                aria-label={ar ? "السابق" : "Previous"}
              >
                <ChevronRight className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setImgIndex((i) => (i + 1) % images.length)}
                className="absolute left-4 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white"
                aria-label={ar ? "التالي" : "Next"}
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
