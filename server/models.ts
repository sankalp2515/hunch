import OpenAI from "openai";

interface Route { client: OpenAI; model: string }

/** These steps copy and sort evidence, so long hidden reasoning only adds delay and cost. Each family has its own switch. */
export const quick = (model: string): object =>
  /deepseek/i.test(model) ? { reasoning_effort: "none" } : /glm|qwen/i.test(model) ? { chat_template_kwargs: { enable_thinking: false } } : /gpt-oss/i.test(model) ? { reasoning_effort: "low" } : {};

/** Until when the Gateway's free quota is known to be gone, so later requests go straight to the fallback. */
let exhaustedUntil = 0;

const quotaError = (e: unknown) => {
  const status = (e as { status?: number } | null)?.status;
  return status === 429 || status === 402;
};

const nebiusKey = () => process.env.NEBIUS_TOKEN_FACTORY_API_KEY || process.env.FALLBACK_API_KEY;

function routes(): { primary: Route | null; fallback: Route | null } {
  const primary = process.env.THESYS_API_KEY
    ? {
        client: new OpenAI({ timeout: 40_000, maxRetries: 1, apiKey: process.env.THESYS_API_KEY, baseURL: process.env.OPENUI_BASE_URL ?? "https://api.thesys.dev/v1" }),
        model: process.env.OPENUI_MODEL ?? "google/gemini-3.6-flash-free",
      }
    : null;
  const fallback = nebiusKey()
    ? {
        client: new OpenAI({ timeout: 40_000, maxRetries: 1, apiKey: nebiusKey(), baseURL: process.env.FALLBACK_BASE_URL ?? "https://api.tokenfactory.nebius.com/v1" }),
        model: process.env.NEBIUS_MODEL || process.env.FALLBACK_MODEL || "zai-org/GLM-5.4",
      }
    : null;
  return { primary, fallback };
}

export const modelReady = () => !!(process.env.THESYS_API_KEY || nebiusKey());

/** A second model for when the first one is down, over its limit, or returns a broken screen. */
const BACKUP = () => process.env.NEBIUS_BACKUP_MODEL || "deepseek-ai/DeepSeek-V4.1-Flash-1017-fast";

/** Calls the OpenUI Gateway when its key is set, otherwise Nebius. Falls back once. `backup` goes straight to the second choice. */
export async function withModel<T>(call: (client: OpenAI, model: string) => Promise<T>, backup = false): Promise<T> {
  const { primary, fallback } = routes();
  if (!primary && !fallback) throw new Error("No model key is set. Add NEBIUS_TOKEN_FACTORY_API_KEY or THESYS_API_KEY.");
  const second = fallback && { ...fallback, model: primary ? fallback.model : BACKUP() };
  if (second && (backup || (primary && Date.now() < exhaustedUntil))) return call(second.client, second.model);
  const first = (primary ?? fallback) as Route;
  try {
    return await call(first.client, first.model);
  } catch (e) {
    if (!second || (e as { name?: string })?.name === "APIUserAbortError") throw e;
    if (primary && quotaError(e)) exhaustedUntil = Date.now() + 10 * 60_000;
    return call(second.client, second.model);
  }
}

/** Running token count, printed by the local server so spending stays visible. */
export const used = { calls: 0, input: 0, output: 0 };
export function note(model: string, u: { prompt_tokens?: number; completion_tokens?: number } | null | undefined) {
  if (!u) return;
  used.calls++;
  used.input += u.prompt_tokens ?? 0;
  used.output += u.completion_tokens ?? 0;
  if (process.env.HUNCH_LOG === "1") console.log(`model ${model}: ${u.prompt_tokens} in, ${u.completion_tokens} out`);
}

/** One plain model call that returns text. */
export async function ask(system: string, user: string, signal?: AbortSignal): Promise<string> {
  const res = await withModel((client, model) =>
    client.chat.completions.create({ model, temperature: 0.2, ...quick(model), messages: [{ role: "system", content: system }, { role: "user", content: user }] }, { signal }),
  );
  note(res.model, res.usage);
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
