import { createParser, generateSystemPrompt, mergeStatements } from "@openuidev/lang-core";
import demo from "../fixtures/demo.json" with { type: "json" };
import spec from "../src/openui/spec.json" with { type: "json" };
import { EDIT_EXAMPLES, EDIT_INSTRUCTIONS, EXAMPLES, INSTRUCTIONS, MONEY_EXAMPLES, MONEY_INSTRUCTIONS } from "../src/openui/prompt.js";
import type { HuntEvent, HuntRequest, Post, ReceiptLine } from "../src/openui/types.js";
import { ask, chain as chainOf, firstObject, modelLine, modelReady, note, quick, withModel, type Answered } from "./models.js";
import { meets, named, pastQuestion, threadKey } from "../src/evidence.js";
import { graft, statementsOf, withoutExtraViews } from "./graft.js";
import { HN, REDDIT, REPLIES, findTools, monidReady, readThread, search, type SearchResult, type Source, type Span } from "./monid.js";
import { DATA_RULE, forPrompt, interleave, number, reachable } from "./posts.js";

/** Marks a line of the stream as an event instead of program text. */
export const EVENT = "\u001e";

export const LATEST_POSTS_TOOL = {
  name: "latest_posts",
  description: "This week's Reddit posts for a few search words, fetched live through Monid when the screen opens. Returns {rows: Post[]}.",
  inputSchema: { type: "object", properties: { topic: { type: "string" } }, required: ["topic"] },
  outputSchema: { type: "object", properties: { rows: { type: "array", items: { type: "object" } } } },
};

/** What is being asked for. Each kind has its own root and knows only the components it may use. */
export type Mode = "first" | "money" | "edit";
const only = (root: string, keep: (name: string) => boolean) => ({ ...spec, root, components: Object.fromEntries(Object.entries(spec.components).filter(([name]) => keep(name))) });
const SETUP = {
  // Without this, the first answer draws a money view from posts that were never searched for prices.
  first: { library: only("Hunt", (n) => n !== "Money" && n !== "Proof" && n !== "Only"), examples: EXAMPLES, instructions: INSTRUCTIONS },
  money: { library: only("Money", (n) => n === "Money" || n === "Proof"), examples: MONEY_EXAMPLES, instructions: MONEY_INSTRUCTIONS },
  edit: { library: only("View", (n) => ["View", "Decision", "Recency", "Inbox", "Only", "Thread"].includes(n)), examples: EDIT_EXAMPLES, instructions: EDIT_INSTRUCTIONS },
};

export const systemPrompt = (mode: Mode = "first") => {
  const { library, examples, instructions } = SETUP[mode];
  return generateSystemPrompt({
    library: library as never,
    promptOptions: { examples, tools: mode === "first" ? [LATEST_POSTS_TOOL] : [], toolCalls: mode === "first", bindings: mode !== "money" },
    instructions,
  } as never);
};

const parser = createParser((spec as unknown as { schema: never }).schema);
type Block = { typeName?: string; props?: Record<string, unknown> };
const blocks = (v: unknown) => (Array.isArray(v) ? v : []) as Block[];

