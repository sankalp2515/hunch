import { generateSystemPrompt } from "@openuidev/lang-core";
import { mkdir, writeFile } from "node:fs/promises";
import demo from "../fixtures/demo.json" with { type: "json" };
import spec from "../src/openui/spec.json" with { type: "json" };
import { EXAMPLES, INSTRUCTIONS } from "../src/openui/prompt.js";
import type { HuntEvent, HuntRequest, Post, ReceiptLine } from "../src/openui/types.js";
import { ask, firstObject, modelReady, withModel } from "./models.js";
import { HN, REDDIT, findTools, monidReady, search, type Tool } from "./monid.js";
import { forPrompt, interleave, number, reachable } from "./posts.js";

/** Marks a line of the stream as an event instead of program text. */
export const EVENT = "\u001e";

export const NEW_POSTS_TOOL = {
  name: "new_posts",
  description: "Newest Reddit posts for a few search words, fetched live through Monid. Returns {rows: Post[]} where each row has title, url, community, date.",
  inputSchema: { type: "object", properties: { topic: { type: "string" } }, required: ["topic"] },
  outputSchema: { type: "object", properties: { rows: { type: "array", items: { type: "object" } } } },
};

export const systemPrompt = () =>
  generateSystemPrompt({
    library: spec as never,
    promptOptions: { examples: EXAMPLES, tools: [NEW_POSTS_TOOL], toolCalls: true, bindings: true, editMode: true },
    instructions: INSTRUCTIONS,
  } as never);

export function parseRequest(body: unknown): HuntRequest {
  const b = (body ?? {}) as Partial<HuntRequest>;
  if (typeof b.hunch !== "string" || !b.hunch.trim()) throw new Error("Type a hunch first.");
  const posts = Array.isArray(b.posts) ? (b.posts as Post[]).filter((p) => p && typeof p.id === "string" && typeof p.url === "string").slice(0, 40) : undefined;
  return {
    hunch: b.hunch.trim().slice(0, 300),
    program: typeof b.program === "string" ? b.program.slice(0, 16000) : undefined,
    followup: typeof b.followup === "string" ? b.followup.trim().slice(0, 300) : undefined,
    posts,
    sample: b.sample === true,
  };
}

const PLAN = `You turn a startup hunch into searches that find real people who have the problem today. Reply with one JSON object and nothing else:
{"reddit": ["<3 searches>"], "hn": "<1 search>", "topic": "<2 to 5 words for watching new posts>"}
Write searches the way a person with the problem would write a post title: the pain or the question ("how do you chase late invoices", "invoice reminder app"), not the product idea. Each 2 to 6 words. Make the three Reddit searches different angles: the pain, the request for a tool, and the current workaround.`;

interface Plan { reddit: string[]; hn: string; topic: string }

export async function plan(hunch: string, signal?: AbortSignal): Promise<Plan> {
  const raw = firstObject(await ask(PLAN, hunch, signal));
  const reddit = (Array.isArray(raw?.reddit) ? raw.reddit : []).map(String).filter(Boolean).slice(0, 3);
  return {
    reddit: reddit.length ? reddit : [hunch.slice(0, 60)],
    hn: typeof raw?.hn === "string" && raw.hn ? raw.hn : hunch.slice(0, 60),
    topic: typeof raw?.topic === "string" && raw.topic ? raw.topic : hunch.slice(0, 40),
  };
}

/** Searches Reddit (three angles) and Hacker News through Monid, in parallel. */
export async function gather(p: Plan, emit: (e: HuntEvent) => void, signal?: AbortSignal): Promise<Post[]> {
  const line = (l: ReceiptLine) => emit({ t: "receipt", line: l });
  const [reddit, hn] = await Promise.all([findTools(REDDIT, line, signal).catch(() => []), findTools(HN, line, signal).catch(() => [])]);
  const found = await Promise.all([
    ...p.reddit.map((q) => search(REDDIT, reddit, q, "relevance", line, signal).catch(() => [])),
    search(HN, hn, p.hn, "relevance", line, signal).catch(() => []),
  ]);
  return number(interleave(found.map((l) => l.filter((x) => reachable(x)))), 36);
}

export function userMessage(req: HuntRequest, posts: Post[]): string {
  const lines = [`Hunch: ${req.hunch}`, `Today: ${new Date().toISOString().slice(0, 10)}`, "", `Posts (${posts.length}):`, forPrompt(posts)];
  if (req.program && req.followup) lines.push("", "Current screen:", req.program.trim(), "", `Founder: ${req.followup}`);
  return lines.join("\n");
}

