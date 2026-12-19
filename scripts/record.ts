/**
 * Runs one real hunt and every change its screen offers, and saves them together.
 *   npm run record -- "Your idea"            saves fixtures/recorded-<time>.json (not committed)
 *   npm run record -- "Your idea" --sample   also replaces fixtures/demo.json, the hunt anyone can replay without keys
 *   npm run record -- --from fixtures/recorded-1.json --sample
 *                                            keeps that hunt's searches and posts, and records its changes again
 */
import { createParser, mergeStatements } from "@openuidev/lang-core";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import spec from "../src/openui/spec.json" with { type: "json" };
import { judge, locate, moneyProof, pastQuestion, sourceOf, type Claim, type MoneyKind } from "../src/evidence";
import { MONEY_ASK, type HuntEvent, type HuntRequest, type Post } from "../src/openui/types";
import { loadEnv } from "./env";

loadEnv();
process.env.RATE_LIMIT ??= "50";

type Node = { typeName: string; props: Record<string, unknown> };
const parser = createParser((spec as unknown as { schema: never }).schema);
const nodes = (v: unknown) => [v].flat().filter((n): n is Node => !!(n as Node)?.typeName);
const blocks = (program: string) => nodes(parser.parse(program).root?.props.blocks);

async function main() {
  const { EVENT, fresh, handle, suggest } = await import("../server/hunt");
  const { used } = await import("../server/models");
  const fromAt = process.argv.indexOf("--from");
  const old = fromAt > 0 ? (JSON.parse(readFileSync(process.argv[fromAt + 1], "utf8")) as { hunch: string; at: string; events: HuntEvent[]; program: string; fresh: Post[] }) : null;
  const idea = old?.hunch ?? process.argv.slice(2).filter((a) => !a.startsWith("--")).join(" ").trim();
  if (!idea) throw new Error('Say what to hunt: npm run record -- "Invoice reminders for freelancers"');

  const run = async (req: HuntRequest) => {
    const t0 = Date.now();
    const res = await handle(new Request("http://localhost/api/hunt", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req) }), "hunt");
    if (!res.ok) throw new Error(await res.text());
    const events: HuntEvent[] = [];
    let program = "";
    for (const line of (await res.text()).split("\n")) {
      if (!line.startsWith(EVENT)) program += line + "\n";
      else {
        const e = JSON.parse(line.slice(1)) as HuntEvent;
        if (e.t === "restart") program = "";
        else events.push(e);
      }
    }
    const failed = events.find((e) => e.t === "fail");
    if (failed) throw new Error(failed.text);
    return { events, program: program.trim(), ms: Date.now() - t0 };
  };
  const postsIn = (events: HuntEvent[], had: Post[] = []) => events.reduce((p, e) => (e.t === "posts" ? e.posts : p), had);

  const at = old ? new Date(old.at) : new Date();
  const first = old ? { events: old.events, program: old.program, ms: 0 } : await run({ hunch: idea });
  const posts = postsIn(first.events);
  if (old) first.program = suggest(first.program, posts, idea);
  const money = first.events.flatMap((e) => (e.t === "plan" ? e.money : []));

  // Every change the screen offers gets a real recorded answer, so a replay never shows a dead button.
  const changes = blocks(first.program).filter((b) => b.typeName === "NextSteps").flatMap((b) => nodes(b.props.items)).filter((n) => n.props.kind === "change");
  const asks = [...new Set([MONEY_ASK, ...changes.map((n) => String(n.props.ask ?? "")).filter(Boolean)])];
  const followups = (await Promise.all(asks.map(async (ask) => {
    try {
      const r = await run({ hunch: idea, program: first.program, followup: ask, posts, money });
      return [{ ask, ms: r.ms, events: r.events, patch: r.program }];
    } catch (e) {
      console.log(`Left out, so the replay won't offer it: "${ask}". ${e instanceof Error ? e.message : e}`);
      return [];
    }
  }))).flat();
  if (process.argv.includes("--sample") && !followups.some((f) => /charge/i.test(f.ask))) throw new Error("The money question failed, so this recording can't be the sample. Run it again.");

  const topic = first.program.match(/Query\("latest_posts",\s*\{\s*topic:\s*"([^"]+)"/)?.[1];
  const latest = old ? old.fresh : topic ? (await fresh(topic)).rows : [];

  print(idea, first.program, posts, at.getTime(), first.ms);
  for (const f of followups) printMoney(f.ask, mergeStatements(first.program, f.patch), postsIn(f.events, posts), f.ms);
  const spent = [...first.events, ...followups.flatMap((f) => f.events)].reduce((s, e) => s + (e.t === "receipt" ? e.line.cost ?? 0 : 0), 0);
  console.log(`\nMonid reported $${spent.toFixed(5)}. Model: ${used.calls} calls, ${used.input} tokens in, ${used.output} out.`);

  const saved = {
    hunch: idea,
    at: at.toISOString(),
    note: "Real posts, searches and costs from one live Monid run, saved so you can try Hunch without keys.",
    events: first.events,
    program: first.program,
    fresh: latest,
    followups: followups.map(({ ask, events, patch }) => ({ ask, events, patch })),
  };
  mkdirSync("fixtures", { recursive: true });
  const file = `fixtures/recorded-${Date.now()}.json`;
  writeFileSync(file, JSON.stringify(saved, null, 1) + "\n");
  console.log(`Saved ${file}`);
  if (process.argv.includes("--sample")) {
    writeFileSync("fixtures/demo.json", JSON.stringify(saved, null, 1) + "\n");
    console.log("Replaced fixtures/demo.json");
  }
}

