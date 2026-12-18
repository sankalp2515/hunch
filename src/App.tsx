import { mergeStatements, Renderer } from "@openuidev/react-lang";
import { useCallback, useMemo, useRef, useState } from "react";
import { newPosts, streamHunt } from "./api";
import { HuntCtx } from "./openui/context";
import { library } from "./openui/library";
import type { HuntEvent, Post, ReceiptLine } from "./openui/types";

const SAMPLE_HUNCH = "An SDK that lets AI apps answer with real UI instead of walls of text";
const EXAMPLES = [
  "Invoice reminders for freelancers",
  "A tool that turns meeting notes into Jira tickets",
];

/** Rough token count: about four characters per token. Shown as an estimate. */
const tokens = (s: string) => Math.round(s.length / 4);
const statements = (s: string) => s.split("\n").filter((l) => /^\s*\$?[A-Za-z_][\w]*\s*=/.test(l)).length;

const DONE_KEY = "hunch.done";
const loadDone = () => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(DONE_KEY) ?? "[]"));
  } catch {
    return new Set<string>();
  }
};

interface Edit { statements: number; patchTokens: number; fullTokens: number }

export function App() {
  const [hunch, setHunch] = useState("");
  const [asked, setAsked] = useState("");
  const [program, setProgram] = useState("");
  const [shown, setShown] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<ReceiptLine[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [sample, setSample] = useState<string | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [followup, setFollowup] = useState("");
  /** Bumped when a patch re-declares a $variable, so the renderer starts from the new defaults. */
  const [generation, setGeneration] = useState(0);
  const [done, setDone] = useState(loadDone);
  const abort = useRef<AbortController | null>(null);

  const byId = useMemo(() => Object.fromEntries(posts.map((p) => [p.id, p])), [posts]);
  const markDone = useCallback((id: string) => {
    setDone((prev) => {
      const next = new Set(prev).add(id);
      localStorage.setItem(DONE_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);
  const ctx = useMemo(() => ({ posts: byId, done, markDone }), [byId, done, markDone]);

  const onEvent = (e: HuntEvent) => {
    if (e.t === "status") setStatus(e.text);
    else if (e.t === "sample") setSample(e.note);
    else if (e.t === "receipt") setReceipt((r) => [...r, e.line]);
    else if (e.t === "posts") setPosts(e.posts);
    else if (e.t === "build") setStatus("Building your screen");
    else if (e.t === "fail") setError(e.text);
  };

  async function start(text: string, asSample = false) {
    const h = text.trim();
    if (!h || streaming) return;
    abort.current?.abort();
    abort.current = new AbortController();
    setAsked(h);
    setProgram("");
    setShown("");
    setReceipt([]);
    setPosts([]);
    setError("");
    setEdit(null);
    setSample(null);
    setStreaming(true);
    try {
      const final = await streamHunt({ hunch: h, sample: asSample }, { onEvent, onProgram: setShown }, abort.current.signal);
      setProgram(final);
      setShown(final);
    } catch (e) {
      if (!abort.current.signal.aborted) setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setStreaming(false);
      setStatus("");
    }
  }

  async function change(text: string) {
    const f = text.trim();
    if (!f || streaming || !program) return;
    abort.current = new AbortController();
    setStreaming(true);
    setError("");
    setStatus("Editing the screen");
    const before = program;
    try {
      // While the patch streams the old screen stays; the patch is merged once it is complete.
      const patch = await streamHunt({ hunch: asked, program: before, followup: f, posts, sample: sample !== null }, { onEvent, onProgram: () => {} }, abort.current.signal);
      const merged = mergeStatements(before, patch);
      setEdit({ statements: statements(patch), patchTokens: tokens(patch), fullTokens: tokens(merged) });
      if (patch.trim()) {
        if (/^\s*\$\w+\s*=/m.test(patch)) setGeneration((g) => g + 1);
        setProgram(merged);
        setShown(merged);
        setFollowup("");
      }
    } catch (e) {
      if (!abort.current.signal.aborted) setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setStreaming(false);
      setStatus("");
    }
  }

  const isSample = sample !== null;
  // A new provider object makes the Renderer fetch its queries again, so it only changes with the mode.
  const tools = useMemo(() => ({ new_posts: (args: Record<string, unknown>) => newPosts(args, isSample) }), [isSample]);

  const spent = receipt.reduce((s, l) => s + (l.cost ?? 0), 0);
  const runs = receipt.filter((l) => l.step === "run");
  const started = asked !== "";

  return (
    <HuntCtx.Provider value={ctx}>
      <div className={`app${started ? " started" : ""}`}>
        <header className="top">
          <a className="brand" href="/" onClick={(e) => { e.preventDefault(); location.reload(); }}>hunch</a>
          <span className="tag">Find the people who need your idea today</span>
        </header>

        <form className="ask" onSubmit={(e) => { e.preventDefault(); void start(hunch); }}>
          <label htmlFor="hunch">{started ? "Your hunch" : "What are you thinking of building?"}</label>
          <div className="ask-row">
            <input id="hunch" value={hunch} onChange={(e) => setHunch(e.target.value)} placeholder="Describe it in a sentence" autoComplete="off" />
            <button className="primary" disabled={streaming || !hunch.trim()}>{streaming && !program ? "Searching…" : "Find people"}</button>
          </div>
          {!started && (
            <div className="examples">
              {EXAMPLES.map((x) => (
                <button type="button" key={x} onClick={() => { setHunch(x); void start(x); }}>{x}</button>
              ))}
              <button type="button" className="sample" onClick={() => { setHunch(SAMPLE_HUNCH); void start(SAMPLE_HUNCH, true); }}>See a sample hunt, no key needed</button>
            </div>
          )}
        </form>

        {started && (
          <main className="layout">
            <section className="screen" aria-live="polite">
              {error && (
                <p className="error">
                  {error}
                  {!sample && /sample/i.test(error) && <button className="link" onClick={() => { setHunch(SAMPLE_HUNCH); void start(SAMPLE_HUNCH, true); }}>Open the sample</button>}
                </p>
              )}
              {!shown && !error && <div className="waiting"><span className="pulse" /> {status || "Starting"}</div>}
              {shown && (
                <Renderer
                  key={generation}
                  library={library}
                  response={shown}
                  isStreaming={streaming && !program}
                  toolProvider={tools}
                  onAction={(event) => {
                    if (event.type === "continue_conversation") void change(event.humanFriendlyMessage);
                    if (event.type === "open_url") window.open(String((event.params as { url?: string }).url), "_blank", "noopener");
                  }}
                />
              )}
              {program && (
                <form className="change" onSubmit={(e) => { e.preventDefault(); void change(followup); }}>
                  <input value={followup} onChange={(e) => setFollowup(e.target.value)} placeholder="Change this screen: “only people who would pay”" disabled={streaming} />
                  <button disabled={streaming || !followup.trim()}>{streaming ? "Editing…" : "Change"}</button>
                </form>
              )}
              {edit && (
                <p className="edit-note">
                  Edited {edit.statements} statement{edit.statements === 1 ? "" : "s"} in place: about {edit.patchTokens} tokens instead of about {edit.fullTokens} to redraw the screen.
                </p>
              )}
            </section>

            <aside className="receipt">
              <h2>Monid receipt {sample !== null && <span className="badge">Sample</span>}</h2>
              <p className="receipt-sub">{sample ?? "Every tool the agent found and ran. Costs come from Monid's billing record, not the model."}</p>
              <ol>
                {receipt.map((l, i) => (
                  <li key={i} className={`r-${l.step}${l.ok ? "" : " r-fail"}`}>
                    <span className="r-step">{l.step}</span>
                    <span className="r-what">{l.provider ? `${l.provider} ${l.endpoint}` : l.endpoint}</span>
                    <span className="r-detail">{l.detail}</span>
                    <span className="r-cost">{l.cost != null ? `$${l.cost.toFixed(4)}` : l.step === "run" ? "" : "free"}</span>
                  </li>
                ))}
              </ol>
              {runs.length > 0 && (
                <p className="r-total">
                  {runs.length} runs · {posts.length} posts · <b>${spent.toFixed(4)}</b>
                </p>
              )}
              {status && streaming && <p className="r-status">{status}</p>}
            </aside>
          </main>
        )}

        <footer className="foot">
          Built with <a href="https://www.openui.com" target="_blank" rel="noreferrer">OpenUI</a> and <a href="https://monid.ai" target="_blank" rel="noreferrer">Monid</a>. Hunch never posts for you: you edit each reply and post it yourself.
        </footer>
      </div>
    </HuntCtx.Provider>
  );
}
