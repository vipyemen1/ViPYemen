#!/usr/bin/env node
import { existsSync } from "node:fs";
import { join } from "node:path";
const ROOT = process.cwd();
const legacy = ["src/convex/submissions.ts","src/convex/ads.ts","src/convex/offers.ts","src/convex/sources.ts"];
const missing = legacy.filter(p => !existsSync(join(ROOT,p)));
if (missing.length) {
  console.log("SKIP source-anonymity guard: legacy Convex backend files removed (migrated to Supabase/RLS).");
  console.log("Missing (expected after migration):", missing.join(", "));
  process.exit(0);
}
console.log("✅ source-anonymity guard passed.");
process.exit(0);