/** The threads a screen lists, in a fixed order, for telling whether a change did anything. */
const cited = (program: string) => [...new Set([...program.matchAll(/Thread\("([rh]\d+)"/g)].map((m) => m[1]))].sort().join();

/** True when the finished screen can do its job: one inbox, and a money view if that was the question. A model sometimes stops early, answers with a fragment, or redraws the wrong thing. */
export function complete(program: string, mode: Mode = "first"): boolean {
  const views = blocks(parser.parse(program).root?.props.blocks).filter((b) => b?.typeName === "View");
  const holding = (type: string) => views.filter((v) => blocks(v.props?.blocks).some((b) => b?.typeName === type));
  const inbox = holding("Inbox");
  if (inbox.length !== 1 || inbox[0].props?.id !== "talk") return false;
  return mode !== "money" || holding("Money").some((v) => v.props?.id === "money");
}

const text = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");

/** Posts come back from the browser with a follow-up, so each field is checked and trimmed again. */
function readPost(v: unknown): Post | null {
  const p = (v ?? {}) as Partial<Post>;
  if (typeof p.id !== "string" || !/^[rh]\d{1,3}$/.test(p.id) || typeof p.url !== "string") return null;
  if (!/^https:\/\/(www\.reddit\.com|news\.ycombinator\.com)\//.test(p.url)) return null;
  return {
    id: p.id,
    source: p.source === "hn" ? "hn" : "reddit",
    title: text(p.title, 300),
    text: text(p.text, 1600),
    url: p.url.slice(0, 300),
    community: text(p.community, 60),
    date: typeof p.date === "string" ? p.date.slice(0, 30) : undefined,
    score: typeof p.score === "number" ? p.score : undefined,
    comments: typeof p.comments === "number" ? p.comments : undefined,
    closed: p.closed === true ? true : undefined,
    // A label the browser sends back, not proof: it is shape-checked here, and the screen calls it what the hunt recorded.
    via: typeof p.via === "string" && /^[\w.~-]{1,40} \/[\w./~:?=&-]{1,80}$/.test(p.via) ? p.via : undefined,
    repliesVia: typeof p.repliesVia === "string" && /^[\w.~-]{1,40} \/[\w./~:?=&-]{1,80}$/.test(p.repliesVia) ? p.repliesVia : undefined,
    replies: Array.isArray(p.replies) ? p.replies.slice(0, 12).map((r) => ({ by: r?.by === "author" ? "author" as const : "other" as const, text: text(r?.text, 700), date: typeof r?.date === "string" ? r.date.slice(0, 30) : undefined })) : undefined,
  };
}

export function parseRequest(body: unknown): HuntRequest {
  const b = (body ?? {}) as Partial<HuntRequest>;
  if (typeof b.hunch !== "string" || !b.hunch.trim()) throw new Error("Type an idea first.");
  return {
    hunch: b.hunch.trim().slice(0, 300),
    program: typeof b.program === "string" ? b.program.slice(0, 24_000) : undefined,
    followup: typeof b.followup === "string" ? b.followup.trim().slice(0, 300) : undefined,
    posts: Array.isArray(b.posts) ? b.posts.slice(0, 70).map(readPost).filter((p): p is Post => !!p) : undefined,
    money: Array.isArray(b.money) ? b.money.map((q) => text(q, 100)).filter(Boolean).slice(0, 2) : undefined,
    sample: b.sample === true,
  };
}

const PLAN = `You plan searches that find people who have the problem behind a startup idea, right now. Reply with one JSON object and nothing else:
{"who": "<who hits this problem, and doing what>", "stuck": "<the moment it hurts, as they would say it out loud>", "reddit": ["<5 searches>"], "hn": "<1 search>", "money": ["<2 searches>"], "names": ["<products or tools the idea itself names, copied exactly as the idea writes them, or none>"]}
Reddit search only matches words, so each search is 2 to 5 plain words that would appear together in a post by that person. Think about who they are first: a tool for developers is needed by developers, so use the words they type, including the names of things they work with.
- reddit, in this order: the pain in their words; asking how to do it; the workaround they use now; a complaint about a tool that exists, by name; the plain name of the category.
- hn: the same problem in 2 or 3 plain words, no "Ask HN" or "Show HN".
- money: what these people already pay for or call too expensive, each with a word like pricing, expensive, cost or subscription and the name of a real product or category.`;

export interface Plan { reddit: string[]; hn: string; money: string[]; names: string[] }

const words = (v: unknown, n: number) => (Array.isArray(v) ? v : []).map((x) => String(x).trim().slice(0, 100)).filter(Boolean).slice(0, n);

export async function plan(hunch: string, signal?: AbortSignal, log?: (l: ReceiptLine) => void): Promise<Plan> {
  const raw = firstObject(await ask(PLAN, hunch, signal, "planned the searches", log));
  const reddit = words(raw?.reddit, 5);
  return {
    reddit: reddit.length ? reddit : [hunch.slice(0, 60)],
    hn: typeof raw?.hn === "string" && raw.hn ? raw.hn.slice(0, 100) : hunch.slice(0, 60),
    money: words(raw?.money, 2),
    // The model only proposes. named() keeps a word only when the idea really says it.
    names: named(hunch, words(raw?.names, 3)).filter((w) => words(raw?.names, 3).some((n) => n.toLowerCase() === w.toLowerCase()) && !named(hunch).some((k) => k.toLowerCase() === w.toLowerCase())),
  };
}

type Emit = (e: HuntEvent) => void;
interface Find { src: Source; query: string; span: Span }

/** Runs searches side by side. Throws only when none of them could run, so an empty result always means "searched, found nothing". */
async function searchAll(finds: Find[], emit: Emit, authors: Map<string, string>, signal?: AbortSignal): Promise<Omit<Post, "id">[][]> {
  const line = (l: ReceiptLine) => emit({ t: "receipt", line: l });
  const sources = [...new Set(finds.map((f) => f.src))];
  const tools = new Map(await Promise.all(sources.map(async (s) => [s, await findTools(s, line, signal)] as const)));
  const results: SearchResult[] = await Promise.all(finds.map((f) => search(f.src, tools.get(f.src) ?? [], f.query, f.span, line, authors, signal)));
  if (!results.some((r) => r.answered)) throw new Error("Monid couldn't run any of the searches just now. Your idea wasn't judged. Try again in a minute.");
  // Some searches broke: the answer stands on the rest, and the founder is told before reading it.
  const missed = results.filter((r) => !r.answered).length;
  if (missed) emit({ t: "partial", text: `${missed} of ${results.length} searches couldn't run, so this answer may miss posts. The rest ran.` });
  return results.map((r) => r.posts);
}

const recent = (lists: Omit<Post, "id">[][]) => interleave(lists.map((l) => l.filter((x) => reachable(x))));

/** Searches Reddit from five angles, twice for the two sharpest so this week isn't buried by the month, and Hacker News once. */
export async function gather(p: Plan, emit: Emit, authors: Map<string, string>, signal?: AbortSignal): Promise<Post[]> {
  const month = p.reddit.map((query): Find => ({ src: REDDIT, query, span: "month" }));
  const week = p.reddit.slice(0, 2).map((query): Find => ({ src: REDDIT, query, span: "week" }));
  const found = await searchAll([...week, ...month, { src: HN, query: p.hn, span: "year" }], emit, authors, signal);
  // Hacker News search has no date filter, so its old stories would crowd out people who can still answer.
  return number([...recent(found.slice(0, -1)), ...found[found.length - 1].filter((x) => reachable(x, Date.now(), 90)).slice(0, 8)], 70);
}

const SHORTLIST = `A founder wants to know who to talk to about an idea. You get posts from a first round of searches.
1. Choose the threads worth opening to read the replies, best first, at most 8. Best is a post from the last 14 days where the author describes their own unresolved problem that this idea would address. Include one that shares the idea's words but may be a different problem. Skip people showing their own product.
2. Count how many of them are strong: recent, first person, unresolved, and really this problem.
3. If fewer than 3 are strong, write 2 new searches of 2 to 4 words, using the words these posters really use for the problem, not the words already tried.
Reply with one JSON object and nothing else: {"read": ["<ids>"], "strong": <number>, "again": ["<searches, or empty>"]}`;

const READ = Number(process.env.HUNCH_READ ?? 8);

async function shortlist(hunch: string, posts: Post[], signal?: AbortSignal, log?: (l: ReceiptLine) => void) {
  const raw = firstObject(await ask(SHORTLIST, `Idea: ${hunch}\n\nPosts:\n${forPrompt(posts, Date.now(), 240)}`, signal, "chose threads to read", log));
  return { read: [...new Set(words(raw?.read, READ))], strong: Number(raw?.strong) || 0, again: words(raw?.again, 2) };
}

/**
 * Picks the promising threads and reads their replies, because a post alone can't show whether the problem is still open.
 * When the first round is thin, searches once more in the posters' own words.
 */
export async function investigate(hunch: string, first: Post[], emit: Emit, authors: Map<string, string>, signal?: AbortSignal): Promise<Post[]> {
  let posts = first;
  const line = (l: ReceiptLine) => emit({ t: "receipt", line: l });
  let pick = await shortlist(hunch, posts, signal, line);
  if (pick.strong < 3 && pick.again.length) {
    emit({ t: "status", text: `Not enough yet. Searching again for ${pick.again.map((q) => `"${q}"`).join(" and ")}` });
    const more = await searchAll(pick.again.map((query): Find => ({ src: REDDIT, query, span: "month" })), emit, authors, signal).catch(() => {
      if (!signal?.aborted) emit({ t: "partial", text: "The second round of searches couldn't run, so this answer uses the first round only." });
      return [];
    });
    const extra = number(recent(more), 30, posts);
    if (extra.length) {
      posts = [...posts, ...extra];
      const second = await shortlist(hunch, [...posts.filter((p) => pick.read.includes(p.id)), ...extra], signal, line);
      pick = { ...second, read: [...new Set([...second.read, ...pick.read])].slice(0, READ) };
    }
  }
  const byId = new Map(posts.map((p) => [p.id, p]));
  const picked = pick.read.flatMap((id) => byId.get(id) ?? []);
  const open = picked.filter((p) => p.source === "reddit" && p.comments !== 0);
  const replies = new Map<string, Post["replies"]>();
  const readBy = new Map<string, string>();
  if (open.length) {
    emit({ t: "status", text: `Reading the replies in ${open.length} thread${open.length === 1 ? "" : "s"}` });
    const tools = await findTools(REPLIES, line, signal);
    await Promise.all(open.map(async (p) => replies.set(p.id, await readThread(tools, p, authors.get(threadKey(p)) ?? "", line, signal, (via) => readBy.set(p.id, via)))));
    const unread = open.filter((p) => !replies.get(p.id)).length;
    if (unread) emit({ t: "partial", text: `The replies in ${unread} of ${open.length} threads couldn't be read. Those threads say "Replies not checked": read them before you write, in case it's already solved.` });
  }
  const read = (p: Post): Post => (p.comments === 0 ? { ...p, replies: [] } : replies.get(p.id) ? { ...p, replies: replies.get(p.id), repliesVia: readBy.get(p.id) } : p);
  // Threads that were read go first, so the answer is built on them. The rest is capped to keep the prompt small.
  const chosen = new Set(picked.map((p) => p.id));
  return [...picked, ...posts.filter((p) => !chosen.has(p.id)).slice(0, 24)].map(read);
}

/** A question about money gets its own searches, since people rarely mention price in the post that describes the pain. */
export const aboutMoney = (s: string) => {
  // "Clients who pay late" is about clients, not about charging.
  const t = s.replace(/\bpa(y|ys|id|ying)\s+(late|slowly|on time|eventually|up|back|attention)\b/gi, "");
  return /\b(charge|charging) (for|money)\b|\b(would|will|who|anyone|people|they|already) (actually |really )?pays?\b|\bpay(ing)? for\b|\b(price|prices|priced|pricing|budget|revenue|monetis\w*|monetiz\w*|subscription)\b|\bsell (this|it)\b|\bmake money\b/i.test(t);
};

async function gatherMoney(req: HuntRequest, emit: Emit, signal?: AbortSignal): Promise<Post[]> {
  const had = req.posts ?? [];
  const queries = req.money?.length ? req.money : [`${req.hunch.slice(0, 50)} pricing`];
  emit({ t: "status", text: "Searching for what people already pay" });
  // A failed search is not an empty market. The model and the founder are both told.
  const found = await searchAll(queries.map((query) => ({ src: REDDIT, query, span: "year" as const })), emit, new Map(), signal).catch(() => {
    if (!signal?.aborted) {
      req.searchNote = "The pricing searches failed. Only the posts already found are below: do not say nobody pays, say the price searches could not run.";
      emit({ t: "partial", text: "The pricing searches couldn't run. This view uses only the posts already found, so it can't show that nobody pays." });
    }
    return [];
  });
  return [...had, ...number(recent(found), 16, had)];
}

/** Posts a change may draw on: the ones on screen and those whose replies were read, then the next most relevant. Given all of them, a model lists all of them. */
export function forChange(program: string, posts: Post[], max = 14): Post[] {
  const onScreen = new Set([...program.matchAll(/Thread\("([rh]\d+)"/g)].map((m) => m[1]));
  const first = posts.filter((p) => onScreen.has(p.id));
  const rest = posts.filter((p) => !onScreen.has(p.id) && !p.sameAs);
  return [...first, ...rest.filter((p) => p.replies?.length), ...rest.filter((p) => !p.replies?.length)].slice(0, Math.max(max, first.length));
}

export function userMessage(req: HuntRequest, all: Post[]): string {
  const posts = req.program && req.followup && !aboutMoney(req.followup) ? forChange(req.program, all) : all;
  const lines = [`Idea: ${req.hunch}`, `Today: ${new Date().toISOString().slice(0, 10)}`, "", `Posts (${posts.length}):`, forPrompt(posts)];
  if (req.program && req.followup) {
    // A view of conversations can reuse the threads on screen. The money panel needs only the posts.
    const threads = aboutMoney(req.followup) ? [] : statementsOf(req.program).filter((s) => s.value.startsWith("Thread("));
    if (threads.length) lines.push("", "Threads on screen now:", ...threads.map((s) => `${s.name} = ${s.value}`));
    lines.push("", `Founder: ${req.followup}`);
    if (req.searchNote) lines.push("", `Note: ${req.searchNote}`);
  }
  return lines.join("\n");
}

interface Sample { hunch: string; note: string; at: string; events: HuntEvent[]; program: string; fresh: Post[]; followups: { ask: string; events: HuntEvent[]; patch: string }[] }
const SAMPLE = demo as unknown as Sample;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Streams the saved sample the way a live answer arrives. The page labels it as a sample. */
async function playSample(req: HuntRequest, write: (s: string) => void, signal?: AbortSignal) {
  const event = (e: HuntEvent) => write(`${EVENT}${JSON.stringify(e)}\n`);
  event({ t: "sample", idea: SAMPLE.hunch, note: SAMPLE.note, at: SAMPLE.at, asks: SAMPLE.followups.map((f) => f.ask) });
  let text = SAMPLE.program;
  if (req.followup) {
    const f = SAMPLE.followups.find((x) => x.ask.toLowerCase() === req.followup?.toLowerCase());
    if (!f) return event({ t: "fail", text: "This is a recorded hunt, so only its suggested changes work. Run your own idea to change the screen freely." });
    for (const e of f.events) {
      event(e);
      await pause(12);
    }
    text = f.patch;
  } else {
    for (const e of SAMPLE.events) {
      if (signal?.aborted) return;
      event(e);
      await pause(12);
    }
  }
  for (let i = 0; i < text.length; i += 160) {
    if (signal?.aborted) return;
    write(text.slice(i, i + 160));
    await pause(8);
  }
}

const QUESTIONS = `A founder wants to learn from people who wrote public posts. For each person you get their post, their own later replies, and the founder's idea. Write the one question to post as a public reply to each.
- Find the step that still goes wrong for them after what they already tried. Their latest reply usually says it. Ask about that step.
- Open with a short clause that repeats a detail they wrote, then ask for one concrete case from the last time: which one it was, what they did with it, or how long it took.
- Exactly one question mark, under 40 words, plain friendly words.
- Never ask would, could or if. Never ask for opinions, wishes or prices. Never mention the idea, a tool to build, or a fix. Never assume something they did not write.
Good: "You keep the original quote next to each task. On your last call, which proposed task did you throw out after reading the quote?"
Reply with one JSON object and nothing else: {"<post id>": "<question>"}`;

type Log = (l: ReceiptLine) => void;

/** Rewrites the question on each thread worth asking from that person's own words and replies, in a step that sees nothing else. Keeps the first one when the new one breaks the rules. */
export async function sharpen(program: string, posts: Post[], hunch: string, signal?: AbortSignal, log?: Log): Promise<string> {
  const by = new Map(posts.map((p) => [p.id, p]));
  const asks = statementsOf(program).flatMap((st) => {
    const id = st.value.match(/^Thread\("([rh]\d+)", "ask"/)?.[1];
    const post = id ? by.get(id) : undefined;
    return post && (st.value.match(/"(?:[^"\\]|\\.)*"/g) ?? []).length === 8 ? [{ ...st, post }] : [];
  });
  if (!asks.length) return program;
  const own = asks.map(({ post }) => forPrompt([{ ...post, replies: post.replies?.filter((r) => r.by === "author") }], Date.now(), 1200)).join("\n\n");
  const raw = firstObject(await ask(QUESTIONS, `Idea, for you only: ${hunch}\n\n${own}`, signal, "wrote the questions", log).catch(() => ""));
  const lines = asks.flatMap(({ name, value, post }) => {
    const q = String(raw?.[post.id] ?? "").replace(/\s+/g, " ").trim();
    const good = q.length > 20 && q.length < 400 && q.split("?").length === 2 && pastQuestion(q) === q;
    return good ? [`${name} = ${value.replace(/"(?:[^"\\]|\\.)*"\s*\)\s*$/, () => `${JSON.stringify(q)})`)}`] : [];
  });
  return lines.length ? mergeStatements(program, lines.join("\n")) : program;
}

/**
 * When the idea names something, such as Jira, and only some of these authors mention it, that is the condition worth offering:
 * it can be checked word for word. Replaces a vaguer suggestion from the model.
 */
export function suggest(program: string, posts: Post[], hunch: string, names: string[] = []): string {
  const by = new Map(posts.map((p) => [p.id, p]));
  const shown = cited(program).split(",").flatMap((id) => by.get(id) ?? []);
  const next = statementsOf(program).find((st) => /^Next\(.*"change"\s*\)\s*$/s.test(st.value));
  const word = named(hunch, names).find((w) => {
    const n = shown.filter((p) => meets(p, { label: w, words: [w] }).proof).length;
    return n > 0 && n < shown.length;
  });
  return next && word ? mergeStatements(program, `${next.name} = Next("Only people who mention ${word}", "Show only people who mention ${word}", "change")`) : program;
}

/** Where a route sits in the screen chain, so a redraw starts after the model that just failed. */
const chain_index = (a: Answered) => Math.max(0, chainOf("screen").findIndex((r) => r.model === a.model));

/** What went wrong, in words the founder can act on. A search that broke must never read as "nobody needs this". */
export function explain(e: unknown): string {
  const text = e instanceof Error ? e.message : "";
  const code = (e as { status?: number } | null)?.status;
  if (/free-model requests/.test(text)) return "The free model quota is used up for today. It resets at 00:00 UTC.";
  if (code === 401 || code === 403) return "The model provider rejected the API key. Check it in .env.";
  if (code === 402 || code === 429) return "The model provider is out of credit or over its limit. Try again later.";
  if (/fetch failed|connection error|timed? ?out|ECONN|ENOTFOUND|aborted/i.test(text)) return "Couldn't reach the search or model service. Check your connection and try again. Your idea wasn't judged.";
  return text.slice(0, 240) || "Something went wrong. Try again.";
}

/** Streams one answer as text: EVENT lines for status, receipt and posts, then OpenUI Lang. */
export function hunt(req: HuntRequest, signal?: AbortSignal): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let wrote = false;
  return new ReadableStream({
    async start(controller) {
      let last = "\n";
      const write = (s: string) => {
        if (!s) return;
        last = s[s.length - 1];
        controller.enqueue(encoder.encode(s));
      };
      // An event must start its own line, or the page would read it as part of the screen.
      const emit = (e: HuntEvent) => write(`${last === "\n" ? "" : "\n"}${EVENT}${JSON.stringify(e)}\n`);
      try {
        if (req.sample) {
          await playSample(req, write, signal);
          return controller.close();
        }
        let posts = req.posts ?? [];
        let names: string[] = [];
        if (!req.program || !req.followup) {
          emit({ t: "status", text: "Working out what people with this problem would write" });
          const p = await plan(req.hunch, signal, (l) => emit({ t: "receipt", line: l }));
          emit({ t: "plan", money: p.money, names: p.names });
          names = p.names;
          emit({ t: "status", text: "Searching Reddit and Hacker News through Monid" });
          const authors = new Map<string, string>();
          posts = await gather(p, emit, authors, signal);
          if (!posts.length) throw new Error("The searches ran, but no recent posts matched. That isn't proof nobody has the problem. Describe it the way someone stuck with it would.");
          emit({ t: "status", text: `Found ${posts.length} posts. Choosing which threads to read` });
          posts = await investigate(req.hunch, posts, emit, authors, signal);
          emit({ t: "posts", posts });
        } else if (aboutMoney(req.followup)) {
          posts = await gatherMoney(req, emit, signal);
          emit({ t: "posts", posts });
        }
        emit({ t: "build" });
        const mode: Mode = !req.program || !req.followup ? "first" : aboutMoney(req.followup) ? "money" : "edit";
        const messages = [
          { role: "system" as const, content: `${systemPrompt(mode)}\n\n${DATA_RULE}` },
          { role: "user" as const, content: userMessage(req, posts) },
        ];
        // A first answer streams to the page as it is written. A change is checked and grafted whole, then sent.
        const job = mode === "first" ? "wrote the screen in OpenUI Lang" : mode === "money" ? "wrote the money view" : "rewrote the conversations view";
        const log = (l: ReceiptLine) => emit({ t: "receipt", line: l });
        let tried = 0;
        const draw = async (skip: number) => {
          let program = "";
          let who: Answered | undefined;
          let tokens: number | undefined;
          const completion = await withModel("screen", (client, model) => client.chat.completions.create({ model, messages, stream: true, stream_options: { include_usage: true }, temperature: 0.2, ...quick(model) }, { signal }), skip, (a) => (who = a));
          try {
            for await (const chunk of completion) {
              if (chunk.usage) {
                note(chunk.model, chunk.usage);
                tokens = chunk.usage.total_tokens;
              }
              const text = chunk.choices[0]?.delta?.content;
              if (!text) continue;
              program += text;
              if (mode !== "first") continue;
              wrote = true;
              write(text);
            }
          } catch (e) {
            // A stream that breaks halfway is a failed attempt, not a failed hunt: the next model draws the screen.
            if (signal?.aborted) throw e;
            if (who) {
              log({ step: "model", provider: who.provider, endpoint: who.model, detail: `${job}: the stream broke after ${program.length} characters`, ms: who.ms, ok: false });
              tried = Math.max(tried, chain_index(who));
            }
            return null;
          }
          if (who) {
            log({ ...modelLine(job, { ...who, ms: who.ms }, tokens), ok: true });
            tried = Math.max(tried, chain_index(who));
          }
          if (mode === "first") {
            const root = withoutExtraViews(program);
            if (root) {
              program = mergeStatements(program, root);
              write("\n");
              emit({ t: "restart" });
              write(program);
            }
            return complete(program) ? program : null;
          }
          const patch = graft(req.program!, program, mode === "money" ? "money" : "talk");
          if (!patch) return null;
          const merged = mergeStatements(req.program!, patch);
          // "Show only…" that shows the same people is a question ignored.
          const narrows = /\b(only|just)\b/i.test(req.followup!);
          if (mode === "edit" && narrows && !/\bOnly\(/.test(patch)) return null;
          // "Only people who mention Jira" must be checked by the word Jira, not by looser ones.
          const word = req.followup!.match(/\bmention(?:s|ed|ing)?\s+["“']?([\p{L}\p{N}][\p{L}\p{N}.+#-]*)/iu)?.[1].replace(/[.]+$/, "").toLowerCase();
          if (mode === "edit" && word && !patch.match(/\bOnly\([^\n]*/)?.[0].toLowerCase().includes(`"${word}`)) return null;
          if (mode === "edit" && !narrows && cited(merged) === cited(req.program!)) return null;
          return complete(merged, mode) ? patch : null;
        };
        const restart = () => {
          if (wrote) write("\n");
          emit({ t: "restart" });
        };
        // A screen that fails the checks is drawn again by the next model in the chain, then the one after.
        let done = await draw(0);
        for (let i = 0; !done && i < 2; i++) {
          restart();
          log({ step: "model", endpoint: "check", detail: "that screen failed Hunch's checks, so the next model draws it", ok: false });
          done = await draw(tried + 1);
        }
        if (!done) {
          restart();
          throw new Error(mode === "first" ? "The model didn't finish the screen. The posts were found, so try again." : "These posts don't split that way, so your screen is as it was. Try another question, or a new search.");
        }
        if (mode === "first") {
          const better = suggest(await sharpen(done, posts, req.hunch, signal, log), posts, req.hunch, names);
          if (better !== done) {
            restart();
            write(better);
          }
        } else write(mode === "edit" ? await sharpen(done, posts, req.hunch, signal, log) : done);
        controller.close();
      } catch (e) {
        // The founder left: stop quietly. The hunt ran out of time: say so, since nothing else will.
        const late = (signal?.reason as { name?: string } | undefined)?.name === "TimeoutError";
        if (signal?.aborted && !late) return controller.error(e);
        if (late) {
          if (wrote) write("\n");
          emit({ t: "fail", text: "This hunt took too long, so it stopped starting new searches and model steps. Monid or the model was slow. Try again in a minute." });
          return controller.close();
        }
        if (wrote) write("\n");
        emit({ t: "fail", text: explain(e) });
        controller.close();
      }
    },
  });
}

/** The latest_posts tool behind Query("latest_posts"): this week's Reddit posts, no model call. Its runs go on the receipt too. */
export async function fresh(topic: string, signal?: AbortSignal): Promise<{ rows: Post[]; receipt: ReceiptLine[] }> {
  const receipt: ReceiptLine[] = [];
  const line = (l: ReceiptLine) => void (l.step === "run" && receipt.push(l));
  const tools = await findTools(REDDIT, line, signal);
  const { answered, posts } = await search(REDDIT, tools, topic.slice(0, 80), "week", line, new Map(), signal);
  // A search that broke must not look like a quiet week.
  if (!answered) throw new Error("The search for this week's posts couldn't run.");
  return { rows: number(posts, 12).filter((p) => !p.sameAs), receipt };
}

const hits = new Map<string, number[]>();
const RATE = Number(process.env.RATE_LIMIT ?? 12);
const HOURLY = Number(process.env.HOURLY_LIMIT ?? 8);
const DAILY = Number(process.env.DAILY_LIMIT ?? 200);
let day = { date: "", count: 0 };

/** A few hunts per caller per minute and per hour, and a daily cap for the whole server: each live hunt spends Monid and model credit. */
export function allow(ip: string, now = Date.now()): boolean {
  const today = new Date(now).toISOString().slice(0, 10);
  if (day.date !== today) day = { date: today, count: 0 };
  if (day.count >= DAILY) return false;
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.filter((t) => now - t < 60_000).length >= RATE || recent.length >= HOURLY) return false;
  recent.push(now);
  hits.set(ip, recent);
  day.count++;
  if (hits.size > 5000) hits.clear();
  return true;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Whether this server can run a live hunt, so the page can say so before the founder types. Names no keys. */
export const status = () => json({ live: modelReady() && monidReady() }, 200);

/** Fetch-style handler shared by the Vercel functions and the local dev server. */
export async function handle(request: Request, route: "hunt" | "fresh" | "status"): Promise<Response> {
  if (route === "status") return request.method === "GET" ? status() : new Response("Method not allowed", { status: 405 });
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!/^application\/json\b/i.test(request.headers.get("content-type") ?? "")) return new Response("Send JSON", { status: 415 });
  const ip = request.headers.get("x-real-ip") ?? "local";
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (route === "fresh") {
    const topic = String((body as { topic?: unknown })?.topic ?? "").trim();
    if (!topic) return json({ rows: [] });
    if ((body as { sample?: unknown }).sample === true) return json({ rows: SAMPLE.fresh });
    if (!monidReady()) return json({ rows: [] });
    if (!allow(ip)) return json({ rows: [] }, 429);
    return fresh(topic, request.signal).then((r) => json(r), (e) => json({ rows: [], error: e instanceof Error ? e.message : "The search couldn't run." }, 502));
  }
  let req: HuntRequest;
  try {
    req = parseRequest(body);
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Bad request", { status: 400 });
  }
  if (!req.sample && (!modelReady() || !monidReady())) return new Response("Live hunts are off on this server: it has no model or Monid key yet. The recorded hunt still works.", { status: 503 });
  if (!req.sample && !allow(ip)) return new Response("That's the limit of live hunts for now. Try again later, or open the recorded hunt.", { status: 429, headers: { "Retry-After": "600" } });
  // One overall deadline, under the platform's 300 seconds, so a slow provider ends in words instead of a cut stream.
  // A typo in the setting must not break every hunt: anything unreadable or out of range falls back to 270 seconds.
  const set = Number(process.env.HUNT_DEADLINE_MS);
  const deadline = AbortSignal.timeout(Number.isFinite(set) && set >= 20 && set <= 290_000 ? set : 270_000);
  return new Response(hunt(req, AbortSignal.any([request.signal, deadline])), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
