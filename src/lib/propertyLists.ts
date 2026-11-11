import { useEffect, useState } from "react";

/**
 * 💾 قوائم الزائر المحلية (مفضلة + مقارنة) — بلا حسابات ولا بيانات شخصية.
 * تُخزَّن في المتصفح فقط، وتتزامن بين البطاقات عبر حدث محلي + حدث `storage`
 * (لمزامنة التبويبات). كل القراءات محمية حتى لا يتعطل التطبيق في الوضع الخاص.
 */
export type ListKind = "favorites" | "compare";

const KEYS: Record<ListKind, string> = {
  favorites: "vip:favorites:v1",
  compare: "vip:compare:v1",
};
const EVENT = "vip:lists:changed";
export const MAX_COMPARE = 3;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readList(kind: ListKind): string[] {
  try {
    const raw = storage()?.getItem(KEYS[kind]);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === "string").slice(0, kind === "compare" ? MAX_COMPARE : 200);
  } catch {
    return [];
  }
}

function writeList(kind: ListKind, ids: string[]) {
  try {
    storage()?.setItem(KEYS[kind], JSON.stringify(ids));
  } catch {
    /* التخزين ممتلئ أو محظور — لا نكسر الواجهة */
  }
  try {
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* SSR */
  }
}

/** اشتراك حيّ في قائمة محفوظة (مفضلة/مقارنة). */
export function useStoredIds(kind: ListKind): string[] {
  const [ids, setIds] = useState<string[]>(() => readList(kind));
  useEffect(() => {
    const sync = () => setIds(readList(kind));
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [kind]);
  return ids;
}

/** إضافة/إزالة عنصر. للمقارنة: لا يتجاوز 3 عناصر. */
export function toggleList(kind: ListKind, id: string): "added" | "removed" | "full" {
  const current = readList(kind);
  if (current.includes(id)) {
    writeList(kind, current.filter((x) => x !== id));
    return "removed";
  }
  if (kind === "compare" && current.length >= MAX_COMPARE) return "full";
  writeList(kind, [...current, id]);
  return "added";
}

export function clearList(kind: ListKind) {
  writeList(kind, []);
}

export function removeFromList(kind: ListKind, id: string) {
  writeList(kind, readList(kind).filter((x) => x !== id));
}
