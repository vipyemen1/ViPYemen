// @ts-nocheck — V6.28.0 Supabase migration
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || "").trim();
const supabaseAnonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "").trim();

export const supabaseConfigError = (!supabaseUrl || !supabaseAnonKey)
  ? "إعدادات Supabase غير مكتملة. يرجى ضبط EXPO_PUBLIC_SUPABASE_URL و EXPO_PUBLIC_SUPABASE_ANON_KEY."
  : null;

export const supabase = (supabaseUrl && supabaseAnonKey)
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
  : null;

export function getSupabase() {
  if (!supabase) throw new Error(supabaseConfigError || "SUPABASE_NOT_CONFIGURED");
  return supabase;
}
