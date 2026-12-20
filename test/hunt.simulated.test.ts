import { mergeStatements } from "@openuidev/lang-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EVENT, complete, handle, parseRequest } from "../server/hunt";
import { forgetTools } from "../server/monid";
import type { HuntEvent, Post } from "../src/openui/types";

/** The whole server path with Monid and the model simulated. Nothing here proves a live run: fixtures/demo.json is one. */
const FIRST = `root = Hunt("Invoices", [lenses, talk])
$view = "talk"
$days = 14
lenses = Lenses($view, [l1, l2])
l1 = Lens("talk", "Who should I talk to?", "")
l2 = Lens("money", "Could I charge for this?", "Could I charge for this?")
talk = View("talk", $view, [decision, recency, inbox])
decision = Decision("r1", "Ask them", "Because.", "Cost.")
recency = Recency($days)
inbox = Inbox([t1, t2], $days)
t1 = Thread("r1", "ask", "Designer", "Late.", "q", "", "open", "What happened?")
t2 = Thread("r2", "research", "Peer", "Builds one.", "q", "", "unclear", "")
`;
const MONEY = 'root = Money([], [], [], "Gap.", "How many hours?")\n';

interface Fake { screens: string[]; search?: (query: string) => Response | undefined; posts?: object[]; questions?: Record<string, string>; comments?: () => Response; broken?: number }

function fake({ screens, search, posts, questions, comments: readReplies, broken = 0 }: Fake) {
  const prompts: string[] = [];
  const ran: string[] = [];
  let drawn = 0;
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (url.pathname.endsWith("/chat/completions")) {
      const system = String(body.messages[0].content);
      if (!body.stream) {
        if (system.startsWith("A founder wants to learn")) return json({ choices: [{ message: { content: JSON.stringify(questions ?? {}) } }] });
        const content = system.startsWith("You plan") ? '{"reddit":["late invoice","chase client"],"hn":"late invoices","money":["invoice app pricing"]}' : '{"read":["r1"],"strong":3,"again":[]}';
        return json({ choices: [{ message: { content } }] });
      }
      prompts.push(String(body.messages[1].content));
      const reply = screens[Math.min(drawn++, screens.length - 1)];
      // A stream that starts, then breaks: the server must treat it as one failed attempt.
      if (drawn <= broken) {
        const half = `data: ${JSON.stringify({ choices: [{ delta: { content: reply.slice(0, 40) } }] })}\n\n`;
        return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(half)); c.error(new Error("socket hang up")); } }), { headers: { "Content-Type": "text/event-stream" } });
      }
      const sse = (reply.match(/[\s\S]{1,17}/g) ?? []).map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`).join("") + "data: [DONE]\n\n";
      return new Response(sse, { headers: { "Content-Type": "text/event-stream" } });
    }
    const comments = /comments/.test(body.query ?? body.endpoint ?? "");
    if (url.pathname.endsWith("/discover")) return json({ results: /Hacker/.test(body.query) ? [] : [{ provider: "sft", endpoint: comments ? "/free/reddit/comments" : "/free/reddit/search", description: "Reddit", price: { amount: { value: 0 } } }] });
    if (url.pathname.endsWith("/inspect")) return json({ input: { body: { properties: comments ? { post: { type: "string" } } : { query: { type: "string" } } } } });
    ran.push(comments ? "read" : String(body.input.body.query));
    if (comments && readReplies) return readReplies();
    if (comments) return json({ status: "COMPLETED", output: { comments: [{ author: "me", text: "It is still not paid, sadly." }] }, cost: { value: 0, currency: "USD" } });
    const q = String(body.input.body.query);
    const answer = search?.(q);
    if (answer) return answer;
    return json({ status: "COMPLETED", output: { posts: posts ?? [{ id: q.replace(/\W/g, ""), title: `Help with a ${q} please`, subreddit: "freelance", author: "me", comments: 3, postedAt: new Date().toISOString() }] }, cost: { value: 0, currency: "USD" } });
  });
  return { prompts, ran, drawn: () => drawn };
}

async function run(body: object) {
  const res = await handle(new Request("http://x/api/hunt", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": String(Math.random()) }, body: JSON.stringify(body) }), "hunt");
  const events: HuntEvent[] = [];
  let program = "";
  for (const line of (await res.text()).split("\n")) {
    if (!line.startsWith(EVENT)) program += line + "\n";
    else {
      const e = JSON.parse(line.slice(1)) as HuntEvent;
      if (e.t === "restart") program = "";
      events.push(e);
    }
  }
  return { status: res.status, events, program, fail: events.find((e) => e.t === "fail")?.text };
}
const onScreen: Post[] = ["a", "b"].map((x, i) => ({ id: `r${i + 1}`, source: "reddit", title: `Post ${x}`, text: "", url: `https://www.reddit.com/comments/${x}/`, community: "r/a" }));

