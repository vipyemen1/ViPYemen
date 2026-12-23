// Accept the project service_role key even when the GitHub secret holds a
// legacy JWT and the function environment holds a rotated/new secret key.
// Security: a candidate key is accepted only after Supabase Auth admin
// endpoint confirms it is a valid service_role key for this project.
export async function isServiceRoleKey(supabaseUrl: string, bearer: string, serviceKey: string): Promise<boolean> {
  if (!bearer) return false;
  if (bearer === serviceKey) return true;
  if (!/^eyJ[\w-]*\.[\w-]+\.[\w-]+$/.test(bearer)) return false;
  try {
    const part = bearer.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = part + "=".repeat((4 - (part.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    if (payload?.role !== "service_role") return false;
    const res = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: { apikey: bearer, Authorization: `Bearer ${bearer}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}
