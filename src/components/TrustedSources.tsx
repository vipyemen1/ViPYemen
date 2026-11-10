import type { ReactNode } from "react";
import {
  BadgeCheck,
  Building2,
  ExternalLink,
  GraduationCap,
  Landmark,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  ShoppingBag,
  Store,
} from "lucide-react";
import { useLang } from "@/lib/i18n";
import {
  sourceWhatsAppLink,
  sourcesByCategory,
  type TrustedSource,
  type TrustedSourceKind,
} from "@/lib/trustedSources";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<TrustedSourceKind, typeof Store> = {
  official_portal: Landmark,
  grants: GraduationCap,
  real_estate: Building2,
  marketplace: ShoppingBag,
  store: Store,
};

const KIND_LABEL: Record<TrustedSourceKind, { ar: string; en: string }> = {
  official_portal: { ar: "بوابة رسمية", en: "Official portal" },
  grants: { ar: "منح دراسية", en: "Scholarships" },
  real_estate: { ar: "عقارات", en: "Real estate" },
  marketplace: { ar: "سوق إلكتروني", en: "Marketplace" },
  store: { ar: "متجر موثوق", en: "Verified store" },
};

function formatDate(iso: string, lang: "ar" | "en"): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(lang === "ar" ? "ar-YE" : "en-GB", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

function ContactAction({
  href,
  label,
  children,
  tone = "muted",
}: {
  href: string;
  label: string;
  children: ReactNode;
  tone?: "muted" | "whatsapp";
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-[11px] font-black transition-colors",
        tone === "whatsapp"
          ? "bg-[#25d366] text-white hover:bg-[#20bd5a]"
          : "border border-ink-600/70 text-ink-200 hover:border-gold-500/60 hover:text-gold-300"
      )}
    >
      {children}
    </a>
  );
}

function SourceCard({ source, lang }: { source: TrustedSource; lang: "ar" | "en" }) {
  const Icon = KIND_ICON[source.kind];
  const contact = source.contact;
  const wa = contact?.whatsapp ? sourceWhatsAppLink(contact.whatsapp) : undefined;
  const tel = contact?.phones?.[0] ? `tel:+${contact.phones[0].replace(/\D/g, "")}` : undefined;
  const hasContact = Boolean(wa || tel || contact?.email);

  return (
    <article className="card-surface group flex h-full flex-col overflow-hidden p-5 transition-colors hover:border-gold-500/40">
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-gold-500/30 bg-gold-500/10 text-gold-300">
          <Icon className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-black text-cream" title={source.name}>
            {source.name}
          </h3>
          <p className="mt-0.5 text-[11px] font-bold text-gold-300/90">
            {KIND_LABEL[source.kind][lang]}
          </p>
        </div>
      </div>

      <p className="mt-3 line-clamp-2 text-xs font-semibold leading-relaxed text-ink-200">
        {source.tagline}
      </p>
      <p className="mt-1.5 line-clamp-3 text-[11.5px] leading-relaxed text-ink-400">
        {source.about}
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {source.tags.map((tag) => (
          <span
            key={tag}
            className="rounded-md border border-ink-600/60 bg-ink-800/60 px-2 py-0.5 text-[10px] font-bold text-ink-300"
          >
            {tag}
          </span>
        ))}
      </div>

      {contact?.address && (
        <p className="mt-2 text-[11px] leading-relaxed text-ink-400">{contact.address}</p>
      )}

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center gap-2">
          {wa && (
            <ContactAction href={wa} label="WhatsApp" tone="whatsapp">
              <MessageCircle className="h-3.5 w-3.5" />
              <span dir="ltr">واتساب</span>
            </ContactAction>
          )}
          {tel && (
            <ContactAction href={tel} label={lang === "ar" ? "اتصال هاتفي" : "Call"}>
              <Phone className="h-3.5 w-3.5" />
              <span dir="ltr">{source.contact?.phones?.[0]}</span>
            </ContactAction>
          )}
          {contact?.email && (
            <ContactAction href={`mailto:${contact.email}`} label={contact.email}>
              <Mail className="h-3.5 w-3.5" />
              <span>{lang === "ar" ? "بريد" : "Email"}</span>
            </ContactAction>
          )}
          {!hasContact && (
            <span className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-dashed border-ink-700 px-3 text-[11px] font-bold text-ink-500">
              {lang === "ar" ? "الموقع الرسمي فقط" : "Official site only"}
            </span>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-ink-700/60 pt-3">
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[12px] font-black text-gold-300 transition-colors hover:text-gold-200"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {lang === "ar" ? "زيارة الموقع الرسمي" : "Visit official site"}
          </a>
          <span
            className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300/90"
            title={source.verifiedFrom}
          >
            <BadgeCheck className="h-3.5 w-3.5" />
            {formatDate(source.verifiedAt, lang)}
          </span>
        </div>
      </div>
    </article>
  );
}

/**
 * قسم «جهات ومتاجر موثوقة» يظهر داخل صفحة القسم التابع له فقط،
 * ببطاقات موحّدة الارتفاع وبيانات تواصل رسمية قابلة للنقر.
 */
export function TrustedSources({ categoryKey }: { categoryKey: string }) {
  const { lang } = useLang();
  const items = sourcesByCategory(categoryKey);
  if (items.length === 0) return null;

  return (
    <section className="container-app pb-16 pt-2" aria-labelledby="trusted-sources-title">
      <div className="mb-5 flex flex-col gap-3 border-t border-ink-700/50 pt-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="chip !border-emerald-500/30 !bg-emerald-500/10 !text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            {lang === "ar" ? "موثّقة رسمياً" : "Officially verified"}
          </span>
          <h2
            id="trusted-sources-title"
            className="mt-3 text-xl font-black text-cream sm:text-2xl"
          >
            {lang === "ar" ? "جهات ومتاجر " : "Trusted "}
            <span className="gold-text">{lang === "ar" ? "موثوقة" : "sources"}</span>
          </h2>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-400">
            {lang === "ar"
              ? "روابط رسمية تم التحقق من بياناتها من الصفحة العامة للجهة نفسها — بلا وسطاء ولا إعلانات مجهولة."
              : "Official links verified from the source's own public page — no middlemen, no anonymous ads."}
          </p>
        </div>
        <span className="text-[11px] font-bold text-ink-500">
          {items.length} {lang === "ar" ? "جهة موثوقة" : "verified sources"}
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {items.map((source) => (
          <SourceCard key={source.id} source={source} lang={lang} />
        ))}
      </div>
    </section>
  );
}
