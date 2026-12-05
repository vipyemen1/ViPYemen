// @ts-nocheck — V6.28.0 Supabase migration (runtime-safe shim)
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation } from "@/lib/backendShim";
import { useOptionalQuery } from "@/lib/snapshot";
import { ArrowRight, LockKeyhole, MessageCircle, Send, ShieldCheck } from "lucide-react";
import { api } from '@/lib/api';
import { Button, Spinner, Textarea } from "@/components/ui";
import { useLang } from "@/lib/i18n";

/**
 * 💬 محادثة المطابقة داخل المنصة — وصول برابط خاص لكل طرف، بلا حساب.
 * الرسائل تظهر فورياً عبر اشتراك backend التفاعلي.
 */
export function MessagesPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const { lang } = useLang();
  const ar = lang === "ar";
  const conversation = useOptionalQuery(api.chat.getConversation, token ? { token } : "skip");
  const send = useMutation(api.chat.sendMessage);
  const markRead = useMutation(api.chat.markRead);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token || !conversation || conversation.unread <= 0) return;
    void markRead({ token }).catch(() => {
      /* القراءة ليست حرجة — تبقى الرسائل ظاهرة */
    });
  }, [token, conversation?.messages.length, conversation?.unread, markRead]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [conversation?.messages.length]);

  async function submit() {
    const text = body.trim();
    if (!text) return;
    setBusy(true);
    setError("");
    try {
      await send({ token, body: text });
      setBody("");
    } catch (err: any) {
      setError(err?.message ?? (ar ? "تعذّر إرسال الرسالة" : "Could not send message"));
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <main className="container-app flex min-h-[60vh] items-center justify-center py-12">
        <div className="card-surface max-w-md p-6 text-center">
          <LockKeyhole className="mx-auto h-9 w-9 text-gold-400" />
          <h1 className="mt-3 text-xl font-black text-cream">
            {ar ? "رابط المحادثة مطلوب" : "Conversation link required"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-300">
            {ar
              ? "افتح الرابط الخاص الذي وصلك من المنصة، أو تواصل مع الإدارة للحصول عليه."
              : "Open the private link you received from the platform, or contact support."}
          </p>
          <Link to="/" className="btn-gold mt-5 inline-flex">
            {ar ? "العودة للرئيسية" : "Back home"}
          </Link>
        </div>
      </main>
    );
  }

  if (conversation === undefined) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center">
        <Spinner className="h-8 w-8 text-gold-400" />
      </main>
    );
  }

  if (conversation === null) {
    return (
      <main className="container-app flex min-h-[60vh] items-center justify-center py-12">
        <div className="card-surface max-w-md p-6 text-center">
          <LockKeyhole className="mx-auto h-9 w-9 text-rose-300" />
          <h1 className="mt-3 text-xl font-black text-cream">
            {ar ? "الرابط غير صالح أو انتهت صلاحيته" : "Invalid or expired link"}
          </h1>
          <p className="mt-2 text-sm text-ink-300">
            {ar
              ? "روابط المحادثة صالحة 30 يوماً. اطلب من الإدارة رابطاً جديداً."
              : "Conversation links are valid for 30 days. Ask support for a new link."}
          </p>
          <a
            href="https://wa.me/967711780999"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-gold mt-5 inline-flex"
          >
            <MessageCircle className="h-4 w-4" />
            {ar ? "تواصل مع الإدارة" : "Contact support"}
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className="container-app max-w-3xl py-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-bold text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            {ar ? "محادثة مطابقة خاصة — لا تُشارك بياناتك خارجها" : "Private match conversation"}
          </p>
          <h1 className="mt-1 text-xl font-black text-cream">
            {ar ? "محادثة مع" : "Conversation with"} {conversation.otherName}
          </h1>
          <p className="mt-0.5 text-xs text-ink-400">
            {ar ? "أنت:" : "You:"} {conversation.displayName} ·{" "}
            {ar ? "صالح حتى" : "Valid until"}{" "}
            {new Date(conversation.expiresAt).toLocaleDateString(ar ? "ar-YE" : "en-GB")}
          </p>
        </div>
        <Link to="/" className="btn-ghost !px-3 !py-2 text-xs">
          <ArrowRight className="h-4 w-4" />
          {ar ? "الرئيسية" : "Home"}
        </Link>
      </div>

      <section className="card-surface flex min-h-[55vh] flex-col overflow-hidden">
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {conversation.messages.length === 0 && (
            <div className="rounded-2xl border border-ink-700/60 bg-ink-900/40 p-4 text-center text-sm leading-relaxed text-ink-300">
              {ar
                ? "ابدأ المحادثة بسؤال واضح ومحدد. لا ترسل أرقاماً أو بيانات حساسة قبل التأكد من الطرف الآخر."
                : "Start with a clear question. Do not share sensitive data before verifying the other party."}
            </div>
          )}
          {conversation.messages.map((message: any) => {
            const mine = message.role === conversation.role;
            return (
              <div key={message._id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    mine
                      ? "bg-gold-500 text-ink-950"
                      : "border border-ink-700/60 bg-ink-900/70 text-ink-100"
                  }`}
                >
                  <p className="whitespace-pre-line">{message.body}</p>
                  <p className={`mt-1 text-[9px] ${mine ? "text-ink-800/70" : "text-ink-500"}`}>
                    {new Date(message.createdAt).toLocaleTimeString(ar ? "ar-YE" : "en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        <div className="border-t border-ink-700/60 bg-ink-950/60 p-3">
          {error && <p className="mb-2 text-xs font-bold text-rose-300">{error}</p>}
          <div className="flex items-end gap-2">
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={ar ? "اكتب رسالتك هنا…" : "Write your message…"}
              className="!min-h-16 flex-1"
              maxLength={1200}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            <Button type="button" variant="gold" loading={busy} onClick={submit} disabled={!body.trim()}>
              <Send className="h-4 w-4" />
              {ar ? "إرسال" : "Send"}
            </Button>
          </div>
          <p className="mt-2 text-[10px] text-ink-500">
            {ar
              ? "لا تشارك كلمات المرور أو رموز التحقق. المنصة لا تطلبها في المحادثة."
              : "Never share passwords or verification codes. The platform will never ask for them here."}
          </p>
        </div>
      </section>
    </main>
  );
}
