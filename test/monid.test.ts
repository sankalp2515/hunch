import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReceiptLine } from "../src/openui/types";
import { REDDIT, findTools, search } from "../server/monid";

type Handler = (path: string, body: Record<string, unknown>) => { status: number; json: unknown };

/** Stands in for Monid's API: discover, inspect and run. */
function fakeMonid(handler: Handler) {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname.replace("/v1", "");
    const body = init.body ? JSON.parse(String(init.body)) : {};
    calls.push({ path, body });
    const { status, json } = handler(path, body);
    return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
  });
  return calls;
}

const catalog = {
  results: [
    { provider: "scrapecreators", endpoint: "/reddit/search", description: "Search Reddit posts", price: { amount: 0.002 } },
    { provider: "sft", endpoint: "/free/reddit/search", description: "Free Reddit search", price: { amount: 0 } },
  ],
};
const schema = { inputSchema: { properties: { queryParams: { properties: { query: { type: "string" }, sort: { enum: ["relevance", "new"] } } } } }, price: { amount: 0.002 } };
const posts = { success: true, posts: [{ id: "a1", title: "How do you chase late invoices?", subreddit: "freelance", created_utc: 1765000000 }] };

afterEach(() => vi.unstubAllGlobals());

describe("monid client", () => {
  it("finds tools, runs the known one and records Monid's own cost", async () => {
    process.env.MONID_API_KEY = "test";
    const calls = fakeMonid((path) =>
      path === "/discover" ? { status: 200, json: catalog }
      : path === "/inspect" ? { status: 200, json: schema }
      : { status: 200, json: { status: "COMPLETED", output: posts, billing: { reportedCost: { value: 2000 } } } },
    );
    const lines: ReceiptLine[] = [];
    const tools = await findTools(REDDIT, (l) => lines.push(l));
    const found = await search(REDDIT, tools, "late invoices", "relevance", (l) => lines.push(l));
    expect(found.map((p) => p.url)).toEqual(["https://www.reddit.com/comments/a1/"]);
    const run = calls.find((c) => c.path === "/run")!;
    expect(run.body).toMatchObject({ provider: "scrapecreators", endpoint: "/reddit/search", input: { queryParams: { query: "late invoices", sort: "relevance" } } });
    expect(lines.map((l) => l.step)).toEqual(["discover", "inspect", "run"]);
    expect(lines.at(-1)?.cost).toBeCloseTo(0.002);
  });

  it("falls back to the free tool when the wallet is empty, and says so on the receipt", async () => {
    process.env.MONID_API_KEY = "test";
    const calls = fakeMonid((path, body) =>
      path === "/discover" ? { status: 200, json: catalog }
      : path === "/inspect" ? { status: 200, json: { ...schema, price: { amount: body.provider === "sft" ? 0 : 0.002 } } }
      : body.provider === "scrapecreators" ? { status: 402, json: { error: "INSUFFICIENT_BALANCE" } }
      : { status: 200, json: { status: "COMPLETED", output: posts, billing: { actualCost: { value: 0 } } } },
    );
    const lines: ReceiptLine[] = [];
    const tools = await findTools(REDDIT, (l) => lines.push(l));
    const found = await search(REDDIT, tools, "late invoices", "relevance", (l) => lines.push(l));
    expect(found).toHaveLength(1);
    expect(calls.filter((c) => c.path === "/run").map((c) => c.body.provider)).toEqual(["scrapecreators", "sft"]);
    const runs = lines.filter((l) => l.step === "run");
    expect(runs[0]).toMatchObject({ ok: false, detail: expect.stringContaining("no Monid credit") });
    expect(runs[1]).toMatchObject({ ok: true, cost: 0 });
  });

  it("reports a rejected key instead of running anything", async () => {
    process.env.MONID_API_KEY = "bad";
    const calls = fakeMonid(() => ({ status: 401, json: { error: "unauthorized" } }));
    const lines: ReceiptLine[] = [];
    expect(await findTools(REDDIT, (l) => lines.push(l))).toEqual([]);
    expect(lines[0]).toMatchObject({ ok: false, detail: "Monid key rejected" });
    expect(calls.some((c) => c.path === "/run")).toBe(false);
  });
});
