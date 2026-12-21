// @ts-nocheck — V6.30.3 anti-tamper (best effort, not 100% anti-reverse)
import Constants from "expo-constants";

const EXPECTED_PACKAGE = "com.vip.yemen";
const EXPECTED_VERSION = "6.30.10";

export function runAntiTamperCheck(): { ok: boolean; reason?: string } {
  try {
    const cfg: any = Constants.expoConfig || {};
    const pkg = cfg?.android?.package || cfg?.ios?.bundleIdentifier;
    const ver = cfg?.version;
    if (pkg && pkg !== EXPECTED_PACKAGE) return { ok: false, reason: "PACKAGE_MISMATCH" };
    if (ver && ver !== EXPECTED_VERSION) return { ok: false, reason: "VERSION_MISMATCH" };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, reason: String(e?.message || e) };
  }
}
