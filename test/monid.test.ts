import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HN, REDDIT, REPLIES, costOf, fillInput, findTools, forgetTools, rank, readThread, search } from "../server/monid";
import type { Post, ReceiptLine } from "../src/openui/types";

/** Shapes below are copied from real Monid answers on 19 Dec 2026, shortened. */
const FREE_SEARCH = { provider: "sft", endpoint: "/free/reddit/search", description: "Search Reddit posts for free.", price: { type: "PER_CALL", amount: { value: 0, currency: "USD" } } };
const PAID_SEARCH = { provider: "anyapi", endpoint: "/reddit.search", description: "Search Reddit posts across all subreddits by query.", price: { type: "PER_UNIT_MATRIX", amount: { value: 0.0003, currency: "USD" } } };
const LISTED = [
  { provider: "litescrape", endpoint: "/reddit/search", description: "Search public Reddit posts by keywords.", price: { amount: { value: 0.00015 } } },
  FREE_SEARCH,
  { provider: "scrapecreators", endpoint: "/reddit/search", description: "Search all of Reddit for posts or comments.", price: { amount: { value: 0.00188 } } },
  PAID_SEARCH,
  { provider: "scrapecreators", endpoint: "/reddit/subreddit-search", description: "Search one subreddit for posts.", price: { amount: { value: 0.00188 } } },
  { provider: "pricey", endpoint: "/reddit/search", description: "Reddit search", price: { amount: { value: 0.5 } } },
];
const SFT_INPUT = { body: { type: "object", properties: { query: { type: "string" }, sort: { type: "string", enum: ["relevance", "new", "top", "comments"] }, postedWithin: { type: "string", enum: ["yesterday", "this-week", "this-month", "this-year", "all-time"] }, limit: { type: "integer", maximum: 25 } } }, bodyType: "json" };

describe("choosing a tool", () => {
  it("puts tools that answered well first, then the cheapest, and skips the wrong job and the dear ones", () => {
    expect(rank(REDDIT, LISTED, false).map((t) => `${t.provider}${t.endpoint}`)).toEqual(["sft/free/reddit/search", "anyapi/reddit.search", "scrapecreators/reddit/search"]);
  });
  it("uses only free tools when the wallet is empty", () => {
    expect(rank(REDDIT, LISTED, true).map((t) => t.provider)).toEqual(["sft"]);
  });
  it("finds a comments tool for Reddit, not for Threads", () => {
    const listed = [
      { provider: "everyinfra", endpoint: "/threads/comments", description: "Collect the replies under a Threads post.", price: { amount: { value: 0.0005 } } },
      { provider: "anyapi", endpoint: "/reddit.post_comments", description: "List the comments on a Reddit post", price: { amount: { value: 0.0005 } } },
    ];
    expect(rank(REPLIES, listed, false).map((t) => t.provider)).toEqual(["anyapi"]);
    expect(rank(HN, LISTED, false)).toEqual([]);
  });
});

describe("filling a tool's input from its schema", () => {
  it("uses Monid's real shape, with the sections at the top", () => {
    expect(fillInput(SFT_INPUT, { query: "late invoice", span: "month", limit: 25 })).toEqual({ body: { query: "late invoice", sort: "relevance", postedWithin: "this-month", limit: 25 } });
    expect(fillInput({ queryParams: { properties: { q: { type: "string" }, time: { enum: ["day", "week", "month"] }, limit: { type: "integer", maximum: 10 } } } }, { query: "x y", span: "week", limit: 25 })).toEqual({ queryParams: { q: "x y", time: "week", limit: 10 } });
  });
  it("passes a thread's link to a comments tool, and nothing it doesn't know", () => {
    expect(fillInput({ body: { properties: { post: { type: "string" }, limit: { type: "integer" }, route: { type: "string" } } } }, { url: "https://www.reddit.com/comments/a/", limit: 25 })).toEqual({ body: { post: "https://www.reddit.com/comments/a/", limit: 25 } });
    expect(fillInput({ body: { properties: { url: { type: "string" } } } }, { url: "u", limit: 5 })).toEqual({ body: { url: "u" } });
  });
});

