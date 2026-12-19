import { createLibrary, defineComponent, reactive, useIsStreaming, useStateField, useTriggerAction } from "@openuidev/react-lang";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { z } from "zod/v4";
import { ageDays, costQuestion, DEFAULT_WINDOW, excerpt, introduce, judge, locate, makes, meets, moneyMiss, moneyOf, moneyProof, neutral, overlap, pastQuestion, RULED_OUT, safeNote, sourceOf, threadKey, type Found, type MoneyKind, type Only as Rule, type RuledOut, type Ruling } from "../evidence";
import { GoCtx, useHunt, type ThreadState } from "./context";
import { LANES, MONEY_ASK, type Lane, type Post } from "./types";

/** Props arrive half-written while the program streams. */
const list = <T,>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v.filter((x) => x != null) : []);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "").replace(/[\s.,;:!?…-]+$/, "") + "…" : s);
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

function age(post: Post, asOf: number): string {
  const d = ageDays(post.date, asOf);
  if (d === undefined) return "date unknown";
  return d === 0 ? "today" : d === 1 ? "yesterday" : d < 60 ? `${d} days ago` : `${Math.round(d / 30)} months ago`;
}

const LANE_TITLE: Record<Lane, string> = { ask: "Worth asking", challenge: "Challenges the idea", research: "Research only" };

type ThreadProps = { post: string; lane: Lane; who: string; why: string; quote: string; tried?: string; state?: "open" | "solved" | "unclear"; question?: string };
const propsOf = (node: unknown) => {
  const p = ((node as { props?: ThreadProps })?.props ?? {}) as ThreadProps;
  return { ...p, who: neutral(p.who), why: neutral(p.why) };
};
const status = (s: ThreadState | undefined) => (s?.replied ? "Replied" : s?.copied ? "Copied" : s?.opened ? "Opened" : "");

interface Row { node: unknown; p: ThreadProps; post: Post; key: string; ruling: Ruling; also: Post[] }

/** The threads a screen may show: fetched, named once, with repeats of one announcement folded together, each judged by the app. */
function rowsOf(nodes: unknown, days: number, posts: Record<string, Post>, asOf: number, threads: Record<string, ThreadState>, only?: Rule): Row[] {
  const rows = new Map<string, Row>();
  for (const node of list(nodes as unknown[])) {
    const p = propsOf(node);
    const cited = posts[p.post];
    const post = cited?.sameAs ? posts[cited.sameAs] ?? cited : cited;
    if (!post || !p.who || rows.has(post.id)) continue;
    const key = threadKey(post);
    const also = Object.values(posts).filter((x) => x.sameAs === post.id);
    const named = { ...p, who: introduce(post, p.who), why: introduce(post, p.why) };
    rows.set(post.id, { node, p: named, post, key, also, ruling: judge(post, named, asOf, days, threads[key]?.ruledOut, only) });
  }
  // A founder reads a shortlist, not a feed. The model's order decides who is kept in each group.
  const room: Record<Lane, number> = { ask: 5, challenge: 4, research: 5 };
  return [...rows.values()].filter((r) => room[r.ruling.lane]-- > 0);
}

/** The founder's condition, read from the Inbox. Null when there is none or they lifted it. */
const OnlyCtx = createContext<{ rule: Rule; lifted: boolean } | null>(null);
/** The judged threads, shared by every view so the count, the headline and the money question always agree. */
const RowsCtx = createContext<Row[]>([]);

/** The whole sentence from the post, with the part the model pointed at marked. */
const Words = ({ found }: { found: Found }) => (
  <>“{found.text.slice(0, found.from)}<mark>{found.text.slice(found.from, found.to)}</mark>{found.text.slice(found.to)}”</>
);
const speaker = (found: Found) => (found.where === "author-reply" ? "The author, in a later reply" : found.where === "reply" ? "Someone else in the thread" : "");

/** Where a post lives and how old it is, always from the fetched record. */
function Source({ post }: { post: Post }) {
  const { asOf } = useHunt();
  return (
    <p className="source">
      <a href={post.url} target="_blank" rel="noreferrer">{post.title}</a>
      <span>{post.community} · <time dateTime={post.date} title={post.date?.slice(0, 10)}>{age(post, asOf)}</time></span>
    </p>
  );
}

