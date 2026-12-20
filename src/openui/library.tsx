import { createLibrary, defineComponent, reactive, useIsStreaming, useStateField, useTriggerAction } from "@openuidev/react-lang";
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties } from "react";
import { z } from "zod/v4";
import { ageDays, backs, rejects, says, costQuestion, DEFAULT_WINDOW, excerpt, introduce, judge, locate, makes, meets, named, probe, toolLines, unbacked, moneyMiss, moneyOf, moneyProof, neutral, overlap, pastQuestion, RULED_OUT, safeNote, sourceOf, threadKey, type Found, type MoneyKind, type Only as Rule, type RuledOut, type Ruling } from "../evidence";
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
/** The founder's idea, so the screen can keep their premise apart from what the threads say. */
const IdeaCtx = createContext("");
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
      {post.via && <span className="via" title="The Monid tool that returned this post">via Monid · {post.via}</span>}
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
            {mine.kept !== undefined && mine.kept !== draft && (
              <p className="kept">Hunch's question replaced yours. <button type="button" onClick={() => update(key, { draft: mine.kept, kept: undefined, copied: false })}>Put my earlier question back</button></p>
            )}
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
            {post.replies ? `Thread read: ${post.replies.length ? `${many(post.replies.length, "reply", "replies")} kept${authorReplies ? `, ${authorReplies} from the author` : ", none from the author"}` : "no replies yet"}` : "Replies not checked. Read the thread before you write."}{post.repliesVia ? `, via Monid · ${post.repliesVia}` : ""}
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

/** The part of the thread the model pointed at, in the author's words. */
const pointed = (r: Row) => {
  const f = locate(r.post, r.p.quote);
  return f && f.where !== "title" ? f.text.slice(f.from, f.to) : "";
};

/**
 * A condition that leaves nobody to ask. Each person is checked in front of the founder, with what their words name
 * instead, then one question about their workflow that never names the founder's answer. Their own draft stays until they take it.
 */