describe("a hunt, with Monid and the model simulated", () => {
  beforeEach(() => {
    forgetTools();
    vi.stubEnv("MONID_API_KEY", "test");
    vi.stubEnv("NEBIUS_TOKEN_FACTORY_API_KEY", "test");
    vi.stubEnv("THESYS_API_KEY", "");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("plans, searches, reads the threads, then streams a screen", async () => {
    const f = fake({ screens: [FIRST] });
    const out = await run({ hunch: "Invoices" });
    expect(out.fail).toBeUndefined();
    expect(complete(out.program)).toBe(true);
    expect(f.ran).toContain("read");
    const posts = out.events.flatMap((e) => (e.t === "posts" ? e.posts : []));
    expect(posts[0].replies).toEqual([{ by: "author", text: "It is still not paid, sadly." }]);
    expect(out.events).toContainEqual({ t: "plan", money: ["invoice app pricing"], names: [] });
    expect(f.prompts[0]).toContain("AUTHOR REPLIED");
  });

  it("rewrites the question from the person's own words, and keeps the old one if the new one fishes for a yes", async () => {
    const good = "You said it is still not paid. What did the client say the last time you called?";
    fake({ screens: [FIRST], questions: { r1: good } });
    expect((await run({ hunch: "Invoices" })).program).toContain(good);
    fake({ screens: [FIRST], questions: { r1: "You said it is still unpaid. Would you pay for a reminder tool?" } });
    const kept = (await run({ hunch: "Invoices" })).program;
    expect(kept).toContain("What happened?");
    expect(kept).not.toContain("Would you");
  });

  it("puts each model call on the receipt, on its own line", async () => {
    fake({ screens: [FIRST] });
    const out = await run({ hunch: "Invoices" });
    const models = out.events.flatMap((e) => (e.t === "receipt" && e.line.step === "model" ? [e.line.detail] : []));
    expect(models.some((d) => d.startsWith("wrote the screen"))).toBe(true);
    expect(models.some((d) => d.startsWith("planned the searches"))).toBe(true);
    expect(out.program).not.toContain("\u001e");
  });

  it("draws again with the backup when the first answer is a fragment", async () => {
    const f = fake({ screens: ['root = Hunt("x", [', FIRST] });
    const out = await run({ hunch: "Invoices" });
    expect(f.drawn()).toBe(2);
    expect(complete(out.program)).toBe(true);
  });

  it("searches for prices when asked about money, and keeps the conversations", async () => {
    const f = fake({ screens: [MONEY] });
    const out = await run({ hunch: "Invoices", program: FIRST, followup: "Could I charge for this?", posts: onScreen, money: ["invoice app pricing"] });
    expect(f.ran).toEqual(["invoice app pricing"]);
    expect(out.events.flatMap((e) => (e.t === "posts" ? e.posts.map((p) => p.id) : []))).toEqual(["r1", "r2", "r3"]);
    const merged = mergeStatements(FIRST, out.program);
    expect(complete(merged, "money")).toBe(true);
    expect(merged.match(/Thread\(/g)).toHaveLength(2);
  });

  it("says the pricing searches failed instead of letting it read as nobody pays", async () => {
    const f = fake({ screens: [MONEY], search: () => new Response("down", { status: 500 }) });
    const out = await run({ hunch: "Invoices", program: FIRST, followup: "Could I charge for this?", posts: onScreen, money: ["invoice app pricing"] });
    expect(out.events.some((e) => e.t === "partial" && /pricing searches couldn't run/.test(e.text))).toBe(true);
    expect(f.prompts.at(-1)).toMatch(/do not say nobody pays/);
  });

  it("makes any other change without a new search", async () => {
    const f = fake({ screens: ['root = View("talk", $view, [d, rec, i])\nd = Decision("r1", "H", "B", "U")\nrec = Recency($days)\ni = Inbox([t1], $days, o)\no = Only("is a designer", ["designer"])\nt1 = Thread("r1", "ask", "W", "Y", "q", "", "open", "Q?")'] });
    const out = await run({ hunch: "Invoices", program: FIRST, followup: "Only designers", posts: onScreen });
    expect(f.ran).toEqual([]);
    const merged = mergeStatements(FIRST, out.program);
    expect(merged.match(/Thread\(/g)).toHaveLength(1);
    expect(merged).toMatch(/Only\("is a designer", \["designer"\]\)/);
  });

  it("refuses an \"only\" answer that carries no condition to enforce", async () => {
    fake({ screens: ['root = View("talk", $view, [i])\ni = Inbox([t1], $days)\nt1 = Thread("r1", "ask", "W", "Y", "q", "", "open", "Q?")'] });
    const out = await run({ hunch: "Invoices", program: FIRST, followup: "Only designers", posts: onScreen });
    expect(out.program.trim()).toBe("");
    expect(out.fail).toBeDefined();
  });

  it("leaves the screen alone when a change changes nothing", async () => {
    const same = 'root = View("talk", $view, [d, rec, i])\nd = Decision("r1", "H", "B", "U")\nrec = Recency($days)\ni = Inbox([t1, t2], $days)\nt1 = Thread("r1", "ask", "W", "Y", "q", "", "open", "Q?")\nt2 = Thread("r2", "ask", "W", "Y", "q", "", "open", "Q?")';
    fake({ screens: [same] });
    const out = await run({ hunch: "Invoices", program: FIRST, followup: "Show the ones who sound most stuck", posts: onScreen });
    expect(out.program.trim()).toBe("");
    expect(out.fail).toMatch(/screen is as it was/);
  });

  it("says the search broke, not that nobody needs it", async () => {
    fake({ screens: [FIRST], search: () => new Response("{}", { status: 500 }) });
    expect((await run({ hunch: "Invoices" })).fail).toMatch(/couldn't run any of the searches.*wasn't judged/i);
  });

  it("says when the searches ran and found nothing", async () => {
    fake({ screens: [FIRST], posts: [] });
    expect((await run({ hunch: "Invoices" })).fail).toMatch(/searches ran, but no recent posts matched/);
  });

  it("warns when some searches fail, and still answers from the rest", async () => {
    fake({ screens: [FIRST], search: (q) => (q === "chase client" ? new Response("{}", { status: 500 }) : undefined) });
    const out = await run({ hunch: "Invoices" });
    expect(out.fail).toBeUndefined();
    expect(out.events.some((e) => e.t === "partial" && /searches couldn't run, so this answer may miss posts/.test(e.text))).toBe(true);
  });

  it("warns when thread replies can't be read, so an unread thread isn't taken for an open one", async () => {
    fake({ screens: [FIRST], comments: () => new Response("{}", { status: 500 }) });
    const out = await run({ hunch: "Invoices" });
    const posts = out.events.flatMap((e) => (e.t === "posts" ? e.posts : []));
    expect(posts[0].replies).toBeUndefined();
    expect(out.events.some((e) => e.t === "partial" && /replies in 1 of 1 threads couldn't be read/.test(e.text))).toBe(true);
  });

  it("draws again with the next model when a stream breaks halfway, and says so", async () => {
    const f = fake({ screens: [FIRST], broken: 1 });
    const out = await run({ hunch: "Invoices" });
    expect(f.drawn()).toBe(2);
    expect(out.fail).toBeUndefined();
    expect(complete(out.program)).toBe(true);
    const lines = out.events.flatMap((e) => (e.t === "receipt" && e.line.step === "model" ? [e.line] : []));
    expect(lines.some((l) => !l.ok && /stream broke/.test(l.detail))).toBe(true);
  });

  it("reports a failed latest-posts search instead of an empty week", async () => {
    fake({ screens: [FIRST], search: () => new Response("{}", { status: 500 }) });
    const res = await handle(new Request("http://x/api/fresh", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "f" }, body: JSON.stringify({ topic: "late invoice" }) }), "fresh");
    expect(res.status).toBe(502);
    fake({ screens: [FIRST], posts: [] });
    const quiet = await handle(new Request("http://x/api/fresh", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "g" }, body: JSON.stringify({ topic: "late invoice" }) }), "fresh");
    expect(quiet.status).toBe(200);
    expect((await quiet.json()).rows).toEqual([]);
  });

  it("says whether live hunts can run, naming no keys", async () => {
    const on = await (await handle(new Request("http://x/api/status"), "status")).json();
    expect(on).toEqual({ live: true });
    vi.stubEnv("MONID_API_KEY", "");
    expect(await (await handle(new Request("http://x/api/status"), "status")).json()).toEqual({ live: false });
  });

  it("stops calling Monid and the models once the founder cancels", async () => {
    const f = fake({ screens: [FIRST] });
    const ctl = new AbortController();
    const before = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith("/discover")) ctl.abort();
      if (init?.signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
      return before(input, init);
    });
    const res = await handle(new Request("http://x/api/hunt", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "c" }, body: JSON.stringify({ hunch: "Invoices" }), signal: ctl.signal }), "hunt");
    await expect(res.text()).rejects.toThrow();
    expect(f.ran).toEqual([]);
  });

  it("ends a hunt that runs past its deadline in words, not a cut stream", async () => {
    vi.stubEnv("HUNT_DEADLINE_MS", "40");
    fake({ screens: [FIRST] });
    const before = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      // Every provider call hangs until the hunt's own signal gives up on it.
      await new Promise((resolve, reject) => {
        const t = setTimeout(resolve, 2_000);
        init?.signal?.addEventListener("abort", () => { clearTimeout(t); reject(init.signal!.reason); });
      });
      return before(input, init);
    });
    const out = await run({ hunch: "Invoices" });
    expect(out.fail).toMatch(/took too long, so it stopped starting new searches/);
  });

  it("keeps the Monid tool behind every post and every read thread, and only a well-formed one comes back from the browser", async () => {
    fake({ screens: [FIRST] });
    const out = await run({ hunch: "Invoices" });
    const posts = out.events.flatMap((e) => (e.t === "posts" ? e.posts : []));
    expect(posts.every((p) => p.via === "sft /free/reddit/search")).toBe(true);
    expect(posts[0].repliesVia).toBe("sft /free/reddit/comments");
    const req = parseRequest({ hunch: "x", posts: [{ ...posts[0], via: "<script>" }, { ...posts[0], id: "r9" }] });
    expect(req.posts?.[0].via).toBeUndefined();
    expect(req.posts?.[1].via).toBe("sft /free/reddit/search");
  });

  it.each(["abc", "-5", ""])("ignores an unreadable deadline setting (%j) instead of failing every hunt", async (bad) => {
    vi.stubEnv("HUNT_DEADLINE_MS", bad);
    fake({ screens: [FIRST] });
    const out = await run({ hunch: "Invoices" });
    expect(out.status).toBe(200);
    expect(out.fail).toBeUndefined();
  });

  it("needs keys for a live hunt, but not for the recording", async () => {
    vi.stubEnv("MONID_API_KEY", "");
    expect((await run({ hunch: "Invoices" })).status).toBe(503);
  });
});
