/**
 * Native shell — Android/iOS integration.
 *
 * Bundle-size note: on the web, none of the Capacitor packages are needed.
 * Native apps inject `window.Capacitor` into the WebView *before* any JS
 * runs, so we detect the platform through the window object instead of a
 * static import — keeping @capacitor/core, @capacitor/app and
 * @capacitor/status-bar out of the web entry bundle (PageSpeed: unused JS).
 * Inside native builds the plugins are dynamically imported on demand.
 */

/** True inside the native Android/iOS app (not a plain browser). */
export function isNativeApp(): boolean {
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  return typeof cap?.isNativePlatform === "function" && cap.isNativePlatform();
}

/** Canonical public origin of the platform (the WebView origin is localhost). */
const CANONICAL_SITE = (
  (import.meta.env.VITE_SITE_URL as string | undefined)?.trim() ||
  "https://vi-p-yemen.vercel.app"
).replace(/\/+$/, "");

/** Shareable http(s) URL of the page currently open inside the native app. */
function publicUrl(): string {
  const { hostname, origin, pathname, search } = window.location;
  const inWebView = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "";
  return `${inWebView ? CANONICAL_SITE : origin}${pathname}${search}`;
}

/** Integrity signals reported by the first-party ViPGuard Android plugin. */
export interface NativeIntegrity {
  /** The installed build is packaged as debuggable — a tampered/sideloaded build. */
  debuggable: boolean;
  /** A debugger is attached to the running app. */
  debuggerConnected: boolean;
  /** Common root markers present on the device. */
  rooted: boolean;
  /** The OS runs a test-keys build (custom ROM). */
  testKeys: boolean;
}

type GuardPlugin = {
  setSecure(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  integrity(): Promise<NativeIntegrity>;
};

let guardPlugin: GuardPlugin | null = null;

/**
 * Registers the app-module native plugin exactly once (null off-device).
 *
 * ⚠️ الكائن الذي يعيده Capacitor هو Proxy يُنفّض كل خاصية فيه استدعاءً أصلياً
 * — ومنها `then`. أي دالة غير متزامنة تعيده كما هو تُجبر محرك JavaScript على
 * معاملته كوعد (تهيئة الوعد) فيَندَع `then()` على الجسر الأصلي، ويُردّ:
 * `"ViPGuard.then()" is not implemented on android` — وهو ما عطّل إقلاع
 * التطبيق في v6.14.3. التغليف هنا في **كائن عادي** يقطع هذا المسار نهائياً،
 * ويبقى الاستدعاء الأصلي نفسه بلا أي تغيير في السلوك.
 */
async function getGuard(): Promise<GuardPlugin | null> {
  if (guardPlugin) return guardPlugin;
  if (!isNativeApp()) return null;
  try {
    const { registerPlugin } = await import("@capacitor/core");
    const raw = registerPlugin<GuardPlugin>("ViPGuard");
    guardPlugin = {
      setSecure: (options) => raw.setSecure(options),
      integrity: () => raw.integrity(),
    };
    return guardPlugin;
  } catch {
    return null;
  }
}

/**
 * Block screenshots and screen recording while a screen is open (native
 * FLAG_SECURE). Used on /admin so dashboard data never lands in the gallery,
 * the recent-apps preview, or a recorder.
 */
export async function setSecureScreen(enabled: boolean) {
  // كل المسار داخل try/catch: حماية الشاشة تحسين اختياري، ولا يجوز لأي
  // رفض فيها أن يمرّ إلى المستمع العام فيُوقف الإقلاع.
  try {
    const guard = await getGuard();
    if (!guard) return;
    await guard.setSecure({ enabled });
  } catch {
    // screen protection is best-effort — never break navigation for it
  }
}

/** Device-integrity signal from the native layer (null when unavailable). */
export async function nativeIntegrity(): Promise<NativeIntegrity | null> {
  try {
    const guard = await getGuard();
    if (!guard) return null;
    return await guard.integrity();
  } catch {
    return null;
  }
}

/**
 * Capture a photo with the device camera through the native camera intent
 * (Android 13+ photo picker / system camera — no storage permission needed)
 * and return it as a regular File ready for the existing upload pipeline.
 */
export async function takeNativePhoto(): Promise<File | null> {
  if (!isNativeApp()) return null;
  try {
    const { Camera } = await import("@capacitor/camera");
    const photo = await Camera.takePhoto({
      quality: 90,
      targetWidth: 1920,
      targetHeight: 1920,
      correctOrientation: true,
      saveToGallery: false,
      editable: "no",
    });
    if (!photo.webPath) return null;
    const blob = await (await fetch(photo.webPath)).blob();
    if (!blob.size) return null;
    await nativeHaptic("medium");
    return new File([blob], `camera-${Date.now()}.jpg`, {
      type: blob.type || "image/jpeg",
    });
  } catch {
    return null; // user cancelled the camera
  }
}

/**
 * Native Android share sheet (WhatsApp, Telegram, Facebook, X…) — the same
 * channels the platform publishes to, one tap away from any card.
 */
export async function nativeShare({
  title,
  text,
}: {
  title: string;
  text?: string;
}): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const { Share } = await import("@capacitor/share");
    await Share.share({ title, text, url: publicUrl(), dialogTitle: title });
    await nativeHaptic("light");
    return true;
  } catch {
    return false; // dismissed sheet / no handler
  }
}

