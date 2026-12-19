# Hunch: design and build blueprint

Written 19 Dec 2026, before any visual work. Submissions close Mon 21 Dec, 1:29 PM IST, which leaves about 44 hours. Every choice below is sized to that clock. The visual identity is left open until one of the three directions in section 5 is picked.

## 1. What we are building, for whom

**What it is.** Hunch is a research tool for founders. You describe an idea in one sentence. Hunch searches Reddit and Hacker News through Monid and reads the threads. Then it answers with a screen, not a chat reply. The screen shows:

- who to ask about the idea,
- who already disagrees with it,
- which posts are only background reading,
- whether anyone has said they would pay.

Every quote on that screen is checked word for word against the source. Hunch never posts for you.

**Who it's for.** It's for a founder or indie maker in the week before they commit to building something. They have a hunch and a free weekend. They don't have customers to interview yet. Today they search Reddit by hand, read 40 threads, remember the five that agree with them and build the wrong thing. The second user is the hackathon judge, who has three minutes and has to feel that pain at once.

**The pitch (30 seconds).** Most founders find out they built the wrong thing three months in. The people who could have told them were already talking on Reddit. Type your idea and, in about a minute, Hunch shows who to ask first, who already disagrees, and whether anyone pays for this today. Every quote is checked word for word. In our own tests, Hunch's checks threw out 29 of the 78 people the AI called worth asking, because the quote didn't hold up. A hunt costs about one cent.

## 2. Architecture and system design (as built, commit 05f2a3c)

```
Browser (Vite + React 19)
  ├─ OpenUI renderer (@openuidev/react-lang) + 14 Hunch components
  ├─ state: renderer state ($view, $days), ruled-out posts, conditions → localStorage per thread
  └─ POST /api/hunt  ──stream──▶  Vercel function (Node, 300 s)
                                    1 plan            OpenUI Gateway (Gemini, free) → Nebius fallback
                                    2 search          Monid: 5 Reddit + 2 week-span + Hacker News
                                    3 shortlist       Gateway small model; one re-search if thin
                                    4 read threads    Monid comments, up to 8; author replies marked
                                    5 check           src/evidence.ts (deterministic: quote, date, lane, money)
                                    6 draw screen     Gateway writes OpenUI Lang, streamed line by line
                                    7 sharpen/suggest questions + a follow-up condition
                                    receipt           every Monid call and AI step, with cost
  follow-ups ("Could I charge?", "Only people who mention Jira")
     → model writes one panel → server/graft.ts attaches it to the live program
```

The design rules that matter for the UI:

- **The model never invents a fact on screen.** It picks and phrases. The code checks every quote, date and money claim, and drops or downgrades what fails. A rejected match stays visible but marked, so the UI always has three states for a person: *worth asking*, *checked and dropped*, and *still unknown*.
- **Streaming is real.** The screen assembles line by line as OpenUI Lang arrives. Any landing-page visual of the product should be this stream replayed, not a mock.
- **Every hunt has a receipt.** The receipt (Monid calls, AI steps, cents) is the trust surface, and the design should make it something you want to open.

## 3. Audience, competitors, emotional goal

| | Notes |
|---|---|
| Primary visitor | Solo founder or PM. Sceptical of AI hype, has been burned by "validation" tools that just generate personas. |
| What they fear | Building for six months and hearing silence. Pitching strangers on Reddit and being called a spammer. |
| Competitors | GummySearch-style Reddit audience tools (topic browsing, no checked quotes), F5Bot and Syften (keyword alerts, no judgement), BeyondComments, and "AI customer research" tools that fabricate personas. ChatGPT with browsing summarises but doesn't check quotes or give you a person to talk to. |
| Our edge | People, not personas. Quotes checked word for word. It shows you the case against your idea. It costs about a cent and leaves a receipt. |
| Emotional goal | Relief, then respect. The visitor should feel *"I wish I'd had this before my last product"*, then *"these people were honest with me"*. Not wonder or futurism. |

## 4. What the reels and references taught us

The eight reels and four sites, reduced to rules we will follow:

1. **Remove the AI tells.**
   - Eyebrow labels on every heading.
   - Pulsing "live" dots.
   - Interpuncts between words.
   - Numbered 01 / 02 / 03 sections.
   - Three icon cards in a row.
   - Pastel gradients.
   - Dithered photos.
   - One italic serif word inside each headline.

   Our current page has two of them: the pastel cream, and an accent colour spread too evenly.
