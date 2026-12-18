import type { Post, ReceiptLine } from "../src/openui/types.js";
import { hnPost, redditPost, rowsOf } from "./posts.js";

type Json = Record<string, unknown>;
type Emit = (line: ReceiptLine) => void;

const API = "https://api.monid.ai/v1";
/** The most one run may cost, in USD. Monid enforces it too. */
export const MAX_COST = Number(process.env.MONID_MAX_COST ?? 0.004);
export const monidReady = () => !!process.env.MONID_API_KEY;

async function call(path: string, body: unknown, signal?: AbortSignal): Promise<{ status: number; json: Json }> {
  const res = await fetch(API + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${process.env.MONID_API_KEY}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  return { status: res.status, json: ((await res.json().catch(() => null)) ?? {}) as Json };
}

/** A Monid price in USD, whatever shape it arrives in. */
export const usd = (price: unknown): number => {
  const p = (price ?? {}) as { amount?: number | { value?: number }; default?: unknown };
  if (p.default) return usd(p.default);
  return typeof p.amount === "number" ? p.amount : (p.amount?.value ?? 0);
};

/** A search source and how to find it in Monid's catalog. */
export interface Source {
  kind: "reddit" | "hn";
  /** Words for /v1/discover. */
  find: string;
  /** Tools known to answer well, tried first when discover returns them. */
  prefer: { provider: string; endpoint: string }[];
  /** Matches a catalog entry that is about this source. */
  about: RegExp;
}

export const REDDIT: Source = {
  kind: "reddit",
  find: "reddit search posts",
  prefer: [{ provider: "scrapecreators", endpoint: "/reddit/search" }],
  about: /reddit/i,
};
export const HN: Source = {
  kind: "hn",
  find: "hacker news search stories",
  prefer: [],
  about: /hacker ?news|\bhn\b|ycombinator/i,
};

export interface Tool { provider: string; endpoint: string; price: number; schema?: Json | null }

/** Until when paid tools are skipped, after Monid says the wallet is empty. */
let brokeUntil = 0;
const freeOnly = () => process.env.MONID_FREE_ONLY === "1" || Date.now() < brokeUntil;

/** The tools to try for a source, best first: known-good, then the cheapest other paid tool, then free ones. Free tools share a quota across callers. */
export function rank(src: Source, results: Json[], free: boolean): Tool[] {
  const usable = results
    .filter((r) => src.about.test(`${r.provider} ${r.endpoint} ${r.description}`) && /search/i.test(`${r.endpoint} ${r.description}`) && usd(r.price) <= MAX_COST)
    .map((r) => ({ provider: String(r.provider), endpoint: String(r.endpoint), price: usd(r.price) }));
  const known = (t: Tool) => src.prefer.some((p) => p.provider === t.provider && p.endpoint === t.endpoint);
  const paid = usable.filter((t) => t.price > 0).sort((a, b) => Number(known(b)) - Number(known(a)) || a.price - b.price);
  const zero = usable.filter((t) => t.price === 0);
  return free ? zero : [...paid.slice(0, 2), ...zero.slice(0, 1)];
}

/** Finds read-only tools for a source through /v1/discover. Free. */
export async function findTools(src: Source, emit: Emit, signal?: AbortSignal): Promise<Tool[]> {
  const found = await call("/discover", { query: src.find, limit: 10, readonly: true }, signal);
  if (found.status === 401) {
    emit({ step: "discover", endpoint: `"${src.find}"`, detail: "Monid key rejected", ok: false });
    return [];
  }
  const tools = rank(src, (found.json.results as Json[] | undefined) ?? [], freeOnly());
  emit({ step: "discover", endpoint: `"${src.find}"`, detail: `${tools.length} tool${tools.length === 1 ? "" : "s"} fit`, ok: tools.length > 0 });
  if (tools[0]) await inspect(tools[0], emit, signal);
  return tools;
}

/** Reads a tool's input schema once. Free. */
async function inspect(tool: Tool, emit: Emit, signal?: AbortSignal): Promise<void> {
  if (tool.schema !== undefined) return;
  const detail = (await call("/inspect", { provider: tool.provider, endpoint: tool.endpoint }, signal)).json;
  tool.schema = (detail.inputSchema ?? detail.input ?? null) as Json | null;
  if (detail.price) tool.price = usd(detail.price);
  emit({ step: "inspect", provider: tool.provider, endpoint: tool.endpoint, detail: tool.price ? `$${tool.price} a call` : "free tool", ok: true });
}

const props = (s: unknown): Json => (((s ?? {}) as Json).properties ?? {}) as Json;
const enumOf = (s: unknown): unknown[] => (Array.isArray((s as Json)?.enum) ? ((s as Json).enum as unknown[]) : []);

/** Fills one flat set of schema properties from what we want to ask. Unknown fields are left out. */
function fillFlat(properties: Json, want: { query: string; sort: "relevance" | "new"; limit: number }): Json {
  const out: Json = {};
  for (const [name, spec] of Object.entries(properties)) {
    const options = enumOf(spec);
    const pickOption = (...wanted: string[]) => options.find((o) => wanted.includes(String(o)));
    if (/^(query|q|search|searchTerms?|keywords?|terms?|text)$/i.test(name)) out[name] = (spec as Json)?.type === "array" ? [want.query] : want.query;
    else if (/^sort(By)?$/i.test(name)) {
      const v = want.sort === "new" ? pickOption("new", "newest", "date", "latest", "search_by_date") : pickOption("relevance", "top", "popular", "search");
      if (v !== undefined) out[name] = v;
    } else if (/^(filter|type|kind)$/i.test(name)) {
      const v = pickOption("posts", "post", "story", "stories", "link");
      if (v !== undefined) out[name] = v;
    } else if (/^tags$/i.test(name)) out[name] = "story";
    else if (/^(timeframe|time|t|period)$/i.test(name)) {
      const v = pickOption("month", "past_month", "30d");
      if (v !== undefined) out[name] = v;
    } else if (/^(limit|count|max_?(items|results)?|hits_?per_?page|per_?page|size|num)$/i.test(name) && /number|integer/.test(String((spec as Json)?.type))) out[name] = want.limit;
  }
  return out;
}

/** The run input for a tool: sectioned ({queryParams, body, pathParams}) when the schema is, flat otherwise. */
export function fillInput(schema: Json | null, want: { query: string; sort: "relevance" | "new"; limit: number }): Json {
  const top = props(schema);
  const sections = ["queryParams", "body", "pathParams"].filter((k) => k in top);
  if (!sections.length) {
    // No usable schema: the shape the ScrapeCreators Reddit tool takes (see the Burn the Chat cookbook).
    if (!Object.keys(top).length) return { queryParams: { query: want.query, filter: "posts", sort: want.sort === "new" ? "new" : "relevance" } };
    return fillFlat(top, want);
  }
  const input: Json = {};
  for (const s of sections) {
    const filled = fillFlat(props(top[s]), want);
    if (Object.keys(filled).length) input[s] = filled;
  }
  return input;
}

async function finish(run: Json, signal?: AbortSignal): Promise<Json> {
  for (let i = 0; i < 12 && run.status === "RUNNING" && typeof run.runId === "string"; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const next = (await call(`/runs/${run.runId}`, undefined, signal)).json;
    if (typeof next.status === "string") run = next;
  }
  return run;
}

/** Runs one search on the first tool that answers. The receipt cost is Monid's own billing record. */
export async function search(src: Source, tools: Tool[], query: string, sort: "relevance" | "new", emit: Emit, signal?: AbortSignal): Promise<Omit<Post, "id">[]> {
  for (const tool of tools) {
    if (tool.price > 0 && Date.now() < brokeUntil) continue;
    await inspect(tool, emit, signal);
    const t0 = Date.now();
    const started = await call("/run", { provider: tool.provider, endpoint: tool.endpoint, input: fillInput(tool.schema ?? null, { query, sort, limit: 15 }), maxCost: MAX_COST }, signal);
    const run = await finish(started.json, signal);
    const billing = (run.billing ?? {}) as { reportedCost?: { value?: number }; actualCost?: { value?: number } };
    const micro = billing.reportedCost?.value ?? billing.actualCost?.value;
    const cost = typeof micro === "number" ? micro / 1e6 : undefined;
    const broke = started.status === 402;
    if (broke) brokeUntil = Date.now() + 10 * 60_000;
    const ok = run.status === "COMPLETED" && (((run.providerResponse ?? {}) as { httpStatus?: number }).httpStatus ?? 200) < 400;
    const posts = ok ? rowsOf(run.output).map(src.kind === "hn" ? hnPost : redditPost).filter((p): p is Omit<Post, "id"> => !!p) : [];
    const why = broke ? "no Monid credit, trying a free tool" : String(run.status ?? started.json.error ?? started.status);
    emit({ step: "run", provider: tool.provider, endpoint: tool.endpoint, detail: ok ? `"${query}": ${posts.length} posts` : `"${query}": ${why}`, cost, ms: Date.now() - t0, ok: posts.length > 0 });
    if (posts.length) return posts;
    // A run still going may yet be billed; starting another would pay twice.
    if (run.status === "RUNNING") return [];
  }
  return [];
}
