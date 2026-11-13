import { ExternalLink, MapPin } from "lucide-react";

/**
 * 🗺️ خريطة تفاعلية خفيفة عبر OpenStreetMap — بلا مكتبات أو مفاتيح.
 * تظهر فقط عند وجود إحداثيات حقيقية أدخلها المعلن؛ لا نولّد دبابيس وهمية.
 */
export function PropertyMap({
  latitude,
  longitude,
  label,
  lang,
}: {
  latitude?: string;
  longitude?: string;
  label?: string;
  lang: "ar" | "en";
}) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  const valid =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;

  if (!valid) {
    return (
      <section className="mt-4 rounded-2xl border border-ink-700/50 bg-ink-900/40 p-5">
        <h2 className="flex items-center gap-2 text-base font-extrabold text-cream">
          <MapPin className="h-4 w-4 text-gold-400" />
          {lang === "ar" ? "الموقع على الخريطة" : "Location"}
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-ink-400">
          {lang === "ar"
            ? "لم يحدد المعلن إحداثيات دقيقة. استخدم العنوان أعلاه للتواصل والتحقق."
            : "The publisher has not provided exact coordinates. Use the address above."}
        </p>
      </section>
    );
  }

  const d = 0.008;
  const bbox = `${lng - d},${lat - d},${lng + d},${lat + d}`;
  const embed = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
    bbox
  )}&layer=mapnik&marker=${lat},${lng}`;
  const external = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;

  return (
    <section className="mt-4 overflow-hidden rounded-2xl border border-ink-700/50 bg-ink-900/40">
      <div className="flex items-center justify-between gap-2 p-4">
        <h2 className="flex items-center gap-2 text-base font-extrabold text-cream">
          <MapPin className="h-4 w-4 text-gold-400" />
          {lang === "ar" ? "الموقع على الخريطة" : "Location map"}
        </h2>
        <a
          href={external}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-300 hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          {lang === "ar" ? "فتح في OpenStreetMap" : "Open in OpenStreetMap"}
        </a>
      </div>
      <iframe
        title={label || (lang === "ar" ? "خريطة العقار" : "Property map")}
        src={embed}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="h-64 w-full border-0 sm:h-72"
      />
      <p className="px-4 py-2 text-[10px] text-ink-500">
        {lang === "ar"
          ? "الإحداثيات كما أدخلها المعلن — راجع الموقع ميدانياً قبل أي دفعة."
          : "Coordinates supplied by the publisher — verify on site before payment."}
      </p>
    </section>
  );
}
