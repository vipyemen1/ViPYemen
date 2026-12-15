// @ts-nocheck — V6.30.3 OTA updates
import * as Updates from "expo-updates";

export async function checkForOtaUpdate(): Promise<{ available: boolean; downloaded: boolean; message: string }> {
  try {
    if (__DEV__) return { available: false, downloaded: false, message: "DEV_MODE" };
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return { available: false, downloaded: false, message: "NO_UPDATE" };
    const fetch = await Updates.fetchUpdateAsync();
    return { available: true, downloaded: fetch.isNew, message: fetch.isNew ? "DOWNLOADED" : "ALREADY_CURRENT" };
  } catch (e: any) {
    return { available: false, downloaded: false, message: String(e?.message || e) };
  }
}

export async function applyOtaUpdate() {
  try {
    await Updates.reloadAsync();
  } catch (e: any) {
    throw new Error(String(e?.message || e));
  }
}
