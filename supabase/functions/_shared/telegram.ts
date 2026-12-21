// Shared Telegram chat-id normalization for all edge functions.
// A channel/supergroup numeric id is negative and starts with -100.
// Admins often paste it without the minus (100441201882). We always normalize
// on save AND on read, so a wrong stored value can never break publishing again.

export function normalizeChatId(input: unknown): string {
  let raw = String(input ?? "").trim();
  if (!raw) return "";
  raw = raw.replace(/\s+/g, "");
  const url = raw.match(/t\.me\/([A-Za-z0-9_]+)/i);
  if (/^https?:\/\//i.test(raw)) return url ? "@" + url[1].toLowerCase() : raw;
  if (/^t\.me\//i.test(raw)) return "@" + raw.slice(5).split(/[/?]/)[0].toLowerCase();
  if (raw.startsWith("@")) return "@" + raw.slice(1).toLowerCase();
  if (raw.startsWith("+")) raw = raw.slice(1);
  if (/^\d+$/.test(raw)) {
    const digits = raw.replace(/^0+(?=\d)/, "");
    // Positive channel id written without the leading minus.
    if (digits.startsWith("100") && digits.length >= 10) return "-" + digits;
    return digits;
  }
  return raw;
}

export function parseChatIds(input: unknown): string[] {
  const list = Array.isArray(input) ? input : String(input ?? "").split(/[,\s]+/);
  const out: string[] = [];
  for (const value of list) {
    const id = normalizeChatId(value);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

export function channelHelp(): string {
  return "معرف القناة يجب أن يكون بصيغة -100... (قناة/مجموعة) أو @username.";
}

export function chatValidationError(err: unknown, botUsername?: string): string {
  const raw = String((err as any)?.message || err || "");
  if (/chat not found/i.test(raw)) {
    const bot = botUsername ? ` وأن البوت @${botUsername} مضاف كمشرف في القناة` : " وأن البوت مضاف كمشرف في القناة";
    return `تعذّر التحقق من القناة (chat not found). تأكد من معرف القناة: يجب أن يبدأ بـ -100${bot}.`;
  }
  if (/not enough rights|CHAT_ADMIN_REQUIRED|CHAT_WRITE_FORBIDDEN/i.test(raw)) {
    return `البوت لا يملك صلاحية النشر في القناة. أضف البوت كمشرف في القناة ثم أعد المحاولة. (${raw})`;
  }
  return `تعذّر إجراء عملية تيليجرام: ${raw}`;
}
