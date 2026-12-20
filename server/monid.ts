import type { Post, ReceiptLine, Reply } from "../src/openui/types.js";
import { threadKey } from "../src/evidence.js";
import { authorOf, hnPost, redditPost, repliesOf, rowsOf } from "./posts.js";

type Json = Record<string, unknown>;
type Emit = (line: ReceiptLine) => void;

const API = "https://api.monid.ai/v1";
/** The most one run may cost, in USD. Monid enforces it too. */
export const MAX_COST = Number(process.env.MONID_MAX_COST ?? 0.004);
export const monidReady = () => !!process.env.MONID_API_KEY;

async function call(path: string, body: unknown, signal?: AbortSignal): Promise<{ status: number; json: Json }> {
  const limit = AbortSignal.timeout(25_000);
  const res = await fetch(API + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${process.env.MONID_API_KEY}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, limit]) : limit,
  });
  return { status: res.status, json: ((await res.json().catch(() => null)) ?? {}) as Json };
}

/** A Monid price in USD, whatever shape it arrives in. */
export const usd = (price: unknown): number => {
  const p = (price ?? {}) as { amount?: number | { value?: number }; default?: unknown };
  if (p.default) return usd(p.default);
  return typeof p.amount === "number" ? p.amount : (p.amount?.value ?? 0);
};

const money = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);

/** What a run cost in USD, from Monid's own record. Undefined when it says nothing or uses a unit we don't know, so a guess never becomes a total. */
export function costOf(run: Json): number | undefined {
  const cost = run.cost as { value?: unknown; currency?: unknown } | undefined;
  if (money(cost?.value) !== undefined && (cost?.currency ?? "USD") === "USD") return money(cost?.value);
  const b = (run.billing ?? {}) as { reportedCost?: Json; actualCost?: Json };
  const billed = b.reportedCost ?? b.actualCost;
  const value = money(billed?.value);
  if (value === undefined || (billed?.currency ?? "USD") !== "USD") return undefined;
  return billed?.unit === "MICRO_DOLLAR" ? value / 1e6 : undefined;
}

/** A job for a Monid tool, and how to recognise one that can do it. */
export interface Source {
  /** Words for /v1/discover. */
  find: string;
  /** Tools that returned good rows when tried, best first. Used only when discover still lists them. */
  prefer: { provider: string; endpoint: string }[];
  /** Matches a catalog entry that does this job. */
  about: RegExp;
  does: RegExp;
}

export const REDDIT: Source = {
  find: "search Reddit posts by keyword",
  prefer: [{ provider: "sft", endpoint: "/free/reddit/search" }, { provider: "anyapi", endpoint: "/reddit.search" }, { provider: "scrapecreators", endpoint: "/reddit/search" }],
  about: /reddit/i,
  does: /[/.]search$/i,
};
export const HN: Source = {
  find: "search Hacker News stories by keyword",
  prefer: [{ provider: "anyapi", endpoint: "/hackernews.search" }],
  about: /hacker ?news|ycombinator/i,
  does: /search/i,
};
export const REPLIES: Source = {
  find: "get the comments on a Reddit post",
  prefer: [{ provider: "sft", endpoint: "/free/reddit/comments" }, { provider: "anyapi", endpoint: "/reddit.post_comments" }, { provider: "scrapecreators", endpoint: "/reddit/post-comments" }],
  about: /reddit/i,
  does: /[/._-]comments$/i,
};

export interface Tool { provider: string; endpoint: string; price: number; input?: Json | null; /** Skipped until then, after it said its limit was reached. */ restUntil?: number }

/** Until when paid tools are skipped, after Monid says the wallet is empty. */
let brokeUntil = 0;
const freeOnly = () => process.env.MONID_FREE_ONLY === "1" || Date.now() < brokeUntil;

/** The tools to try for a job, best first: the ones that answered well before, then the cheapest others. */
export function rank(src: Source, results: Json[], free: boolean): Tool[] {
  const place = (t: Tool) => {
    const i = src.prefer.findIndex((p) => p.provider === t.provider && p.endpoint === t.endpoint);
    return i < 0 ? src.prefer.length : i;
  };
  return results
    .filter((r) => src.about.test(`${r.provider} ${r.endpoint} ${r.description}`) && src.does.test(String(r.endpoint)))
    .map((r) => ({ provider: String(r.provider), endpoint: String(r.endpoint), price: usd(r.price) }))
    .filter((t) => t.price <= (free ? 0 : MAX_COST))
    .sort((a, b) => place(a) - place(b) || a.price - b.price)
    .slice(0, 3);
}