const Thread = defineComponent({
  name: "Thread",
  description:
    "One fetched thread and what to do with it. Positional: post id, lane, who, why, quote, tried, state, question. The app looks up quote and tried in the post and shows the post's own words; it moves an ask to research when the facts don't support it.",
  props: z.object({
    post: z.string(),
    lane: z.enum(LANES),
    who: z.string(),
    why: z.string(),
    quote: z.string(),
    tried: z.string().optional(),
    state: z.enum(["open", "solved", "unclear"]).optional(),
    question: z.string().optional(),
  }),
  component: ({ props }) => {
    const { posts, threads, update, select } = useHunt();
    const row = useContext(RowsCtx).find((r) => r.post.id === props.post || r.also.some((a) => a.id === props.post));
    const box = useRef<HTMLTextAreaElement>(null);
    const [blocked, setBlocked] = useState(false);
    if (!row || !posts[props.post]) return null; // An id that was never fetched renders nothing.
    const { post, key, ruling, also } = row;
    const mine = threads[key] ?? {};
    const found = locate(post, props.quote);
    const tried = locate(post, props.tried);
    const draft = mine.draft ?? pastQuestion(props.question, tried?.text);
    const only = useContext(OnlyCtx);
    const fits = only && !only.lifted && ruling.lane === "ask" ? meets(post, only.rule).proof : undefined;
    const authorReplies = list(post.replies).filter((r) => r.by === "author").length;

    const copy = async () => {
      try {
        await navigator.clipboard.writeText(draft);
        setBlocked(false);
        update(key, { copied: true });
      } catch {
        setBlocked(true);
        box.current?.focus();
        box.current?.select();
      }
    };

    return (
      <article className={`thread lane-${ruling.lane}`} aria-label={row.p.who}>
        <header>
          <span className={`tag tag-${ruling.lane}`}>{LANE_TITLE[ruling.lane]}</span>
          <h3>{row.p.who}</h3>
          <p>{row.p.why}</p>
        </header>

        {ruling.why && (
          <div className="overruled">
            <p><b>{ruling.byFounder ? "Ruled out" : "Looks like a match, but"}</b> {ruling.why}</p>
            {ruling.proof && <p>“{ruling.proof}”</p>}
            {ruling.byFounder && <button type="button" onClick={() => update(key, { ruledOut: undefined })}>Undo, they are a fit</button>}
          </div>
        )}

        <blockquote>
          {found && found.where !== "title" ? <p><Words found={found} /></p> : excerpt(post) ? <p className="plain">{excerpt(post)}</p> : <p className="plain">Title only. The post has no text.</p>}
          {found && speaker(found) && <p className="where">{speaker(found)}</p>}
          <Source post={post} />
          {also.length > 0 && <p className="where">One announcement, also posted in {also.map((a, i) => <span key={a.id}>{i > 0 && ", "}<a href={a.url} target="_blank" rel="noreferrer">{a.community}</a></span>)}</p>}
        </blockquote>

        {tried && tried.text !== found?.text && <p className="tried"><b>{tried.where === "author-reply" ? "Later they added" : "Already tried"}</b> “{tried.text}”</p>}
        {fits && fits !== found?.text && <p className="tried"><b>Fits “{only!.rule.label}”</b> “{clip(fits, 200)}”</p>}
        {ruling.lane === "ask" && makes(post) && <p className="peer">They also make something themselves. Listen to them as a peer, not a buyer.</p>}

        {ruling.lane === "ask" && (
          <>
            <label className="question">
              <span>Your question</span>
              <textarea ref={box} data-draft value={draft} rows={4} onChange={(e) => update(key, { draft: e.target.value, copied: false })} />
            </label>
            <div className="actions">
              <button type="button" className="primary" onClick={copy}>{mine.copied ? "Copied" : "Copy question"}</button>
              <a className="button" href={post.url} target="_blank" rel="noreferrer" onClick={() => update(key, { opened: true })}>Open thread</a>
              <button type="button" aria-pressed={!!mine.replied} onClick={() => update(key, { replied: !mine.replied })}>{mine.replied ? "Replied ✓ (undo)" : "I replied"}</button>
              <details className="ruleout">
                <summary>Not a fit</summary>
                {(Object.keys(RULED_OUT) as RuledOut[]).map((k) => <button key={k} type="button" onClick={() => {
                  // Stay on this thread, so Undo is right where the choice was made.
                  select({ key });
                  update(key, { ruledOut: k });
                }}>{RULED_OUT[k]}</button>)}
              </details>
            </div>
            {blocked && <p className="note" role="alert">Your browser blocked copying. The question is selected: press Ctrl+C or ⌘C, then open the thread.</p>}
          </>
        )}

        <details className="read">
          <summary>
            {post.replies ? `Thread read: ${post.replies.length ? `${many(post.replies.length, "reply", "replies")} kept${authorReplies ? `, ${authorReplies} from the author` : ", none from the author"}` : "no replies yet"}` : "Replies not checked. Read the thread before you write."}
          </summary>
          {post.text && <p>{post.text}</p>}
          {list(post.replies).map((r, i) => (
            <p key={i}><b>{r.by === "author" ? "Author" : "Someone else"}:</b> {r.text}</p>
          ))}
        </details>
      </article>
    );
  },
});

