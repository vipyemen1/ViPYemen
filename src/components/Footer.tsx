import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@/lib/backendShim";
import { useOptionalQuery } from "@/lib/snapshot";
import { api } from '@/lib/api';
import { LogoMark } from "@/components/Logo";
import { UpdateBadge } from "./UpdateNotice";
import {
  Mail,
  Phone,
  MapPin,
  MessageCircle,
  ArrowUp,
  Landmark,
  Smartphone,
  Clock,
  Apple,
} from "lucide-react";
import { Logo } from "./Logo";
import { Loader2, Send } from "lucide-react";
import { ExitButton } from "./ExitButton";
import { useLang } from "@/lib/i18n";
import { PLATFORM_WHATSAPP_LINK, openExternal } from "@/lib/utils";
import { isNativeApp } from "@/lib/native";
import {
  FacebookIcon,
  TelegramIcon,
  WhatsAppIcon,
  TikTokIcon,
  XIcon,
  LinkedInIcon,
  InstagramIcon,
  YouTubeIcon,
} from "./ChannelIcons";
import {
  FACEBOOK_GROUP_URL,
  FACEBOOK_PAGE_URL,
  INSTAGRAM_URL,
  LINKEDIN_URL,
  TELEGRAM_BOT_URL,
  TELEGRAM_CHANNEL_URL,
  TIKTOK_URL,
  WHATSAPP_COMMUNITY_URL,
  X_URL,
  YOUTUBE_URL,
} from "@/lib/socialLinks";
import { DEFAULT_APP_STORES, normalizeAppStores, resolveStore } from "@/lib/appStores";
import { APP_VERSION } from "@/lib/version";

// وجهة أيقونة أندرويد: متجر APKPure (تُنشر النسخة الأحدث هناك يدوياً).
// أي رابط يضعه المشرف في لوحة المطوّر يتقدّم على هذا الافتراضي.
const NATIVE_APK_URL = "https://apkpure.com/vipyemen/com.vip.yemen/download";
/** نموذج تواصل سريع يحفظ الرسالة في لوحة الإدارة وينشئ إشعاراً فورياً. */
function FooterContactForm() {
  const { lang } = useLang();
  const submit = useMutation(api.requests.contactMessage);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  // 🕵️ فخّ البوتات: مخفي عن الإنسان تماماً، وأي قيمة فيه تُسقط الرسالة صامتة.
  const [website, setWebsite] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const waText = encodeURIComponent(
    `${lang === "ar" ? "رسالة من" : "Message from"} ${name}\n${phone}\n${message}`
  );

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2 || phone.replace(/\D/g, "").length < 7 || message.trim().length < 5) {
      setError(lang === "ar" ? "أكمل الاسم والهاتف والرسالة." : "Complete name, phone and message.");
      return;
    }
    setError("");
    setState("sending");
    try {
      await submit({
        name: name.trim(),
        phone: phone.trim(),
        message: message.trim(),
        channel: "footer",
        website,
      });
      setState("done");
      setName("");
      setPhone("");
      setMessage("");
    } catch (err: any) {
      setError(err?.message ?? (lang === "ar" ? "تعذّر الإرسال" : "Could not send"));
      setState("error");
    }
  }

  return (
    <form onSubmit={send} className="mt-4 rounded-xl border border-ink-700/70 bg-ink-950/50 p-3">
      <p className="text-xs font-extrabold text-gold-200">
        {lang === "ar" ? "تواصل سريع" : "Quick contact"}
      </p>
      {state === "done" ? (
        <div className="mt-2 space-y-2 text-[11px] leading-relaxed text-emerald-200">
          <p>{lang === "ar" ? "✅ وصلت رسالتك للإدارة وسيتم الرد عليك. يُسمح برسالة واحدة كل 24 ساعة لكل رقم." : "✅ Message received. One message per phone every 24 hours."}</p>
          <div className="flex flex-wrap gap-2">
            <a href={`https://wa.me/967711780999?text=${waText}`} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-[#25d366]/20 px-2 py-1 font-bold text-[#4ade80]">
              {lang === "ar" ? "إرسال نسخة واتساب" : "Send WhatsApp copy"}
            </a>
            <a href={`mailto:ViPYemen1@outlook.com?subject=ViP%20Yemen&body=${waText}`} className="rounded-lg bg-gold-500/15 px-2 py-1 font-bold text-gold-200">
              {lang === "ar" ? "نسخة بالبريد" : "Email copy"}
            </a>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-2 grid gap-2">
            <input
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
            />
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={lang === "ar" ? "الاسم" : "Name"} className="h-8 rounded-lg border border-ink-700 bg-ink-900 px-2 text-[11px] text-cream outline-none focus:border-gold-500/60" />
            <input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" inputMode="tel" placeholder={lang === "ar" ? "رقم الجوال" : "Phone"} className="h-8 rounded-lg border border-ink-700 bg-ink-900 px-2 text-left text-[11px] text-cream outline-none focus:border-gold-500/60" />
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2} placeholder={lang === "ar" ? "رسالتك" : "Message"} className="resize-none rounded-lg border border-ink-700 bg-ink-900 px-2 py-1.5 text-[11px] text-cream outline-none focus:border-gold-500/60" />
          </div>
          {error && <p className="mt-1 text-[10px] font-bold text-rose-300">{error}</p>}
          <p className="mt-1 text-[10px] leading-relaxed text-ink-400">
            {lang === "ar" ? "رقم هاتف حقيقي مطلوب — رسالة واحدة يومياً لكل عميل." : "A real phone is required — one message per customer per day."}
          </p>
          <button type="submit" disabled={state === "sending"} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-gold-500 px-2 py-1.5 text-[11px] font-black text-ink-950 disabled:opacity-60">
            {state === "sending" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {lang === "ar" ? "إرسال للإدارة" : "Send to admin"}
          </button>
        </>
      )}
    </form>
  );
}

