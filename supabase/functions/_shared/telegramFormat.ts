// ViP Yemen — unified Telegram post format (v6.37.0)
export function formatPrice(price: any, currency: any): string {
  const n = Number(price);
  if (price === null || price === undefined || String(price).trim() === "" || !Number.isFinite(n) || n <= 0) return "";
  const cur = String(currency || "YER").trim();
  return `${n.toLocaleString("en-US")} ${cur}`;
}
export function truncateWithEllipsis(raw: any, max = 280): string {
  const t = String(raw ?? "").replace(/\r/g, "").trim();
  if (t.length <= max) return t;
  return t.slice(0, Math.max(1, max - 1)).trimEnd() + "…";
}
export function listingPlatformUrl(row: Record<string, any>): string {
  const base = String(row.public_base_url || "https://vi-p-yemen.vercel.app").replace(/\/$/, "");
  const path = row.category === "jobs" ? "job" : row.category === "real_estate" ? "property" : "offer";
  return row.id ? `${base}/${path}/${row.id}` : "";
}
export function listingCaption(row: Record<string, any>): string {
  const cat = row.category === "jobs" ? "وظيفة" : row.category === "real_estate" ? "عقار" : "إعلان";
  const price = formatPrice(row.price, row.currency);
  const desc = truncateWithEllipsis(row.description, 280);
  const lines = [
    `📢 ${cat} جديد على ViP Yemen`, "",
    `• ${truncateWithEllipsis(row.title, 120)}`,
    row.city ? `📍 ${row.city}` : "",
    price ? `💰 ${price}` : "",
    desc ? `📝 ${desc}` : "",
  ].filter(Boolean);
  return lines.join("\n").slice(0, 1024);
}
export function listingKeyboard(row: Record<string, any>) {
  const platform = listingPlatformUrl(row);
  const source = /^https?:\/\//i.test(String(row.source_url || "")) ? String(row.source_url) : "";
  const line: any[] = [];
  if (platform) line.push({ text: "فتح الإعلان على ViP Yemen", url: platform });
  if (source) line.push({ text: "المصدر الأصلي", url: source });
  return line.length ? { inline_keyboard: [line] } : undefined;
}
/** Photo first, then caption and buttons. Falls back to text if photo fails. */
export async function sendListingToChat(tg: (token: string, method: string, payload?: Record<string, unknown>) => Promise<any>, token: string, chatId: string, row: Record<string, any>) {
  const caption = listingCaption(row);
  const reply_markup = listingKeyboard(row);
  const img = /^https?:\/\//i.test(String(row.image_url || "")) ? String(row.image_url) : "";
  if (img) {
    try {
      return await tg(token, "sendPhoto", { chat_id: chatId, photo: img, caption, reply_markup });
    } catch { /* fall through to text */ }
  }
  return tg(token, "sendMessage", { chat_id: chatId, text: caption, disable_web_page_preview: true, reply_markup });
}
