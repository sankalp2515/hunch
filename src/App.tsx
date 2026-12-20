import { mergeStatements, Renderer } from "@openuidev/react-lang";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { latestPosts, streamHunt } from "./api";
import { threadKey } from "./evidence";
import { HuntCtx, type HuntContext, type Selection, type ThreadState } from "./openui/context";
import { library } from "./openui/library";
import type { HuntEvent, Post, ReceiptLine } from "./openui/types";
import { clearHistory, loadHunts, loadThreads, saveHunt, saveThreads, seenBefore, takeHandOff } from "./store";

const EXAMPLES = ["An SDK that lets AI apps answer with real UI instead of text", "A tool that turns meeting notes into Jira tickets"];
/** Short ids of the views a program defines. */
const viewsIn = (program: string) => new Set([...program.matchAll(/=\s*View\("([\w-]+)"/g)].map((m) => m[1]));
/** Literal $variables a patch sets, such as $view = "money". */
const variablesIn = (patch: string) =>
  Object.fromEntries([...patch.matchAll(/^\s*(\$\w+)\s*=\s*("[^"\n]*"|-?\d+(?:\.\d+)?)\s*$/gm)].map((m) => [m[1], JSON.parse(m[2])]));
const dollars = (n: number) => (n === 0 ? "$0" : `$${n.toFixed(4)}`);

interface Replay { note: string; at: string; asks: string[] }

export function App() {
  const [input, setInput] = useState("");
  const [idea, setIdea] = useState("");
  const [program, setProgram] = useState("");
  const [shown, setShown] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [announce, setAnnounce] = useState("");
  const [error, setError] = useState("");
  /** Research that couldn't run. Kept on screen beside the answer it weakens, until the next hunt. */
  const [partial, setPartial] = useState<string[]>([]);
  const [receipt, setReceipt] = useState<ReceiptLine[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [money, setMoney] = useState<string[]>([]);
  const [names, setNames] = useState<string[]>([]);
  /** Whether this server can run a live hunt. Null until it answers. */
  const [live, setLive] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/status").then((r) => (r.ok ? r.json() : null)).then((s: { live?: boolean } | null) => setLive(s?.live ?? null), () => setLive(null));
  }, []);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [seen, setSeen] = useState<string[] | null>(null);
  const [threads, setThreads] = useState<Record<string, ThreadState>>({});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [lifted, setLifted] = useState<string | null>(null);
  /** What OpenUI's renderer reported about the screen: parts it couldn't draw, or a live query that failed. */
  const [renderIssues, setRenderIssues] = useState<string[]>([]);
  const [followup, setFollowup] = useState("");
  const [initial, setInitial] = useState<Record<string, unknown>>({});
  /** Bumped when a patch sets a $variable, so the renderer starts from it. Drafts live outside the renderer and survive. */
  const [generation, setGeneration] = useState(0);
  const [hunts, setHunts] = useState(loadHunts);
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const vars = useRef<Record<string, unknown>>({});
  const latest = useRef(new Map<string, Promise<{ rows: Post[] }>>());
  const isSample = replay !== null;
  /** A follow-up asked for before the screen existed, such as the pricing tab clicked in the landing preview. Sent once. */
  const pending = useRef<string | null>(null);

  const onEvent = (e: HuntEvent) => {
    if (e.t === "status") setStatus(e.text);
    else if (e.t === "sample") {
      setReplay({ note: e.note, at: e.at, asks: e.asks });
      setIdea(e.idea);
      setInput(e.idea);
    } else if (e.t === "receipt") setReceipt((r) => [...r, e.line]);
    else if (e.t === "posts") setPosts(e.posts);
    else if (e.t === "plan") {
      setMoney(e.money);
      setNames(e.names ?? []);
    }
    else if (e.t === "build") setStatus("Building the screen");
    else if (e.t === "fail") setError(e.text);
    else if (e.t === "partial") setPartial((had) => (had.includes(e.text) ? had : [...had, e.text]));
  };

  const update = useCallback((key: string, change: ThreadState) => {
    setThreads((prev) => {
      const next = { ...prev, [key]: { ...prev[key], ...change } };
      saveThreads(isSample, next);
      return next;
    });
  }, [isSample]);

  async function start(text: string, asSample = false) {
    const h = text.trim();
    if (!h && !asSample) return;
    abort.current?.abort();
    const run = new AbortController();
    abort.current = run;
    const at = Date.now();
    const before = asSample ? null : seenBefore(h);
    setIdea(h);
    setProgram("");
    setShown("");
    setReceipt([]);
    setPosts([]);
    setMoney([]);
    setNames([]);
    setError("");
    setPartial([]);
    setReplay(null);
    setSelection(null);
    setLifted(null);
    setRenderIssues([]);
    setFollowup("");
    setInitial({});
    vars.current = {};
    latest.current.clear();
    setThreads(loadThreads(asSample));
    setSeen(before);
    setStartedAt(at);
    setStatus("Starting");
    setAnnounce("Searching");
    setBusy(true);
    setGeneration((g) => g + 1);
    // Kept outside React state so the finished hunt is saved exactly as it arrived.
    const got = { posts: [] as Post[], receipt: [] as ReceiptLine[], money: [] as string[], names: [] as string[] };
    try {
      const final = await streamHunt({ hunch: h || "sample", sample: asSample }, {
        onEvent: (e) => {
          if (run.signal.aborted) return;
          if (e.t === "posts") got.posts = e.posts;
          if (e.t === "receipt") got.receipt.push(e.line);
          if (e.t === "plan") {
            got.money = e.money;
            got.names = e.names ?? [];
          }
          onEvent(e);
        },
        onProgram: (p) => !run.signal.aborted && setShown(p),
      }, run.signal);
      if (run.signal.aborted) return;
      setProgram(final);
      setShown(final);
      if (final.trim()) {
        setAnnounce("The screen is ready");
        if (asSample) history.replaceState(null, "", "#sample");
        else {
          const id = String(at);
          saveHunt({ id, idea: h, program: final, ...got, state: {}, seen: before });
          setHunts(loadHunts());
          history.replaceState(null, "", `#${id}`);
        }
      }
    } catch (e) {
      if (!run.signal.aborted) setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      if (abort.current === run) {
        setBusy(false);
        setStatus("");
      }
    }
  }

  const persist = (p: string, ps: Post[], rs: ReceiptLine[]) => {
    if (isSample || !startedAt) return;
    saveHunt({ id: String(startedAt), idea, program: p, posts: ps, receipt: rs, money, state: vars.current, seen });
  };

  async function change(text: string) {
    const f = text.trim();
    if (!f || busy || !program) return;
    const run = new AbortController();
    abort.current = run;
    setBusy(true);
    setError("");
    setStatus("Rearranging the evidence");
    setAnnounce("Working on your question");
    let nextPosts = posts;
    const nextReceipt = [...receipt];
    let failed = false;
    try {
      // The old screen stays usable while the patch streams. It is merged once complete.
      const patch = await streamHunt({ hunch: idea || "sample", program, followup: f, posts, money, sample: isSample }, {
        onEvent: (e) => {
          if (e.t === "posts") nextPosts = e.posts;
          if (e.t === "receipt") nextReceipt.push(e.line);
          if (e.t === "fail") failed = true;
          onEvent(e);
        },
        onProgram: () => {},
      }, run.signal);
      if (failed || run.signal.aborted) return;
      const merged = mergeStatements(program, patch);
      if (!patch.trim() || merged.trim() === program.trim()) return setError("That didn't change anything. Try asking it another way.");
      // Only a new condition clears "Show everyone". A pricing view or a new window keeps what the founder lifted.
      const condition = /\bOnly\(\s*"([^"]*)"/.exec(patch)?.[1];
      if (condition !== undefined && condition !== lifted) setLifted(null);
      const set = variablesIn(patch);
      vars.current = { ...vars.current, ...set };
      setInitial(vars.current);
      setProgram(merged);
      setShown(merged);
      setGeneration((g) => g + 1);
      setFollowup("");
      persist(merged, nextPosts, nextReceipt);
      const view = String(set.$view ?? vars.current.$view ?? "talk");
      // Bring the changed part into view, wherever the question was asked from.
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-view="${CSS.escape(view)}"]`);
        document.querySelector(".lenses")?.scrollIntoView({ block: "start" });
        el?.focus({ preventScroll: true });
        setAnnounce(`The screen changed. ${el?.querySelector("h2")?.textContent ?? ""}`.trim());
      }, 80);
    } catch (e) {
      if (!run.signal.aborted) setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      if (abort.current === run) {
        setBusy(false);
        setStatus("");
      }
    }
  }

  /** Opens a hunt saved in this browser. No search, no cost. */
  function reopen(id: string): boolean {
    const h = loadHunts().find((x) => x.id === id);
    if (!h) return false;
    abort.current?.abort();
    setBusy(false);
    setError("");
    setReplay(null);
    setIdea(h.idea);
    setInput(h.idea);
    setPosts(h.posts);
    setReceipt(h.receipt);
    setMoney(h.money ?? []);
    setNames(h.names ?? []);
    setSeen(h.seen);
    setThreads(loadThreads(false));
    setSelection(null);
    setLifted(null);
    setRenderIssues([]);
    setStartedAt(Number(h.id));
    vars.current = h.state ?? {};
    setInitial(vars.current);
    setProgram(h.program);
    setShown(h.program);
    setGeneration((g) => g + 1);
    history.replaceState(null, "", `#${h.id}`);
    return true;
  }

  useEffect(() => {
    const id = location.hash.slice(1);
    const params = new URLSearchParams(location.search);
    // ?q= is still read for old links, then dropped from the address at once.
    const asked = takeHandOff() || params.get("q")?.trim();
    const then = params.get("then")?.trim();
    if (id === "sample") {
      if (then) { pending.current = then; history.replaceState(null, "", `${location.pathname}#sample`); }
      void start("", true);
    }
    else if (id) reopen(id);
    else if (asked) {
      history.replaceState(null, "", location.pathname);
      setInput(asked);
      void start(asked);
    }
    return () => abort.current?.abort();
    // Runs once, on load.
  }, []);

  useEffect(() => {
    if (!program || busy || !pending.current) return;
    const ask = pending.current;
    pending.current = null;
    void change(ask);
  }, [program, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const tools = useMemo(() => ({
    latest_posts: (args: Record<string, unknown>) => {
      const topic = String(args.topic ?? "");
      // The renderer asks again after each change. One answer per hunt is enough.
      const known = latest.current.get(topic);
      if (known) return known;
      const p = latestPosts(topic, isSample).then((r) => {
        if (r.receipt?.length) setReceipt((had) => [...had, ...r.receipt!]);
        return r;
      });
      p.catch(() => latest.current.delete(topic));
      latest.current.set(topic, p);
      return p;
    },
  }), [isSample]);

  const ctx: HuntContext = useMemo(() => ({
    posts: Object.fromEntries(posts.map((p) => [p.id, p])),
    asOf: replay ? Date.parse(replay.at) : Date.now(),
    asks: replay?.asks ?? null,
    seen: seen && new Set(seen),
    threads,
    update,
    selection,
    select: setSelection,
    lifted,
    // A local change is still a change: the live region says what the screen now shows.
    setLifted: (label: string | null) => { setLifted(label); setAnnounce(label ? `Showing everyone, not only “${label}”.` : "The condition is on again."); },
    views: viewsIn(program),
    busy,
    names,
    search: (text: string) => { setInput(text); window.scrollTo({ top: 0 }); void start(text); },
    editSearch: () => { box.current?.focus(); box.current?.select(); },
  }), [posts, replay, seen, threads, update, selection, lifted, program, busy, names]);

  const runs = receipt.filter((l) => l.step === "run");
  const ai = receipt.filter((l) => l.step === "model" && l.ok);
  // Attempts that failed are counted apart from the steps that answered, so a redraw never looks free.
  const redrawn = receipt.filter((l) => l.step === "model" && l.endpoint === "check").length;
  const onGateway = ai.filter((l) => l.provider === "OpenUI Gateway").length;
  const writers = [...new Set(ai.map((l) => l.endpoint.replace(/^[\w-]+\//, "")))];
  // A run that failed and was answered by another tool is a switch, not a gap in the evidence.
  const job = (l: ReceiptLine) => l.detail.slice(0, l.detail.lastIndexOf(":"));
  const answered = new Set(runs.filter((l) => l.ok).map(job));
  const switched = runs.filter((l) => !l.ok && answered.has(job(l))).length;
  const missing = [...new Set(runs.filter((l) => !l.ok && !answered.has(job(l))).map(job))];
  const unread = missing.filter((j) => j.startsWith("replies to")).length;
  const failed = missing.length - unread;
  const unpriced = runs.filter((l) => l.ok && l.cost === undefined).length;
  const spent = runs.reduce((s, l) => s + (l.cost ?? 0), 0);
  const readCount = posts.filter((p) => p.replies?.length).length;
  // A failed replay still counts as started, so its error is on screen instead of a silent start page.
  const started = idea !== "" || isSample || busy || !!error;
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

  return (
    <HuntCtx.Provider value={ctx}>
      <div className={`app${started ? " started" : ""}${busy && !program ? " streaming" : ""}`}>
        <header className="top">
          <a className="brand" href="/">hunch</a>
          {/* One page title for screen readers, saying what is on screen now. */}
          <h1 className="sr-only">{started && idea ? `Hunch: who to ask about “${idea}”` : "Hunch: who to ask before you build it"}</h1>
          {!started && <span className="tagline">Who to ask before you build it</span>}
        </header>

        <form className="ask" onSubmit={(e) => { e.preventDefault(); void start(input); }}>
          <label htmlFor="idea">{started ? "Your idea" : "What are you thinking of building?"}</label>
          {!started && <p className="lede">Hunch finds the conversations worth joining, the ones that challenge your idea, and what to ask next.</p>}
          <div className="ask-row">
            <input ref={box} id="idea" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Describe it in a sentence" autoComplete="off" maxLength={300} />
            <button className="primary" disabled={busy || !input.trim()}>{busy && !program ? "Searching…" : started && input.trim() === idea ? "Search again" : "Find who to ask"}</button>
          </div>
          {!started && (
            <>
              {live === false && <p className="partial" role="status">Live hunts are off on this server right now: it has no model or Monid key. The recorded hunt below still works end to end.</p>}
              <div className="examples">
                {live !== false && (
                  <>
                    <span className="examples-note">A live hunt takes about a minute. Try one:</span>
                    {EXAMPLES.map((x) => (
                      <button type="button" key={x} onClick={() => { setInput(x); void start(x); }}>{x}</button>
                    ))}
                  </>
                )}
                <button type="button" className={`sample${live === false ? " primary" : ""}`} onClick={() => void start("", true)}>{live === false ? "Replay the recorded Jira hunt" : "Or replay a recorded hunt, no wait"}</button>
              </div>
              {hunts.length > 0 && (
                <div className="saved">
                  <h2>Your hunts <button type="button" className="link" onClick={() => { if (confirm("Forget every saved hunt, draft and correction in this browser?")) { clearHistory(); setHunts([]); setThreads({}); } }}>Clear history</button></h2>
                  <p className="kept-note">Saved in this browser only. Your idea is sent to Monid's search tools and the AI model to run a hunt; nothing is posted.</p>
                  <ul>{hunts.map((h) => <li key={h.id}><button type="button" onClick={() => reopen(h.id)}><b>{h.idea}</b> <span>{day(Number(h.id))}</span></button></li>)}</ul>
                </div>
              )}
            </>
          )}
        </form>

        <p className="sr-only" role="status">{announce}</p>

        {started && (
          <main>
            {replay && <details className="replay"><summary>Recorded hunt from {day(Date.parse(replay.at))}</summary> {replay.note} Ages are counted from that day, and only the suggested changes work.</details>}
            {error && (
              <p className="error" role="alert">
                {error}
                {!isSample && !program && <button className="link" onClick={() => void start("", true)}>Replay the recorded hunt</button>}
              </p>
            )}
            {partial.map((t) => <p key={t} className="partial" role="status">{t}</p>)}
            {busy && <p className="working"><span className="pulse" /> {status || "Working"}</p>}
            {!shown && busy && (
              <ol className="progress" aria-hidden>
                {runs.filter((l) => l.ok).map((l, i) => <li key={i}>{l.detail}</li>).slice(-8)}
              </ol>
            )}
            {shown && (
              <Renderer
                key={generation}
                library={library}
                response={shown}
                isStreaming={busy && !program}
                initialState={initial}
                onStateUpdate={(s) => {
                  const mine = Object.fromEntries(Object.entries(s).filter(([k]) => k.startsWith("$")));
                  // Switching views is local, so it is announced here: no new answer arrives to say it.
                  if (mine.$view && vars.current.$view && mine.$view !== vars.current.$view) {
                    setTimeout(() => setAnnounce(document.querySelector(`[data-view="${CSS.escape(String(mine.$view))}"] h2`)?.textContent ?? ""), 60);
                  }
                  vars.current = { ...vars.current, ...mine };
                  if (program) persist(program, posts, receipt);
                }}
                toolProvider={tools}
                onError={(errors) => setRenderIssues(errors.filter((e) => (e as { severity?: string }).severity !== "warning").map((e) => (e.toolName ? `Latest posts couldn't load (${e.message})` : `${e.statementId ?? e.component ?? "A part"}: ${e.message}`)).slice(0, 3))}
                onAction={(event) => {
                  if (event.type === "continue_conversation") void change(event.humanFriendlyMessage);
                }}
              />
            )}
            {!busy && renderIssues.length > 0 && (
              <details className="render-issues">
                <summary>OpenUI drew the screen from the valid parts. {renderIssues.length} part{renderIssues.length === 1 ? " was" : "s were"} left out.</summary>
                <ul>{renderIssues.map((m) => <li key={m}>{m}</li>)}</ul>
              </details>
            )}
            {program && !isSample && (
              <form className="change" onSubmit={(e) => { e.preventDefault(); void change(followup); }}>
                <label htmlFor="change" className="sr-only">Ask this evidence something else</label>
                <input id="change" value={followup} onChange={(e) => setFollowup(e.target.value)} placeholder="Ask this evidence something else: “only people on a team”" disabled={busy} maxLength={300} />
                <button disabled={busy || !followup.trim()}>{busy ? "Working…" : "Change the screen"}</button>
              </form>
            )}
            {receipt.length > 0 && program && (
              <details className="receipt">
                <summary>
                  Where this came from: {posts.length} posts, {readCount} thread{readCount === 1 ? "" : "s"} read, {dollars(spent)} through Monid{ai.length ? `, ${ai.length} AI steps (${onGateway === ai.length ? "all" : onGateway} through the OpenUI Gateway)` : ""}{unpriced ? ` (${unpriced} with no cost reported)` : ""}{switched ? `. ${switched} call${switched === 1 ? "" : "s"} moved to another tool after a limit or error` : ""}{failed ? `. ${failed} search${failed === 1 ? "" : "es"} couldn't run` : ""}{unread ? `. ${unread} thread${unread === 1 ? "" : "s"} couldn't be read` : ""}{redrawn ? `. ${redrawn} model attempt${redrawn === 1 ? "" : "s"} failed and ${redrawn === 1 ? "was" : "were"} redrawn` : ""}
                </summary>
                <p>Each tool was found in Monid's catalog at run time, and its cost is Monid's own record. The AI steps ran on the OpenUI Gateway{writers.length ? ` (${writers.join(", ")})` : ""}; the screen itself is OpenUI Lang, drawn by this page's components.</p>
                <ol>
                  {receipt.map((l, i) => (
                    <li key={i} className={l.ok ? "" : "bad"}>
                      <span>{l.step}</span>
                      <code>{l.provider ? `${l.provider} ${l.endpoint}` : l.endpoint}</code>
                      <span>{l.detail}</span>
                      <span>{l.step !== "run" ? "" : l.cost === undefined ? (l.ok ? "not reported" : "") : dollars(l.cost)}</span>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </main>
        )}

        <footer className="foot">
          Built with <a href="https://www.openui.com" target="_blank" rel="noreferrer">OpenUI</a> and <a href="https://monid.ai" target="_blank" rel="noreferrer">Monid</a>. Hunch never posts for you, and a post is not permission to pitch.
        </footer>
      </div>
    </HuntCtx.Provider>
  );
}
