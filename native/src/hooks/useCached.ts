import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

const PREFIX = "vip-native-cache:v1:";

export function useCachedList<T>(key: string, live: T[] | undefined): { data: T[] | undefined; offline: boolean } {
  const [cached, setCached] = useState<T[] | undefined>();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(PREFIX + key)
      .then((raw) => {
        if (!alive || !raw) return;
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setCached(parsed);
        } catch {
          // Ignore a corrupted cache and let the live query replace it.
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);

  useEffect(() => {
    if (Array.isArray(live)) {
      setCached(live);
      setOffline(false);
      AsyncStorage.setItem(PREFIX + key, JSON.stringify(live)).catch(() => {});
    } else if (live === null) {
      setOffline(true);
    }
  }, [key, live]);

  return { data: Array.isArray(live) ? live : cached, offline: Boolean(live === undefined && cached) || offline };
}
