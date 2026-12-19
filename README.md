# Hunch

**Describe your idea. Hunch shows which conversations are worth joining, which ones challenge your assumptions, and what to ask next.**

You have a free weekend and an idea. Search finds plenty of posts that seem to prove people want it. Most don't: the post is a month old, the author already solved it, the good line came from a commenter, or "would you pay $29 for this?" was another founder asking.

Hunch searches Reddit and Hacker News through [Monid](https://monid.ai), opens the promising threads, reads the replies, and answers with a working screen built in [OpenUI](https://www.openui.com).

## Try it in one command
```sh
npm run demo
```
Needs Node 20.19 or newer. It installs the locked dependencies, builds the page and serves it at http://localhost:8787. No keys needed: choose **Replay a recorded hunt**, which is one real Monid run with its posts, searches and costs. Press Ctrl+C to stop. Set `PORT` if 8787 is taken.

For your own ideas, copy `.env.example` to `.env`, add an OpenUI key (`npx @openuidev/cli@latest generate-api-key`) and a Monid key, and run it again.

## What you can do with the answer
- **See who to ask, and who only looks like a match.** Each person comes with their own words, the age of the post, and what they already tried. Rejected matches stay visible with the reason.
- **Ask "Could I charge for this?"** Hunch runs new Monid searches for prices and adds a second view. The same people carry over, each with what they have said about money. Below it: "Looks like money, but doesn't count".
- **Set a condition**, such as "only people who mention Jira". The app checks each author's own words, says who left the shortlist, and keeps the condition when you change dates, rule someone out or switch views.
- **Disagree.** Mark someone "Not a fit" and the headline, list and money view follow. Undo brings them back with your draft intact.
- **Leave with one question**, written from that person's own replies. You edit it and post it yourself. Hunch never posts.

## What the model decides, and what the app enforces
The model proposes. These rules are code, in [`src/evidence.ts`](src/evidence.ts):

| Rule | Why |
|---|---|
| A quote must exist word for word in the post. The whole sentence is shown. | A cropped quote can hide a "never". |
| Only the author's own words make them worth asking. | The best line in a thread is often a commenter's. |
| Undated, future, closed, solved or older than your window: not offered. | You can widen the window. |
| A question, a refusal or a price list is not a budget. Paying for something else is shown as that. | "Would you pay?" is not "I would pay". |
| "My sales lead" does not make the writer a sales lead. | Wrong names for people lose trust. |
| Opening or copying never counts as replying. | Only you can say you replied. |

In 18 live hunts on 4 ideas, the checks stopped **27 of 62** people the model called worth asking, and **89 of 112** claims that someone pays or would pay. [How this was counted, and what it doesn't show](docs/measurement.md).

## How OpenUI is used
Every AI step runs through the **OpenUI Gateway**: planning the searches, choosing threads, writing the screen in OpenUI Lang, writing each view a question adds, and writing the questions. It uses the Gateway's free Gemini models, and the receipt on the page names the model behind each step. Nebius is only a backup, used when the Gateway is over its limit or a screen fails the checks twice. In the recorded hunt, all 5 AI steps of the first answer ran on the Gateway, and the two recorded follow-ups add 3 more.

| Feature | What it does for the founder | Where |
|---|---|---|
| OpenUI Gateway | Runs every AI step, with a chain of Gateway models before any backup | `server/models.ts` |
| Custom component library | 14 components for this one job | `src/openui/library.tsx` |
| Streaming | The decision appears first, then the people | `server/hunt.ts` |
| Reactive variables | `$view` and `$days` re-sort the whole screen with no new answer | `Lenses`, `Recency`, `Inbox` |
| Query with a tool | This week's posts load from the browser through Monid | `Fresh` |
| Actions | The money tab and suggested conditions ask for a change | `Lenses`, `Next` |
| Patches | A question adds or swaps one view; everything else stays | `server/graft.ts` |
| Generated prompts | Each kind of request is told only about the components it may use | `systemPrompt` in `server/hunt.ts` |
| Saved renderer state | Reopening a hunt brings back the view and date window you left | `initialState`, `onStateUpdate` |
| Renderer errors | A part OpenUI couldn't draw is named on the page, not silently dropped | `onError` in `src/App.tsx` |

**Why patches are grafted.** Asked to edit the whole screen, the model got the money view right 8 times out of 12 and other changes 1 time out of 8. Now it writes only the panel the question is about, and the server attaches it. That was right 12 of 12 times for each.

## How Monid is used
1. `/discover` finds tools for three jobs at run time: search Reddit, search Hacker News, read a Reddit thread.
2. `/inspect` gives the tool's input schema and price. Hunch fills the input from the schema.
3. `/run` does the searches in parallel, with a cost limit on each. If the first round is thin, Hunch searches again in the words people really used.
4. It opens up to 8 threads and reads the replies. This is where "they already solved it" shows up.
5. If a tool hits its limit or fails, the next one takes over. The receipt shows both.

The receipt lists every call with the cost from Monid's own record. A missing cost says "not reported", never $0. A full hunt with follow-ups has averaged about one cent in Monid calls.

## Develop
```sh
npm install
npm run api         # API on :8787, reads .env
npm run dev         # page on :5173
npm test            # 179 tests, with Monid and the model simulated
npm run build       # component spec, typecheck, production build
npm run record -- "Your idea"     # one real hunt, saved to fixtures/
npm run measure     # what the checks did in your recorded hunts
```
It runs on Vercel as a static site with two functions in `api/`: **https://hunch-rho.vercel.app**. Add `THESYS_API_KEY`, `MONID_API_KEY` and optionally `NEBIUS_TOKEN_FACTORY_API_KEY` in the project's environment variables to turn on live hunts. Each visitor gets 8 live hunts an hour, and the server stops at 200 a day (`HOURLY_LIMIT`, `DAILY_LIMIT`).

**Before paid public traffic.** These counters live in each function instance's memory, so on Vercel they are per instance, not per deployment: several warm instances each allow their own 200. The real ceiling is the spend limit you set in Monid and the Gateway's free quota. Set a Monid budget first. When any limit is reached, live hunts answer 429 and the recorded hunt keeps working.

**Ready check.** `/` and `/hunt#sample` load with no keys. `GET /api/status` answers `{"live": true}` only when both keys are set, and the app says so before anyone types. A live hunt returns 503 with "no model or Monid key yet" until both keys are set. Logs hold status codes and timings only: ideas and posts are not logged, and an idea typed on the landing page reaches the app through session storage, not the address.

**Rollback.** Remove `MONID_API_KEY` (or redeploy the previous build from the Vercel dashboard). The site falls back to the recorded hunt with no code change.

**Smoke test after a deploy.** Open `/`, choose Replay the Jira hunt, choose Check Jira fit (0 of 3), Show everyone, then Could I charge for this? and Back to conversations: three people and the lifted filter remain. Then one live hunt, and check its receipt for Monid cost and the Gateway.

## Limits
- Public Reddit and Hacker News posts only. Other places may say something different.
- The checks are word rules, mostly for English. They can miss a real signal, so rejected matches stay readable.
- Runs vary. The same idea can bring back different threads an hour later.
- A live hunt takes about 60 to 80 seconds on the Gateway's free models, and about 30 on the Nebius backup. The recorded hunt opens in about a second.
- The Gateway's free models have a daily limit. When it runs out, Hunch moves to the backup and says so on the receipt.
- Hunts and drafts are saved in your browser only. Usernames are dropped before anything reaches the page or the model.

Built for [Burn The Chat](https://www.burnthechat.com). MIT licence.