/** Short haptic confirmation — Android-only, silently ignored elsewhere. */
export async function nativeHaptic(style: "light" | "medium" | "heavy" = "medium") {
  if (!isNativeApp()) return;
  try {
    const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
    const map = {
      light: ImpactStyle.Light,
      medium: ImpactStyle.Medium,
      heavy: ImpactStyle.Heavy,
    } as const;
    await Haptics.impact({ style: map[style] });
  } catch {
    // haptics are cosmetic
  }
}

/** Dismiss the native launch screen once React has painted. */
async function hideNativeSplash() {
  try {
    const { SplashScreen } = await import("@capacitor/splash-screen");
    await SplashScreen.hide();
  } catch {
    // config keeps an auto-hide timeout as a safety net
  }
}

/**
 * Show a transient "press back again to exit" toast (native UX standard).
 * Text follows the active UI language.
 */
export function showExitToast() {
  const isArabic = document.documentElement.lang !== "en";
  let toast = document.getElementById("vipyemen-exit-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "vipyemen-exit-toast";
    Object.assign(toast.style, {
      position: "fixed",
      bottom: "96px",
      left: "50%",
      transform: "translateX(-50%)",
      zIndex: "100000",
      padding: "10px 20px",
      borderRadius: "12px",
      background: "rgba(10,14,26,0.95)",
      color: "#f5d67b",
      fontSize: "13px",
      fontWeight: "700",
      border: "1px solid rgba(245,214,123,0.35)",
      boxShadow: "0 10px 30px rgba(0,0,0,0.6)",
      pointerEvents: "none",
      transition: "opacity 0.25s",
      opacity: "0",
    });
    document.body.appendChild(toast);
  }
  toast.textContent = isArabic
    ? "اضغط رجوع مرة أخرى للخروج من التطبيق"
    : "Press back again to exit the app";
  toast.style.opacity = "1";
  window.setTimeout(() => {
    if (toast) toast.style.opacity = "0";
  }, 2000);
}

/**
 * Wire native behaviors that make this a real app, not a web wrapper:
 * 1. Hardware back button: close open panels first, then navigate back;
 *    at the app root, a double press within 2s exits the app (standard
 *    Android UX) with a confirmation toast.
 * 2. Status bar: navy background with light content, matching the brand.
 */
export async function initNativeShell(router: { navigate: (to: string) => void }) {
  if (!isNativeApp()) return;

  // Native launch screen → the first real frame of the app.
  void hideNativeSplash();

  // Load the Capacitor runtime + plugins only where they actually run.
  const [{ Capacitor }, capApp, capStatusBar] = await Promise.all([
    import("@capacitor/core"),
    import("@capacitor/app").catch(() => null),
    import("@capacitor/status-bar").catch(() => null),
  ]);
  void Capacitor; // runtime now registered for plugin imports below

  // --- Status bar ---
  if (capStatusBar) {
    try {
      await capStatusBar.StatusBar.setStyle({ style: capStatusBar.Style.Dark });
      await capStatusBar.StatusBar.setBackgroundColor({ color: "#0a0e1a" });
      await capStatusBar.StatusBar.show();
    } catch {
      // status bar styling is cosmetic — ignore unsupported platforms
    }
  }

  // --- Hardware back button ---
  if (capApp) {
    let lastBackAt = 0;
    try {
      await capApp.App.addListener("backButton", async ({ canGoBack }) => {
        // Close any open UI panels before navigating
        const closer = document.querySelector<HTMLElement>("[data-back-close]");
        if (closer) {
          closer.click();
          return;
        }
        if (canGoBack) {
          window.history.back();
          return;
        }
        // At the root: require a second press within 2s to exit.
        const now = Date.now();
        if (now - lastBackAt < 2000) {
          try {
            await capApp.App.exitApp();
          } catch {
            router.navigate("/");
          }
        } else {
          lastBackAt = now;
          showExitToast();
        }
      });
    } catch {
      // back-button handling is an enhancement
    }
  }
}
