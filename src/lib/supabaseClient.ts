import { createClient, SupabaseClient } from "@supabase/supabase-js";

const env = (import.meta as any).env || {};
const url = String(
  env.EXPO_PUBLIC_SUPABASE_URL ||
  env.VITE_SUPABASE_URL ||
  env.VITE_EXPO_PUBLIC_SUPABASE_URL ||
  env.VITE_backend_URL ||
  env.VITE_BACKEND_URL ||
  ""
).trim();
const anon = String(
  env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  env.VITE_SUPABASE_ANON_KEY ||
  env.VITE_EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  ""
).trim();

let _client: SupabaseClient | null = null;

function getClient(): SupabaseClient | null {
  if (_client) return _client;
  if (!url || !anon) {
    if (import.meta.env.DEV) console.warn("[supabase] Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY");
    return null;
  }
  _client = createClient(url, anon, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    global: {
      headers: { "x-app-name": "vip-yemen" },
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
  });
  return _client;
}

export const supabase = {
  get client(): SupabaseClient | null { return getClient(); },
  get isAvailable(): boolean { return getClient() !== null; },
  get configError(): string | null { return (!url || !anon) ? "إعدادات Supabase غير مكتملة (EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY)." : null; },
  async query<T = unknown>(table: string, queryFn: (builder: ReturnType<SupabaseClient["from"]>) => any): Promise<T[] | null> {
    const client = getClient();
    if (!client) return null;
    try {
      const { data, error } = await queryFn(client.from(table));
      if (error) { console.error(`[supabase] ${table}:`, error.message); return null; }
      return (data as T[]) ?? [];
    } catch (err) { console.error(`[supabase] ${table}:`, err); return null; }
  },
  async insert<T = unknown>(table: string, row: Record<string, unknown>): Promise<T | null> {
    const client = getClient(); if (!client) return null;
    const { data, error } = await client.from(table).insert(row).select().single();
    if (error) { console.error(`[supabase] insert ${table}:`, error.message); return null; }
    return data as T;
  },
};

export function getSupabase() {
  const c = getClient();
  if (!c) throw new Error((!url||!anon) ? "إعدادات Supabase غير مكتملة (EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY)." : "SUPABASE_NOT_CONFIGURED");
  return c;
}

export default supabase;
