import { Mail, MessageCircle, Phone, ShieldAlert } from "lucide-react";

/**
 * 🚨 وضع الطوارئ — صفحة ثابتة خفيفة لا تعتمد على backend أو أي API.
 * تظهر روابط التواصل حتى لو تعطّل الباك اند أو الاستضافة الأساسية.
 */
export function EmergencyPage() {
  return (
    <main className="container-app flex min-h-[70vh] items-center justify-center py-12">
      <div className="w-full max-w-xl rounded-3xl border border-gold-500/30 bg-ink-950 p-6 text-center shadow-2xl sm:p-9">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-gold-500/40 bg-gold-500/10">
          <ShieldAlert className="h-8 w-8 text-gold-300" />
        </div>
        <h1 className="mt-4 text-2xl font-black text-cream">وضع الطوارئ</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-300">
          إذا تعذّر فتح المنصة، تواصل معنا مباشرة عبر القنوات الرسمية أدناه.
          خدماتنا تعمل حتى عند تعطل أي مزود.
        </p>

        <div className="mt-6 space-y-3 text-right">
          <a
            href="https://wa.me/967711780999?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D9%8B%D8%8C%20%D8%A3%D8%AA%D9%88%D8%A7%D8%B5%D9%84%20%D9%85%D8%B9%20%D9%85%D9%86%D8%B5%D8%A9%20ViP%20Yemen"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-2xl border border-[#25d366]/40 bg-[#25d366]/10 p-4 text-cream transition-colors hover:bg-[#25d366]/20"
          >
            <MessageCircle className="h-5 w-5 shrink-0 text-[#25d366]" />
            <span className="min-w-0">
              <span className="block text-xs font-bold text-ink-300">واتساب فقط — محادثة</span>
              <span dir="ltr" className="block text-lg font-black">+967 711 780 999</span>
            </span>
          </a>
          <a
            href="tel:+967773597404"
            className="flex items-center gap-3 rounded-2xl border border-sky-500/40 bg-sky-500/10 p-4 text-cream transition-colors hover:bg-sky-500/20"
          >
            <Phone className="h-5 w-5 shrink-0 text-sky-400" />
            <span className="min-w-0">
              <span className="block text-xs font-bold text-ink-300">اتصال هاتفي فقط</span>
              <span dir="ltr" className="block text-lg font-black">+967 773 597 404</span>
            </span>
          </a>
          <a
            href="mailto:ViPYemen1@outlook.com"
            className="flex items-center gap-3 rounded-2xl border border-gold-500/30 bg-gold-500/10 p-4 text-cream transition-colors hover:bg-gold-500/20"
          >
            <Mail className="h-5 w-5 shrink-0 text-gold-300" />
            <span className="min-w-0">
              <span className="block text-xs font-bold text-ink-300">البريد الإلكتروني</span>
              <span dir="ltr" className="block text-sm font-black">ViPYemen1@outlook.com</span>
            </span>
          </a>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs font-bold">
          <a href="https://www.facebook.com/ViPYemen" target="_blank" rel="noopener noreferrer" className="rounded-lg border border-ink-600 px-3 py-2 text-ink-200">فيسبوك</a>
          <a href="https://t.me/ViPYemen" target="_blank" rel="noopener noreferrer" className="rounded-lg border border-ink-600 px-3 py-2 text-ink-200">تيليجرام</a>
          <a href="https://wa.me/967711780999" target="_blank" rel="noopener noreferrer" className="rounded-lg border border-ink-600 px-3 py-2 text-ink-200">مجتمع واتساب</a>
        </div>
        <p className="mt-5 text-[11px] text-ink-400">صنعاء، اليمن · السبت – الخميس، 9 صباحاً – 9 مساءً</p>
      </div>
    </main>
  );
}
