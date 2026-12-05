// @ts-nocheck — V6.28.0 Supabase migration (web admin shim)
import { useMemo, useState } from "react";
import { useMutation } from "@/lib/backendShim";
import { Check, Copy, ExternalLink, Send, X } from "lucide-react";
import { api } from '@/lib/api';

/**
 * 📣 استوديو النشر اليدوي — يولّد نصاً لكل منصة، ويسمح بالنسخ واللصق.
 * لا يوجد أي نشر تلقائي أو API في الخلفية؛ كل إجراء بيد المدير.
 */

type PlatformKey =
  | "facebook"
  | "whatsapp"
  | "telegram"
  | "instagram"
  | "tiktok"
  | "x"
  | "linkedin"
  | "threads"
  | "youtube"
  | "site";

const PLATFORMS: { key: PlatformKey; label: string; color: string; open: (url: string, text: string) => string }[] = [
  { key: "facebook", label: "فيسبوك", color: "#1877f2", open: (u) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}` },
  { key: "whatsapp", label: "واتساب", color: "#25d366", open: (_u, t) => `https://wa.me/?text=${encodeURIComponent(t)}` },
  { key: "telegram", label: "تيليجرام", color: "#229ed9", open: (u, t) => `https://t.me/share/url?url=${encodeURIComponent(u)}&text=${encodeURIComponent(t)}` },
  { key: "instagram", label: "انستقرام", color: "#e1306c", open: () => "https://www.instagram.com/" },
  { key: "tiktok", label: "تيك توك", color: "#111111", open: () => "https://www.tiktok.com/upload" },
  { key: "x", label: "X", color: "#111111", open: (u, t) => `https://twitter.com/intent/tweet?text=${encodeURIComponent(t)}&url=${encodeURIComponent(u)}` },
  { key: "linkedin", label: "لينكدإن", color: "#0a66c2", open: (u) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(u)}` },
  { key: "threads", label: "ثريدز", color: "#111111", open: () => "https://www.threads.net/" },
  { key: "youtube", label: "يوتيوب", color: "#ff0000", open: () => "https://studio.youtube.com/" },
  { key: "site", label: "الموقع", color: "#d4af37", open: (u) => u },
];

function pathOf(category: string): string {
  if (category === "real_estate") return "real-estate";
  if (category === "emarket") return "emarket";
  if (category === "software") return "software";
  return "jobs";
}

function buildTexts(item: any, url: string): Record<PlatformKey, string> {
  const title = String(item.title ?? "");
  const desc = String(item.description ?? "").trim();
  const price = item.price !== undefined ? `${Number(item.price).toLocaleString("en-US")} ${item.currency === "usd" ? "$" : "ريال"}` : "";
  const loc = item.address || item.fields?.district || "";
  const phone = item.phone || "";
  const tags = "#ViPYemen #اليمن #وظائف #عقارات #تسويق";
  const short = desc.slice(0, 300);
  return {
    facebook: `${title}\n\n${short}\n\n${price ? `💰 ${price}\n` : ""}${loc ? `📍 ${loc}\n` : ""}${phone ? `📞 ${phone}\n` : ""}🔗 ${url}\n\n${tags}`,
    whatsapp: `*${title}*\n${short}\n${price ? `💰 ${price}\n` : ""}${loc ? `📍 ${loc}\n` : ""}🔗 ${url}`,
    telegram: `*${title}*\n\n${short}\n\n${price ? `💰 ${price}\n` : ""}${loc ? `📍 ${loc}\n` : ""}🔗 ${url}`,
    instagram: `${title} ✨\n\n${short}\n\n${loc ? `📍 ${loc}\n` : ""}🔗 الرابط في البايو\n\n${tags} #انستقرام`,
    tiktok: `${title} ${tags} #تيك_توك`,
    x: `${title}\n${desc.slice(0, 120)}\n${url}`.slice(0, 270),
    linkedin: `${title}\n\n${desc.slice(0, 500)}\n\n${loc ? `الموقع: ${loc}\n` : ""}${url}`,
    threads: `${title}\n${short}\n${url}`,
    youtube: `${title}\n${short}\n${url}`,
    site: `${title}\n\n${desc}\n\n${price ? `السعر: ${price}\n` : ""}${loc ? `الموقع: ${loc}\n` : ""}${url}`,
  };
}

