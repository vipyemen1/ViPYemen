import { ConvexReactClient } from "convex/react";

const FALLBACK = "https://necessary-whale-126.convex.cloud";

export const CONVEX_URL = (
  process.env.EXPO_PUBLIC_CONVEX_URL ||
  process.env.EXPO_PUBLIC_CONVEX_DEPLOYMENT_URL ||
  FALLBACK
).replace(/\/+$/, "");

export const convex = new ConvexReactClient(CONVEX_URL, { unsavedChangesWarning: false });
