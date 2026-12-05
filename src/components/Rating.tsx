import { useState } from "react";
import { useMutation } from "@/lib/backendShim";
import { CheckCircle2, Star } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  presetForStars,
  ratingClientId,
  ratingSubmitRef,
  type RatingSummary,
} from "@/lib/ratings";

const PRESETS = [
  { key: "excellent", stars: 5, ar: "ممتاز", en: "Excellent" },
  { key: "veryGood", stars: 4, ar: "جيد جداً", en: "Very good" },
  { key: "good", stars: 3, ar: "جيد", en: "Good" },
  { key: "acceptable", stars: 2, ar: "مقبول", en: "Acceptable" },
] as const;

/** ⭐ متوسط التقييم — نجوم فقط، بلا نصوص. */
export function RatingStars({
  summary,
  compact = false,
  className,
}: {
  summary?: RatingSummary;
  compact?: boolean;
  className?: string;
}) {
  const { lang } = useLang();
  const ar = lang === "ar";
  const count = summary?.count ?? 0;
  const average = summary?.average ?? 0;
  const filled = Math.round(average);

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <span className="flex items-center gap-0.5" aria-label={`${average} / 5`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            className={cn(
              compact ? "h-3 w-3" : "h-3.5 w-3.5",
              i <= filled ? "fill-gold-400 text-gold-400" : "text-ink-600"
            )}
          />
        ))}
      </span>
      {count > 0 ? (
        <span className="text-[11px] font-bold text-ink-300">
          {average.toFixed(1)} <span className="text-ink-500">({count})</span>
        </span>
      ) : (
        <span className="text-[10px] font-semibold text-ink-500">
          {ar ? "لا تقييمات بعد" : "No ratings yet"}
        </span>
      )}
    </div>
  );
}

/** نموذج تقييم بالنجوم + خيار جاهز؛ لا يوجد أي حقل نص حر. */
export function RatingForm({
  subjectType,
  subjectId,
}: {
  subjectType: "submission" | "offer";
  subjectId: string;
}) {
  const { lang } = useLang();
  const ar = lang === "ar";
  const submit = useMutation(ratingSubmitRef);
  const [stars, setStars] = useState(0);
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");

  async function send() {
    if (stars < 1) {
      setError(ar ? "اختر عدد النجوم أولاً." : "Pick a star rating first.");
      return;
    }
    setError("");
    setState("sending");
    try {
      await submit({
        subjectType,
        subjectId,
        stars,
        preset: presetForStars(stars),
        phone: phone.replace(/\D/g, "") || undefined,
        clientId: ratingClientId(),
      });
      setState("done");
    } catch (err) {
      setState("error");
      setError(err instanceof Error ? err.message.split("Uncaught Error:").pop()?.trim() ?? "" : "");
    }
  }

  if (state === "done") {
    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
        <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-300" />
        <p className="mt-2 text-sm font-extrabold text-emerald-200">
          {ar ? "شكراً — تم نشر تقييمك" : "Thank you — your rating is published"}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-ink-700/50 bg-ink-900/40 p-4">
      <p className="text-sm font-extrabold text-cream">{ar ? "قيّم هذا العنصر" : "Rate this item"}</p>
      <p className="mt-1 text-[11px] text-ink-400">
        {ar ? "نجوم فقط مع خيار جاهز — لا تُنشر أي تعليقات نصية." : "Stars and a preset only — no free-text comments."}
      </p>

      <div className="mt-3 flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            onClick={() => setStars(i)}
            aria-label={`${i} ${ar ? "نجوم" : "stars"}`}
            aria-pressed={stars === i}
            className="rounded-md p-0.5 transition-transform hover:scale-110"
          >
            <Star className={cn("h-6 w-6", i <= stars ? "fill-gold-400 text-gold-400" : "text-ink-600")} />
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setStars(p.stars)}
            className={cn(
              "rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors",
              stars === p.stars
                ? "border-gold-500/60 bg-gold-500/15 text-gold-200"
                : "border-ink-600/60 text-ink-300 hover:border-gold-500/40"
            )}
          >
            {ar ? p.ar : p.en}
          </button>
        ))}
      </div>

      <input
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        inputMode="tel"
        dir="ltr"
        placeholder={ar ? "رقم الهاتف (اختياري — يمنع التكرار)" : "Phone (optional — prevents duplicates)"}
        className="mt-3 w-full rounded-lg border border-ink-600/60 bg-ink-950/70 px-3 py-2 text-left text-xs text-cream outline-none placeholder:text-ink-500 focus:border-gold-500/60"
      />

      {error && <p className="mt-2 text-[11px] font-bold text-rose-300">{error}</p>}

      <button
        type="button"
        onClick={send}
        disabled={state === "sending" || stars < 1}
        className="btn-gold mt-3 w-full !py-2 text-xs disabled:opacity-50"
      >
        {state === "sending" ? (ar ? "جارٍ الإرسال…" : "Sending…") : ar ? "إرسال التقييم" : "Submit rating"}
      </button>
    </div>
  );
}
