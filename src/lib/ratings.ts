import { makeFunctionReference } from "convex/server";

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

/** معرّف متصفح عشوائي (ليس سراً) لمنع تكرار التقييم بلا حساب. */
export function ratingClientId(): string {
  try {
    const existing = window.localStorage.getItem(CLIENT_KEY);
    if (existing && existing.length >= 8) return existing;
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `anon-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(CLIENT_KEY, id);
    return id;
  } catch {
    return `anon-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

export function presetForStars(stars: number): string {
  if (stars >= 5) return "excellent";
  if (stars === 4) return "veryGood";
  if (stars === 3) return "good";
  return "acceptable";
}
