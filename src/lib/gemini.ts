// Knowledge AI client (V6.28.0) - Supabase migration.
// Uses free keyless engine by default; server-side engine can be added via Supabase Edge Function.
const REQUEST_TIMEOUT_MS = 20000;
const FREE_ENGINE_URL = "https://text.pollinations.ai/";

export type KnowledgeAnswer =
  | { text: string; provider: "gemini" | "free" }
  | { error: string };

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try { return await fetch(url, { ...init, signal: controller.signal }); }
  finally { clearTimeout(timer); }
}

export const knowledgeAI = {
  isConfigured(): boolean { return true; },
  async answer(question: string, language: "ar" | "en" = "ar"): Promise<KnowledgeAnswer> {
    const prompt = language === "ar"
      ? `أجب بالعربية باختصار ووضوح:\n${question}`
      : `Answer clearly and briefly:\n${question}`;
    try {
      const res = await fetchWithTimeout(FREE_ENGINE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: prompt }], model: "openai" }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = (await res.text()).trim();
      if (!text) throw new Error("empty");
      return { text, provider: "free" };
    } catch (e: any) {
      return { error: e?.message || "AI unavailable" };
    }
  },
};