const Only = defineComponent({
  name: "Only",
  description: "A condition the founder set on who to ask. `label`: the condition in a few words (\"mentions Jira\"). `words`: 1 to 6 literal words or short phrases, any of which in the author's own text shows it. The app checks every thread against them and moves the rest to research.",
  props: z.object({ label: z.string(), words: z.array(z.string()) }),
  component: () => null, // Inbox shows it, next to what it changed.
});
const ruleOf = (node: unknown): Rule | undefined => {
  const p = (node as { props?: Partial<Rule> } | undefined)?.props;
  const words = list(p?.words).map(String).filter((w) => w.trim().length > 1);
  return p?.label && words.length ? { label: p.label, words } : undefined;
};

const ORDER: Lane[] = ["ask", "challenge", "research"];

const Inbox = defineComponent({
  name: "Inbox",
  description: "The threads, sorted into worth asking, challenges the idea and research only, with the chosen one open beside the list. `days` is the age window: pass $days so Recency re-sorts the inbox with no new answer. `only` is the founder's condition, when they set one.",
  props: z.object({ threads: z.array(Thread.ref), days: z.number().optional(), only: z.optional(Only.ref) }),
  component: ({ props, renderNode }) => {
    const { asOf, threads, selection, select, seen, editSearch, setLifted } = useHunt();
    const only = useContext(OnlyCtx);
    const rows = useContext(RowsCtx);
    const streaming = useIsStreaming();
    const days = Number(props.days) || DEFAULT_WINDOW;
    const detail = useRef<HTMLDivElement>(null);

    const groups = ORDER.map((lane) => ({ lane, rows: rows.filter((r) => r.ruling.lane === lane) }));
    const asking = groups[0].rows;
    const open = rows.find((r) => r.key === selection?.key) ?? asking[0];
    const wider = [30, 90].filter((d) => d > days).map((d) => ({ d, n: rows.filter((r) => judge(r.post, r.p, asOf, d, threads[r.key]?.ruledOut, only?.lifted ? undefined : only?.rule).lane === "ask").length })).find((w) => w.n > 0);

    if (!rows.length) return streaming ? null : <p className="none">None of these posts match the idea closely enough to show. Try describing the problem the way someone stuck with it would.</p>;

    const left = rows.filter((r) => r.ruling.unmet);
    return (
      <>
      {only && (
        <p className="only">
          {only.lifted ? (
            <>Showing everyone, not only “{only.rule.label}”. <button type="button" onClick={() => setLifted(null)}>Apply it again</button></>
          ) : (
            <><b>Only “{only.rule.label}”.</b> {left.length ? `${left.map((r) => r.p.who).join("; ")} left the shortlist.` : "Nobody left the shortlist."} <button type="button" onClick={() => setLifted(only.rule.label)}>Show everyone</button></>
          )}
        </p>
      )}
      <section className="inbox">
        <div className="detail" ref={detail} tabIndex={-1}>
          {open && renderNode(open.node)}
          {!open && !streaming && (
            <div className="empty">
              <h3>{only && !only.lifted && left.length ? `Nobody to ask who fits “${only.rule.label}”` : `Nobody to ask in the last ${days} days`}</h3>
              <p>
                {wider ? `${many(wider.n, "person", "people")} would qualify with a ${wider.d}-day window. Older threads are less likely to get an answer.` : "The threads below share the idea's words but not its problem. That is worth knowing before you build."}
              </p>
              {groups[1].rows[0] && <p>Strongest challenge: <b>{groups[1].rows[0].p.why}</b></p>}
              <button type="button" onClick={editSearch}>Describe the problem differently</button>
            </div>
          )}
        </div>
        <nav className="rows" aria-label="Threads">
          {groups.filter((g) => g.rows.length).map((g) => (
            <div key={g.lane} className={`group group-${g.lane}`}>
              <h3>{LANE_TITLE[g.lane]} <span>{g.rows.length}</span></h3>
              <ul>
                {g.rows.map((r) => (
                  <li key={r.key}>
                    <button
                      type="button"
                      aria-current={open?.key === r.key ? "true" : undefined}
                      onClick={() => {
                        select({ key: r.key });
                        const el = detail.current;
                        if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" });
                        el?.focus({ preventScroll: true });
                      }}
                    >
                      <b>{r.p.who}</b>
                      <span>{r.ruling.why ?? clip(r.p.why, 110)}</span>
                      <small>
                        {r.post.community} · {age(r.post, asOf)}
                        {seen && !seen.has(r.key) && <em className="new">New since last time</em>}
                        {status(threads[r.key]) && <em>{status(threads[r.key])}</em>}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </section>
      </>
    );
  },
});

const Recency = defineComponent({
  name: "Recency",
  description: "How recent a thread must be to count as worth asking. Bind `days` to $days, declared as $days = 14.",
  props: z.object({ days: reactive(z.number()) }),
  component: ({ props }) => {
    const field = useStateField("days", props.days);
    const value = Number(field.value) || DEFAULT_WINDOW;
    return (
      <div className="recency" role="group" aria-label="How recent a thread must be to ask">
        <span>Ask only about posts from the last</span>
        {[14, 30, 90].map((d) => (
          <button key={d} type="button" aria-pressed={value === d} onClick={() => field.setValue(d)}>{d} days</button>
        ))}
      </div>
    );
  },
});

const Decision = defineComponent({
  name: "Decision",
  description: "The next decision, from the threads only. `post`: the ask thread the headline is about, or \"\". `headline`: what to do next, under 12 words. `because`: one sentence. `unknown`: the one thing the threads can't tell.",
  props: z.object({ post: z.string(), headline: z.string(), because: z.string(), unknown: z.string() }),
  component: ({ props }) => {
    const rows = useContext(RowsCtx);
    const streaming = useIsStreaming();
    const asking = rows.filter((r) => r.ruling.lane === "ask");
    const about = rows.find((r) => r.post.id === props.post);
    // The model wrote its headline before the app's checks and the founder's corrections. When its pick no longer stands, the headline moves too.
    const mixed = about && rows.some((r) => r !== about && overlap(props.headline, r.p.who) > overlap(props.headline, about.p.who));
    const stands = streaming || (about ? about.ruling.lane === "ask" && !mixed : !asking.length);
    const intro = (t: string) => (about ? introduce(about.post, neutral(t)) : neutral(t));
    const gone = !stands && !mixed && !about?.ruling.unmet && about?.ruling.why ? `The first pick didn't hold up. ${about.ruling.why}` : "";
    return (
      <header className="decision">
        <h2>{stands ? intro(props.headline) : asking.length ? `Start with: ${asking[0].p.who}` : "Nobody here is ready to be asked yet"}</h2>
        <p>{stands ? intro(props.because) : asking.length ? `${asking[0].p.why} ${gone}` : gone || neutral(props.because)}</p>
        {props.unknown && <p className="unknown"><b>Still unknown</b> {neutral(props.unknown)}</p>}
      </header>
    );
  },
});

const Proof = defineComponent({
  name: "Proof",
  description: "One piece of evidence about money: the post id, the exact words that state it, and a short note. The app drops it when those words are not in the post or don't mention money.",
  props: z.object({ post: z.string(), quote: z.string(), note: z.string() }),
  component: () => null, // Money lays these out, because each list has its own check.
});

type ProofProps = { post: string; quote: string; note: string };
const MONEY: { kind: MoneyKind; title: string; none: string }[] = [
  { kind: "budget", title: "Says they would pay", none: "No explicit budget found in these results." },
  { kind: "spend", title: "Already pays for something", none: "Nobody says what they pay today." },
  { kind: "free", title: "What they could use instead", none: "No alternative named in these results." },
];

const Money = defineComponent({
  name: "Money",
  description: "What the posts say about paying: explicit budgets, what people pay today, the free options to beat, what is still missing, and the one question that would find out. The app re-checks each Proof and shows what each person worth asking has said about money.",
  props: z.object({ budget: z.array(Proof.ref), spend: z.array(Proof.ref), free: z.array(Proof.ref), gap: z.string(), question: z.string() }),
  component: ({ props }) => {
    const { posts, threads, update, selection, select } = useHunt();
    const rows = useContext(RowsCtx);
    const go = useContext(GoCtx);
    const streaming = useIsStreaming();
    const [copied, setCopied] = useState(false);

    const cited = new Set<string>();
    const proofs = MONEY.flatMap((m) =>
      list(props[m.kind] as unknown[]).flatMap((n) => {
        const p = ((n as { props?: ProofProps })?.props ?? {}) as ProofProps;
        const own = sourceOf(posts, p.post, p.quote);
        const post = own?.sameAs ? posts[own.sameAs] ?? own : own;
        const proof = post && moneyProof(post, p.quote, m.kind);
        const miss = post && !proof ? moneyMiss(post, p.quote, m.kind) : undefined;
        const words = proof || miss;
        if (!post || !words || cited.has(post.id + words.text)) return [];
        cited.add(post.id + words.text);
        // A note was written for the list it was put in, so it goes when the words belong in another one.
        return [{ post, words, kind: proof ? proof.kind : null, why: miss?.why, note: proof?.kind === m.kind ? neutral(safeNote(p.note, proof.text)) : "" }];
      }),
    );
    const groups = MONEY.map((m) => ({ ...m, items: proofs.filter((p) => p.kind === m.kind) }));
    const asking = rows.filter((r) => r.ruling.lane === "ask").map((r) => ({ ...r, said: moneyOf(r.post) }));
    const told = new Set(asking.map((a) => a.said?.text));
    const misses = proofs.filter((p) => p.why && !told.has(p.words.text));
    const willing = new Set([...groups[0].items.map((i) => i.post.id), ...asking.filter((a) => a.said?.kind === "budget").map((a) => a.post.id)]).size;

    const question = costQuestion(props.question);
    const target = asking.find((a) => a.key === selection?.key) ?? asking[0];
    const current = target ? threads[target.key]?.draft ?? pastQuestion(target.p.question, locate(target.post, target.p.tried)?.text) : "";
    const added = current.includes(question);

    return (
      <section className="money">
        <header className="decision">
          <h2>{willing ? `${many(willing, "person", "people")} here ${willing === 1 ? "says" : "say"} they would pay` : "Nobody here has said they would pay"}</h2>
          <p>
            {asking.length ? `You still have ${many(asking.length, "person", "people")} worth learning from. ` : ""}
            {willing ? "Read the words before you trust them. Saying it is not buying it." : "No explicit budget found in these results. That is not a no. It means you have to ask."}
          </p>
        </header>

        {asking.length > 0 && (
          <section className="shift">
            <h3>The same people, asked about money</h3>
            <ul>
              {asking.map((a) => (
                <li key={a.key}>
                  <button type="button" aria-pressed={target?.key === a.key} onClick={() => select({ key: a.key })}>
                    <b>{a.p.who}</b>
                    <span className="was">Worth asking</span>
                    <span className={`now now-${a.said?.kind ?? "none"}`}>{a.said?.kind === "budget" ? "Says they would pay" : a.said?.kind === "spend" ? "Pays for something nearby" : a.said ? "Spends time on it, no money mentioned" : "Hasn't mentioned money"}</span>
                    {a.said && <q>{a.said.text}</q>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="ledger">
          {groups.filter((g) => g.items.length).map((g) => (
            <section key={g.kind} className={`col col-${g.kind}`}>
              <h3>{g.title} <span>{g.items.length}</span></h3>
              {(
                <ul>
                  {g.items.map((i) => (
                    <li key={i.post.id + i.words.text}>
                      <p className="words"><Words found={i.words} /></p>
                      {speaker(i.words) && <p className="where">{speaker(i.words)}</p>}
                      {i.note && <p>{i.note}</p>}
                      <Source post={i.post} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
        {!streaming && groups.some((g) => !g.items.length) && <p className="none">{groups.filter((g) => !g.items.length).map((g) => g.none).join(" ")}</p>}

        {props.gap && <p className="unknown"><b>Still unknown</b> {neutral(props.gap)}</p>}
        <div className="ask-money">
          <p><b>Ask what it costs, not what they'd pay</b> {question}</p>
          <div className="actions">
            {target ? (
              <button
                type="button"
                className="primary"
                disabled={streaming}
                onClick={() => {
                  if (!added) update(target.key, { draft: `${current.trim()} ${question}`.trim(), copied: false });
                  select({ key: target.key });
                  go("talk");
                  setTimeout(() => {
                    const box = document.querySelector<HTMLTextAreaElement>("[data-draft]");
                    box?.focus();
                    box?.setSelectionRange(box.value.length, box.value.length);
                  }, 60);
                }}
              >
                {added ? "Already in my question. Go back to it" : `Add to my question for: ${clip(target.p.who, 44)}`}
              </button>
            ) : (
              <button type="button" className="primary" onClick={() => navigator.clipboard.writeText(question).then(() => setCopied(true), () => {})}>{copied ? "Copied" : "Copy this question"}</button>
            )}
            <button type="button" onClick={() => go("talk")}>Back to conversations</button>
          </div>
        </div>
        {misses.length > 0 && (
          <section className="misses">
            <h3>Looks like money, but doesn't count <span>{misses.length}</span></h3>
            <ul>
              {misses.map((i) => (
                <li key={i.post.id + i.words.text}>
                  <p className="words"><Words found={i.words} /></p>
                  <p className="why">{i.why}</p>
                  <Source post={i.post} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>
    );
  },
});

const View = defineComponent({
  name: "View",
  description: "One way of looking at the evidence. It shows only while `value` equals its id. Bind `value` to $view. Use \"talk\" for conversations and \"money\" for the question of charging.",
  props: z.object({ id: z.string(), value: reactive(z.string()), blocks: z.array(z.union([Decision.ref, Recency.ref, Inbox.ref, Money.ref])) }),
  component: ({ props, renderNode }) => {
    const field = useStateField("view", props.value);
    const on = (field.value ?? "talk") === props.id;
    return (
      <GoCtx.Provider value={(v) => field.setValue(v)}>
        <div className="view" data-view={props.id} hidden={!on} tabIndex={-1} role="tabpanel" aria-labelledby={`lens-${props.id}`}>
          {on && renderNode(list(props.blocks))}
        </div>
      </GoCtx.Provider>
    );
  },
});

const Lens = defineComponent({
  name: "Lens",
  description: "A question the founder can put to the same evidence. `id` is the View it opens. `ask` is sent back when that view doesn't exist yet.",
  props: z.object({ id: z.string(), label: z.string(), ask: z.string() }),
  component: () => null, // Lenses lays these out as tabs.
});

const Lenses = defineComponent({
  name: "Lenses",
  description: "The questions at the top of the screen. Bind `value` to $view. Choosing one opens its View, or asks for it once and keeps it.",
  props: z.object({ value: reactive(z.string()), items: z.array(Lens.ref) }),
  component: ({ props }) => {
    const field = useStateField("view", props.value);
    const { views, busy, asks } = useHunt();
    const trigger = useTriggerAction();
    const streaming = useIsStreaming();
    const given = list(props.items as unknown[]).map((n) => ((n as { props?: { id: string; label: string; ask: string } })?.props ?? {}) as { id: string; label: string; ask: string });
    const items = [
      ...given.filter((l) => l.id !== "money"),
      ...(streaming && !given.some((l) => l.id === "money") ? [] : [{ id: "money", label: MONEY_ASK, ask: MONEY_ASK }]),
    ].filter((l) => l.id && l.label && (views.has(l.id) || streaming || !asks || asks.includes(l.ask)));
    return (
      <div className="lenses" role="tablist" aria-label="Ask this evidence a question">
        {items.map((l) => (
          <button
            key={l.id}
            id={`lens-${l.id}`}
            type="button"
            role="tab"
            aria-selected={(field.value ?? "talk") === l.id}
            disabled={(streaming || busy) && !views.has(l.id)}
            onClick={() => (views.has(l.id) ? field.setValue(l.id) : trigger(l.ask))}
          >
            {l.label}
          </button>
        ))}
      </div>
    );
  },
});

const Next = defineComponent({
  name: "Next",
  description: "One next move. kind \"change\": `ask` changes this screen from the posts already found. kind \"search\": `ask` is a new idea to hunt.",
  props: z.object({ label: z.string(), ask: z.string(), kind: z.enum(["change", "search"]) }),
  component: ({ props }) => {
    const { busy, asks, search } = useHunt();
    const trigger = useTriggerAction();
    const streaming = useIsStreaming();
    // A recording can only answer what was recorded, so it never offers more.
    if (asks && (props.kind === "search" || !asks.includes(props.ask))) return null;
    return (
      <button type="button" className={`next next-${props.kind}`} disabled={streaming || busy} onClick={() => (props.kind === "search" ? search(props.ask) : trigger(props.ask))}>
        {props.label}
      </button>
    );
  },
});

const NextSteps = defineComponent({
  name: "NextSteps",
  description: "Two next moves: one that changes this screen and one new search.",
  props: z.object({ items: z.array(Next.ref) }),
  component: ({ props, renderNode }) => <nav className="nexts" aria-label="Next moves">{renderNode(list(props.items))}</nav>,
});

const Fresh = defineComponent({
  name: "Fresh",
  description:
    "This week's Reddit posts on the idea, fetched from the user's browser. Pass the rows of a Query: latest = Query(\"latest_posts\", {topic: \"<short search words>\"}, {rows: []}) then Fresh(latest.rows).",
  props: z.object({ rows: z.array(z.any()) }),
  component: ({ props }) => {
    const { posts, asOf, seen } = useHunt();
    const shown = new Set(Object.values(posts).map(threadKey));
    const rows = list(props.rows as Post[]).filter((r) => r && r.url && r.title && !shown.has(threadKey(r)));
    if (!rows.length) return null;
    return (
      <details className="fresh">
        <summary>Latest Reddit posts, not sorted or checked ({Math.min(rows.length, 6)})</summary>
        <ul>
          {rows.slice(0, 6).map((r) => (
            <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{clip(r.title, 100)}</a> <span>{r.community} · {age(r, asOf)}</span>{seen && !seen.has(threadKey(r)) && <em className="new">New since last time</em>}</li>
          ))}
        </ul>
      </details>
    );
  },
});

const Hunt = defineComponent({
  name: "Hunt",
  description: "The whole answer: Lenses first, then each View, then Fresh and NextSteps.",
  props: z.object({ idea: z.string(), blocks: z.array(z.union([Lenses.ref, View.ref, Fresh.ref, NextSteps.ref])) }),
  component: ({ props, renderNode }) => {
    const { posts, asOf, threads, lifted } = useHunt();
    const kids = (v: unknown) => list(v as unknown[]) as { typeName?: string; props?: Record<string, unknown> }[];
    const inbox = kids(props.blocks).filter((b) => b.typeName === "View").flatMap((v) => kids(v.props?.blocks)).find((b) => b.typeName === "Inbox");
    const rule = ruleOf(inbox?.props?.only);
    const only = rule ? { rule, lifted: lifted === rule.label } : null;
    const rows = rowsOf(inbox?.props?.threads, Number(inbox?.props?.days) || DEFAULT_WINDOW, posts, asOf, threads, only?.lifted ? undefined : only?.rule);
    return <OnlyCtx.Provider value={only}><RowsCtx.Provider value={rows}><div className="hunt">{renderNode(list(props.blocks))}</div></RowsCtx.Provider></OnlyCtx.Provider>;
  },
});

export const library = createLibrary({
  root: "Hunt",
  components: [Hunt, Lenses, Lens, View, Decision, Recency, Inbox, Only, Thread, Money, Proof, Fresh, NextSteps, Next],
});