2. **Use colour 60 / 30 / 10.** One loud accent gets a job and only that job.
3. **Let the product break the grid.** Show the real thing big in the hero, with real figures pinned to the corners and plenty of empty space around it. Keep one living moment in the hero instead of motion everywhere.
4. **Make waiting states say what is happening** (the "thinking orbs" reel). This one is ours: a hunt takes about a minute, and every stage (searching Reddit, reading 8 threads, checking 41 quotes) can have its own small animated mark. This is the motion identity: **motion that tells you what Hunch is doing**, not decoration.
5. **Effects with meaning only.** From the effects reel, "flashlight" and "follow text" map onto the product's own act of finding the one sentence in a thread. A highlighter drawing across a real quote is our version. Glass shatter, page curl and book flip don't fit and are left out.
6. **Navbar, CTA and footer galleries.** These call for a compact nav with one action, a close section that repeats the input field itself (you can start a hunt from the bottom of the page), and a plain footer: product links, GitHub, the receipt numbers, and no social-icon wall.
7. **Refero groups SaaS styles as warm paper, darkness with structure, and one accent with a job.** The three directions below take one each.

## 5. Three design directions

Each one keeps the same page structure (section 6) and the same honest product visual. They differ in mood, type, colour and how much moves.

### A. Field Notes
- **Mood:** a sharp researcher's notebook, warm paper with evidence marked in highlighter.
- **Type:** Newsreader (display, roman only, no italic accent words) + Geist (UI) + Geist Mono (receipt, counts).
- **Palette (60/30/10):** paper `#F3EEE4`, ink `#1A1814`, rule `#D8CFBF`, secondary ink `#6B645A`; the job colour is highlighter `#FFD23F`, used only where a quote has been checked. A stop red `#C8372D` marks what the checks dropped.
- **Layout:** editorial. Wide margins and a 12-column grid. The hero shows the real hunt screen on a paper sheet that sits slightly forward of the page, with real figures in the corners.
- **Motion level:** medium. The highlighter draws across each quote as it streams in. Dropped cards fold to a grey strip. A small stage mark for each step of the hunt. Nothing moves on scroll except one pinned section.

### B. Signal Room
- **Mood:** a quiet control room listening to the internet; dark, exact, calm.
- **Type:** Geist (display at 120 to 160px, tight tracking) + Geist Mono (labels, receipt).
- **Palette:** ground `#0B0C0E`, surface `#15171B`, line `#26292F`, text `#ECEAE6`, muted `#8B8F98`; the job colour is signal orange `#FF6B2C`, used only for live activity (a search running, a thread being read). Checked quotes turn warm white; dropped ones dim to 30%.
- **Layout:** product over type. The word HUNCH is set huge, with the live app window in front of it, breaking the z-axis. Swiss grid with lots of empty space.
- **Motion level:** high. A field of thread titles drifts and the relevant ones light up, so the hunt is seen as filtering. A stage orb for each step. One scroll-tied moment that walks through the hunt pipeline.

### C. Straight Answer
- **Mood:** the blunt friend who tells you the truth before you waste six months.
- **Type:** Schibsted Grotesk (display, heavy, monumental) + Geist (UI) + JetBrains Mono (receipt).
- **Palette:** white `#FAFAF7`, ink `#0E0E0E`, grey `#E6E4DF`, secondary `#5E5B56`; the job colour is verdict green `#14B85A` for "worth asking". The checks' rejections are shown by strikethrough in ink, not by colour.
- **Layout:** Swiss and typographic. The headline is the verdict itself, at 140px. The app sits below as a document. Big numbers come straight from `npm run measure`.
- **Motion level:** low. One moment: a card flips from "Worth asking" to "Dropped: the quote isn't in the thread", the strike drawn in 300 ms. Otherwise only hover and press feedback.

**Recommendation: A, Field Notes.**
- The product's core act is marking the one true sentence in a thread, and A turns that act into the brand.
- It stands apart from the dark AI landing pages most of the 280 entries use.
- It's the closest evolution of the app judges will click into, so landing page and app read as one product.
- B looks most like an agency site but would need the app re-themed dark, which adds risk. C is the fastest to build but the least memorable.

## 6. Landing page structure (all directions)

One idea per screen at 1440x900. Section, its job, and why it's there:

| # | Section | Content | Why it's there |
|---|---|---|---|
| 1 | Hero | H1: *"Find the people who'll tell you if your idea is wrong."* Sub: *"Hunch reads Reddit and Hacker News for your idea, shows who to ask, who disagrees and who pays — with every quote checked."* The input itself plus a "Replay a real hunt" link. The real app streaming the Jira hunt. | It names the problem and the buyer, and lets the visitor act at once without reading anything else. |
| 2 | The problem | "You read 40 threads and remember the 5 that agree with you." A pile of real thread titles from the sample settles into three lanes. | Names the pain in the visitor's own experience before any feature. |
| 3 | How a hunt works (pinned) | 4 stages with their marks: search → read → check → answer, each showing real figures from the Jira hunt. | Explains in under 10 seconds what happens during the minute of waiting. |
| 4 | The case study | "We had evidence for the problem. We still needed evidence for Jira." The real recorded hunt: people losing action items never mention Jira, Jira users complain about clutter, and a free bot already exists. | This is the proof: a decision changed by evidence. It stands in for social proof until there are real users. |
| 5 | Why you can trust it | Figures from `npm run measure`: 173 of 178 quotes exact, 29 of 78 suggested people dropped by the checks, about $0.011 per hunt, 8 of 8 AI steps on OpenUI. A receipt you can open. | Answers the objection that AI makes things up, using our own numbers. |
| 6 | The money question | The money view: who says they pay, what they pay for, and what only *looks* like money but doesn't count. | It's the second question every founder has, and our most distinctive view. |
| 7 | Objections / FAQ | "Will it post for me?" (never). "Is this spam?" "Why Reddit?" "What does it cost?" "What if no one talks about my idea?" (it says so). | Clears the remaining doubts before the visitor commits. |
| 8 | Price | Free and open source. You bring your keys, or use the hosted demo with 8 hunts an hour. About 1 cent per hunt in Monid costs. | Showing the real cost honestly builds trust. |
| 9 | Close | The input again: "What are you thinking of building?" | The visitor can act wherever their doubts end. |
| — | Footer | Product, GitHub, Built with OpenUI and Monid, a privacy line. | Plain wayfinding. |

Testimonials, logos and customer counts are left out because we don't have them, and inventing them would break the trust the page is built on.

## 7. Frontend architecture

**Stack.** Stay on Vite + React 19 + TypeScript. With 44 hours left, moving to Next.js would cost a day for SEO we can get from static meta tags. Additions:

- **Routing:** the landing page at `/` and the app at `/hunt` (with `#sample` kept working). Both are client routes, lazy-loaded so the app bundle doesn't slow the landing page.
- **Motion:** `motion` (the Motion One / Framer Motion package) for layout and presence. CSS transitions for hover and press. The pinned section uses `position: sticky` plus `IntersectionObserver`, with no scroll-jacking library. Every motion follows Emil's rules: ease-out for entering, under 300 ms for UI, and `prefers-reduced-motion` respected.
- **Fonts:** self-hosted variable fonts through `@fontsource`, preloading the display face and using `font-display: swap`.
- **Images:** almost none. The product is the visual. Any image is AVIF/WebP with sizes set.

**Folder structure (additions in bold):**

```
src/
  main.tsx                 router
  **routes/Landing.tsx**   the marketing page
  **routes/Hunt.tsx**      today's App.tsx, renamed
  **landing/**             Hero, Problem, Pipeline, CaseStudy, Trust, Money, Faq, Price, Close, Footer
  **ui/**                  Button, Input, Badge, Card, Receipt, StageMark, Highlight (shared by both routes)
  **motion/**              tokens.ts (durations, easings), useReducedMotion, Reveal (once, no scroll fade)
  **tokens.css**           colour, type, space, radius, shadow as CSS custom properties
  openui/                  library.tsx (14 components) now built from ui/
  evidence.ts store.ts api.ts
```

**Design system.**
- **Tokens:**
  - 4px spacing base (4, 8, 12, 16, 24, 32, 48, 64, 96, 128).
  - Type scale 1.25 (14, 16, 20, 25, 31, 39, 61, 96, 140).
  - One radius scale (6 and 12).
  - Two shadows.
  - Colour roles: ground, surface, ink, muted, line, plus `job` and `stop`.
- **Components:** one button pair (primary and quiet), one card style, one badge set (worth asking, challenges, research, dropped, unknown).
- **Shared:** the landing page and the OpenUI components use the same `ui/` primitives, so the hero's product visual is the actual app component and not a copy.