const cache = new Map<Source, { at: number; tools: Tool[] }>();
/** Starts over: finds tools again and tries paid ones again. */
export const forgetTools = () => {
  cache.clear();
  brokeUntil = 0;
};

/** Finds read-only tools for a job through /v1/discover, and reads the first one's input. Both are free. Remembered for ten minutes. */
export async function findTools(src: Source, emit: Emit, signal?: AbortSignal): Promise<Tool[]> {
  const known = cache.get(src);
  if (known && Date.now() - known.at < 600_000 && !freeOnly()) {
    for (const t of known.tools.slice(0, 1)) emit({ step: "discover", provider: t.provider, endpoint: t.endpoint, detail: "already found a few minutes ago", cost: 0, ok: true });
    return known.tools;
  }
  const found = await call("/discover", { query: src.find, limit: 10, readonly: true }, signal);
  if (found.status === 401) throw new Error("Monid rejected the API key.");
  const tools = rank(src, (found.json.results as Json[] | undefined) ?? [], freeOnly());
  emit({ step: "discover", endpoint: `"${src.find}"`, detail: `${tools.length} tool${tools.length === 1 ? "" : "s"} fit`, cost: 0, ok: tools.length > 0 });
  if (tools[0]) await inspect(tools[0], emit, signal);
  if (tools.length) cache.set(src, { at: Date.now(), tools });
  return tools;
}

/** Reads a tool's input schema once. Free. */
async function inspect(tool: Tool, emit: Emit, signal?: AbortSignal): Promise<void> {
  if (tool.input !== undefined) return;
  const detail = (await call("/inspect", { provider: tool.provider, endpoint: tool.endpoint }, signal)).json;
  tool.input = (detail.input ?? detail.inputSchema ?? null) as Json | null;
  if (detail.price) tool.price = usd(detail.price);
  emit({ step: "inspect", provider: tool.provider, endpoint: tool.endpoint, detail: tool.price ? `$${tool.price} a call` : "free tool", cost: 0, ok: true });
}

const props = (s: unknown): Json => (((s ?? {}) as Json).properties ?? {}) as Json;

export type Span = "week" | "month" | "year";
export interface Want { query?: string; url?: string; span?: Span; limit: number }

/** Fills one flat set of schema properties from what we want to ask. Unknown fields are left out, so the tool's defaults apply. */
function fillFlat(properties: Json, want: Want): Json {
  const out: Json = {};
  for (const [name, raw] of Object.entries(properties)) {
    const spec = (raw ?? {}) as { type?: unknown; enum?: unknown[]; maximum?: number };
    const pick = (test: (o: string) => boolean) => spec.enum?.find((o) => test(String(o).toLowerCase()));
    if (want.url && /^(url|post|postUrl|post_url|link)$/i.test(name)) out[name] = want.url;
    else if (want.query && /^(query|q|search|searchTerms?|keywords?|terms?|text)$/i.test(name)) out[name] = spec.type === "array" ? [want.query] : want.query;
    else if (want.query && /^(filter|type|kind)$/i.test(name)) {
      const v = pick((o) => ["posts", "post", "story", "stories", "link"].includes(o));
      if (v !== undefined) out[name] = v;
    } else if (want.query && /^(sort|sort_?by)$/i.test(name)) {
      // Sorting by "new" makes Reddit search ignore the words, so recency comes from the time span instead.
      const v = pick((o) => o === "relevance");
      if (v !== undefined) out[name] = v;
    } else if (want.span && /^(timeframe|time|t|period|postedWithin|time_?range)$/i.test(name)) {
      const v = pick((o) => o.endsWith(want.span as string));
      if (v !== undefined) out[name] = v;
    } else if (/^(limit|count|max_?(items|results)?|hits_?per_?page|per_?page|size|num)$/i.test(name) && /number|integer/.test(String(spec.type))) out[name] = Math.min(want.limit, spec.maximum ?? want.limit);
  }
  return out;
}

const SECTIONS = ["queryParams", "body", "pathParams"];

/** The run input for a tool, in the sections its schema uses ({queryParams, body, pathParams}), or flat when it has none. */
export function fillInput(schema: Json | null, want: Want): Json {
  const top = SECTIONS.some((k) => k in (schema ?? {})) ? (schema as Json) : props(schema);
  const sections = SECTIONS.filter((k) => k in top);
  if (!sections.length) return fillFlat(top, want);
  const input: Json = {};
  for (const s of sections) {
    const filled = fillFlat(props(top[s]), want);
    if (Object.keys(filled).length) input[s] = filled;
  }
  return input;
}

