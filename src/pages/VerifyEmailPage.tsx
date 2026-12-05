// @ts-nocheck — V6.28.0 Supabase migration (runtime-safe shim)
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation } from "@/lib/backendShim";
import { CheckCircle2, MailCheck, XCircle } from "lucide-react";
import { api } from '@/lib/api';
import { Spinner } from "@/components/ui";

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const verify = useMutation(api.submissions.verifyEmail);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("جارٍ تأكيد بريدك…");

  useEffect(() => {
    if (!token) {
      setState("error");
      setMessage("رابط التأكيد ناقص أو غير صالح.");
      return;
    }
    let alive = true;
    verify({ token })
      .then((res) => {
        if (!alive) return;
        setState("ok");
        setMessage(`تم تأكيد البريد ${res.email} بنجاح.`);
      })
      .catch((err: any) => {
        if (!alive) return;
        setState("error");
        setMessage(err?.message ?? "تعذّر تأكيد البريد.");
      });
    return () => {
      alive = false;
    };
  }, [token, verify]);

  return (
    <div className="container-app flex min-h-[60vh] items-center justify-center py-16">
      <div className="w-full max-w-md rounded-2xl border border-ink-700/60 bg-ink-900/50 p-8 text-center">
        {state === "loading" ? (
          <Spinner className="mx-auto h-8 w-8" />
        ) : state === "ok" ? (
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-300" />
        ) : (
          <XCircle className="mx-auto h-12 w-12 text-rose-300" />
        )}
        <h1 className="mt-4 flex items-center justify-center gap-2 text-lg font-black text-cream">
          <MailCheck className="h-5 w-5 text-gold-400" /> تأكيد البريد الإلكتروني
        </h1>
        <p className={`mt-2 text-sm leading-relaxed ${state === "error" ? "text-rose-200" : "text-ink-200"}`}>
          {message}
        </p>
        <Link to="/" className="btn-gold mt-5 inline-flex">
          العودة إلى المنصة
        </Link>
      </div>
    </div>
  );
}
