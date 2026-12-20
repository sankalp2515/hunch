import OpenAI from "openai";
import type { ReceiptLine } from "../src/openui/types.js";
import { DATA_RULE } from "./posts.js";

/** Small steps plan searches, pick threads and write questions. The screen step writes OpenUI Lang. */
export type Step = "small" | "screen";

interface Route { provider: "OpenUI Gateway" | "Nebius"; client: OpenAI; model: string }

/** These steps copy and sort evidence, so long hidden reasoning only adds delay. Each family has its own switch. */
export const quick = (model: string): object =>
  /gemini/i.test(model) ? { reasoning_effort: "low" } : /deepseek/i.test(model) ? { reasoning_effort: "none" } : /glm|qwen/i.test(model) ? { chat_template_kwargs: { enable_thinking: false } } : /gpt-oss/i.test(model) ? { reasoning_effort: "low" } : {};

const GATEWAY = { screen: "google/gemini-4-hydrogen-free", small: "google/gemini-3.6-flash-free", backup: "google/gemini-4-neon-free" };
const NEBIUS = { screen: "zai-org/GLM-5.4", backup: "deepseek-ai/DeepSeek-V4.1-Flash-1017-fast" };

const nebiusKey = () => process.env.NEBIUS_TOKEN_FACTORY_API_KEY || process.env.FALLBACK_API_KEY;
const client = (key: string, baseURL: string) => new OpenAI({ timeout: 60_000, maxRetries: 0, apiKey: key, baseURL });

/**
 * Who answers, in order. The OpenUI Gateway comes first for every step; Nebius only answers when the
 * Gateway is down, over its free limit, or returned a screen that failed the checks twice.
 */
export function chain(step: Step): Route[] {
  const out: Route[] = [];
  const gw = process.env.THESYS_API_KEY;
  if (gw) {
    const c = client(gw, process.env.OPENUI_BASE_URL ?? "https://api.thesys.dev/v1");
    const first = step === "small" ? process.env.OPENUI_SMALL_MODEL || GATEWAY.small : process.env.OPENUI_MODEL || GATEWAY.screen;
    for (const model of new Set([first, process.env.OPENUI_BACKUP_MODEL || GATEWAY.backup])) out.push({ provider: "OpenUI Gateway", client: c, model });
  }
  const nb = nebiusKey();
  if (nb) {
    const c = client(nb, process.env.FALLBACK_BASE_URL ?? "https://api.tokenfactory.nebius.com/v1");
    for (const model of new Set([process.env.NEBIUS_MODEL || NEBIUS.screen, process.env.NEBIUS_BACKUP_MODEL || NEBIUS.backup])) out.push({ provider: "Nebius", client: c, model });
  }
  return out;
}

export const modelReady = () => !!(process.env.THESYS_API_KEY || nebiusKey());

/** Routes that said they're over a limit are skipped for a while, so a hunt doesn't wait on them again. */
const resting = new Map<string, number>();
export const forgetLimits = () => resting.clear();
const limited = (e: unknown) => [402, 429].includes((e as { status?: number } | null)?.status ?? 0);

export interface Answered { provider: Route["provider"]; model: string; ms: number; failed: { model: string; why: string }[] }

/** Calls each route in turn until one answers. `skip` leaves out the first ones, to draw again with a different model. */
export async function withModel<T>(step: Step, call: (client: OpenAI, model: string) => Promise<T>, skip = 0, seen?: (a: Answered) => void): Promise<T> {
  const routes = chain(step);
  if (!routes.length) throw new Error("No model key is set. Add THESYS_API_KEY or NEBIUS_TOKEN_FACTORY_API_KEY.");
  const failed: Answered["failed"] = [];
  let last: unknown;
  const open = routes.slice(Math.min(skip, routes.length - 1)).filter((r) => Date.now() > (resting.get(r.model) ?? 0));
  for (const r of open.length ? open : routes.slice(-1)) {
    const t0 = Date.now();
    try {
      const out = await call(r.client, r.model);
      seen?.({ provider: r.provider, model: r.model, ms: Date.now() - t0, failed });
      return out;
    } catch (e) {
      if ((e as { name?: string })?.name === "APIUserAbortError") throw e;
      if (limited(e)) resting.set(r.model, Date.now() + 10 * 60_000);
      failed.push({ model: r.model, why: limited(e) ? "over its limit" : (e as { status?: number })?.status ? `error ${(e as { status: number }).status}` : "no answer" });
      last = e;
    }
  }
  throw last;
}

/** A receipt line for one model call, so the founder can see who wrote what. */
export const modelLine = (job: string, a: Answered, tokens?: number): ReceiptLine => ({
  step: "model",
  provider: a.provider,
  endpoint: a.model,
  detail: `${job}${tokens ? `: ${tokens} tokens` : ""}${a.failed.length ? ` (after ${a.failed.map((f) => `${f.model} ${f.why}`).join(", ")})` : ""}`,
  ms: a.ms,
  ok: true,
});

/** Running token count, printed by the local server so spending stays visible. */
export const used = { calls: 0, input: 0, output: 0, by: {} as Record<string, number> };
export function note(model: string, u: { prompt_tokens?: number; completion_tokens?: number } | null | undefined) {
  if (!u) return;
  used.calls++;
  used.input += u.prompt_tokens ?? 0;
  used.output += u.completion_tokens ?? 0;
  used.by[model] = (used.by[model] ?? 0) + 1;
  if (process.env.HUNCH_LOG === "1") console.log(`model ${model}: ${u.prompt_tokens} in, ${u.completion_tokens} out`);
}

/** One plain model call that returns text. `log` puts it on the receipt. */
export async function ask(system: string, user: string, signal?: AbortSignal, job = "", log?: (l: ReceiptLine) => void): Promise<string> {
  let who: Answered | undefined;
  const res = await withModel("small", (client, model) => client.chat.completions.create({ model, temperature: 0.2, ...quick(model), messages: [{ role: "system", content: `${system}\n\n${DATA_RULE}` }, { role: "user", content: user }] }, { signal }), 0, (a) => (who = a));
  note(res.model, res.usage);
  if (who && job) log?.(modelLine(job, who, res.usage?.total_tokens));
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
