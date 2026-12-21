import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from "react";
import { BrowserRouter, Routes, Route, Link, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useLang } from "./lib/i18n";
import { Analytics } from "@vercel/analytics/react";
import { AppLayout } from "./components/AppLayout";
import { LogoMark } from "./components/Logo";
import { useExternalLinkGuard } from "./lib/utils";
import { initNativeShell, nativeIntegrity, setSecureScreen } from "./lib/native";
import { FarewellScreen } from "./components/ExitButton";
import { markAppReady, reportFatal } from "./lib/autoRecovery";

const Landing = lazy(() => import("./pages/Landing").then((m) => ({ default: m.Landing })));
const JobsPage = lazy(() => import("./pages/JobsPage").then((m) => ({ default: m.JobsPage })));
const RealEstatePage = lazy(() =>
  import("./pages/RealEstatePage").then((m) => ({ default: m.RealEstatePage }))
);
const EMarketPage = lazy(() => import("./pages/EMarketPage").then((m) => ({ default: m.EMarketPage })));
const PropertyPage = lazy(() =>
  import("./pages/PropertyPage").then((m) => ({ default: m.PropertyPage }))
);
const ComparePage = lazy(() =>
  import("./pages/ComparePage").then((m) => ({ default: m.ComparePage }))
);
const JobPage = lazy(() => import("./pages/JobPage").then((m) => ({ default: m.JobPage })));
const OfferPage = lazy(() => import("./pages/OfferPage").then((m) => ({ default: m.OfferPage })));
const SoftwarePage = lazy(() =>
  import("./pages/SoftwarePage").then((m) => ({ default: m.SoftwarePage }))
);
const OffersPage = lazy(() => import("./pages/OffersPage").then((m) => ({ default: m.OffersPage })));
const ChannelsPage = lazy(() =>
  import("./pages/ChannelsPage").then((m) => ({ default: m.ChannelsPage }))
);
const AssistantPage = lazy(() =>
  import("./pages/AssistantPage").then((m) => ({ default: m.AssistantPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import("./pages/PrivacyPolicyPage").then((m) => ({ default: m.PrivacyPolicyPage }))
);
const DataDeletionPage = lazy(() =>
  import("./pages/DataDeletionPage").then((m) => ({ default: m.DataDeletionPage }))
);
const TermsPage = lazy(() =>
  import("./pages/TermsPage").then((m) => ({ default: m.TermsPage }))
);
const PaymentPage = lazy(() =>
  import("./pages/PaymentPage").then((m) => ({ default: m.PaymentPage }))
);
const AuthPage = lazy(() => import("./pages/AuthPage").then((m) => ({ default: m.AuthPage })));
const AdminPage = lazy(() => import("./pages/AdminPage").then((m) => ({ default: m.AdminPage })));
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage }))
);
const UnsubscribePage = lazy(() =>
  import("./pages/UnsubscribePage").then((m) => ({ default: m.UnsubscribePage }))
);
const ContractSignPage = lazy(() =>
  import("./pages/ContractSignPage").then((m) => ({ default: m.ContractSignPage }))
);
const VerifyEmailPage = lazy(() =>
  import("./pages/VerifyEmailPage").then((m) => ({ default: m.VerifyEmailPage }))
);
const JobProfilePage = lazy(() =>
  import("./pages/JobProfilePage").then((m) => ({ default: m.JobProfilePage }))
);
const EmergencyPage = lazy(() =>
  import("./pages/EmergencyPage").then((m) => ({ default: m.EmergencyPage }))
);
const MessagesPage = lazy(() =>
  import("./pages/MessagesPage").then((m) => ({ default: m.MessagesPage }))
);
const AppsPage = lazy(() => import("./pages/AppsPage").then((m) => ({ default: m.AppsPage })));
const NotificationsPage = lazy(() =>
  import("./pages/NotificationsPage").then((m) => ({ default: m.NotificationsPage }))
);

function RouteFallback() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
      <LogoMark className="h-14 w-14 animate-pulse" />
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-gold-400 border-t-transparent" />
    </div>
  );
}

class ErrorBoundaryInner extends Component<{ children: ReactNode; t: (k: string) => string }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    reportFatal(error, "interface");
  }

  render() {
    if (this.state.hasError) {
      const t = this.props.t;
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
          <h1 className="text-xl font-black text-cream">{t("unexpectedError")}</h1>
          <p className="max-w-md text-sm text-ink-300">{t("autoRestart")}</p>
          <div className="flex gap-3">
            <button onClick={() => window.location.reload()} className="btn-gold">
              {t("restartPlatform")}
            </button>
            <Link to="/" className="btn-ghost" onClick={() => this.setState({ hasError: false })}>
              {t("backToHome")}
            </Link>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ErrorBoundary({ children }: { children: ReactNode }) {
  const { t } = useLang();
  return <ErrorBoundaryInner t={t}>{children}</ErrorBoundaryInner>;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    // الرجوع من صفحة تفاصيل (POP) يجب أن يحافظ على موضع التمرير والفلاتر.
    if (navigationType === "POP") return;
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pathname, navigationType]);
  return null;
}

