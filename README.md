# Hunch

**Type a startup hunch. Get the people who need it right now, each as a card you can act on.**

Hunch searches Reddit and Hacker News live through [Monid](https://monid.ai), then answers with a screen built in [OpenUI](https://www.openui.com). The screen holds a verdict on the hunch, the real people who have the problem today, and a helpful reply for each one that you edit and post yourself.

Built for [Burn The Chat](https://www.burnthechat.com), the OpenUI buildathon.

## Why
GummySearch, the Reddit research tool more than 135,000 founders used, shut down over Reddit API licensing ([its founder's note](https://gummysearch.com/final-chapter/)). The tools left behind return lists of links. A chatbot asked the same question names nobody: we asked one three times and got 0 people and 0 links ([measurement](docs/measurement.md)).

## What you see
1. **Verdict.** Build it, dig deeper or pass, with one sentence of reasoning. Each signal behind it is a count of real posts you can open. The app does the counting, so the model never writes a number.
2. **Tabs.** Everyone, asking for a tool, would pay, has a workaround, venting. They filter the queue instantly with no new model call.
3. **People to help.** One card per person: what they need, their real words with a link, and a reply draft. "Copy reply & open thread" copies your edited reply and opens their post. Hunch never posts anything.
4. **New since you looked.** The newest posts on the topic, fetched live from your browser.
5. **Next steps.** Follow-ups such as "Judge it as a paid product". They edit the screen in place instead of redrawing it.
6. **Monid receipt.** Every tool the agent found, inspected and ran, with the cost from Monid's billing record.

## How OpenUI is used
| OpenUI feature | Where |
|---|---|
| Custom component library (`createLibrary`) | 9 Hunch components in `src/openui/library.tsx`: Hunt, Verdict, Signal, Tabs, Queue, Person, Fresh, NextSteps, Next |
| Streaming render | The verdict and the cards build in as the answer arrives |
| Reactive state (`$show`, `reactive`, `useStateField`) | The tabs narrow the queue with no model call |
| Query with a tool provider | `Query("new_posts", …)` fetches new posts from the browser through `/api/fresh` |
| Actions (`useTriggerAction`, `@ToAssistant`) | Next buttons send a follow-up |
| Incremental editing (`editMode`, `mergeStatements`) | A follow-up is a small patch merged into the screen; the page shows the tokens saved |
| Generated system prompt (`generateSystemPrompt`) | Built from the library spec, with tools, bindings and edit mode on |

## How Monid is used
For every hunch, the server:
1. Plans three Reddit searches (the pain, a request for a tool, the workaround) and one Hacker News search.
2. Calls Monid `/v1/discover` to find search tools for each site, at request time.
3. Calls `/v1/inspect` to read the chosen tool's input schema and price, and fills the input from the schema.
4. Calls `/v1/run` for each search in parallel and polls `/v1/runs/:id`.
5. Puts each step on the receipt, with the cost from the run's billing record.

If the wallet is empty, Hunch falls back to Monid's free Reddit search and says so on the receipt. Set `MONID_FREE_ONLY=1` to use only free tools.

## Why the quotes can be trusted
The model sees each post with a short id (`r4`, `h2`) and may only cite ids. The Person card reads the quote, author, date and link from the fetched post. A card with an id that was never fetched renders nothing. The tests check that every id in the sample was fetched.

## Run it
```sh
npm install
cp .env.example .env   # add THESYS_API_KEY (or FALLBACK_API_KEY) and MONID_API_KEY
npm run spec
npm run api            # API on :8787
npm run dev            # page on :5173
```
Without keys, "See a sample hunt" still works. It plays a saved hunt: real posts fetched on 18 Dec 2026, labelled as a sample on the page.

Free tiers are enough: the OpenUI Gateway's free models (about 100 calls a day) and Monid's free Reddit search (about 50 calls an hour). A hunt uses 2 model calls and about 4 Monid runs.

```sh
npm test        # unit tests, with Monid simulated
npm run build   # typecheck and production build
```

Deploys to Vercel: a static Vite site plus `api/hunt.ts` and `api/fresh.ts`. Set the same keys as environment variables.

## Limits
- Read-only, public posts only. Hunch stores nothing on a server; "done" marks live in your browser.
- Results depend on what Reddit and Hacker News search return for the planned queries.
- Follow-ups reuse the posts already found. They do not search again.

MIT licence.
