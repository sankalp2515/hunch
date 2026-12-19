/**
 * Counts what Hunch's checks did to the model's picks in saved live hunts. No network, no model.
 *   npm run measure                       reads every fixtures/recorded-*.json
 *   npm run measure -- fixtures/demo.json reads the files you name
 */
import { createParser, mergeStatements } from "@openuidev/lang-core";
import { readFileSync, readdirSync } from "node:fs";
import { judge, locate, moneyProof, sourceOf, type Claim, type MoneyKind } from "../src/evidence";
import type { HuntEvent, Post } from "../src/openui/types";
import spec from "../src/openui/spec.json" with { type: "json" };

type Node = { typeName: string; props: Record<string, unknown> };
interface Saved { hunch: string; at: string; events: HuntEvent[]; program: string; followups: { ask: string; events: HuntEvent[]; patch: string }[] }
const parser = createParser((spec as unknown as { schema: never }).schema);
const nodes = (v: unknown) => [v].flat().filter((n): n is Node => !!(n as Node)?.typeName);
const view = (program: string, id: string) => nodes(nodes(parser.parse(program).root?.props.blocks).find((b) => b.typeName === "View" && b.props.id === id)?.props.blocks);
const postsIn = (es: HuntEvent[], had: Post[] = []) => es.reduce((p, e) => (e.t === "posts" ? e.posts : p), had);

const named = process.argv.slice(2);
const files = named.length ? named : readdirSync("fixtures").filter((f) => f.startsWith("recorded-")).map((f) => `fixtures/${f}`);
const total = { hunts: 0, threads: 0, found: 0, asks: 0, stopped: 0, money: 0, dropped: 0, cost: 0 };
const why = new Map<string, number>();

// A hunt whose follow-ups were recorded again is still one hunt: keep its latest file.
const hunts = new Map(files.map((f) => JSON.parse(readFileSync(f, "utf8")) as Saved).map((d) => [d.at, d]));
for (const d of hunts.values()) {
  const posts = postsIn(d.events);
  const by = Object.fromEntries(posts.map((p) => [p.id, p]));
  const threads = nodes(view(d.program, "talk").find((b) => b.typeName === "Inbox")?.props.threads).map((t) => t.props as unknown as Claim & { post: string });
  const known = threads.filter((t) => by[t.post]);
  const asks = known.filter((t) => t.lane === "ask");
  const stopped = asks.flatMap((t) => judge(by[t.post], t, Date.parse(d.at)).why ?? []);
  for (const w of stopped) {
    const reason = w.replace(/^\d+ days/, "N days");
    why.set(reason, (why.get(reason) ?? 0) + 1);
  }
  const found = known.filter((t) => locate(by[t.post], t.quote)).length;

  let claims = 0;
  let dropped = 0;
  const money = d.followups.find((f) => /charge/i.test(f.ask));
  if (money) {
    const all = Object.fromEntries(postsIn(money.events, posts).map((p) => [p.id, p]));
    const panel = view(mergeStatements(d.program, money.patch), "money").find((b) => b.typeName === "Money")?.props;
    for (const kind of ["budget", "spend"] as MoneyKind[]) {
      for (const n of nodes(panel?.[kind])) {
        const p = n.props as { post: string; quote: string };
        const post = sourceOf(all, p.post, p.quote);
        claims++;
        if (!post || !moneyProof(post, p.quote, kind)) dropped++;
      }
    }
  }
  const cost = [...d.events, ...d.followups.flatMap((f) => f.events)].reduce((s, e) => s + (e.t === "receipt" ? e.line.cost ?? 0 : 0), 0);
  console.log(`${d.at.slice(0, 16)}  ${d.hunch.slice(0, 52).padEnd(52)}  quotes ${found}/${threads.length}  asks stopped ${stopped.length}/${asks.length}  money claims dropped ${dropped}/${claims}  $${cost.toFixed(4)}`);
  total.hunts++;
  total.threads += threads.length;
  total.found += found;
  total.asks += asks.length;
  total.stopped += stopped.length;
  total.money += claims;
  total.dropped += dropped;
  total.cost += cost;
}

const pct = (a: number, b: number) => (b ? `${a} of ${b} (${Math.round((100 * a) / b)}%)` : "none");
console.log(`
${total.hunts} live hunts on ${new Set([...hunts.values()].map((d) => d.hunch)).size} ideas
  Quotes found word for word in the post they cite: ${pct(total.found, total.threads)}
  People the model called worth asking that the checks stopped: ${pct(total.stopped, total.asks)}
${[...why].sort((a, b) => b[1] - a[1]).map(([w, n]) => `    ${n}  ${w}`).join("\n")}
  Claims that someone pays or would pay, dropped because the words don't say so: ${pct(total.dropped, total.money)}
  Average Monid cost, with every follow-up: $${(total.cost / Math.max(1, total.hunts)).toFixed(4)}`);