export function PublishStudio({ item, token, onClose }: { item: any; token: string; onClose: () => void }) {
  const url = useMemo(
    () => `${window.location.origin}/${pathOf(item.category)}/${item._id}`,
    [item]
  );
  const [platform, setPlatform] = useState<PlatformKey>("facebook");
  const [texts, setTexts] = useState<Record<PlatformKey, string>>(() => buildTexts(item, url));
  const [copied, setCopied] = useState("");
  const [manualLogged, setManualLogged] = useState(false);
  const [logError, setLogError] = useState("");
  const logPublication = useMutation(api.submissions.logPublication);
  const current = PLATFORMS.find((p) => p.key === platform)!;

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(""), 1600);
    } catch {
      /* ignore */
    }
  }

  async function logManual() {
    try {
      await logPublication({
        token,
        id: item._id,
        platform,
        text: texts[platform],
        mode: "manual",
      });
      setManualLogged(true);
      setLogError("");
    } catch (err: any) {
      setLogError(err?.message ?? "تعذّر تسجيل النشر");
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-2 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-gold-500/30 bg-ink-950 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-ink-700/60 bg-ink-950/95 p-4 backdrop-blur">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-cream">
              <Send className="h-4 w-4 text-gold-400" /> استوديو النشر اليدوي
            </h2>
            <p className="mt-1 line-clamp-1 text-[11px] text-ink-400">{item.title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-600 text-ink-300">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4">
          <div className="flex gap-1.5 overflow-x-auto pb-2">
            {PLATFORMS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setPlatform(p.key)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors ${
                  platform === p.key ? "text-ink-950" : "border border-ink-700 text-ink-300"
                }`}
                style={platform === p.key ? { backgroundColor: p.color === "#111111" ? "#d4af37" : p.color } : undefined}
              >
                {p.label}
              </button>
            ))}
          </div>

          <label className="mt-3 block text-[10px] font-bold text-ink-400">
            النص المخصص — قابل للتعديل قبل النسخ
            <textarea
              value={texts[platform]}
              onChange={(e) => setTexts((prev) => ({ ...prev, [platform]: e.target.value }))}
              rows={10}
              className="mt-1 w-full resize-y rounded-xl border border-ink-700 bg-ink-900 p-3 text-xs leading-relaxed text-cream outline-none focus:border-gold-500/60"
            />
          </label>

          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => copy(texts[platform], "text")} className="inline-flex items-center gap-1.5 rounded-lg bg-gold-500 px-3 py-2 text-[11px] font-black text-ink-950">
              {copied === "text" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === "text" ? "تم النسخ" : "نسخ النص"}
            </button>
            <button type="button" onClick={() => copy(url, "url")} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600 px-3 py-2 text-[11px] font-bold text-ink-200">
              {copied === "url" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === "url" ? "تم النسخ" : "نسخ الرابط"}
            </button>
            <button type="button" onClick={() => copy(`${texts[platform]}\n\n${url}`, "all")} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600 px-3 py-2 text-[11px] font-bold text-ink-200">
              <Copy className="h-3.5 w-3.5" /> نسخ الكل
            </button>
            <a href={current.open(url, texts[platform])} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-[11px] font-bold text-sky-300">
              <ExternalLink className="h-3.5 w-3.5" /> فتح {current.label}
            </a>
            <button type="button" onClick={logManual} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px] font-bold text-emerald-300">
              <Check className="h-3.5 w-3.5" /> {manualLogged ? "سُجّل خادمياً" : "تم النشر يدوياً"}
            </button>
          </div>

          {manualLogged && (
            <p className="mt-2 text-[10px] font-bold text-emerald-300">
              سُجّل النشر في سجل المنصة الخادمي.
            </p>
          )}
          {logError && <p className="mt-2 text-[10px] font-bold text-rose-300">{logError}</p>}
          <p className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-2 text-[10px] leading-relaxed text-amber-200">
            لا يوجد نشر تلقائي. انسخ النص والصقه داخل تطبيق المنصة بنفسك، والتزم بحدود النشر اليومية لحماية الحساب.
          </p>
        </div>
      </div>
    </div>
  );
}
