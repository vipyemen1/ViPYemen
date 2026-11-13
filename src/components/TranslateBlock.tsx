import { useMemo, useState } from "react";
import { Languages, Loader2, RotateCcw } from "lucide-react";

/**
 * 🌐 ترجمة فورية للإعلان (عربي ⇄ إنجليزي) دون مغادرة الصفحة.
 * - تكتشف لغة النص تلقائياً.
 * - تحفظ الترجمة في الجلسة حتى لا تتكرر الطلبات.
 * - تعرض النص الأصلي بضغطة واحدة.
 */

type Translated = { title: string; description: string; extra: string };

const MEMORY_URL = "https://api.mymemory.translated.net/get";

function cacheKey(text: string, target: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return `vip-tr:${target}:${hash}:${text.length}`;
}

async function translateSegment(text: string, from: string, to: string): Promise<string> {
  const q = text.trim();
  if (!q) return "";
  try {
    const cached = sessionStorage.getItem(cacheKey(q, to));
    if (cached) return cached;
  } catch {
    /* private mode */
  }
  const res = await fetch(
    `${MEMORY_URL}?q=${encodeURIComponent(q.slice(0, 480))}&langpair=${from}|${to}`
  );
  if (!res.ok) throw new Error("تعذّر الاتصال بخدمة الترجمة");
  const data = await res.json();
  const out = String(data?.responseData?.translatedText ?? "").trim();
  if (!out || /MYMEMORY WARNING|INVALID/i.test(out)) throw new Error("الترجمة غير متاحة الآن");
  try {
    sessionStorage.setItem(cacheKey(q, to), out);
  } catch {
    /* ignore quota */
  }
  return out;
}

async function translateLong(text: string, from: string, to: string): Promise<string> {
  const clean = text.trim();
  if (!clean) return "";
  if (clean.length <= 480) return translateSegment(clean, from, to);
  const parts = clean.match(/.{1,450}(?:\s|$)/g) ?? [clean.slice(0, 450)];
  const out: string[] = [];
  for (const part of parts.slice(0, 6)) out.push(await translateSegment(part, from, to));
  return out.join(" ");
}

export function TranslateBlock({
  title,
  description = "",
  extra = "",
  compact = false,
}: {
  title: string;
  description?: string;
  extra?: string;
  compact?: boolean;
}) {
  const [translated, setTranslated] = useState<Translated | null>(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const sourceIsArabic = useMemo(
    () => /[\u0600-\u06FF]/.test(`${title} ${description}`),
    [title, description]
  );
  const target = sourceIsArabic ? "en" : "ar";
  const from = sourceIsArabic ? "ar" : "en";
  const label =
    target === "ar" ? "ترجم للعربية" : "Translate to English";

  async function translate() {
    if (translated) {
      setShow(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const [t, d, x] = await Promise.all([
        translateSegment(title, from, target),
        translateLong(description, from, target),
        translateLong(extra, from, target),
      ]);
      setTranslated({ title: t, description: d, extra: x });
      setShow(true);
    } catch (err: any) {
      setError(err?.message ?? "تعذّرت الترجمة — حاول مجدداً");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={show ? () => setShow(false) : translate}
        disabled={busy}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 font-bold text-sky-200 transition-colors hover:border-sky-400/60 hover:text-sky-100 disabled:opacity-60 ${
          compact ? "px-2 py-1 text-[10px]" : "px-2.5 py-1.5 text-[11px]"
        }`}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : show ? <RotateCcw className="h-3.5 w-3.5" /> : <Languages className="h-3.5 w-3.5" />}
        {busy ? "جارٍ الترجمة…" : show ? "عرض النص الأصلي" : label}
      </button>
      {error && <p className="mt-1 text-[10px] font-bold text-rose-300">{error}</p>}
      {show && translated && (
        <div
          dir={target === "ar" ? "rtl" : "ltr"}
          className="mt-2 rounded-xl border border-sky-500/20 bg-sky-500/5 p-2.5 text-[11px] leading-relaxed text-ink-200"
        >
          <p className="font-extrabold text-cream">{translated.title}</p>
          {translated.description && <p className="mt-1 whitespace-pre-line">{translated.description}</p>}
          {translated.extra && <p className="mt-1 whitespace-pre-line text-ink-300">{translated.extra}</p>}
          <p className="mt-1 text-[9px] text-ink-500">ترجمة آلية — راجع التفاصيل الأصلية قبل القرار.</p>
        </div>
      )}
    </div>
  );
}
