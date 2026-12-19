import { getSupabase, supabase } from "@/lib/supabaseClient";
export { getSupabase, supabase };
// Compatibility stub (V6.29.x) - Supabase backend config (web/Vercel/Render/Vite).
const env = (import.meta as any).env || {};
export const backend_URL = String(
  env.EXPO_PUBLIC_SUPABASE_URL ||
  env.VITE_SUPABASE_URL ||
  env.VITE_EXPO_PUBLIC_SUPABASE_URL ||
  env.VITE_backend_URL || // legacy name on Vercel/Render (may point to Supabase URL)
  ""
).trim();
export const CONVEX_URL = backend_URL;
export const backend_DEPLOY_KEY = "";
export const CONVEX_DEPLOY_KEY = "";


// Real backend HTTP client (Supabase-backed, replaces legacy ConvexHttpClient).
// Supports Convex-style ref strings (api.module.fn -> "module:fn") used by migrated code.
export class backendHttpClient {
  private url: string;
  constructor(url?: string) { this.url = String(url || backend_URL || "").trim(); }

  private sb() {
    try { return getSupabase(); } catch { return null; }
  }

  async query(ref?: any, args?: any): Promise<any> {
    const key = String(ref || "");
    const sb = this.sb();
    if (!sb) return null;
    try {
      // storage:findBySha256 -> look up existing upload by sha256 hash (real Supabase query)
      if (key === "storage:findBySha256") {
        const sha256 = String((args as any)?.sha256 || "").trim();
        if (!sha256) return null;
        // try common tables/columns used by this project; return first match
        for (const table of ["file_uploads", "uploads", "media_files", "storage_files"]) {
          try {
            const { data, error } = await sb.from(table).select("*").eq("sha256", sha256).limit(1).maybeSingle();
            if (!error && data) return data;
          } catch { /* table may not exist */ }
        }
        return null;
      }
      // Generic fallback: honest failure for unknown refs (no fake success)
      console.warn("[backendHttpClient] unhandled query ref:", key);
      return { ok: false, error: 'unsupported_action' };
    } catch (err) {
      console.warn("[backendHttpClient] query failed:", key, err);
      return null;
    }
  }

  async mutation(ref?: any, args?: any): Promise<any> {
    const key = String(ref || "");
    console.warn("[backendHttpClient] unhandled mutation ref:", key);
    return { ok: false, error: 'unsupported_action' };
  }

  async action(ref?: any, args?: any): Promise<any> {
    const key = String(ref || "");
    console.warn("[backendHttpClient] unhandled action ref:", key);
    return { ok: false, error: 'unsupported_action' };
  }
}

const ADMIN_TOKEN_KEY = "vip_admin_token";
export function getAdminToken(): string { try { return localStorage.getItem(ADMIN_TOKEN_KEY) || ""; } catch { return ""; } }
export function setAdminToken(token: string) { try { localStorage.setItem(ADMIN_TOKEN_KEY, token); } catch {} }
export function clearAdminToken() { try { localStorage.removeItem(ADMIN_TOKEN_KEY); } catch {} }