/**
 * Store badges: the list comes from the Developer dashboard (settings.appStores,
 * managed in src/lib/appStores.ts). Adding a store URL there activates it here
 * instantly, and the primary store is what «Apps» opens.
 */
function StoreBadges() {
  const { t, lang } = useLang();
  const publicSettings = useOptionalQuery(
    api.settings.getPublicSettings,
    (import.meta as any).env?.VITE_backend_URL ? {} : "skip"
  );
  // عند تعطّل backend نقرأ الإعدادات من Supabase مباشرة (/api/public-settings)
  // فتبقى روابط المتاجر فعّالة بلا أي اعتماد على Backend ثانٍ.
  const [remoteSettings, setRemoteSettings] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    if (Object.keys(publicSettings ?? {}).length) return;
    let alive = true;
    fetch("/api/public-settings", { headers: { Accept: "application/json" } })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (alive && data && typeof data.settings === "object") setRemoteSettings(data.settings);
      })
      .catch(() => {
        /* الشبكة فقط — الافتراضي في appStores يكفي */
      });
    return () => {
      alive = false;
    };
  }, [publicSettings]);

  const source = Object.keys(publicSettings ?? {}).length ? publicSettings : remoteSettings;
  const stores = normalizeAppStores(source?.appStores);
  const list = stores.length ? stores : DEFAULT_APP_STORES;
  const androidStore = resolveStore(list, "android");
  const iosStore =
    list.find((store) => store.platform === "ios" || store.platform === "both") ?? null;
  const legacyIos = (source?.iosDownloadUrl as string | undefined)?.trim() || "";
  const iosUrl = iosStore?.url || legacyIos;
  const androidUrl =
    androidStore?.url ||
    (source?.androidDownloadUrl as string | undefined)?.trim() ||
    NATIVE_APK_URL;
  const badge =
    "flex items-center gap-2 rounded-xl border border-gold-500/40 bg-gold-500/10 px-3.5 py-2 text-xs font-bold text-gold-300 transition-all hover:-translate-y-0.5 hover:border-gold-500/70 hover:bg-gold-500/15 disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="mt-4">
      {/* تذكير بسيط بوجود تحديث يظهر فوق أيقونة تحميل التطبيق — بدون أي رابط */}
      <UpdateBadge />
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Real buttons (not anchors): the store badges act on click only and
            the iOS one is genuinely disabled until a URL is saved, so keyboard
            users get the same behaviour as pointer users. */}
        <button
          type="button"
          onClick={() => openExternal(androidUrl)}
          aria-label={t("footerDownloadAndroid")}
          title={t("footerDownloadAndroid")}
          className={badge}
        >
          <Smartphone className="h-4 w-4" />
          <span>
            {lang === "ar" ? "أندرويد" : "Android"} — {androidStore?.name ?? "APK"}
          </span>
        </button>
        <button
          type="button"
          onClick={() => iosUrl && openExternal(iosUrl)}
          disabled={!iosUrl}
          aria-label={iosUrl ? t("footerDownloadIos") : t("footerIosSoon")}
          title={iosUrl ? t("footerDownloadIos") : t("footerIosSoon")}
          className={badge}
        >
          <Apple className="h-4 w-4" />
          <span>{lang === "ar" ? "آيفون — App Store" : "iOS — App Store"}</span>
        </button>
      </div>
    </div>
  );
}

/**
 * أيقونات التواصل في الفوتر — كلها شعارات رسمية ممتلئة بلون علامتها، وكل
 * الروابط تأتي من src/lib/socialLinks.ts (مصدر واحد) فلا تتكرر ولا تختلف
 * عن صفحة القنوات ولا عن نقطة /channels في الباك اند.
 */
