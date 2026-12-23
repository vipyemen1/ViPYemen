// Safe app_config writer for both schemas:
// - fresh installs: key is the primary key;
// - live project: integer id is the primary key and key is not unique.
// Never uses upsert/onConflict on key, so it works on both.
export async function setAppConfig(sb: any, key: string, value: unknown): Promise<{ error: any }> {
  const now = new Date().toISOString();
  try {
    const upd = await sb.from("app_config").update({ value, updated_at: now }).eq("key", key).select("key");
    if (!upd.error && Array.isArray(upd.data) && upd.data.length > 0) return { error: null };
    if (upd.error) {
      const upd2 = await sb.from("app_config").update({ value }).eq("key", key).select("key");
      if (!upd2.error && Array.isArray(upd2.data) && upd2.data.length > 0) return { error: null };
    }

    let ins = await sb.from("app_config").insert({ key, value, updated_at: now });
    if (!ins.error) return { error: null };
    if (!/updated_at/i.test(String(ins.error.message || ""))) {
      const ins2 = await sb.from("app_config").insert({ key, value });
      if (!ins2.error) return { error: null };
      ins = ins2;
    }

    // Live schema: integer id primary key with no default value.
    const probe = await sb.from("app_config").select("id").order("id", { ascending: false }).limit(1);
    if (probe.error) return { error: ins.error };
    const nextId = Number(probe.data?.[0]?.id ?? 0) + 1;
    if (!Number.isFinite(nextId)) return { error: ins.error };
    const retry = await sb.from("app_config").insert({ id: nextId, key, value, updated_at: now });
    if (!retry.error) return { error: null };
    const retry2 = await sb.from("app_config").insert({ id: nextId, key, value });
    return { error: retry2.error || retry.error };
  } catch (e) {
    return { error: e as any };
  }
}
