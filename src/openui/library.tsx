import { createLibrary, defineComponent, reactive, useIsStreaming, useStateField, useTriggerAction } from "@openuidev/react-lang";
import { useState } from "react";
import { z } from "zod/v4";
import { INTENTS, type Intent, type Post } from "./types";
import { useHunt } from "./context";

/** Props arrive half-written while the program streams. */
const list = <T,>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v.filter((x) => x != null) : []);
const ago = (iso?: string) => {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (!Number.isFinite(days) || days < 0) return "";
  return days === 0 ? "today" : days === 1 ? "yesterday" : days < 30 ? `${days} days ago` : days < 365 ? `${Math.floor(days / 30)} mo ago` : `${Math.floor(days / 365)} yr ago`;
};
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "").replace(/[\s.,;:!?…-]+$/, "") + "…" : s);

export const INTENT_LABEL: Record<Intent, string> = {
  "asking-for-tool": "Asking for a tool",
  "would-pay": "Would pay",
  "has-workaround": "Has a workaround",
  venting: "Venting",
};

/** A quote and its link, always read from the fetched post, never from the model. */
function Quote({ post }: { post: Post }) {
  const text = post.text && post.text !== post.title ? post.text : "";
  return (
    <blockquote className="quote">
      <a href={post.url} target="_blank" rel="noreferrer" className="quote-title">{post.title}</a>
      {text && <p>{clip(text, 260)}</p>}
      <footer>
        <span className={`src src-${post.source}`}>{post.source === "hn" ? "Hacker News" : post.community}</span>
        {post.author && <span>{post.author}</span>}
        <span>{ago(post.date)}</span>
        {post.score != null && <span>{post.score} points</span>}
        {post.comments != null && <span>{post.comments} comments</span>}
      </footer>
    </blockquote>
  );
}

const Person = defineComponent({
  name: "Person",
  description:
    "One real person from the fetched posts who has this problem right now. `post` is the post id exactly as given (e.g. \"r4\"). The app shows their real words and link from the id; never repeat their words. `need` says in one short sentence what they need. `reply` is a genuinely helpful public reply to them: answer their question first, plain and specific, no links, no product pitch, under 60 words.",
  props: z.object({
    post: z.string(),
    intent: z.enum(INTENTS),
    need: z.string(),
    reply: z.string(),
  }),
  component: ({ props }) => {
    const { posts, done, markDone } = useHunt();
    const post = posts[props.post];
    const [draft, setDraft] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    if (!post) return null; // An id the model made up renders nothing.
    const reply = draft ?? props.reply ?? "";
    const isDone = done.has(post.id);
    const approve = async () => {
      try {
        await navigator.clipboard.writeText(reply);
        setCopied(true);
      } catch {
        // Clipboard can be refused; the thread still opens.
      }
      window.open(post.url, "_blank", "noopener");
      markDone(post.id);
    };
    return (
      <article className={`person${isDone ? " is-done" : ""}`} data-intent={props.intent}>
        <header className="person-head">
          <span className={`intent intent-${props.intent}`}>{INTENT_LABEL[props.intent as Intent] ?? props.intent}</span>
          <p className="need">{props.need}</p>
        </header>
        <Quote post={post} />
        <label className="reply">
          <span>Your reply</span>
          <textarea value={reply} onChange={(e) => setDraft(e.target.value)} rows={3} />
        </label>
        <div className="person-actions">
          <button className="primary" onClick={approve}>{isDone ? "Replied" : copied ? "Copied, opening thread" : "Copy reply & open thread"}</button>
          <button className="ghost" onClick={() => markDone(post.id)}>{isDone ? "Done" : "Skip"}</button>
        </div>
      </article>
    );
  },
});

const Queue = defineComponent({
  name: "Queue",
  description:
    "The people to help, most promising first. `show` is the active filter: pass the $show variable so the Tabs narrow the queue without another answer.",
  props: z.object({ title: z.string(), people: z.array(Person.ref), show: z.string().optional() }),
  component: ({ props, renderNode }) => {
    const people = list(props.people);
    const show = props.show ?? "all";
    const visible = show === "all" ? people : people.filter((p) => (p as { props?: { intent?: string } }).props?.intent === show);
    return (
      <section className="queue">
        <h2>{props.title} <span className="count">{visible.length}</span></h2>
        {visible.length ? renderNode(visible) : <p className="none">Nobody in this group yet.</p>}
      </section>
    );
  },
});

