# Handoff for independent review

## Reproduce
```sh
npm run demo                 # clean copy, no keys, http://localhost:8787
npm test && npm run build
npm run measure -- fixtures/demo.json
```

## New since d40d6f7: OpenUI Gateway by default
Every AI step now runs on the OpenUI Gateway (free Gemini 4 Hydrogen for screens, Gemini 3.6 Flash for small steps), with Nebius only as backup. The receipt shows each AI step and who answered it. Check: replay, open "Where this came from", and confirm 8 of 8 AI steps say OpenUI Gateway. The sample was re-recorded live through the Gateway.

On the same saved Jira evidence, Gemini 4 Hydrogen with `reasoning_effort: "low"` had 6 of 6 quotes exact and 3 of 3 people passing the checks, in 11 s. A live hunt is slower than on Nebius: 60–80 s against about 30.

## Retest points, in order
1. **Only people who mention Jira.** Replay, choose the suggestion. The Kylon team moves to research with the reason, and nobody fits within 14 days. Choose 30 days: the analyst appears, with the sentence that mentions Jira. Rule them out, open "Could I charge for this?", come back, undo. The condition holds at each step. "Show everyone" lifts it.
2. **Who is speaking.** The writer who mentions "my sales lead" is shown as a team, in the list and the headline.
3. **Question.** It is written in a separate step that reads only that person's post and replies. Questions that ask for an opinion or a price are rejected.
4. **Start-up.** Replay reached the decision in 1.0 s and was ready in 1.3 s on the dev server, down from 9.4 s.
5. **Phone.** At 390 px: no sideways scroll, and the decision and quote are on the first screen.

## Verified
- 126 tests, typecheck and production build pass. Evidence probes: 0 differences in 12.
- Clean copy with no `node_modules`: `npm run demo` installed, built and served the page. Sample worked, live correctly refused without keys. Windows only.
- Live hunts through the page, including the money question (13 s) and reopening a saved hunt after refresh at no cost.
- Real failover: the free Reddit tool hit its limit mid-hunt and a paid one finished the job.
- Browser: draft survives filter, money view, rule-out, undo and refresh; blocked clipboard is handled; "Replied" only when confirmed.

## Not verified
- Vercel, macOS, Linux, screen readers. How long the Gateway's free daily limit lasts under real traffic.
- Codex's `hunch-browser-check.js` was not run here.
- Any human test. Any reply to a real person.
- The two follow-ups in the sample were recorded minutes after its searches, on the same posts.

## Decisions made from using it
- Hunting Hunch's own idea surfaced "No chat, template or tool can tell you if an idea will work." Hunch gives no build-or-pass verdict and says what is still unknown.
- The same run showed "don't want to pay $150" filed as spending. Refusals with a price now count as refusals.

## Story the evidence supports
The founder starts with "creating Jira tickets is the painful part". Several threads say something else: every comment became a task, tentative dates became deadlines, owners were guessed. A hypothesis to test is that deciding which commitments deserve a ticket is the harder problem. A handful of threads can't prove it.

## 60-second recording
| Time | Show | Say (your own words) |
|---|---|---|
| 0–8 | The idea typed in | "I wanted to build this last month. I was sure the painful part was typing the tickets." |
| 8–20 | Kylon team's quote, "every small comment into a task" | "They'd automated it already. That wasn't the problem." |
| 20–32 | Only people who mention Jira, then 30 days | "So who actually lives in Jira? One person left, and it tells me why." |
| 32–45 | Could I charge for this? Scroll to "doesn't count" | "Nobody said they'd pay. These look like money, and aren't." |
| 45–55 | Add the cost question, receipt | "Every line came through Monid, for about a cent." |
| 55–60 | The edited question | "I still don't know if it's a business. I know what to ask." |

Say "recorded" on screen if you use the replay. Only use the first line if it's true for you.