/** The inbox as text, after the app's own checks. */
function print(idea: string, program: string, posts: Post[], asOf: number, ms: number) {
  const by = Object.fromEntries(posts.map((p) => [p.id, p]));
  const talk = nodes(blocks(program).find((b) => b.typeName === "View")?.props.blocks);
  const d = talk.find((b) => b.typeName === "Decision")?.props;
  console.log(`\n${idea}  (${(ms / 1000).toFixed(1)}s)\n> ${d?.headline}\n  ${d?.because}\n  Unknown: ${d?.unknown}`);
  for (const n of nodes(talk.find((b) => b.typeName === "Inbox")?.props.threads)) {
    const t = n.props as unknown as Claim & { post: string; who: string; why: string; question?: string; tried?: string };
    const post = by[t.post];
    if (!post) {
      console.log(`  [dropped: ${t.post} was never fetched]`);
      continue;
    }
    const only = nodes(talk.find((b) => b.typeName === "Inbox")?.props.only)[0]?.props as { label: string; words: string[] } | undefined;
    const r = judge(post, t, asOf, undefined, undefined, only);
    console.log(`  ${r.lane.padEnd(9)} ${t.post} ${post.date?.slice(0, 10)} ${t.who}\n      ${t.why}${r.why ? `\n      overruled: ${r.why}` : ""}\n      "${locate(post, t.quote)?.text ?? "(quote not found, hidden)"}"${r.lane === "ask" ? `\n      Q: ${pastQuestion(t.question, locate(post, t.tried)?.text)}` : ""}`);
  }
}

function printMoney(ask: string, program: string, posts: Post[], ms: number) {
  console.log(`\n? ${ask}  (${(ms / 1000).toFixed(1)}s)`);
  const by = Object.fromEntries(posts.map((p) => [p.id, p]));
  const view = blocks(program).find((b) => b.typeName === "View" && b.props.id === "money");
  const m = nodes(view?.props.blocks).find((b) => b.typeName === "Money")?.props;
  if (!m || !/charge/i.test(ask)) return print(ask, program, posts, Date.now(), ms);
  for (const kind of ["budget", "spend", "free"] as MoneyKind[]) {
    for (const n of nodes(m[kind])) {
      const p = n.props as { post: string; quote: string; note: string };
      const from = sourceOf(by, p.post, p.quote);
      const ok = from && moneyProof(from, p.quote, kind);
      console.log(`  ${kind.padEnd(6)} ${p.post} ${ok ? (ok.kind === kind ? "shown" : `moved to ${ok.kind}`) : "dropped"}: "${p.quote}" | ${p.note}`);
    }
  }
  console.log(`  gap: ${m.gap}\n  Q: ${m.question}`);
}

main().then(() => process.exit(0), (e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