**State and data.** The app keeps its current approach: renderer state in OpenUI, the founder's choices in localStorage per thread, and the stream parsed by `api.ts`. The landing page has no server state. Its hero replays `fixtures/demo.json` through the real renderer.

**Loading, error, empty.**
- **Loading:** the hunt stages are the loading state, each with its stage mark and live count ("reading 5 of 8 threads").
- **Error:** what failed, what still works ("Live hunts are off; the recorded hunt still works"), one retry.
- **Empty:** "Nobody is talking about this yet", with the searches Hunch ran, as a finding rather than a failure.
- **Rate limit:** the reset time and the replay link.

**Accessibility.**
- WCAG 2.2 AA contrast, checked per token pair.
- A skip link, and focus rings that are visible and not covered by the header.
- Streaming text announced through a polite live region at stage level, not every token.
- Every animation has a reduced-motion version where content is visible at once.
- Targets at least 44px. The highlight colour never carries meaning alone: "checked" is also written.

**Responsive.** Breakpoints at 390, 768, 1024 and 1440. At 390: one column, the hero's product frame below the input and cropped to the first card, full-width buttons, and the pinned pipeline turned into a stacked list.

**Performance targets.**
- LCP under 1.8 s on a 4G phone.
- CLS under 0.05.
- INP under 200 ms.
- Landing JavaScript under 120 KB gzip, with the app route split off.
- Fonts under 120 KB.

## 8. Pre-launch checklist (in order: nothing blocks what comes before it)

| # | Item | How to verify | Tool | Failure it prevents |
|---|---|---|---|---|
| 1 | Tests, types, build pass | `npm test && npm run build` | vitest, tsc | Shipping a broken evidence check |
| 2 | No secrets in the bundle or repo | grep the `dist/` folder and git history for keys | git grep | Leaked API keys being drained |
| 3 | Live hunt works on production | one real hunt on the Vercel URL, with the receipt showing Gateway steps | browser | A judge clicks and gets a 503 |
| 4 | Rate limits hold | 9th hunt in an hour gets the limit message | curl | A stranger spends the credits |
| 5 | Replay works with no keys | `#sample` opens under 2 s | browser | The demo dies when the free quota ends |
| 6 | Cross-browser | Chrome, Safari (iOS), Firefox, Edge: hero, stream, follow-ups | BrowserStack free tier or real devices | Broken on the judge's laptop |
| 7 | Responsive | 390, 768, 1024, 1440 screenshots, nothing off-screen at 320 | design-taste gate, browser pane | A judge on a phone sees a broken layout |
| 8 | Accessibility | axe with no serious issues, keyboard-only hunt, reduced motion on | axe DevTools, Lighthouse | Unusable for keyboard and screen-reader users |
| 9 | Speed | LCP, CLS, INP inside the targets above | Lighthouse mobile, `perf.mjs` | A slow first impression |
| 10 | SEO basics | title, description, Open Graph image, canonical, `robots.txt`, `sitemap.xml` | opengraph.xyz, Lighthouse SEO | An ugly preview when the link is shared on X or LinkedIn |
| 11 | Analytics | Vercel Web Analytics on: page view, "start hunt", "replay" events, no personal data | Vercel dashboard | No proof of reach for the post and the judges |
| 12 | Rollback | Note the last good deployment, and know `vercel rollback <url>` | Vercel CLI | A bad restyle at 1 AM with no way back |
| 13 | Submission links | the repo README, the live URL and the video all point at each other | manual | A judge can't find the demo |

## 9. Build order

1. **Tonight (Sat):** pick a direction. Wireframe the landing page and the app's hunt screen in Google Stitch (3 to 4 rounds). Generate web and mobile look frames with Google Flow, if you agree to spend its credits.
2. **Sun morning:** tokens and the `ui/` primitives. Restyle the app's 14 OpenUI components with them, so the product and the page share one system.
3. **Sun afternoon:** the landing sections 1 to 5 (hero with the real replay, the problem, the pipeline, the case study, the trust figures).
4. **Sun evening:** sections 6 to 9 and the footer. Motion pass (improve-animations audit, then review-animations against Emil's rules). Fixes from the break-ui skill.
5. **Sun night:** checklist items 1 to 13, then deploy.
6. **Mon morning:** video in your voice, post, submit before 1:29 PM IST.
