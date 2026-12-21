<div align="center">

<a href="https://hunch-rho.vercel.app"><img src="docs/media/banner.jpg" alt="Hunch: don't build on a guess. Find the people who already have your problem." width="100%"></a>

# Hunch

**Before you build it, find the people who already have the problem, in their own words.**

Type an idea. Hunch searches Reddit and Hacker News through [Monid](https://monid.ai), reads the threads, checks every quote against the original post, and answers with a working screen built in [OpenUI](https://www.openui.com), not a chat reply.

[**Try it live →**](https://hunch-rho.vercel.app) &nbsp;·&nbsp; [Replay a recorded hunt (no wait)](https://hunch-rho.vercel.app/hunt#sample) &nbsp;·&nbsp; [How it works](#how-it-works) &nbsp;·&nbsp; [Evaluation](#evaluation)

![Tests](https://img.shields.io/badge/tests-237%20passing-2f6b45) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6) ![OpenUI](https://img.shields.io/badge/OpenUI-Lang%20%2B%20Gateway-1a1814) ![Monid](https://img.shields.io/badge/Monid-discover%20%C2%B7%20inspect%20%C2%B7%20run-ffd23f) ![License](https://img.shields.io/badge/license-MIT-857d71)

</div>

---

## The problem

You have a free weekend and an idea. A chatbot tells you it's promising. A search finds posts that seem to prove people want it. Most don't: the post is a month old, the author already solved it, the best line came from a commenter, or "would you pay $29?" was another founder asking.

**Hunch answers with evidence you can act on:** who has the problem, what they actually said, which part of your idea nobody has asked for yet, and one question worth asking them.

<div align="center">
<img src="docs/media/hero.gif" alt="The real app: Check Jira fit, then 0 of 3 mention Jira" width="88%">
<br><sub>The recorded demo hunt: the founder's plan needed Jira. One click checks each person's own words: <b>0 of 3</b> mention it. The problem is real; the tool was an assumption.</sub>
</div>

## Try it in 60 seconds

| | |
|---|---|
| **In the browser** | Open **[hunch-rho.vercel.app](https://hunch-rho.vercel.app)** and type an idea. A live hunt takes about a minute. Or open the [recorded hunt](https://hunch-rho.vercel.app/hunt#sample): one real Monid run, replayed instantly. |
| **On your machine, no keys** | `npm run demo` installs the locked dependencies, builds and serves on http://localhost:8787. Choose **Replay the recorded hunt**. Needs Node 20.19+. |
| **Your own ideas, locally** | Copy `.env.example` to `.env`, add an OpenUI key (`npx @openuidev/cli@latest generate-api-key`) and a Monid key, and run `npm run demo` again. |

## What you can do with the answer

| | |
|---|---|
| 🎯 **See who to ask** | Each person comes with their own words, the post's age and what they already tried. Rejected matches stay visible, with the reason. |
| 🧪 **Test your assumption** | Your idea names a tool or a habit ("into Jira"). One click checks it against each author's own words, separately from the problem. |
| 💬 **Leave with one question** | Written from that person's replies, about their last time, not your product. You edit it and post it yourself. Hunch never posts. |
| 💰 **Ask "Could I charge for this?"** | New Monid searches for prices build a second screen. The same people carry over, with what they said about money, and free alternatives. |
| ↩️ **Come back to it** | Hunts, edited questions and "I replied" marks are saved in your browser. Reopening a hunt costs nothing, and *Latest posts* pulls in what's new. |

<table>
<tr>
<td width="50%"><img src="docs/media/2-who-to-ask.jpg" alt="Who to ask: people describing the problem in their own words"><br><sub><b>Who to ask.</b> The screen OpenUI drew for this answer.</sub></td>
<td width="50%"><img src="docs/media/3-premise-check.jpg" alt="Premise check: none of the 3 mention Jira"><br><sub><b>Assumption check.</b> 3 → 0, with who each person names instead.</sub></td>
</tr>
<tr>
<td><img src="docs/media/5-pricing-view.jpg" alt="Could I charge for this? view"><br><sub><b>A new question, a new screen.</b> No stated budget; a free alternative exists.</sub></td>
<td><img src="docs/media/6-monid-receipt.jpg" alt="The Monid receipt with a rate limit and rerouting"><br><sub><b>The receipt.</b> Every Monid call and cost: a free tool hits its limit, and the next one takes over.</sub></td>
</tr>
<tr>
<td><img src="docs/media/4-question-saved.jpg" alt="The interview question saved"><br><sub><b>The question</b> is saved for that person. It doesn't name your tool.</sub></td>
<td><img src="docs/media/8-replied.jpg" alt="Reopened hunt with Replied mark"><br><sub><b>The next day.</b> The hunt reopens with your draft and the "Replied ✓" mark.</sub></td>
</tr>
</table>

## How it works

```mermaid
flowchart TB
  U([Founder types an idea]) --> APP

  subgraph Browser["Browser · React 19 + OpenUI Renderer"]
    direction LR
    APP[App.tsx<br/>reads the stream] --> R[OpenUI Renderer<br/>14 custom components]
    R --> EV{{evidence.ts<br/>decides what the<br/>screen may claim}}
    APP <--> LS[(localStorage<br/>hunts · drafts · replies)]
  end

  APP -- "POST /api/hunt · streamed" --> P

  subgraph Server["Vercel functions · server/hunt.ts"]
    direction LR
    P[1 · Plan<br/>searches] --> S[2 · Search] --> T[3 · Choose<br/>threads] --> RD[4 · Read<br/>replies] --> W[5 · Write the screen<br/>in OpenUI Lang]
    G[graft.ts<br/>follow-up patches]
  end

  W -- "OpenUI Lang, streamed" --> R
  G -- "one panel" --> R

  subgraph AI["AI steps"]
    direction LR
    GW[[OpenUI Gateway<br/>free Gemini models]] -. "over limit" .-> NB[[Nebius backup]]
  end

  subgraph Data["Data"]
    direction LR
    MO[[Monid<br/>discover · inspect · run]] --> RE[(Reddit)]
    MO --> HN[(Hacker News)]
  end

  P & T & W & G -.-> GW
  S & RD -.-> MO
```

1. **Plan:** a Gateway model turns the idea into the words people with the problem would write, plus any tool the idea depends on ("names").
2. **Search:** Monid `/discover` finds a Reddit search, a Hacker News search and a thread reader at run time. `/inspect` returns each tool's input schema and price, and `/run` executes in parallel under a per-call cost cap ($0.004). If a tool hits a limit, the next one takes over, and the receipt shows both.
3. **Choose threads:** the model picks up to 8 promising threads. If the first round is thin, Hunch searches again in the words people actually used.
4. **Read:** replies are fetched, because that's where "I already solved it with X" shows up.
5. **Write the screen:** the model writes **OpenUI Lang** against a 14-component library made for this one job. It streams, so the decision appears first and the people follow.
6. **Enforce:** the renderer runs every claim through `src/evidence.ts`. The model proposes; code decides.
7. **Follow-ups:** "Could I charge for this?", a condition or a new window. The model writes only the panel that changes, and `server/graft.ts` merges it into the screen.

### User flow

```mermaid
flowchart TD
  A[Type an idea] --> B[Hunt streams in<br/>searches · threads read · cost]
  B --> C{Decision screen}
  C --> D[Who to ask<br/>own words · age · what they tried]
  C --> E[Challenges your idea]
  C --> F[Check your assumption<br/>e.g. Check Jira fit]
  F --> G[0 of 3 mention it?<br/>see who they name instead]
  D --> H[Pick one person]
  G --> H
  H --> I[Edit one question<br/>about their last time]
  I --> J[Copy · open thread · post it yourself]
  J --> K[Mark 'I replied']
  C --> L[Could I charge for this?<br/>new searches → money view]
  K --> M[(Saved in this browser)]
  M --> N[Come back: reopen free,<br/>pull latest posts]
  N --> C
```

## What the model decides, and what the app enforces

The model proposes. These rules are code ([`src/evidence.ts`](src/evidence.ts)), applied at render time, so no prompt can talk its way past them.

| Rule | Why |
|---|---|
| A quote must exist word for word in the post, and the whole sentence is shown. | A cropped quote can hide a "never". |
| Only the author's own words make someone worth asking. | The best line in a thread is often a commenter's. |
| "Mentions X" is not "uses X". "Switched from X", "dropped X" and "refuse to use X" count as against. | A premise check must not invent customers. |
| Undated, future, closed, solved, or older than your window: not offered. | You can widen the window yourself. |
| A question, a refusal or a price list is not a budget. | "Would you pay?" is not "I would pay". |
| "My sales lead" doesn't make the writer a sales lead. | Wrong names lose trust fast. |
| Opening or copying never counts as replying. | Only you can say you replied. |
| Post text is quoted data: lines addressed to the AI are stripped before any prompt. | Strangers' posts must not steer the model. |

## How OpenUI is used

| Feature | What it does for the founder | Where |
|---|---|---|
| **OpenUI Lang + custom library** | 14 components built for this job: `Decision`, `Inbox`, `Thread`, `Money`, `Proof`, `Lenses` and more | `src/openui/library.tsx` |
| **OpenUI Gateway** | Runs every AI step (plan, choose, write the screen, write questions), with a chain of models before any backup | `server/models.ts` |
| **Streaming** | The decision renders first, then the people | `server/hunt.ts` |
| **Reactive variables** | `$view` and `$days` re-sort the whole screen with no new model call | `Lenses`, `Recency`, `Inbox` |
| **Patches** | A follow-up adds or swaps one view; everything else stays, including your drafts | `server/graft.ts` |
| **Query with a tool** | This week's posts load from the browser through Monid | `Fresh` |
| **Generated prompts** | Each kind of request is told only about the components it may use | `systemPrompt` in `server/hunt.ts` |
| **Saved renderer state** | Reopening a hunt restores the view and date window you left | `initialState`, `onStateUpdate` |
| **Renderer errors** | A part OpenUI couldn't draw is named on the page, never silently dropped | `onError` in `src/App.tsx` |

**Why patches are grafted.** Asked to rewrite the whole screen, the model got the money view right 8 times out of 12, and other changes 1 time out of 8. Writing only the changed panel and grafting it was right **12 of 12** times for each.

## How Monid is used

| Step | Monid endpoint | What Hunch does |
|---|---|---|
| Find tools | `/discover` | At run time, for three jobs: search Reddit, search Hacker News, read a Reddit thread |
| Read the contract | `/inspect` | Input schema and price, so Hunch fills inputs from the schema and ranks tools by cost |
| Execute | `/run`, `/runs/:id` | Parallel searches under a per-call cost cap; re-search in people's own words when thin |
| Recover | (next tool) | On a 402, 429 or failure, the next tool takes over. Calls that may have billed are never retried elsewhere |
| Account | the receipt | Every call with Monid's own cost record. A missing cost says "not reported", never $0 |

In the recorded hunt: a free Reddit tool hit its limit on 14 calls, a paid one recovered every one of them, and **46 posts and 8 threads cost $0.0134**.

## Evaluation

> Honest numbers only. These count how often the rules overruled the model. They are not accuracy, and not a user study.

**Reproduce anywhere** (no keys, no network):
```sh
npm run measure -- fixtures/demo.json
# quotes 6/6 · asks stopped 0/3 · money claims dropped 1/1 · $0.0134
```

**Across 22 recorded live hunts on 4 ideas** (19 Dec 2026, [method and caveats](docs/measurement.md)):

| | Result |
|---|---|
| Model quotes found word for word in a fetched post | **173 of 178** |
| People the model called worth asking that the checks stopped | **29 of 78** |
| Claims that someone pays or would pay, dropped or refiled as unsupported | **94 of 118** |
| Average Monid cost of a full hunt, every follow-up included | **$0.0109** |

Why people were stopped: 13 quotes came from someone else in the thread, 12 posts were older than 14 days, and 1 each for already solved, sells the same thing, no matching words, and the author's replies reading as solved.

**Baseline.** A chatbot without web access, asked the same three questions, named nobody ([answers](docs/baseline/)). That compares live search with no search, so it says nothing about the interface. A fair test with people, same evidence as text against Hunch, is still to be done.

## Tests

**237 tests, all passing.** Monid and the model are simulated, so the suite runs offline in about 2 seconds.

```sh
npm test            # vitest
npm run typecheck   # tsc --noEmit
npm run build       # component spec + typecheck + production build
```

| Suite | Tests | Covers |
|---|---:|---|
| `evidence.test.ts` | 100 | Quote matching, the author's own words, age windows, money claims, roles, premise detection |
| `stance.review.test.ts` | 54 | "Mentions" vs "against": 37 real-world sentences from an independent review, Title Case ideas, injection lines |
| `server.test.ts` | 26 | Reading Reddit and HN rows, links built server-side, grafting panels without stacking, validating what the browser sends back, prompt-injection lines |
| `hunt.simulated.test.ts` | 23 | The full pipeline with Monid and the model simulated: partial searches, unread threads, broken streams redrawn, cancel, deadline |
| `monid.test.ts` | 16 | Tool ranking, free tools when the wallet is empty, fallback on limits, never paying twice for a run that may still finish |
| `sample.test.ts` | 12 | The recorded hunt: a real Monid run with costs, no handles, parses cleanly, 3 → 0 on the Jira check |
| `screen.test.tsx` | 6 | The rendered screen: never claims writers want the tool, who moved and why, Show everyone keeps all three |

## Project structure

```
hunch/
├── api/                 Vercel functions: hunt (stream), fresh (latest posts), status (ready check)
├── server/
│   ├── hunt.ts          The pipeline: plan → search → choose → read → write the screen; rate limits, deadline
│   ├── monid.ts         discover / inspect / run, tool ranking, cost cap, fallback
│   ├── models.ts        OpenUI Gateway model chain, Nebius backup
│   ├── graft.ts         Merges follow-up patches into the screen
│   └── posts.ts         Post shaping, prompt-injection filter
├── src/
│   ├── evidence.ts      The rules the screen must obey
│   ├── openui/          Component library, prompts, types, renderer context
│   ├── landing/         Landing page
│   ├── App.tsx          Stream reader, saved hunts, receipt
│   └── store.ts         Browser-only storage
├── fixtures/demo.json   One real recorded hunt (posts, receipt, follow-ups)
├── scripts/             demo (one command), record, measure, spec
├── test/                237 tests
└── docs/                Measurement, baseline, screenshots
```

## Develop

```sh
npm install
npm run api       # API on :8787, reads .env
npm run dev       # page on :5173
npm run record -- "Your idea"   # one real hunt, saved to fixtures/
npm run measure                 # what the checks did in your recordings
```

**Deploy.** Static site plus three functions on Vercel. Set `THESYS_API_KEY`, `MONID_API_KEY` and optionally `NEBIUS_TOKEN_FACTORY_API_KEY`. `GET /api/status` answers `{"live": true}` only when both keys are set, and without them the site falls back to the recorded hunt. Each visitor gets 8 live hunts an hour, and the server stops at 200 a day (`HOURLY_LIMIT`, `DAILY_LIMIT`). These counters live per function instance, so set a Monid budget as the real ceiling.

**Privacy.** Logs hold status codes and timings only: no ideas and no posts. Usernames are dropped before anything reaches the page or the model. Hunts and drafts live in your browser, and *Clear history* forgets them.

## Limits

- Public Reddit and Hacker News posts only. Other places may say something different.
- The checks are word rules, mostly for English. They can miss a real signal, so rejected matches stay readable.
- Runs vary: the same idea can bring back different threads an hour later.
- A live hunt takes 60–80 seconds on the Gateway's free models, and about 30 on the Nebius backup. The recorded hunt opens in about a second.
- Hunch gives no build-or-pass verdict. It says what the evidence shows and what is still unknown.

---

<div align="center">

Built for **[Burn The Chat](https://www.burnthechat.com)**, the OpenUI buildathon · Built with [OpenUI](https://www.openui.com) and [Monid](https://monid.ai) · [MIT licence](LICENSE)

</div>
