// @ts-nocheck — V6.30.3 auto-cleanup
import * as FileSystem from "expo-file-system";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getSupabase } from "./supabase";

const LAST_CLEANUP_KEY = "vip_last_cleanup_at";
const MAX_CACHE_BYTES = 200 * 1024 * 1024;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export async function getCacheSize(): Promise<number> {
  try {
    const dir = (FileSystem as any).cacheDirectory || "";
    if (!dir) return 0;
    const info = await FileSystem.getInfoAsync(dir);
    return (info as any)?.size || 0;
  } catch { return 0; }
}

export async function runCleanup(trigger: "start" | "manual" | "background" = "manual"): Promise<{ freedBytes: number; filesRemoved: number }> {
  let freedBytes = 0;
  let filesRemoved = 0;
  try {
    const dir = (FileSystem as any).cacheDirectory || "";
    if (dir) {
      const entries = await FileSystem.readDirectoryAsync(dir).catch(() => []);
      const now = Date.now();
      for (const name of entries) {
        try {
          const uri = dir + name;
          const info = await FileSystem.getInfoAsync(uri);
          const mtime = (info as any)?.modificationTime ? (info as any).modificationTime * 1000 : 0;
          const size = (info as any)?.size || 0;
          const stale = mtime && now - mtime > SEVEN_DAYS_MS;
          if (stale) { await FileSystem.deleteAsync(uri, { idempotent: true }); freedBytes += size; filesRemoved++; }
        } catch {}
      }
      // enforce 200MB cap
      let size = await getCacheSize();
      if (size > MAX_CACHE_BYTES) {
        const entries2 = await FileSystem.readDirectoryAsync(dir).catch(() => []);
        const infos: any[] = [];
        for (const name of entries2) {
          const uri = dir + name;
          const info = await FileSystem.getInfoAsync(uri).catch(() => null);
          if (info) infos.push({ name, uri, mtime: (info as any)?.modificationTime || 0, size: (info as any)?.size || 0 });
        }
        infos.sort((a, b) => a.mtime - b.mtime);
        for (const f of infos) {
          if (size <= MAX_CACHE_BYTES) break;
          await FileSystem.deleteAsync(f.uri, { idempotent: true });
          size -= f.size; freedBytes += f.size; filesRemoved++;
        }
      }
    }
    await AsyncStorage.setItem(LAST_CLEANUP_KEY, String(Date.now()));
    // log to cleanup_logs (best effort)
    try {
      const sb = getSupabase();
      await sb.from("cleanup_logs").insert({ freed_bytes: freedBytes, files_removed: filesRemoved, trigger, detail: "client_cleanup" });
    } catch {}
  } catch {}
  return { freedBytes, filesRemoved };
}

export async function getLastCleanup(): Promise<string | null> {
  return AsyncStorage.getItem(LAST_CLEANUP_KEY);
}
