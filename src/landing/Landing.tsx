import { useEffect, useRef, useState, type ReactNode } from "react";
import { handOff } from "../store";
import { aiSteps, askers, instead, before, discovery, found, idea, jiraAsk, jiraMentions, kept, lanes, measured, monidCalls, monidCost, note, postById, posts, quotes, read, receipt, recordedAt, who } from "./data";
import { Sheet } from "./Sheet";
import "./landing.css";

const GITHUB = "https://github.com/sankalp2515/hunch";
const usd = (n: number) => `$${n.toFixed(4)}`;
/** The idea travels in session storage, never in the address. */
const go = (text: string) => { handOff(text.trim()); location.assign("/hunt"); };
const REPLAY = "/hunt#sample";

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
          <a href="#pricing">Pricing</a>
          <a href="#questions">Questions</a>
          <a href={GITHUB} target="_blank" rel="noreferrer">GitHub</a>
        </nav>
        <div className="nav-actions">
          <a className="nav-replay" href={REPLAY}>Replay</a>
          <a className="btn btn-ink btn-sm" href="/hunt">Open Hunch</a>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap hero-stage">
        {/* The brand set large, with the product standing over it: the screen is the hero, not a card beside a headline. */}
        <p className="hero-word" aria-hidden data-enter>hunch<span>.</span></p>
        <div className="hero-copy" data-enter>
          <h1 id="hero-title">Test your startup idea against what people actually wrote.</h1>
          <p className="lede">Hunch searches Reddit and Hacker News, then shows who describes your problem, who pushes back, and which part of your idea nobody has mentioned yet. Every quote links to the thread it came from.</p>
          {/* The working product comes first. The recording is the fallback for anyone who can't wait a minute. */}
          <IdeaForm id="hero-idea" big />
          <p className="hero-alt">
            No sign-up. A live hunt takes about a minute. <a href="/hunt">Open the app</a> or <a href={REPLAY}>replay a recorded hunt</a> from {new Date(recordedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.
          </p>
        </div>
        <figure className="hero-sheet" data-enter aria-label={`The Hunch screen for “${idea}”, replayed from a recorded hunt`}>
          <div className="sheet-frame">
            <div className="sheet-bar">
              <span className="sheet-idea">{idea}</span>
              <span className="sheet-cost">{usd(monidCost)} Monid</span>
            </div>
            <div className="sheet-scroll"><Sheet /></div>
          </div>
          {/* Real figures for this one answer, pinned to the sheet's corners. */}
          <figcaption className="sheet-specs">
            <span>{found} posts found, {kept} kept, {read} read in full</span>
            <span>{aiSteps} AI steps on the OpenUI Gateway</span>
          </figcaption>
        </figure>
      </div>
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

/** What a founder takes away. The note is the one the app copies for this recording. */
function Outcome() {
  return (
    <section className="outcome" aria-labelledby="outcome-title">
      <div className="wrap outcome-grid">
        <div>
          <h2 id="outcome-title">You leave with a note you can defend, not a feeling.</h2>
          <dl className="gains">
            <div><dt>Who to ask first</dt><dd>People describing your problem in their own words, recent enough to reply, each with the sentence that earned them a place.</dd></div>
            <div><dt>What your idea still assumes</dt><dd>The tool or habit your idea adds, counted against what the writers actually said. A mention is not a request, and the note says so.</dd></div>
            <div><dt>One question worth sending</dt><dd>About their last time, not your product. You edit it and post it yourself, on the thread.</dd></div>
          </dl>
        </div>
        <figure className="note-card" aria-label="The research note from the recorded Jira hunt">
          <pre>{note.join("\n")}</pre>
        </figure>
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
    { kind: "check", title: "Check", fact: "every quote", body: "Code, not the AI, finds each quote in the thread, checks who wrote it, its date, and whether it really mentions money or the tool your idea names. What fails moves down, with the reason on screen." },
    { kind: "answer", title: "Answer", fact: `${aiSteps} AI steps`, body: "The answer streams in as an OpenUI screen you can work in. Corrections and filters change it on the spot; a new question, like pricing, adds a view without losing your drafts." },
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
          <p>We ran Hunch on our own idea: a tool that turns meeting notes into Jira tickets. It found {askers} posts from people losing track of who agreed to do what. The model's first draft said they wanted it in Jira. None of them had written that, so the screen doesn't say it.</p>
          <div ref={ref} className={`flip${on ? " on" : ""}`}>
            <p className="flip-label">The model drafted, and the checks withheld</p>
            <p className="flip-before">{before.why}</p>
            <p className="flip-ask"><span>We checked</span> {jiraAsk}</p>
            <p className="flip-after"><span className="flip-tally" aria-hidden><s>{askers}</s><b>{jiraMentions}</b></span><span>of {askers} mention Jira.</span></p>
            <p className="flip-why">The problem is real in these posts. Jira is unconfirmed.{instead.length ? ` Their posts mention ${instead.join(" and ")}, which says nothing yet about what they'd switch to.` : ""} That covers these posts, not everyone.</p>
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
          <p className="proof-lede">A model is good at spotting who sounds relevant and bad at quoting them exactly, so every quote, date and money claim on screen is checked by code first. No testimonials yet: these figures are from our own {measured.hunts} recorded hunts on 4 ideas, and you can rerun them.</p>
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
          <p className="receipt-foot"><span>First answer: {monidCalls} Monid searches, {aiSteps} AI steps on the OpenUI Gateway</span><b>{usd(monidCost)}</b></p>
        </figure>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ["Isn't this just a Reddit search?", "A search gives you posts that share your words. Hunch reads the threads, checks who actually wrote each line, drops what is old, solved or a sales pitch, and tests the part of your idea nobody has mentioned. The pile on this page is what the search alone gave us."],
  ["Does a mention mean they want it?", "No. Hunch only says “mentions”. Someone who writes “we stopped using Jira” is not counted as support, and the note never turns a mention into demand. That is for your conversation to find out."],
  ["Will it post or message anyone for me?", "Never. Hunch only reads. It drafts a question for each person, and you decide whether to reply, in your own words, on the thread itself. A post is not permission to pitch."],
  ["What happens to my idea?", "To run a hunt, your idea is sent to Monid's search tools and to the AI model on the OpenUI Gateway. Results and drafts stay in your browser, and you can clear them. Your idea is never put in the page address."],
  ["What if nobody is talking about my idea?", "Then the screen says so, separately from a search that failed. Either the problem is rare or people describe it in words you haven't tried, and Hunch suggests how to describe it."],
  ["What if the search breaks halfway?", "A failed search is shown as failed, never as “nobody needs this”. If one tool hits a limit, Hunch tries another through Monid and the receipt shows which one answered."],
];

function Pricing() {
  const plans: { name: string; price: string; body: string; cta: ReactNode }[] = [
    { name: "Replay", price: "Free", body: "The recorded Jira hunt, every interaction working, no keys and no sign-up. The quickest way to see if Hunch fits how you research.", cta: <a className="btn btn-ink" href={REPLAY}>Replay the Jira hunt</a> },
    { name: "Hosted live", price: "Free, limited", body: "A few live hunts an hour on this site, while our Monid credit lasts. When the limit is reached, the replay still works.", cta: <a className="btn btn-line" href="/hunt">Hunt an idea live</a> },
    { name: "Run it yourself", price: `About ${usd(measured.average).replace(/0+$/, "")} a hunt`, body: "Open source under MIT. One command on your laptop with your own Monid key; AI steps use the OpenUI Gateway's free models. The cost is Monid's own record, shown on every receipt.", cta: <a className="btn btn-line" href={GITHUB} target="_blank" rel="noreferrer">Get the source</a> },
  ];
  return (
    <section id="pricing" className="pricing" aria-labelledby="pricing-title">
      <div className="wrap">
        <h2 id="pricing-title">Free to try, and about a cent a hunt to run.</h2>
        <ul className="plans">
          {plans.map((p) => (
            <li key={p.name}>
              <h3>{p.name}</h3>
              <p className="plan-price">{p.price}</p>
              <p>{p.body}</p>
              {p.cta}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Questions() {
  return (
    <section id="questions" className="questions" aria-labelledby="q-title">
      <div className="wrap q-grid">
        <div>
          <h2 id="q-title">What founders ask before they try it.</h2>
          <p>If something here doesn't hold up for your idea, the replay is the fastest way to check it yourself.</p>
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
        <p className="hero-alt close-alt"><a href="/hunt">Open the app</a> or <a href={REPLAY}>replay the Jira hunt</a>.</p>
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
          <a href={REPLAY}>Replay a hunt</a>
          <a href={GITHUB} target="_blank" rel="noreferrer">GitHub</a>
        </nav>
      </div>
    </footer>
  );
}

export function Landing() {
  useEffect(() => {
    document.title = "Hunch: test your startup idea against what people actually wrote";
  }, []);
  return (
    <div className="landing">
      <a className="skip" href="#main">Skip to content</a>
      <Nav />
      <main id="main">
        <Hero />
        <Pile />
        <Outcome />
        <How />
        <Case />
        <Proof />
        <Pricing />
        <Questions />
        <Close />
      </main>
      <Footer />
    </div>
  );
}
