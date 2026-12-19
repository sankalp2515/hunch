import { useEffect, useRef, useState, type ReactNode } from "react";
import { aiSteps, askers, before, discovery, found, idea, instead, jiraAsk, jiraMentions, lanes, measured, monidCalls, monidCost, postById, posts, quotes, read, receipt, who } from "./data";
import { Sheet } from "./Sheet";
import "./landing.css";

const GITHUB = "https://github.com/sankalp2515/hunch";
const usd = (n: number) => `$${n.toFixed(4)}`;
const go = (text: string) => location.assign(`/hunt?q=${encodeURIComponent(text.trim())}`);

/** Adds `.on` once the element is a third into the screen. Used for the two dealt moments, never for fading sections in. */
function useOnce<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setOn(true);
        io.disconnect();
      }
    }, { rootMargin: "0px 0px -33% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, on] as const;
}

function IdeaForm({ id, big }: { id: string; big?: boolean }) {
  const [text, setText] = useState("");
  return (
    <form className={`idea${big ? " idea-big" : ""}`} onSubmit={(e) => { e.preventDefault(); if (text.trim()) go(text); }}>
      <label htmlFor={id} className="sr-only">What are you thinking of building?</label>
      <input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder="What are you thinking of building?" autoComplete="off" maxLength={300} />
      <button className="btn btn-ink" disabled={!text.trim()}>Find who to ask</button>
    </form>
  );
}

function Nav() {
  return (
    <header className="nav">
      <div className="wrap nav-row">
        <a className="wordmark" href="/">hunch</a>
        <nav aria-label="Sections">
          <a href="#how">How a hunt works</a>
          <a href="#proof">Proof</a>
          <a href="#questions">Questions</a>
          <a href={GITHUB} target="_blank" rel="noreferrer">GitHub</a>
        </nav>
        <a className="btn btn-ink btn-sm" href="/hunt">Start a hunt</a>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap hero-grid">
        <div className="hero-copy" data-enter>
          <h1 id="hero-title">Find the people who’ll tell you if your idea is wrong.</h1>
          <p className="lede">Hunch reads Reddit and Hacker News for your idea, then shows who to ask, who already disagrees and who pays. Every quote is checked against the thread it came from.</p>
          <IdeaForm id="hero-idea" big />
          <p className="hero-alt"><a className="link-draw" href="/hunt#sample">Replay a real hunt</a> <span>no sign-up, no keys, opens in a second</span></p>
        </div>
        <figure className="hero-sheet" data-enter aria-label={`The Hunch screen for “${idea}”, replayed from a recorded hunt`}>
          <div className="sheet-bar">
            <span className="sheet-idea">{idea}</span>
            <span className="sheet-cost">{usd(monidCost)}</span>
          </div>
          <div className="sheet-scroll"><Sheet /></div>
        </figure>
      </div>
      <dl className="wrap hero-facts">
        <div><dt>{measured.exact} of {measured.quotes}</dt><dd>quotes match the thread word for word</dd></div>
        <div><dt>{found} posts</dt><dd>found for the hunt on the right, {read} threads read</dd></div>
        <div><dt>{usd(monidCost)}</dt><dd>what that hunt cost in Monid calls</dd></div>
      </dl>
    </section>
  );
}