const SOCIALS = [
  { icon: WhatsAppIcon, href: WHATSAPP_COMMUNITY_URL, brand: "#25D366", labelAr: "مجتمع واتساب", labelEn: "WhatsApp Community" },
  { icon: TelegramIcon, href: TELEGRAM_CHANNEL_URL, brand: "#229ED9", labelAr: "قناة تيليجرام", labelEn: "Telegram Channel" },
  { icon: TelegramIcon, href: TELEGRAM_BOT_URL, brand: "#229ED9", labelAr: "بوت تيليجرام", labelEn: "Telegram Bot" },
  { icon: FacebookIcon, href: FACEBOOK_PAGE_URL, brand: "#1877F2", labelAr: "صفحة فيسبوك", labelEn: "Facebook Page" },
  { icon: FacebookIcon, href: FACEBOOK_GROUP_URL, brand: "#1877F2", labelAr: "مجموعة فيسبوك", labelEn: "Facebook Group" },
  { icon: InstagramIcon, href: INSTAGRAM_URL, brand: "#E1306C", labelAr: "إنستغرام", labelEn: "Instagram" },
  { icon: TikTokIcon, href: TIKTOK_URL, brand: "#25F4EE", labelAr: "تيك توك", labelEn: "TikTok" },
  { icon: XIcon, href: X_URL, brand: "#FFFFFF", labelAr: "تويتر / X", labelEn: "Twitter / X" },
  { icon: YouTubeIcon, href: YOUTUBE_URL, brand: "#FF0000", labelAr: "يوتيوب", labelEn: "YouTube" },
  { icon: LinkedInIcon, href: LINKEDIN_URL, brand: "#0A66C2", labelAr: "لينكدإن", labelEn: "LinkedIn" },
];

const SECTION_LINKS = [
  { to: "/jobs", ar: "قسم التوظيف", en: "Jobs Section" },
  { to: "/real-estate", ar: "قسم التسويق العقاري", en: "Real Estate Section" },
  { to: "/emarket", ar: "قسم التسويق الإلكتروني", en: "E-Marketing Section" },
  { to: "/software", ar: "قسم البرمجيات وتطوير التطبيقات", en: "Software & Development" },
  { to: "/offers", ar: "قسم العروض الترويجية", en: "Promotional Offers" },
  { to: "/apps", ar: "تحميل التطبيقات الأصلية", en: "Native Apps" },
  { to: "/channels", ar: "قنواتنا الرقمية", en: "Our Digital Channels" },
  { to: "/assistant", ar: "المساعد — البحث الشامل", en: "Assistant — Smart Search" },
];

