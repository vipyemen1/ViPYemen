// @ts-nocheck — V6.30.3 remote config client
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getSupabase } from "./supabase";

const CACHE_KEY = "vip_remote_config_cache_v1";
const POLL_MS = 5000;

export type RemoteConfig = Record<string, { value_json: any; is_active: boolean }>;

let cache: RemoteConfig = {};
let listeners: Array<(cfg: RemoteConfig) => void> = [];

export function onRemoteConfig(cb: (cfg: RemoteConfig) => void) {
  listeners.push(cb);
  cb(cache);
  return () => { listeners = listeners.filter((l) => l !== cb); };
}

export async function loadRemoteConfig(): Promise<RemoteConfig> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw) cache = JSON.parse(raw);
  } catch {}
  try {
    const sb = getSupabase();
    const { data } = await sb.from("remote_config").select("key,value_json,is_active").eq("is_active", true);
    const next: RemoteConfig = {};
    for (const r of data || []) next[r.key] = { value_json: r.value_json, is_active: r.is_active };
    cache = next;
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(next));
    listeners.forEach((l) => l(cache));
  } catch {}
  return cache;
}

export function getRemoteConfig(): RemoteConfig { return cache; }
export function isFeatureEnabled(flag: string): boolean {
  const f = cache?.feature_flags?.value_json;
  return Boolean(f && (f[flag] === true));
}

let started = false;
export function startRemoteConfigSync() {
  if (started) return;
  started = true;
  loadRemoteConfig();
  setInterval(() => { loadRemoteConfig(); }, POLL_MS);
}
