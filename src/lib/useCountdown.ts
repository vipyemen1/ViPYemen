import { useEffect, useState } from "react";

/** ⏳ متبقٍ حتى وقت انتهاء حقيقي (0 = انتهى). يتوقف تلقائياً عند الصفر. */
export function useCountdown(endsAt?: number): { remaining: number; expired: boolean } {
  const [now, setNow] = useState(() => Date.now());
  const remaining = endsAt ? Math.max(0, endsAt - now) : 0;

  useEffect(() => {
    if (!endsAt) return;
    if (endsAt <= Date.now()) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [endsAt]);

  return { remaining, expired: Boolean(endsAt) && remaining <= 0 };
}

/** 02:14:33 — أو «أكثر من يوم» للفترات الطويلة. */
export function formatCountdown(ms: number): string {
  const total = Math.floor(ms / 1000);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}ي ${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, "0")).join(":");
}