async function finish(run: Json, signal?: AbortSignal): Promise<Json> {
  for (let i = 0; i < 20 && /^(RUNNING|PENDING|QUEUED)$/.test(String(run.status)) && typeof run.runId === "string"; i++) {
    await new Promise((r) => setTimeout(r, 900));
    const next = (await call(`/runs/${run.runId}`, undefined, signal)).json;
    if (typeof next.status === "string") run = next;
  }
  return run;
}

/** Runs the first tool that answers. `answered` is false only when every tool failed, so "nothing found" and "search broke" stay different. */
async function run(tools: Tool[], want: Want, label: string, count: (output: unknown) => number, unit: string, emit: Emit, signal?: AbortSignal): Promise<{ answered: boolean; output?: unknown; via?: string }> {
  for (const tool of tools) {
    if ((tool.price > 0 && Date.now() < brokeUntil) || Date.now() < (tool.restUntil ?? 0)) continue;
    const t0 = Date.now();
    let status = 0;
    let record: Json = {};
    let unsure = false;
    let sent = false;
    try {
      await inspect(tool, emit, signal);
      sent = true;
      const started = await call("/run", { provider: tool.provider, endpoint: tool.endpoint, input: fillInput(tool.input ?? null, want), maxCost: MAX_COST }, signal);
      status = started.status;
      record = await finish(started.json, signal);
    } catch (e) {
      if (signal?.aborted) throw e;
      record = { status: "timed out" };
      // Once /run was sent, a broken answer may still be a running, billed run, so the next paid tool isn't started on top of it.
      unsure = sent;
    }
    if (status === 402) brokeUntil = Date.now() + 10 * 60_000;
    const http = ((record.providerResponse ?? {}) as { httpStatus?: number }).httpStatus ?? 200;
    if (status === 429 || http === 429) tool.restUntil = Date.now() + 5 * 60_000;
    // These tools answer 404 when nothing matched, which is a result, not a failure.
    const empty = record.status === "COMPLETED" && http === 404;
    const ok = empty || (record.status === "COMPLETED" && http < 400);
    const n = ok && !empty ? count(record.output) : 0;
    const why = status === 402 ? "no Monid credit for this tool" : status === 429 || http === 429 ? "limit reached" : record.status === "COMPLETED" ? `tool error ${http}` : String(record.status ?? `error ${status}`).toLowerCase();
    emit({ step: "run", provider: tool.provider, endpoint: tool.endpoint, detail: `${label}: ${ok ? `${n} ${n === 1 ? unit.replace(/ies$/, "y").replace(/s$/, "") : unit}` : why}`, cost: costOf(record), ms: Date.now() - t0, ok });
    if (ok) return { answered: true, output: empty ? undefined : record.output, via: `${tool.provider} ${tool.endpoint}` };
    // A run still going may yet be billed; starting another would pay twice.
    if (unsure || /^(RUNNING|PENDING|QUEUED)$/.test(String(record.status))) break;
  }
  return { answered: false };
}

export interface SearchResult { answered: boolean; posts: Omit<Post, "id">[] }

/** One keyword search. `authors` collects who started each thread, for matching replies later; it stays on the server. */
export async function search(src: Source, tools: Tool[], query: string, span: Span, emit: Emit, authors: Map<string, string>, signal?: AbortSignal): Promise<SearchResult> {
  const read = (output: unknown) =>
    rowsOf(output).flatMap((row) => {
      const post = (src === HN ? hnPost : redditPost)(row);
      if (post) authors.set(threadKey(post), authorOf(row));
      return post ? [post] : [];
    });
  // The same words run for this week and this month. Their labels differ, so one failing is never read as a switch to another tool.
  const r = await run(tools, { query, span, limit: 25 }, span === "week" ? `"${query}", this week` : `"${query}"`, (o) => read(o).length, "posts", emit, signal);
  // Each post keeps the Monid tool that returned it, so the screen can say where every quote came from.
  return { answered: r.answered, posts: r.answered ? read(r.output).map((p) => ({ ...p, via: r.via })) : [] };
}

/** Opens one thread and returns its replies, or undefined when no tool could read it. */
export async function readThread(tools: Tool[], post: Post, author: string, emit: Emit, signal?: AbortSignal, via?: (tool: string) => void): Promise<Reply[] | undefined> {
  const r = await run(tools, { url: post.url, limit: 25 }, `replies to "${post.title.slice(0, 60).replace(/:/g, "")}"`, (o) => rowsOf(o).length, "replies", emit, signal);
  if (r.answered && r.via) via?.(r.via);
  return r.answered ? repliesOf(r.output, author) : undefined;
}
