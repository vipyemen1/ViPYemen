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

// Minimal HTTP client shim (replaces legacy ConvexHttpClient after Supabase migration).
// Used for optional pre-checks (e.g. dedupe by sha256). Fails safe (returns null) so
// callers can fall back to normal upload/flow instead of crashing the page.
export class backendHttpClient {
  constructor(_url?: string) {}
  async query(_ref?: any, _args?: any): Promise<any> { return null; }
  async mutation(_ref?: any, _args?: any): Promise<any> { return null; }
  async action(_ref?: any, _args?: any): Promise<any> { return null; }
}

const ADMIN_TOKEN_KEY = "vip_admin_token";
export function getAdminToken(): string { try { return localStorage.getItem(ADMIN_TOKEN_KEY) || ""; } catch { return ""; } }
export function setAdminToken(token: string) { try { localStorage.setItem(ADMIN_TOKEN_KEY, token); } catch {} }
export function clearAdminToken() { try { localStorage.removeItem(ADMIN_TOKEN_KEY); } catch {} }