describe("a tool with a flat schema", () => {
  it("gets array terms, a page size and a story filter", () => {
    const schema = { properties: { searchTerms: { type: "array" }, hits_per_page: { type: "number" }, type: { enum: ["story", "comment"] } } };
    expect(fillInput(schema, { query: "q", limit: 15 })).toEqual({ searchTerms: ["q"], hits_per_page: 15, type: "story" });
  });
});

describe("what a run cost", () => {
  it("reads both places Monid reports it", () => {
    expect(costOf({ cost: { value: 0.0015, currency: "USD" } })).toBe(0.0015);
    expect(costOf({ billing: { reportedCost: { value: 150, currency: "USD", unit: "MICRO_DOLLAR" } } })).toBe(0.00015);
    expect(costOf({ cost: { value: 0, currency: "USD" } })).toBe(0);
  });
  it("says unknown rather than guess", () => {
    expect(costOf({})).toBeUndefined();
    expect(costOf({ cost: { value: "0.1" } })).toBeUndefined();
    expect(costOf({ cost: { value: -1, currency: "USD" } })).toBeUndefined();
    expect(costOf({ cost: { value: 1, currency: "EUR" } })).toBeUndefined();
    expect(costOf({ billing: { reportedCost: { value: 150 } } })).toBeUndefined();
  });
});