export function Footer() {
  const { t, lang } = useLang();
  return (
    <footer className="mt-20 border-t border-ink-700/50 bg-ink-950">
      <div className="container-app grid gap-10 py-14 md:grid-cols-3">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-cream/80">
            {t("footerDesc")}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {SOCIALS.map((s) => (
              <a
                key={lang === "ar" ? s.labelAr : s.labelEn}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={lang === "ar" ? s.labelAr : s.labelEn}
                title={lang === "ar" ? s.labelAr : s.labelEn}
                className="group flex h-10 w-10 items-center justify-center rounded-xl border border-ink-600/60 bg-ink-900/60 text-ink-300 transition-all hover:-translate-y-0.5 hover:border-gold-500/60 hover:bg-ink-800 hover:text-gold-300"
              >
                <s.icon
                  className="h-[18px] w-[18px] transition-transform duration-200 group-hover:scale-110"
                  style={{ color: s.brand }}
                />
              </a>
            ))}
          </div>
        </div>

        <div>
          <h3 className="mb-4 text-sm font-black text-gold-200">{t("footerSections")}</h3>
          <ul className="space-y-2.5 text-sm font-semibold text-ink-100">
            {SECTION_LINKS.map((l) => (
              <li key={l.to}>
                <Link className="text-cream/90 transition-colors hover:text-gold-300" to={l.to}>
                  {lang === "ar" ? l.ar : l.en}
                </Link>
              </li>
            ))}
            <li>
              <a
                className="text-cream/90 transition-colors hover:text-gold-300"
                href={PLATFORM_WHATSAPP_LINK}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("footerGetApp")}
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="mb-4 text-sm font-black text-gold-200">{t("footerContact")}</h3>
          <ul className="space-y-3 text-sm text-ink-100">
            <li className="flex items-center gap-2.5 rounded-xl border border-[#25d366]/25 bg-[#25d366]/[0.08] px-3 py-2.5">
              <WhatsAppIcon className="h-4 w-4 shrink-0 text-[#25d366]" />
              <a
                href="https://wa.me/967711780999"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-cream transition-colors hover:text-[#4ade80]"
                aria-label="WhatsApp: 967711780999"
              >
                {lang === "ar" ? "واتساب:" : "WhatsApp:"} <span dir="ltr">711780999</span>
              </a>
            </li>
            <li className="flex items-center gap-2.5 rounded-xl border border-sky-500/25 bg-sky-500/[0.08] px-3 py-2.5">
              <Phone className="h-4 w-4 shrink-0 text-sky-400" />
              <a
                href="tel:+967773597404"
                className="font-bold text-cream transition-colors hover:text-sky-300"
                aria-label="Call: 967773597404"
              >
                {lang === "ar" ? "اتصال:" : "Call:"} <span dir="ltr">773597404</span>
              </a>
            </li>
            <li className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 shrink-0 text-gold-400" />
              <a
                href="mailto:ViPYemen1@outlook.com"
                className="transition-colors hover:text-gold-300"
                dir="ltr"
              >
                ViPYemen1@outlook.com
              </a>
            </li>
            <li className="flex items-center gap-2.5">
              <MapPin className="h-4 w-4 shrink-0 text-gold-400" />
              {t("footerSanaa")}
            </li>
            <li className="flex items-center gap-2.5 text-xs text-ink-300">
              <Clock className="h-4 w-4 shrink-0 text-gold-400" />
              {lang === "ar" ? "السبت – الخميس، 9 صباحاً – 9 مساءً" : "Sat – Thu, 9 AM – 9 PM"}
            </li>
          </ul>
          <FooterContactForm />
          <a href={PLATFORM_WHATSAPP_LINK} target="_blank" rel="noopener noreferrer" className="btn-gold mt-5 !py-2.5 text-xs">
            <MessageCircle className="h-4 w-4" />
            {t("footerContactWa")}
          </a>
          <Link
            to="/payment"
            className="mt-3 flex w-fit items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-300 transition-all hover:-translate-y-0.5 hover:border-emerald-500/70"
            aria-label={t("footerPayments")}
          >
            <Landmark className="h-4 w-4" />
            {t("footerPayments")}
          </Link>
          <StoreBadges />
          <div className="mt-5 flex flex-wrap gap-4 text-xs font-semibold text-ink-400">
            <Link className="transition-colors hover:text-gold-300" to="/privacy-policy">{t("footerPrivacy")}</Link>
            <Link className="transition-colors hover:text-gold-300" to="/terms">{t("footerTerms")}</Link>
          </div>
        </div>
      </div>

      <div className="border-t border-ink-700/50 py-4">
        <div className="container-app flex flex-col items-center justify-between gap-4 text-xs text-ink-400 lg:flex-row">
          <p className="text-center text-cream/70 lg:text-left">
            © 2026 VIP Yemen — {t("footerAllRights")} · {lang === "ar" ? "المالك: المهندس علي درهم الدحان" : "Owned by Eng. Ali Al-Dahan"} · <span dir="ltr">{APP_VERSION}</span>
          </p>

          {/* Quick direct contact — call + WhatsApp */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <a
              href="tel:+967773597404"
              dir="ltr"
              aria-label="Direct call: 967773597404"
              title={t("footerDirectCall")}
              className="flex items-center gap-2 rounded-full border border-ink-600/60 bg-ink-900/60 px-3.5 py-2 font-bold text-ink-100 transition-all hover:-translate-y-0.5 hover:border-gold-500/60 hover:text-gold-300"
            >
              <Phone className="h-3.5 w-3.5 text-gold-400" />
              <span>{lang === "ar" ? "اتصال:" : "Call:"} +967 773 597 404</span>
            </a>
            <a
              href="https://wa.me/967711780999?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D9%8B%D8%8C%20%D8%A3%D8%AA%D9%88%D8%A7%D8%B5%D9%84%20%D9%85%D8%B9%20%D9%85%D9%86%D8%B5%D8%A9%20ViP%20Yemen"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp: 967711780999"
              title={t("footerContactWa")}
              className="flex items-center gap-2 rounded-full border border-[#25d366]/40 bg-[#25d366]/10 px-3.5 py-2 font-bold text-ink-100 transition-all hover:-translate-y-0.5 hover:border-[#25d366]/80 hover:text-[#4ade80]"
            >
              <WhatsAppIcon className="h-3.5 w-3.5 text-[#4ade80]" />
              <span dir="ltr">{lang === "ar" ? "واتساب:" : "WhatsApp:"} +967 711 780 999</span>
            </a>
          </div>

          <div className="flex items-center gap-3">
            <ExitButton compact />
            {!isNativeApp() && (
              <span className="flex items-center gap-1.5">
                <LogoMark className="h-5 w-5" />
                {t("footerPwaDesc")}
              </span>
            )}
            <button
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600/60 text-ink-300 transition-colors hover:border-gold-500/60 hover:text-gold-300"
              aria-label={t("footerBackToTop")}
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
