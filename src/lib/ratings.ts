// @ts-nocheck — V6.28.0 Supabase migration (runtime-safe shim)
import { makeFunctionReference } from "@/lib/backendServerShim";

export type RatingSummary = { average: number; count: number };

/** مراجع غير مولّدة (codegen) — تعمل مع الدوال المنشورة دون إعادة توليد الأنواع. */
export const ratingsSummaryRef = makeFunctionReference<
  "query",
  { subjectType: string; subjectId: string },
  RatingSummary
>("ratings:summary");

export const ratingsSummariesRef = makeFunctionReference<
  "query",
  { subjects: { subjectType: string; subjectId: string }[] },
  Record<string, RatingSummary>
>("ratings:summaries");

export type RatingInput = {
  subjectType: string;
  subjectId: string;
  stars: number;
  preset: string;
  phone?: string;
  clientId?: string;
};

export const ratingSubmitRef = makeFunctionReference<"mutation", RatingInput, RatingSummary>(
  "ratings:submit"
);

const CLIENT_KEY = "vip:rating-client:v1";

/** معرّف عشوائي آمن (UUID أو بايتات من مولّد المتصفح) — ليس سراً. */
function randomClientId(): string {
  try {
    const c = globalThis.crypto;
    if (c && typeof c.randomUUID === "function") return c.randomUUID();
    if (c && typeof c.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      c.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    return `anon-${Date.now().toString(36)}-${(performance.now() * 1000).toFixed(0)}`;
  } catch {
    // متصفح قديم بلا Web Crypto: معرّف وقتّي فريد بما يكفي لمنع التكرار المحلي.
    return `anon-${Date.now().toString(36)}-${(performance.now() * 1000).toFixed(0)}`;
  }
}

/** معرّف متصفح عشوائي (ليس سراً) لمنع تكرار التقييم بلا حساب. */
export function ratingClientId(): string {
  try {
    const existing = window.localStorage.getItem(CLIENT_KEY);
    if (existing && existing.length >= 8) return existing;
    const id = randomClientId();
    window.localStorage.setItem(CLIENT_KEY, id);
    return id;
  } catch {
    return randomClientId();
  }
}

export function presetForStars(stars: number): string {
  if (stars >= 5) return "excellent";
  if (stars === 4) return "veryGood";
  if (stars === 3) return "good";
  return "acceptable";
}
