import { Outlet, useLocation } from "react-router-dom";
import { PageBoundary } from "./PageBoundary";
import { TickerBar } from "./TickerBar";
import { Navbar } from "./Navbar";
import { Footer } from "./Footer";
import { MirrorFailover } from "./MirrorFailover";
import { WhatsAppButton, AssistantEntry } from "./FloatingButtons";

export function AppLayout() {
  const { pathname } = useLocation();
  // صفحة التفاصيل بلا تذييل حقوق (كما هو مطلوب لصفحات الإعلان).
  const hideFooter = /^\/(property|job|offer|contract|listing)\/[^/]+/i.test(pathname || '');
  return (
    <div className="flex min-h-screen flex-col">
      <TickerBar />
      <Navbar />
      <main className="flex-1">
        {/* خطأ في صفحة واحدة (مثل لوحة التحكم عند تعطل الخلفية) لا يُسقط الموقع */}
        <PageBoundary resetKey={pathname}>
          <Outlet />
        </PageBoundary>
      </main>
      {!hideFooter && (
        <PageBoundary resetKey={pathname}>
          <Footer />
        </PageBoundary>
      )}
      <WhatsAppButton />
      <AssistantEntry />
      {/* تحويل تلقائي إلى مرآة مجانية عاملة إذا توقف مزود الاستضافة الحالي */}
      <MirrorFailover />
    </div>
  );
}