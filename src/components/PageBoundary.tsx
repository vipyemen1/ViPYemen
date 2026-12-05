/**
 * حاجز أخطاء على مستوى الصفحة.
 *
 * الحاجز العام في App.tsx يستبدل التطبيق كله عند أي خطأ، فإذا تعطّل مصدر بيانات
 * صفحة واحدة (مثل backend عند انقطاعه) اختفت القائمة والتذييل وكأن الموقع
 * انهار. هذا الحاجز يحصر الخطأ داخل منطقة المحتوى: الشريط العلوي والتذييل
 * يبقيان يعملان، وتظهر بطاقة توضيحية مع إعادة محاولة فورية بلا إعادة تحميل.
 *
 * يُعاد ضبطه تلقائياً عند تغيير المسار، فلا يبقى المستخدم محبوساً في الخطأ.
 */
import { Component, type ReactNode } from "react";
import { Link } from "react-router-dom";

type Props = { children: ReactNode; resetKey?: string };

type State = { hasError: boolean; message: string };

export class PageBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: unknown): State {
    const message = error instanceof Error ? error.message : String(error ?? "");
    return { hasError: true, message: message.slice(0, 200) };
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: "" });
    }
  }

  componentDidCatch(error: unknown) {
    // لا نرمي الخطأ أعلى الشجرة: الصفحة فقط هي التي تتعطل.
    console.error("[page]", error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const raw = this.state.message;
    const isRtl = typeof window !== "undefined" && /ar/i.test((window.navigator.language ?? "").slice(0, 2));
    const isbackendDown = typeof raw === "string" && /Server Error|Request failed/i.test(raw);
    const displayMessage = isbackendDown
      ? (isRtl
          ? "تعذّر الوصول إلى خدمة الإدارة مؤقتاً — حاول مجدداً أو العودة للرئيسية"
          : "Admin service is temporarily unavailable — please retry or go home")
      : raw;
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center gap-4 px-6 py-16 text-center">
        <h1 className="text-lg font-black text-cream">تعذّر عرض هذا القسم الآن</h1>
                  <p className="text-sm leading-6 text-ink-300">
            {typeof displayMessage === "string" && displayMessage.length > 60
              ? displayMessage
              : isRtl
              ? "تعذّر عرض هذا القسم الآن"
              : "This section could not be loaded"}
          </p>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: "" })}
            className="btn-gold"
          >
            إعادة المحاولة
          </button>
          <Link to="/" className="btn-ghost">
            الرئيسية
          </Link>
          <button type="button" onClick={() => window.location.reload()} className="btn-ghost">
            تحديث الصفحة
          </button>
        </div>
        {this.state.message ? (
          <details className="mt-2 max-w-full text-[11px] text-ink-400">
            <summary className="cursor-pointer">تفاصيل تقنية</summary>
            <code className="mt-2 block break-all rounded-lg bg-ink-900/60 p-3 text-start">
              {this.state.message}
            </code>
          </details>
        ) : null}
      </div>
    );
  }
}