function ExternalLinkGuard() {
  useExternalLinkGuard();
  return null;
}

function NativeShell() {
  const navigate = useNavigate();
  useEffect(() => {
    initNativeShell({ navigate }).catch(() => {});
  }, [navigate]);
  return null;
}

/**
 * Native-only guard for the dashboard:
 * FLAG_SECURE (first-party ViPGuard plugin) blocks screenshots, screen
 * recording and the recent-apps preview while /admin is open, and a
 * tampered build (debuggable APK or an attached debugger) is announced
 * instead of silently running. Renders nothing in the normal case.
 */
function NativeAdminGuard() {
  const { pathname } = useLocation();
  const [tampered, setTampered] = useState(false);
  const isAdmin = pathname === "/admin";

  useEffect(() => {
    void setSecureScreen(isAdmin);
    return () => {
      void setSecureScreen(false);
    };
  }, [isAdmin]);

  useEffect(() => {
    let alive = true;
    // .catch صريح: إشارة السلامة تحسين اختياري، ولا يجوز أن يمرّ رفضها
    // إلى المستمع العام فيحوّل تعطّل الإشارة إلى تعطّل الإقلاع.
    nativeIntegrity()
      .then((signal) => {
        if (alive && signal && (signal.debuggable || signal.debuggerConnected)) {
          setTampered(true);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!tampered) return null;
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-[10000] bg-rose-600 px-4 py-2 text-center text-[11px] font-black text-white">
      نسخة التطبيق غير موثوقة (بناء تجريبي أو معدَّل) — تحقّق من مصدر التثبيت.
    </div>
  );
}

/**
 * Farewell screen after a web/PWA exit (native apps terminate for real).
 * Listens for the `vipyemen:exit` event dispatched by lib/exit.ts.
 */
function ExitFarewell() {
  const [exited, setExited] = useState(false);
  useEffect(() => {
    const onExit = () => setExited(true);
    window.addEventListener("vipyemen:exit", onExit);
    return () => window.removeEventListener("vipyemen:exit", onExit);
  }, []);
  if (!exited) return null;
  return <FarewellScreen />;
}

// GitHub Pages serves this repo under /ViPYemen/ (base set in the Pages
// workflow build), while the main site is hosted at the domain root. Vite's
// BASE_URL reflects the build base, so routing adapts automatically to both.
const ROUTER_BASENAME =
  import.meta.env.BASE_URL && import.meta.env.BASE_URL !== "/"
    ? import.meta.env.BASE_URL.replace(/\/$/, "")
    : "/";

export default function App() {
  // The React tree mounted and painted — disarm the boot watchdog.
  useEffect(() => {
    markAppReady();
  }, []);

  return (
    <BrowserRouter basename={ROUTER_BASENAME}>
      <ErrorBoundary>
        <ScrollToTop />
        <ExternalLinkGuard />
        <NativeShell />
        <NativeAdminGuard />
        <ExitFarewell />
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<Landing />} />
              <Route path="/jobs" element={<JobsPage />} />
              <Route path="/real-estate" element={<RealEstatePage />} />
              <Route path="/property/:id" element={<PropertyPage />} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/job/:id" element={<JobPage />} />
              <Route path="/offer/:id" element={<OfferPage />} />
              <Route path="/emarket" element={<EMarketPage />} />
              <Route path="/software" element={<SoftwarePage />} />
              <Route path="/offers" element={<OffersPage />} />
              <Route path="/apps" element={<AppsPage />} />
              <Route path="/channels" element={<ChannelsPage />} />
              <Route path="/assistant" element={<AssistantPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
              <Route path="/privacy" element={<PrivacyPolicyPage />} />
              <Route path="/data-deletion" element={<DataDeletionPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/payment" element={<PaymentPage />} />
              <Route path="/unsubscribe" element={<UnsubscribePage />} />
              <Route path="/contract" element={<ContractSignPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/profile/:id" element={<JobProfilePage />} />
              <Route path="/emergency" element={<EmergencyPage />} />
              <Route path="/messages" element={<MessagesPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </Suspense>
        <Analytics />
      </ErrorBoundary>
    </BrowserRouter>
  );
}