const Tabs = defineComponent({
  name: "Tabs",
  description: "Tabs that filter the Queue by intent. Bind `value` to $show, declared as $show = \"all\".",
  props: z.object({ value: reactive(z.string()) }),
  component: ({ props }) => {
    const field = useStateField("show", props.value);
    const options = ["all", ...INTENTS] as const;
    return (
      <div className="filter" role="tablist">
        {options.map((o) => (
          <button key={o} role="tab" aria-selected={field.value === o} className={field.value === o ? "on" : ""} onClick={() => field.setValue(o)}>
            {o === "all" ? "Everyone" : INTENT_LABEL[o]}
          </button>
        ))}
      </div>
    );
  },
});

const Signal = defineComponent({
  name: "Signal",
  description: "One piece of evidence behind the verdict. `posts` lists the ids of the posts that show it; the app counts them and links them, so never write a number yourself.",
  props: z.object({ label: z.string(), posts: z.array(z.string()) }),
  component: ({ props }) => {
    const { posts } = useHunt();
    const [open, setOpen] = useState(false);
    const found = list(props.posts).map((id) => posts[id]).filter(Boolean);
    return (
      <li className="signal">
        <button onClick={() => setOpen(!open)} aria-expanded={open}>
          <b>{found.length}</b> {props.label}
        </button>
        {open && (
          <ul>
            {found.map((p) => (
              <li key={p.id}><a href={p.url} target="_blank" rel="noreferrer">{clip(p.title, 90)}</a></li>
            ))}
          </ul>
        )}
      </li>
    );
  },
});

const Verdict = defineComponent({
  name: "Verdict",
  description:
    "The short answer to the hunch, from the posts only. `stance`: build (people ask for this and would pay), dig (real pain, unclear money or fit), pass (little real demand). `headline` is under 10 words. `reason` is one sentence.",
  props: z.object({
    stance: z.enum(["build", "dig", "pass"]),
    headline: z.string(),
    reason: z.string(),
    signals: z.array(Signal.ref),
  }),
  component: ({ props, renderNode }) => (
    <section className={`verdict verdict-${props.stance}`}>
      <span className="stance">{props.stance === "build" ? "Build it" : props.stance === "dig" ? "Dig deeper" : "Pass"}</span>
      <h1>{props.headline}</h1>
      <p>{props.reason}</p>
      <ul className="signals">{renderNode(list(props.signals))}</ul>
    </section>
  ),
});

const Next = defineComponent({
  name: "Next",
  description: "One follow-up the user can tap. `ask` is sent back as their next message.",
  props: z.object({ label: z.string(), ask: z.string() }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    const streaming = useIsStreaming();
    return (
      <button className="next" disabled={streaming} onClick={() => trigger(props.ask)}>
        {props.label}
      </button>
    );
  },
});

const NextSteps = defineComponent({
  name: "NextSteps",
  description: "Two or three follow-ups that change this screen, such as narrowing the people or changing the angle.",
  props: z.object({ items: z.array(Next.ref) }),
  component: ({ props, renderNode }) => <nav className="nexts">{renderNode(list(props.items))}</nav>,
});

const Fresh = defineComponent({
  name: "Fresh",
  description:
    "Newest posts on this hunch, fetched live from the user's browser. Pass the rows of a Query: fresh = Query(\"new_posts\", {topic: \"<short search words>\"}, {rows: []}) then Fresh(fresh.rows).",
  props: z.object({ rows: z.array(z.any()) }),
  component: ({ props }) => {
    const rows = list(props.rows as Post[]).filter((r) => r && r.url && r.title);
    if (!rows.length) return null;
    return (
      <section className="fresh">
        <h2>New since you looked <span className="count">{rows.length}</span></h2>
        <ul>
          {rows.slice(0, 6).map((r) => (
            <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{clip(r.title, 100)}</a> <span>{r.source === "hn" ? "HN" : r.community} · {ago(r.date)}</span></li>
          ))}
        </ul>
      </section>
    );
  },
});

const Hunt = defineComponent({
  name: "Hunt",
  description: "The whole answer: the Verdict, then the Tabs, the Queue, Fresh, and NextSteps, in that order.",
  props: z.object({ hunch: z.string(), blocks: z.array(z.union([Verdict.ref, Tabs.ref, Queue.ref, Fresh.ref, NextSteps.ref])) }),
  component: ({ props, renderNode }) => (
    <div className="hunt">
      {renderNode(list(props.blocks))}
    </div>
  ),
});

export const library = createLibrary({
  root: "Hunt",
  components: [Hunt, Verdict, Signal, Tabs, Queue, Person, Fresh, NextSteps, Next],
});
