import { createParser, mergeStatements } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import demo from "../fixtures/demo.json" with { type: "json" };
import { backs, judge, locate, tools, unbacked, type Claim } from "../src/evidence";
import { MONEY_ASK, type HuntEvent, type Post } from "../src/openui/types";
import spec from "../src/openui/spec.json" with { type: "json" };

type Node = { typeName: string; props: Record<string, unknown> };
const parser = createParser((spec as unknown as { schema: never }).schema);
const nodes = (v: unknown) => [v].flat().filter((n): n is Node => !!(n as Node)?.typeName);
const parse = (program: string) => parser.parse(program);
const blocks = (program: string) => nodes(parse(program).root?.props.blocks);
const all = (n: Node): Node[] => [n, ...Object.values(n.props ?? {}).flatMap((v) => nodes(v).flatMap(all))];
const inside = (program: string, type: string) => blocks(program).flatMap(all).filter((n) => n.typeName === type);

const events = demo.events as unknown as HuntEvent[];
const followups = demo.followups as unknown as { ask: string; events: HuntEvent[]; patch: string }[];
const postsIn = (es: HuntEvent[], had: Post[] = []) => es.reduce((p, e) => (e.t === "posts" ? e.posts : p), had);
const posts = postsIn(events);

describe("the recorded hunt", () => {
  it("is a real Monid run, with its date and costs", () => {
    expect(Date.parse(demo.at)).toBeGreaterThan(Date.parse("2026-12-18"));
    const runs = events.flatMap((e) => (e.t === "receipt" && e.line.step === "run" && e.line.ok ? [e.line] : []));
    expect(runs.length).toBeGreaterThan(5);
    expect(runs.every((l) => l.provider && typeof l.cost === "number")).toBe(true);
    expect(posts.some((p) => p.replies?.length)).toBe(true);
  });

  it("holds no handles", () => {
    expect(JSON.stringify(demo)).not.toMatch(/"author"\s*:|\/u\/|"handle"/);
  });

  it("parses with no errors, and every block survives", () => {
    expect(parse(demo.program).meta.errors.filter((e) => e.severity !== "warning")).toEqual([]);
    expect(blocks(demo.program).map((b) => b.typeName)).toEqual(["Lenses", "View", "Fresh", "NextSteps"]);
  });

  it("offers someone to ask and shows a match that doesn't hold up", () => {
    const by = Object.fromEntries(posts.map((p) => [p.id, p]));
    const threads = inside(demo.program, "Thread").map((t) => t.props as unknown as Claim & { post: string });
    expect(threads.filter((t) => !by[t.post])).toEqual([]);
    const lanes = threads.map((t) => judge(by[t.post], t, Date.parse(demo.at)).lane);
    expect(lanes).toContain("ask");
    expect(lanes.some((l) => l !== "ask")).toBe(true);
    for (const t of threads) if (judge(by[t.post], t, Date.parse(demo.at)).lane === "ask") expect(locate(by[t.post], t.quote)).not.toBeNull();
  });

  // Every order a person could tap them in: each change first, then each change after another.
  const orders = followups.flatMap((a) => [[a], ...followups.filter((b) => b !== a).map((b) => [a, b])]);
  it.each(orders.map((o) => [o.map((f) => f.ask).join(" → "), o] as const))("still works after: %s", (_, order) => {
    const asks = new Set(followups.map((f) => f.ask));
    let program = demo.program;
    // The page hides a suggestion the recording can't answer, so only the money question must always be there.
    const offered = () => [MONEY_ASK];
    expect(offered().filter((a) => !asks.has(a))).toEqual([]);
    for (const f of order) {
      const before = program;
      program = mergeStatements(program, f.patch);
      expect(program).not.toBe(before);
      expect(parse(program).meta.errors.filter((e) => e.severity !== "warning")).toEqual([]);
      expect(inside(program, "Inbox")).toHaveLength(1);
      expect(inside(program, "Lenses")).toHaveLength(1);
    }
  });

  it("answers the money question with its own searches and its own view", () => {
    const money = followups.find((f) => /charge/i.test(f.ask));
    expect(money).toBeDefined();
    expect(money!.events.some((e) => e.t === "receipt" && e.line.step === "run" && e.line.ok)).toBe(true);
    expect(postsIn(money!.events).length).toBeGreaterThan(posts.length);
    const merged = mergeStatements(demo.program, money!.patch);
    expect(inside(merged, "Money")).toHaveLength(1);
    expect(inside(merged, "Thread").length).toBe(inside(demo.program, "Thread").length);
  });
});

describe("the library", () => {
  it("names no component after a built-in, which the parser would drop without a word", () => {
    const builtins = ["Filter", "Count", "Sum", "Sort", "Map", "Set", "Reset", "Run", "Action", "Query", "Mutation"];
    expect(Object.keys((spec as { components: object }).components).filter((n) => builtins.includes(n))).toEqual([]);
  });
});

describe("the recorded Jira hunt", () => {
  const all = (demo.events as { posts?: Post[] }[]).find((e) => e.posts)!.posts!;
  const shortlist = ["r5", "r11", "r16"].map((id) => all.find((p) => p.id === id)!);
  it("opens with a line the three authors never wrote, so the screen must replace it", () => {
    const because = /Decision\("[^"]*",\s*"[^"]+",\s*"([^"]+)"/.exec(demo.program)![1];
    expect(unbacked(because, demo.hunch, shortlist)).toBe("Jira");
  });
  it("goes from three people to zero who mention Jira, and shows what they name instead", () => {
    expect(shortlist.filter((p) => backs(p, "Jira"))).toHaveLength(0);
    expect(shortlist.map((p) => tools(p, ["Jira"]))).toEqual([["Bluedot"], [], ["Ninety"]]);
  });
});
