import { createParser, mergeStatements } from "@openuidev/lang-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import spec from "../src/openui/spec.json" with { type: "json" };
import type { HuntEvent } from "../src/openui/types";
import { EVENT, handle } from "../server/hunt";

const PROGRAM = `root = Hunt("Invoice reminders", [verdict, tabs, queue])
$show = "all"
verdict = Verdict("dig", "Real pain", "People chase invoices by hand.", [s1])
s1 = Signal("asking", ["r1"])
tabs = Tabs($show)
queue = Queue("People to help", [p1], $show)
p1 = Person("r1", "asking-for-tool", "Wants reminders", "Set reminder rules per client.")
`;

/** Stands in for both Monid and the model provider. */
function fakeServices(reply: string) {
  const modelCalls: { stream?: boolean; messages: { role: string; content: string }[] }[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const body = JSON.parse(String(init?.body ?? "{}"));
    const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { "Content-Type": "application/json" } });
    if (url.pathname.endsWith("/chat/completions")) {
      modelCalls.push(body);
      if (!body.stream) return json({ choices: [{ message: { content: 'Sure: {"reddit":["late invoices","invoice reminder app","invoice spreadsheet"],"hn":"invoices","topic":"invoices"}' } }] });
      const parts = reply.match(/[\s\S]{1,17}/g) ?? [];
      const sse = parts.map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`).join("") + "data: [DONE]\n\n";
      return new Response(sse, { headers: { "Content-Type": "text/event-stream" } });
    }
    if (url.pathname.endsWith("/discover")) return json({ results: /hacker/.test(body.query) ? [] : [{ provider: "scrapecreators", endpoint: "/reddit/search", description: "Search Reddit", price: { amount: 0.001 } }] });
    if (url.pathname.endsWith("/inspect")) return json({ inputSchema: { properties: { queryParams: { properties: { query: { type: "string" } } } } }, price: { amount: 0.001 } });
    const q = String(body.input.queryParams.query);
    return json({ status: "COMPLETED", output: { posts: [{ id: q.replace(/\W/g, ""), title: `Help: ${q}`, subreddit: "freelance", created_utc: Date.now() / 1000 }] }, billing: { reportedCost: { value: 1000 } } });
  });
  return modelCalls;
}

async function run(body: object) {
  const res = await handle(new Request("http://x/api/hunt", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": String(Math.random()) }, body: JSON.stringify(body) }), "hunt");
  const text = await res.text();
  const lines = text.split("\n");
  return {
    status: res.status,
    events: lines.filter((l) => l.startsWith(EVENT)).map((l) => JSON.parse(l.slice(1)) as HuntEvent),
    program: lines.filter((l) => !l.startsWith(EVENT)).join("\n"),
  };
}

const parser = createParser((spec as unknown as { schema: never }).schema);
const blocks = (src: string) => ((parser.parse(src).root?.props.blocks ?? []) as { typeName: string }[]).map((b) => b.typeName);

describe("a live hunt, with Monid and the model simulated", () => {
  beforeEach(() => {
    vi.stubEnv("MONID_API_KEY", "test");
    vi.stubEnv("THESYS_API_KEY", "test");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("plans, searches, then streams a screen", async () => {
    const model = fakeServices(PROGRAM);
    const out = await run({ hunch: "Invoice reminders" });
    expect(out.status).toBe(200);
    expect(out.events.filter((e) => e.t === "fail")).toEqual([]);
    const posts = out.events.flatMap((e) => (e.t === "posts" ? e.posts : []));
    expect(posts.map((p) => p.id)).toEqual(["r1", "r2", "r3"]);
    expect(out.events.filter((e) => e.t === "receipt" && e.line.step === "run")).toHaveLength(3);
    expect(blocks(out.program)).toEqual(["Verdict", "Tabs", "Queue"]);
    expect(model).toHaveLength(2);
    expect(model[1].messages[1].content).toContain("r1 [r/freelance");
  });

  it("edits without searching again", async () => {
    const model = fakeServices('$show = "asking-for-tool"\n');
    const first = [{ id: "r1", source: "reddit", title: "T", text: "", url: "https://www.reddit.com/comments/a/", community: "r/a" }];
    const out = await run({ hunch: "Invoice reminders", program: PROGRAM, followup: "Only people asking", posts: first });
    expect(out.events.map((e) => e.t)).toEqual(["build"]);
    expect(model).toHaveLength(1);
    const merged = mergeStatements(PROGRAM, out.program);
    expect(merged).toContain('$show = "asking-for-tool"');
    expect(blocks(merged)).toEqual(["Verdict", "Tabs", "Queue"]);
  });

  it("survives a model that wraps its answer in a code fence", async () => {
    fakeServices("```openui-lang\n" + PROGRAM + "```\n");
    const out = await run({ hunch: "Invoice reminders" });
    expect(blocks(out.program)).toEqual(["Verdict", "Tabs", "Queue"]);
    const merged = mergeStatements(out.program, '```openui-lang\n$show = "venting"\n```');
    expect(merged).toContain('$show = "venting"');
    expect(blocks(merged)).toEqual(["Verdict", "Tabs", "Queue"]);
  });
});