describe("running tools", () => {
  beforeEach(() => {
    forgetTools();
    vi.stubEnv("MONID_API_KEY", "test");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  /** Answers /run with what `run` returns for each provider. */
  function monid(run: (provider: string, n: number) => { status?: number; body: object }) {
    const runs: { provider: string; input: unknown; maxCost: number }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const reply = (v: object, status = 200) => new Response(JSON.stringify(v), { status });
      if (url.endsWith("/discover")) return reply({ results: [FREE_SEARCH, PAID_SEARCH] });
      if (url.endsWith("/inspect")) return reply({ input: SFT_INPUT });
      runs.push(body);
      const r = run(body.provider, runs.length);
      return reply(r.body, r.status);
    });
    return runs;
  }
  const hit = { id: "abc", url: "https://www.reddit.com/r/freelance/comments/abc/late/", author: { handle: "SomeOne" }, title: "Late invoice", subreddit: "freelance", text: "They never pay.", likes: 3, comments: 7, postedAt: "2026-12-17T00:00:00.000Z" };
  const ok = (output: unknown, value = 0) => ({ body: { status: "COMPLETED", providerResponse: { httpStatus: 200 }, output, cost: { value, currency: "USD" } } });
  const limited = { body: { status: "COMPLETED", providerResponse: { httpStatus: 429 } } };

  async function go() {
    const lines: ReceiptLine[] = [];
    const authors = new Map<string, string>();
    const tools = await findTools(REDDIT, (l) => lines.push(l));
    const r = await search(REDDIT, tools, "late invoice", "month", (l) => lines.push(l), authors);
    return { ...r, tools, authors, runs: lines.filter((l) => l.step === "run") };
  }

  it("returns posts without handles and keeps the author on the server", async () => {
    monid(() => ok({ posts: [hit] }));
    const r = await go();
    expect(r.posts).toEqual([{ source: "reddit", title: "Late invoice", text: "They never pay.", url: "https://www.reddit.com/r/freelance/comments/abc/", community: "r/freelance", date: "2026-12-17T00:00:00.000Z", score: 3, comments: 7, via: "sft /free/reddit/search" }]);
    expect(r.authors.get("reddit:abc")).toBe("someone");
  });

  it("moves to a paid tool when the free one hits its limit, and rests the free one", async () => {
    const runs = monid((provider) => (provider === "sft" ? limited : ok({ data: { posts: [{ ...hit, author: "x", selftext: "Body", createdUtc: 1797000000 }] } }, 0.0003)));
    const r = await go();
    expect(r.answered).toBe(true);
    expect(r.runs.map((l) => [l.provider, l.ok, l.cost])).toEqual([["sft", false, undefined], ["anyapi", true, 0.0003]]);
    await search(REDDIT, r.tools, "again", "month", () => {}, new Map());
    expect(runs.map((x) => x.provider)).toEqual(["sft", "anyapi", "anyapi"]);
    expect(runs.every((x) => x.maxCost > 0 && x.maxCost <= 0.01)).toBe(true);
  });

  it("says when the wallet is empty, and stops trying paid tools", async () => {
    const runs = monid((provider) => (provider === "sft" ? limited : { status: 402, body: { error: "INSUFFICIENT_BALANCE" } }));
    const r = await go();
    expect(r.answered).toBe(false);
    expect(r.runs.at(-1)).toMatchObject({ ok: false, detail: expect.stringContaining("no Monid credit") });
    await search(REDDIT, r.tools, "again", "month", () => {}, new Map());
    expect(runs).toHaveLength(2);
  });

  it("reports a rejected key instead of running anything", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 401 }));
    await expect(findTools(REDDIT, () => {})).rejects.toThrow(/rejected the API key/);
  });

  it("tells an empty result from a broken search", async () => {
    monid(() => ({ body: { status: "COMPLETED", providerResponse: { httpStatus: 404 } } }));
    expect(await go()).toMatchObject({ answered: true, posts: [] });
    forgetTools();
    monid(() => ({ status: 500, body: { error: "down" } }));
    expect(await go()).toMatchObject({ answered: false, posts: [] });
  });

  it("stops rather than pay twice for a run that may still finish", async () => {
    vi.useFakeTimers();
    const runs = monid(() => ({ body: { status: "RUNNING" } }));
    const r = await go();
    vi.useRealTimers();
    expect(r.answered).toBe(false);
    expect(runs).toHaveLength(1);
  });

  it("reads a thread, the author's replies first, and drops bots and deleted ones", async () => {
    const rows = [
      { author: "helper", text: "Call them on the phone, it works.", likes: 9 },
      { author: "AutoModerator", text: "Welcome to the subreddit, read the rules." },
      { author: "SomeOne", text: "I called and they still have not paid." },
      { author: "gone", text: "[deleted]" },
    ];
    monid(() => ok({ comments: rows }));
    const tools = await findTools(REPLIES, () => {});
    const post: Post = { id: "r1", source: "reddit", title: "t", text: "", url: "https://www.reddit.com/comments/abc/", community: "r/a" };
    const replies = await readThread([{ provider: "sft", endpoint: "/x", price: 0 }, ...tools], post, "someone", () => {});
    expect(replies?.map((r) => [r.by, r.text])).toEqual([["author", "I called and they still have not paid."], ["other", "Call them on the phone, it works."]]);
    expect(JSON.stringify(replies)).not.toMatch(/helper|SomeOne/);
  });
});

describe("a run whose answer broke after it was sent", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("does not start a second paid tool on top of it", async () => {
    forgetTools();
    vi.stubEnv("MONID_API_KEY", "test");
    const runs: string[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (url.endsWith("/inspect")) return new Response(JSON.stringify({ input: { body: { properties: { query: { type: "string" } } } } }));
      runs.push(body.provider);
      throw new TypeError("fetch failed");
    });
    const tools = [{ provider: "anyapi", endpoint: "/reddit.search", price: 0.0008 }, { provider: "scrapecreators", endpoint: "/reddit/search", price: 0.002 }];
    const r = await search(REDDIT, tools, "late invoice", "month", () => {}, new Map());
    expect(r.answered).toBe(false);
    expect(runs).toEqual(["anyapi"]);
    vi.unstubAllEnvs();
  });
});
