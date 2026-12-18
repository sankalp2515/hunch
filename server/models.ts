import OpenAI from "openai";

interface Route { client: OpenAI; model: string }

/** Until when the Gateway's free quota is known to be gone, so later requests go straight to the fallback. */
let exhaustedUntil = 0;

const quotaError = (e: unknown) => {
  const status = (e as { status?: number } | null)?.status;
  return status === 429 || status === 402;
};

function routes(): { primary: Route | null; fallback: Route | null } {
  const primary = process.env.THESYS_API_KEY
    ? {
        client: new OpenAI({ apiKey: process.env.THESYS_API_KEY, baseURL: process.env.OPENUI_BASE_URL ?? "https://api.thesys.dev/v1" }),
        model: process.env.OPENUI_MODEL ?? "google/gemini-3.6-flash-free",
      }
    : null;
  const fallback = process.env.FALLBACK_API_KEY
    ? {
        client: new OpenAI({ apiKey: process.env.FALLBACK_API_KEY, baseURL: process.env.FALLBACK_BASE_URL ?? "https://api.tokenfactory.nebius.com/v1" }),
        model: process.env.FALLBACK_MODEL ?? "deepseek-ai/DeepSeek-V4.1-Flash-1017-fast",
      }
    : null;
  return { primary, fallback };
}

export const modelReady = () => !!(process.env.THESYS_API_KEY || process.env.FALLBACK_API_KEY);

/** Calls the OpenUI Gateway, or the fallback provider when the Gateway's quota is used up or no Gateway key is set. */
export async function withModel<T>(call: (client: OpenAI, model: string) => Promise<T>): Promise<T> {
  const { primary, fallback } = routes();
  if (!primary && fallback) return call(fallback.client, fallback.model);
  if (!primary) throw new Error("No model key is set. Add THESYS_API_KEY or FALLBACK_API_KEY.");
  if (fallback && Date.now() < exhaustedUntil) return call(fallback.client, fallback.model);
  try {
    return await call(primary.client, primary.model);
  } catch (e) {
    if (!fallback || !quotaError(e)) throw e;
    exhaustedUntil = Date.now() + 10 * 60_000;
    return call(fallback.client, fallback.model);
  }
}

/** One plain model call that returns text. */
export async function ask(system: string, user: string, signal?: AbortSignal): Promise<string> {
  const res = await withModel((client, model) =>
    client.chat.completions.create({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }] }, { signal }),
  );
  return res.choices[0]?.message?.content ?? "";
}

/** The first JSON object in a model reply. */
export function firstObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  for (let end = text.lastIndexOf("}"); start >= 0 && end > start; end = text.lastIndexOf("}", end - 1)) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      // Try a shorter slice.
    }
  }
  return null;
}