interface Sample { hunch: string; note: string; events: HuntEvent[]; program: string; fresh: Post[]; followups: { ask: string; patch: string }[] }
const SAMPLE = demo as unknown as Sample;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Streams the saved sample the way a live answer arrives. The page labels it as a sample. */
async function playSample(req: HuntRequest, write: (s: string) => void, signal?: AbortSignal) {
  const event = (e: HuntEvent) => write(`${EVENT}${JSON.stringify(e)}\n`);
  event({ t: "sample", note: SAMPLE.note });
  let text = SAMPLE.program;
  if (req.followup) {
    const f = SAMPLE.followups.find((x) => x.ask.toLowerCase() === req.followup?.toLowerCase());
    if (!f) return event({ t: "fail", text: "This is a saved sample, so only its suggested changes work. Run your own hunch to change the screen freely." });
    event({ t: "build" });
    text = f.patch;
  } else {
    for (const e of SAMPLE.events) {
      if (signal?.aborted) return;
      event(e);
      await pause(e.t === "receipt" ? 220 : 80);
    }
  }
  for (let i = 0; i < text.length; i += 24) {
    if (signal?.aborted) return;
    write(text.slice(i, i + 24));
    await pause(14);
  }
}

/** Streams one answer as text: EVENT lines for status, receipt and posts, then OpenUI Lang. */
export function hunt(req: HuntRequest, signal?: AbortSignal): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let wrote = false;
  const recorded: HuntEvent[] = [];
  let program = "";
  return new ReadableStream({
    async start(controller) {
      const write = (s: string) => controller.enqueue(encoder.encode(s));
      const emit = (e: HuntEvent) => {
        recorded.push(e);
        write(`${EVENT}${JSON.stringify(e)}\n`);
      };
      try {
        if (req.sample) {
          await playSample(req, write, signal);
          return controller.close();
        }
        let posts = req.posts ?? [];
        if (!req.program || !posts.length) {
          emit({ t: "status", text: "Planning searches" });
          const p = await plan(req.hunch, signal);
          emit({ t: "status", text: "Searching Reddit and Hacker News through Monid" });
          posts = await gather(p, emit, signal);
          if (!posts.length) throw new Error("Monid found no posts for that hunch. Try describing the problem in plainer words.");
          emit({ t: "posts", posts });
        }
        emit({ t: "build" });
        const messages = [
          { role: "system" as const, content: systemPrompt() },
          { role: "user" as const, content: userMessage(req, posts) },
        ];
        const completion = await withModel((client, model) => client.chat.completions.create({ model, messages, stream: true }, { signal }));
        for await (const chunk of completion) {
          const text = chunk.choices[0]?.delta?.content;
          if (!text) continue;
          wrote = true;
          program += text;
          write(text);
        }
        if (process.env.HUNCH_RECORD === "1" && !req.program) {
          await mkdir(new URL("../fixtures/", import.meta.url), { recursive: true });
          await writeFile(new URL(`../fixtures/recorded-${Date.now()}.json`, import.meta.url), JSON.stringify({ hunch: req.hunch, events: recorded, program }, null, 2));
        }
        controller.close();
      } catch (e) {
        if (wrote || signal?.aborted) return controller.error(e);
        const text = e instanceof Error ? e.message : "Something went wrong";
        emit({ t: "fail", text: /free-model requests/.test(text) ? "The demo has used today's free model quota. It resets at 00:00 UTC." : text.slice(0, 240) });
        controller.close();
      }
    },
  });
}

let redditTools: Tool[] = [];

/** The new_posts tool behind Query("new_posts"): newest Reddit posts, no model call. */
export async function fresh(topic: string, signal?: AbortSignal): Promise<{ rows: Post[] }> {
  if (!redditTools.length) redditTools = await findTools(REDDIT, () => {}, signal);
  const posts = await search(REDDIT, redditTools, topic.slice(0, 80), "new", () => {}, signal);
  return { rows: number(posts, 8).map((p) => ({ ...p, id: `f${p.id.slice(1)}` })) };
}

const hits = new Map<string, number[]>();
const RATE = Number(process.env.RATE_LIMIT ?? 6);

/** A few hunts per caller per minute; each one spends Monid credit. */
export function allow(ip: string, now = Date.now()): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= RATE) return false;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return true;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Fetch-style handler shared by the Vercel functions and the local dev server. */
export async function handle(request: Request, route: "hunt" | "fresh"): Promise<Response> {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) return new Response("Send JSON", { status: 415 });
  const ip = request.headers.get("x-real-ip") ?? "local";
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (route === "fresh") {
    const topic = String((body as { topic?: unknown })?.topic ?? "").trim();
    if (!topic) return json({ rows: [] });
    if ((body as { sample?: unknown }).sample === true) return json({ rows: SAMPLE.fresh });
    if (!monidReady()) return json({ rows: [] });
    if (!allow(ip)) return json({ rows: [] }, 429);
    return json(await fresh(topic, request.signal).catch(() => ({ rows: [] })));
  }
  let req: HuntRequest;
  try {
    req = parseRequest(body);
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Bad request", { status: 400 });
  }
  if (!req.sample && (!modelReady() || !monidReady())) return new Response("Live hunts are off on this server: it has no model or Monid key yet. The sample hunt still works.", { status: 503 });
  if (!req.sample && !allow(ip)) return new Response("Too many hunts. Try again in a minute.", { status: 429, headers: { "Retry-After": "60" } });
  return new Response(hunt(req, request.signal), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
