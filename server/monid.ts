import type { Post, ReceiptLine } from "../src/openui/types";
import { hnPost, redditPost, rowsOf } from "./posts";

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

export interface Tool { provider: string; endpoint: string; price: number; schema: Json | null }

/** Finds a read-only tool for a source through /v1/discover and reads its schema with /v1/inspect. Both are free. */
export async function findTool(src: Source, emit: Emit, signal?: AbortSignal): Promise<Tool | null> {
  const found = await call("/discover", { query: src.find, limit: 10, readonly: true }, signal);
  const results = ((found.json.results as Json[] | undefined) ?? []).filter(
    (r) => src.about.test(`${r.provider} ${r.endpoint} ${r.description}`) && usd(r.price) <= MAX_COST,
  );
  emit({ step: "discover", endpoint: `"${src.find}"`, detail: found.status === 401 ? "Monid key rejected" : `${results.length} matching tools`, ok: results.length > 0 });
  if (!results.length) return null;
  const preferred = src.prefer.map((p) => results.find((r) => r.provider === p.provider && r.endpoint === p.endpoint)).find(Boolean);
  // Otherwise the cheapest paid tool: free tiers share one quota across every caller.
  const pick = preferred ?? [...results].sort((a, b) => (usd(a.price) || 1) - (usd(b.price) || 1))[0];
  const detail = (await call("/inspect", { provider: pick.provider, endpoint: pick.endpoint }, signal)).json;
  const tool = { provider: String(pick.provider), endpoint: String(pick.endpoint), price: usd(detail.price ?? pick.price), schema: (detail.inputSchema ?? detail.input ?? null) as Json | null };
  emit({ step: "inspect", provider: tool.provider, endpoint: tool.endpoint, detail: `$${tool.price} a call`, ok: true });
  return tool;
}

const props = (s: unknown): Json => (((s ?? {}) as Json).properties ?? {}) as Json;
const enumOf = (s: unknown): unknown[] => (Array.isArray((s as Json)?.enum) ? ((s as Json).enum as unknown[]) : []);

/** Fills one flat set of schema properties from what we want to ask. Unknown fields are left out. */
function fillFlat(properties: Json, want: { query: string; sort: "relevance" | "new"; limit: number }): Json {
  const out: Json = {};
  for (const [name, spec] of Object.entries(properties)) {
    const options = enumOf(spec);
    const pickOption = (...wanted: string[]) => options.find((o) => wanted.includes(String(o)));
    if (/^(query|q|search|searchTerm|keyword|keywords|term)$/i.test(name)) out[name] = (spec as Json)?.type === "array" ? [want.query] : want.query;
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
    } else if (/^(limit|count|max(Items|Results)?|hitsPerPage|size|num)$/i.test(name) && /number|integer/.test(String((spec as Json)?.type))) out[name] = want.limit;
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

/** Runs one search and returns its posts. The receipt cost is Monid's own billing record. */
export async function search(src: Source, tool: Tool, query: string, sort: "relevance" | "new", emit: Emit, signal?: AbortSignal): Promise<Omit<Post, "id">[]> {
  const t0 = Date.now();
  const started = await call("/run", { provider: tool.provider, endpoint: tool.endpoint, input: fillInput(tool.schema, { query, sort, limit: 15 }), maxCost: MAX_COST }, signal);
  const run = await finish(started.json, signal);
  const micro = ((run.billing as Json | undefined)?.reportedCost as { value?: number } | undefined)?.value;
  const cost = typeof micro === "number" ? micro / 1e6 : undefined;
  const providerStatus = ((run.providerResponse ?? {}) as Json).httpStatus as number | undefined;
  const ok = run.status === "COMPLETED" && (providerStatus ?? 200) < 400;
  const rows = ok ? rowsOf(run.output) : [];
  const posts = rows.map(src.kind === "hn" ? hnPost : redditPost).filter((p): p is Omit<Post, "id"> => !!p);
  emit({
    step: "run",
    provider: tool.provider,
    endpoint: tool.endpoint,
    detail: ok ? `"${query}": ${posts.length} posts` : `"${query}": ${String(run.status ?? started.json.error ?? started.status)}`,
    cost,
    ms: Date.now() - t0,
    ok: ok && posts.length > 0,
  });
  return posts;
}