/** The first dealt moment: the hunt's own 32 posts, most of them noise, until the three lanes light up. */
function Pile() {
  const [ref, on] = useOnce<HTMLDivElement>();
  return (
    <section className="pile" aria-labelledby="pile-title">
      <div className="wrap pile-grid">
        <div className="pile-copy">
          <h2 id="pile-title">You read forty threads and remember the five that agree with you.</h2>
          <p>Searching Reddit for “Jira” finds a slime shop, a town in Galicia and a printable ticket generator. The people with your problem are in there too, under titles that never use your words.</p>
          <ul className="legend">
            <li><i className="sw sw-ask" />Worth asking</li>
            <li><i className="sw sw-challenge" />Challenges the idea</li>
            <li><i className="sw sw-research" />Background only</li>
          </ul>
        </div>
        <div ref={ref} className={`pile-field${on ? " on" : ""}`} aria-label={`The ${posts.length} posts this hunt found, with the six it kept marked`}>
          {posts.map((p, i) => (
            <span key={p.id} className={`pile-item${lanes[p.id] ? ` keep keep-${lanes[p.id]}` : ""}`} style={{ ["--i" as string]: i }}>
              <b>{p.community}</b> {p.title}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function Mark({ kind }: { kind: "search" | "read" | "check" | "answer" }) {
  return (
    <svg className={`mark mark-${kind}`} viewBox="0 0 64 48" aria-hidden>
      {kind === "search" && (<>
        <g className="rows"><rect x="6" y="10" width="40" height="3" rx="1.5" /><rect x="6" y="20" width="52" height="3" rx="1.5" /><rect x="6" y="30" width="34" height="3" rx="1.5" /><rect x="6" y="40" width="46" height="3" rx="1.5" /></g>
        <g className="lens"><circle cx="20" cy="22" r="9" /><path d="M27 29l7 7" /></g>
      </>)}
      {kind === "read" && (<>
        <rect className="page" x="10" y="4" width="44" height="40" rx="3" />
        <g className="rows"><rect x="16" y="12" width="32" height="3" rx="1.5" /><rect x="16" y="20" width="26" height="3" rx="1.5" /><rect x="16" y="28" width="30" height="3" rx="1.5" /><rect x="16" y="36" width="20" height="3" rx="1.5" /></g>
        <rect className="cursor" x="14" y="10" width="36" height="7" rx="2" />
      </>)}
      {kind === "check" && (<>
        <rect className="hl" x="6" y="15" width="40" height="11" rx="2" />
        <rect className="ink" x="8" y="19" width="36" height="3" rx="1.5" />
        <rect className="ink faint" x="8" y="33" width="28" height="3" rx="1.5" />
        <path className="tick" d="M48 22l4 4 8-10" />
      </>)}
      {kind === "answer" && (<>
        <rect className="page" x="8" y="4" width="48" height="40" rx="3" />
        <rect className="blk b1" x="14" y="10" width="36" height="6" rx="1.5" />
        <rect className="blk b2" x="14" y="20" width="24" height="8" rx="1.5" />
        <rect className="blk b3" x="14" y="32" width="36" height="6" rx="1.5" />
      </>)}
    </svg>
  );
}

function How() {
  const [ref, on] = useOnce<HTMLOListElement>();
  const stages: { kind: "search" | "read" | "check" | "answer"; title: string; fact: string; body: string }[] = [
    { kind: "search", title: "Search", fact: `${found} posts`, body: "Hunch writes the searches people with your problem would type, then runs them on Reddit and Hacker News through Monid. Thin results get a second round." },
    { kind: "read", title: "Read", fact: `${read} threads`, body: "It opens the threads worth reading and keeps the replies, marking which ones the original poster wrote." },
    { kind: "check", title: "Check", fact: "every quote", body: "Code, not the AI, finds each quote in the thread, checks its date and whether it’s really about money. What fails is dropped or downgraded, and you can still see it." },
    { kind: "answer", title: "Answer", fact: `${aiSteps} AI steps`, body: "The answer streams in as an OpenUI screen you can work in: a question ready for each person, and follow-ups that change the screen." },
  ];
  return (
    <section id="how" className="how" aria-labelledby="how-title">
      <div className="wrap">
        <h2 id="how-title">A hunt takes about a minute, and you can watch every step.</h2>
        <ol ref={ref} className={`stages${on ? " on" : ""}`}>
          {stages.map((s) => (
            <li key={s.kind} className="stage">
              <Mark kind={s.kind} />
              <h3>{s.title} <span>{s.fact}</span></h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Quote({ id, children }: { id: string; children?: ReactNode }) {
  const p = postById[id];
  return (
    <blockquote className="finding">
      <p className="finding-who">{who[id]}</p>
      <p className="finding-words">“<mark>{quotes[id]}</mark>”</p>
      {children}
      <p className="finding-src"><a href={p?.url} target="_blank" rel="noreferrer">{p?.community}</a></p>
    </blockquote>
  );
}

/** The second dealt moment: the headline the founder saw, and what it became after one follow-up. */
function Case() {
  const [ref, on] = useOnce<HTMLDivElement>();
  return (
    <section className="case" aria-labelledby="case-title">
      <div className={`wrap case-grid${on ? " on" : ""}`}>
        <div className="case-copy">
          <h2 id="case-title">We had evidence for the problem. We still needed evidence for Jira.</h2>
          <p>We ran Hunch on our own idea: a tool that turns meeting notes into Jira tickets. It found {askers} people losing track of who agreed to do what. Then the first screen said they wanted it in Jira, and none of them had written that.</p>
          <div ref={ref} className={`flip${on ? " on" : ""}`}>
            <p className="flip-label">The model wrote</p>
            <p className="flip-before">{before.why}</p>
            <p className="flip-ask"><span>We checked</span> {jiraAsk}</p>
            <p className="flip-after">{jiraMentions} of {askers} mention Jira.</p>
            <p className="flip-why">The problem is real for these writers. Jira is unconfirmed.{instead.length ? ` They name ${instead.join(" and ")} instead.` : ""} That covers these posts, not everyone.</p>
            <p className="flip-next"><span>So the next question asks where the work goes</span> {discovery}</p>
          </div>
        </div>
        <div className="case-findings">
          <Quote id="r5" />
          <Quote id="r25" />
          <Quote id="r10" />
          <Quote id="r3" />
        </div>
      </div>
    </section>
  );
}

function Proof() {
  const lines = receipt.filter((l) => l.ok && (l.step === "run" || l.step === "model")).slice(0, 9);
  return (
    <section id="proof" className="proof" aria-labelledby="proof-title">
      <div className="wrap proof-grid">
        <div>
          <h2 id="proof-title">The AI picks. The code checks.</h2>
          <p className="proof-lede">A model is good at spotting who sounds relevant and bad at quoting them exactly. So Hunch never lets it write a fact on screen. These numbers come from 22 live hunts on 4 ideas.</p>
          <dl className="figures">
            <div><dt>{measured.exact}<small>/{measured.quotes}</small></dt><dd>quotes found word for word in the thread</dd></div>
            <div><dt>{measured.dropped}<small>/{measured.suggested}</small></dt><dd>people the AI called worth asking that the checks stopped, most often for quoting a commenter instead of the poster</dd></div>
            <div><dt>{measured.moneyDropped}<small>/{measured.moneyClaims}</small></dt><dd>claims that someone pays, dropped because their words didn’t say so</dd></div>
            <div><dt>${measured.average.toFixed(3)}</dt><dd>average Monid cost of a hunt</dd></div>
          </dl>
        </div>
        <figure className="receipt-card" aria-label="Part of the receipt from the recorded hunt">
          <p className="receipt-head">Where this came from</p>
          <ol>
            {lines.map((l, i) => (
              <li key={i}>
                <span>{l.step === "model" ? "AI" : "Monid"}</span>
                <span className="r-detail">{l.detail.replace(/: \d+ tokens$/, "")}</span>
                <span>{l.step === "run" ? (l.cost ? usd(l.cost) : "free") : l.provider === "OpenUI Gateway" ? "OpenUI" : ""}</span>
              </li>
            ))}
          </ol>
          <p className="receipt-foot"><span>{monidCalls} Monid calls, {aiSteps} AI steps on the OpenUI Gateway</span><b>{usd(monidCost)}</b></p>
        </figure>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ["Will it post or message anyone for me?", "Never. Hunch only reads. It drafts a question for each person, and you decide whether to reply, in your own words, on the thread itself. A post is not permission to pitch."],
  ["What if nobody is talking about my idea?", "Then the screen says so, and shows the searches it ran. That’s a finding too: either the problem is rare or people describe it in words you haven’t tried, and Hunch suggests a few."],
  ["Why Reddit and Hacker News?", "That’s where people describe a problem in their own words before they’ve found a tool for it, with dates and replies you can check. Other places may say something different."],
  ["Can I trust the quotes?", "Each one is matched to the thread’s text before it’s shown, and the page links to the source. When a quote fails, the card says it was dropped instead of hiding it."],
  ["Could I charge for this?", "Ask it. The money view shows who says they pay today and for what, and what only looks like money, such as a price someone guessed, which it won’t count."],
];

function Questions() {
  return (
    <section id="questions" className="questions" aria-labelledby="q-title">
      <div className="wrap q-grid">
        <div>
          <h2 id="q-title">Free to run, and about a cent a hunt.</h2>
          <p>Hunch is open source under MIT. Run it on your laptop with one command and your own keys, or use the hosted version, which allows a few live hunts an hour per person. The recorded hunt always works.</p>
          <p className="q-links"><a className="link-draw" href={GITHUB} target="_blank" rel="noreferrer">Read the source on GitHub</a></p>
        </div>
        <div className="faq">
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Close() {
  return (
    <section className="close" aria-labelledby="close-title">
      <div className="wrap close-inner">
        <h2 id="close-title">Ask the people who’d know before you write the code.</h2>
        <IdeaForm id="close-idea" big />
        <p className="hero-alt"><a className="link-draw" href="/hunt#sample">Or replay the Jira hunt first</a></p>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-row">
        <a className="wordmark" href="/">hunch</a>
        <p>Built with <a href="https://www.openui.com" target="_blank" rel="noreferrer">OpenUI</a> and <a href="https://monid.ai" target="_blank" rel="noreferrer">Monid</a>. Reads public posts only and never posts for you.</p>
        <nav aria-label="Footer">
          <a href="/hunt">Start a hunt</a>
          <a href="/hunt#sample">Replay a hunt</a>
          <a href={GITHUB} target="_blank" rel="noreferrer">GitHub</a>
        </nav>
      </div>
    </footer>
  );
}

export function Landing() {
  useEffect(() => {
    document.title = "Hunch: find the people who’ll tell you if your idea is wrong";
  }, []);
  return (
    <div className="landing">
      <a className="skip" href="#main">Skip to content</a>
      <Nav />
      <main id="main">
        <Hero />
        <Pile />
        <How />
        <Case />
        <Proof />
        <Questions />
        <Close />
      </main>
      <Footer />
    </div>
  );
}