function Verdict({ left, term, label, wider }: { left: Row[]; term: string; label: string; wider?: { d: number; n: number } }) {
  const { threads, update, select, setLifted } = useHunt();
  const [pick, setPick] = useState(left[0].key);
  const row = left.find((r) => r.key === pick) ?? left[0];
  const [q, setQ] = useState(() => probe(pointed(row)));
  useEffect(() => setQ(probe(pointed(row))), [row.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = threads[row.key]?.draft ?? pastQuestion(row.p.question, locate(row.post, row.p.tried)?.text);

  return (
    <div className="verdict">
      <ol className="checked" aria-label={`Who moved, and why`}>
        {left.map((r, i) => {
          const named = toolLines(r.post, [term])[0];
          return (
            <li key={r.key} style={{ "--i": i } as CSSProperties}>
              <a className="who" href={r.post.url} target="_blank" rel="noreferrer">{r.p.who}</a>
              {r.ruling.proof
                ? <span className="miss">They wrote against {term}, so it moved to research: <q>{clip(r.ruling.proof, 160)}</q></span>
                : <span className="miss">No “{term}” in the post or the writer's replies, so it moved to research.</span>}
              {named ? <q className="instead"><b>Mentions {named.name}</b> “{clip(named.sentence, 140)}”</q> : <span className="instead">Mentions no tool in their own words.</span>}
            </li>
          );
        })}
      </ol>
      {wider && <p className="note">{many(wider.n, "person", "people")} would fit with a {wider.d}-day window. Older threads are less likely to answer.</p>}
      <div className="probe">
        <h3>Ask about their current workflow</h3>
        <p>They still describe the problem. Ask one of them where the work goes today, without naming {term}, and let them name their own tools.</p>
        <div className="pick" role="radiogroup" aria-label="Who to ask">
          {left.map((r) => (
            <button key={r.key} type="button" role="radio" aria-checked={r.key === row.key} onClick={() => setPick(r.key)}>{r.p.who}</button>
          ))}
        </div>
        <label className="question">
          <span>Question for {row.p.who}</span>
          <textarea value={q} rows={3} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={!q.trim()}
            onClick={() => {
              update(row.key, { draft: q.trim(), kept: current, copied: false });
              setLifted(label);
              select({ key: row.key });
            }}
          >
            Ask {clip(row.p.who, 36)} this
          </button>
          <button type="button" onClick={() => setLifted(label)}>Show everyone</button>
        </div>
        <p className="note">Your current question for them stays until you choose this one.</p>
      </div>
    </div>
  );
}

/**
 * The research note a founder takes away: what the threads show, what the idea still assumes, who to ask and with what question.
 * Built from the judged rows and the founder's own drafts, never from the model's prose.
 */
function researchNote(idea: string, rows: Row[], days: number, asOf: number, threads: Record<string, ThreadState>, term: string | undefined, lifted: boolean): string {
  const asking = rows.filter((r) => r.ruling.lane === "ask");
  const left = rows.filter((r) => r.ruling.unmet);
  const pool = [...asking, ...left];
  const challenges = rows.filter((r) => r.ruling.lane === "challenge");
  const draft = (r: Row) => threads[r.key]?.draft ?? pastQuestion(r.p.question, locate(r.post, r.p.tried)?.text);
  const quote = (r: Row) => pointed(r) || clip(excerpt(r.post), 160);
  const day = new Date(asOf).toISOString().slice(0, 10);
  const backed = term ? pool.filter((r) => backs(r.post, term)).length : 0;
  const lines = [
    `Hunch research note: ${idea}`,
    `Scope: these results only, posts from the last ${days} days, as of ${day}. Quotes are the writers' own words.`,
    "",
    `Problem: ${many(pool.length, "post")} describe it in the writer's own words.`,
    ...(term && pool.length ? [`Unresolved premise: ${term}. ${backed} of ${pool.length} mention it${pool.some((r) => rejects(r.post, term)) ? `, ${pool.filter((r) => rejects(r.post, term)).length} wrote against it` : ""}. A mention is not a request.`] : []),
    ...(left.length && !lifted ? [`After the ${term ?? "founder's"} check, ${many(left.length, "post")} moved to research and nobody is left to ask on that condition.`] : []),
    "",
    "Evidence:",
    ...pool.map((r) => `- ${r.p.who}: “${quote(r)}” ${r.post.url}${r.post.via ? ` (fetched through Monid: ${r.post.via})` : ""}`),
    ...(challenges.length ? ["", "Challenges:", ...challenges.map((r) => `- ${r.p.who}: “${quote(r)}” ${r.post.url}`)] : []),
    "",
    ...(pool[0] ? [`Next question, for ${pool[0].p.who}:`, draft(pool[0]) || "(write one)", pool[0].post.url] : ["Next question: none yet. Describe the problem the way someone stuck with it would."]),
  ];
  return lines.join("\n");
}

function ResearchNote({ rows, days }: { rows: Row[]; days: number }) {
  const { asOf, threads, lifted, names } = useHunt();
  const idea = useContext(IdeaCtx);
  const only = useContext(OnlyCtx);
  const [state, setState] = useState<"" | "copied" | "blocked">("");
  const [text, setText] = useState("");
  const term = only?.rule.words[0] ?? named(idea, names)[0];
  if (!rows.length) return null;
  return (
    <div className="note-out">
      <button
        type="button"
        onClick={() => {
          const t = researchNote(idea, rows, days, asOf, threads, term, !!lifted);
          setText(t);
          navigator.clipboard.writeText(t).then(() => setState("copied"), () => setState("blocked"));
        }}
      >
        {state === "copied" ? "Research note copied" : "Copy research note"}
      </button>
      {state === "blocked" && <textarea readOnly value={text} rows={8} aria-label="Research note" onFocus={(e) => e.currentTarget.select()} autoFocus />}
    </div>
  );
}

const ORDER: Lane[] = ["ask", "challenge", "research"];

const Inbox = defineComponent({
  name: "Inbox",
  description: "The threads, sorted into worth asking, challenges the idea and research only, with the chosen one open beside the list. `days` is the age window: pass $days so Recency re-sorts the inbox with no new answer. `only` is the founder's condition, when they set one.",
  props: z.object({ threads: z.array(Thread.ref), days: z.number().optional(), only: z.optional(Only.ref) }),
  component: ({ props, renderNode }) => {
    const { asOf, threads, selection, select, seen, editSearch, setLifted, names } = useHunt();
    const only = useContext(OnlyCtx);
    const rows = useContext(RowsCtx);
    const streaming = useIsStreaming();
    const days = Number(props.days) || DEFAULT_WINDOW;
    const detail = useRef<HTMLDivElement>(null);

    const groups = ORDER.map((lane) => ({ lane, rows: rows.filter((r) => r.ruling.lane === lane) }));
    const asking = groups[0].rows;
    const left = rows.filter((r) => r.ruling.unmet);
    const idea = useContext(IdeaCtx);
    // When the founder's condition empties the shortlist, the result is the answer: it stays in front until they open a thread.
    const zero = !streaming && !!only && !only.lifted && !asking.length && left.length > 0;
    const [picked, setPicked] = useState<string | null>(null);
    useEffect(() => setPicked(null), [zero]);
    const open = zero && !picked ? undefined : rows.find((r) => r.key === (zero ? picked : selection?.key)) ?? asking[0];
    const wider = [30, 90].filter((d) => d > days).map((d) => ({ d, n: rows.filter((r) => judge(r.post, r.p, asOf, d, threads[r.key]?.ruledOut, only?.lifted ? undefined : only?.rule).lane === "ask").length })).find((w) => w.n > 0);
    // The Decision above already counts a condition on something the idea names, with its own switch.
    const counted = !!only && named(idea, names).some((w) => only.rule.words.some((x) => x.toLowerCase() === w.toLowerCase()));

    if (!rows.length) return streaming ? null : <p className="none">None of these posts match the idea closely enough to show. Try describing the problem the way someone stuck with it would.</p>;

    return (
      <>
      {only && !counted && (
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
          {zero && picked && <button type="button" className="back" onClick={() => setPicked(null)}>Back to the {only!.rule.words[0]} check</button>}
          {open && renderNode(open.node)}
          {zero && !picked && <Verdict left={left} term={only!.rule.words[0]} label={only!.rule.label} wider={wider} />}
          {!open && !zero && !streaming && (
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
                        if (zero) setPicked(r.key);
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
          <ResearchNote rows={rows} days={days} />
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

    // Evidence that the problem exists is not evidence that the founder's answer is wanted. The idea's named part is counted on its own.
    const idea = useContext(IdeaCtx);
    const only = useContext(OnlyCtx);
    const { asks, busy, setLifted, names } = useHunt();
    const trigger = useTriggerAction();
    const left = rows.filter((r) => r.ruling.unmet);
    const pool = [...asking, ...left];
    const named_ = named(idea, names);
    const term = only?.rule.words[0] ?? named_[0];
    const backed = term ? pool.filter((r) => backs(r.post, term)).length : 0;
    // "We stopped using Jira" names it, but against the idea. It never counts as a mention, and the screen says so.
    const against = term ? pool.filter((r) => rejects(r.post, term)).length : 0;
    const zero = !streaming && !!only && !only.lifted && !asking.length && left.length > 0;
    const claim = stands && pool.length ? unbacked(`${props.headline} ${props.because}`, idea, pool.map((r) => r.post), names) : undefined;
    // While the answer streams its rows are not judged yet, so a line naming the idea's own tool waits until they are.
    const early = (t: string) => streaming && named_.some((w) => says(t, w));
    const check = term ? `Show only people who mention ${term}` : "";
    const offer = !only && !!term && pool.length > 0 && (!asks || asks.includes(check));
    const posts = (n: number) => many(n, "post");
    const fit = only && !/^mention/i.test(only.rule.label) ? `fit “${only.rule.label}”` : `mention ${term}`;
    const relisted = !streaming && !!only?.lifted && !!term && !backed && asking.length > 0;
    const unknownNames = props.unknown && term && named_.some((w) => says(props.unknown, w)) && !backed;

    const headline = zero
      ? `None of the ${pool.length} mentions ${term}, so ${pool.length === 1 ? "it moved" : "all " + pool.length + " moved"} to research`
      : relisted ? `Ask how their work goes today, not about ${term}`
      : stands ? (early(props.headline) || (claim && says(props.headline, claim)) ? "Ask the people who describe the problem" : intro(props.headline))
      : asking.length ? `Start with: ${asking[0].p.who}` : "Nobody here is ready to be asked yet";
    const because = zero
      ? `The problem is real in these ${posts(pool.length)}. ${term} is unconfirmed: ${against ? `${against === 1 ? "one writer" : `${against} writers`} turned against it, and nobody else names it` : "none of the writers names it"}. That covers these results, not everyone.`
      : relisted ? `None of these ${posts(asking.length)} mentions ${term}, and each still describes the problem. Let them tell you where the work goes.`
      : stands ? (early(props.because) ? "" : claim ? `${posts(pool.length)} describe the problem in the writer's own words. None of the ${pool.length} mentions ${claim}.` : intro(props.because))
      : asking.length ? `${asking[0].p.why} ${gone}` : gone || neutral(props.because);
    const unknown = unknownNames ? `Where does this work go for them today?` : props.unknown && !early(props.unknown) ? neutral(props.unknown) : "";

    return (
      <header className={`decision${zero ? " is-zero" : ""}`}>
        {/* The signature moment, set in type: the shortlist that was, struck, and what is left. */}
        {zero && <p className="tally" aria-hidden><s>{left.length}</s><b>0</b></p>}
        <div className="decision-text">
        <h2>{headline}</h2>
        {because ? <p>{because}</p> : streaming && <p className="pending">Checking the answer against the threads…</p>}
        </div>
        {term && pool.length > 0 && !streaming && (
          <div className={`premise${zero ? " is-on" : ""}`} role="group" aria-label={`${term} fit`}>
            {offer ? (
              <>
                <p>Your idea adds <b>{term}</b>. Test it against their words:</p>
                <button type="button" className="test" disabled={busy} onClick={() => trigger(check)}>
                  Check {term} fit <span>{backed} of {pool.length} {backed === 1 ? `mentions` : `mention`} it{against ? `, ${against} against` : ""}</span>
                </button>
              </>
            ) : zero ? (
              <>
                <p><b className="count">{backed} of {pool.length}</b> {fit}, so nobody is left to ask on this condition.</p>
                <button type="button" onClick={() => setLifted(only!.rule.label)}>Show everyone</button>
              </>
            ) : only ? (
              <>
                <p>{only.lifted ? "Showing everyone. " : ""}{term} fit: <b>{backed} of {pool.length}</b> {fit}.</p>
                {only.lifted && <button type="button" onClick={() => setLifted(null)}>Check {term} fit again</button>}
              </>
            ) : (
              <p>{term}: <b>{backed} of {pool.length}</b> {backed === 1 ? "mentions" : "mention"} it{against ? `, ${against} wrote against it` : ""}. A mention is not a request.</p>
            )}
          </div>
        )}
        {unknown && <p className="unknown"><b>Still unknown</b> {unknown}</p>}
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
    // Someone who already put a number on it has answered the cost question, so it goes to someone who hasn't.
    const target = asking.find((a) => a.key === selection?.key) ?? asking.find((a) => !a.said) ?? asking[0];
    const current = target ? threads[target.key]?.draft ?? pastQuestion(target.p.question, locate(target.post, target.p.tried)?.text) : "";
    const added = current.trim() === question;
    const answered = target?.said && !added ? target.said : undefined;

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
            {answered ? (
              <p className="told"><b>{clip(target!.p.who, 44)} already put a number on it</b> “{clip(answered.text, 160)}” Ask them what you can't read here instead, or pick someone who hasn't said.</p>
            ) : target ? (
              <button
                type="button"
                className="primary"
                disabled={streaming}
                onClick={() => {
                  // One question at a time: this replaces their draft, which stays one click away.
                  if (!added) update(target.key, { draft: question, kept: current, copied: false });
                  select({ key: target.key });
                  go("talk");
                  setTimeout(() => {
                    const box = document.querySelector<HTMLTextAreaElement>("[data-draft]");
                    box?.focus();
                    box?.setSelectionRange(box.value.length, box.value.length);
                  }, 60);
                }}
              >
                {added ? "That's your question now. Go back to it" : `Ask this instead, for: ${clip(target.p.who, 44)}`}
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
      <div
        className="lenses"
        role="tablist"
        aria-label="Ask this evidence a question"
        onKeyDown={(e) => {
          // Arrows move between tabs; Enter or Space opens one. Focus alone never starts a search, which can cost money.
          const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]:not(:disabled)")];
          const at = tabs.indexOf(document.activeElement as HTMLButtonElement);
          const to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
          if (to === null || at < 0 || !tabs.length) return;
          e.preventDefault();
          tabs[(to + tabs.length) % tabs.length].focus();
        }}
      >
        {items.map((l) => (
          <button
            key={l.id}
            id={`lens-${l.id}`}
            type="button"
            role="tab"
            tabIndex={(field.value ?? "talk") === l.id ? 0 : -1}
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
    return <IdeaCtx.Provider value={props.idea ?? ""}><OnlyCtx.Provider value={only}><RowsCtx.Provider value={rows}><div className="hunt">{renderNode(list(props.blocks))}</div></RowsCtx.Provider></OnlyCtx.Provider></IdeaCtx.Provider>;
  },
});

export const library = createLibrary({
  root: "Hunt",
  components: [Hunt, Lenses, Lens, View, Decision, Recency, Inbox, Only, Thread, Money, Proof, Fresh, NextSteps, Next],
});
