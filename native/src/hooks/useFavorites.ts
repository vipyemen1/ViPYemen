import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "vip-native-favorites:v1";

export function useFavorites() {
  const [ids, setIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) setIds(parsed.filter((x) => typeof x === "string"));
          } catch {
            // Start with an empty list if the old value is corrupted.
          }
        }
      })
      .finally(() => setReady(true));
  }, []);

  const toggle = useCallback(
    (id: string) => {
      setIds((current) => {
        const next = current.includes(id) ? current.filter((x) => x !== id) : [id, ...current];
        AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    []
  );

  return { ids, ready, toggle, has: (id: string) => ids.includes(id) };
}
