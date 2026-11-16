import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ExternalLink, MapPin, Maximize2, Minimize2, Navigation } from "lucide-react";

/**
 * 🗾 Sweet Map — خريطة تفاعلية حقيقية بلا مفاتيح أو اشتراكات:
 *   • Leaflet + بلاطات OpenStreetMap المجانية (لا API key، لا تكلفة).
 *   • دبوس ذهبي مخصص وهالة موقع، مع تكبير/تصغير وسحب الخريطة.
 *   • وضع ملء الشاشة وروابط الاتجاهات — وتعمل داخل CSP الحالية لأن
 *     البلاطات صور عادية وليست iframe خارجياً.
 * لا نولّد أي موقع وهمي: تظهر الخريطة فقط عند وجود إحداثيات حقيقية.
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

  const mapEl = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!valid || !mapEl.current) return;
    const map = L.map(mapEl.current, {
      center: [lat, lng],
      zoom: 15,
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true,
    });
    mapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(map);

    // هالة ذهبية + دبوس مخصص (بلا صور أو مفاتيح خارجية).
    L.circle([lat, lng], {
      radius: 130,
      color: "#d4a72c",
      weight: 1,
      opacity: 0.7,
      fillColor: "#d4a72c",
      fillOpacity: 0.12,
    }).addTo(map);

    L.marker([lat, lng], {
      title: label || "ViP Yemen",
      icon: L.divIcon({
        className: "",
        html: '<span style="display:block;width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:linear-gradient(135deg,#f0c75e,#b8860b);border:3px solid #fff;box-shadow:0 6px 18px rgba(0,0,0,.35)"></span>',
        iconSize: [26, 26],
        iconAnchor: [13, 26],
      }),
    }).addTo(map);

    // بعض المتصفحات تحسب الأبعاد قبل اكتمال التنسيق — إعادة حساب آمنة.
    const t = window.setTimeout(() => map.invalidateSize(), 250);
    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
    };
  }, [valid, lat, lng, label]);

  useEffect(() => {
    // عند فتح/إغلاق ملء الشاشة تتغيّر أبعاد الحاوية — نُعيد الحساب.
    const t = window.setTimeout(() => mapRef.current?.invalidateSize(), 220);
    return () => window.clearTimeout(t);
  }, [expanded]);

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

  const external = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

  return (
    <section
      className={
        expanded
          ? "fixed inset-0 z-[80] flex flex-col bg-ink-950 p-2 sm:p-4"
          : "mt-4 overflow-hidden rounded-2xl border border-ink-700/50 bg-ink-900/40"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-cream">
            <MapPin className="h-4 w-4 text-gold-400" />
            {lang === "ar" ? "الموقع على الخريطة" : "Location map"}
            <span className="rounded-full border border-gold-500/40 bg-gold-500/10 px-2 py-0.5 text-[9px] font-black tracking-wide text-gold-300">
              Sweet Map 🗾
            </span>
          </h2>
          {label && <p className="mt-0.5 max-w-xl truncate text-[11px] text-ink-300">{label}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <a
            href={directions}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-black text-emerald-300 hover:bg-emerald-500/20"
          >
            <Navigation className="h-3.5 w-3.5" />
            {lang === "ar" ? "الاتجاهات" : "Directions"}
          </a>
          <a
            href={external}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-ink-600/70 px-2.5 py-1.5 text-[10px] font-black text-ink-200 hover:border-gold-500/50 hover:text-gold-300"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            OpenStreetMap
          </a>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? (lang === "ar" ? "إغلاق الخريطة" : "Close map") : lang === "ar" ? "تكبير الخريطة" : "Expand map"}
            className="inline-flex items-center justify-center rounded-lg border border-gold-500/40 bg-gold-500/10 p-1.5 text-gold-300 hover:bg-gold-500/20"
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>
      <div
        ref={mapEl}
        className={
          expanded
            ? "min-h-0 flex-1 overflow-hidden rounded-xl border border-ink-700/60"
            : "h-64 w-full sm:h-80"
        }
        role="application"
        aria-label={label || (lang === "ar" ? "خريطة العقار" : "Property map")}
      />
      <p className={`px-3 pb-3 text-[10px] text-ink-500 ${expanded ? "pt-2" : ""}`}>
        {lang === "ar"
          ? "الإحداثيات كما أدخلها المعلن — راجع الموقع ميدانياً قبل أي دفعة."
          : "Coordinates supplied by the publisher — verify on site before payment."}
      </p>
    </section>
  );
}
