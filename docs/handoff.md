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

## New since 66bb3cc: the problem and the idea are checked apart
Codex found the first screen saying teams want action items "sent to Jira" when none of the three people it shortlisted wrote Jira. Evidence that a problem exists is not evidence that the founder's answer is wanted, so the app now counts the two separately, for any idea that names a tool. It doesn't special-case Jira.
- **Opening.** Under the headline: "The problem: 3 people describe it in their own words" and "Jira, from your idea: not checked against their words yet" with **Check for Jira**. The model's line about Jira is replaced: "Nothing they wrote yet shows they want Jira: that part is still your idea." The prompt now forbids that claim too.
- **The check.** The headline becomes "0 of 3 mention Jira" and a third count reads "Worth asking 3 → 0". Each person is checked in turn: Jira struck, "not in their post or replies", and what they name instead (Bluedot, no tool, Ninety). Only the author's own words count.
- **Next step.** "Find out where their work goes today": pick one of the three, edit one question that doesn't name Jira ("You wrote “remembering who agreed to do what a few days later”. The last time that happened, what did you open first to sort it out?"), and **Use this question**. Their own draft stays until then, and "Put my earlier question back" restores it.
- **Money.** The cost question now replaces a draft (with the same undo) instead of being appended to it. Someone who already put a number on it (the executive assistant's three hours) is shown with their words, not asked again.

## Retest points, in order
1. **Problem versus idea.** Replay. The opening must not say anyone wants Jira. Choose Check for Jira: 0 of 3, then the three checked rows, then the question. Use it for one person, put the old question back, choose Show everyone and Check again.
2. **Days.** With the check on, 14 and 30 days both stay at zero in this recording.
3. **Money.** Open "Could I charge for this?". The default person hasn't mentioned money. Pick the executive assistant: no button, their own words. Pick the team lead: Ask this instead, then undo.
4. **Phone.** At 390 px: no sideways scroll, and the three counts stack.

## Verified
- 133 tests, typecheck and production build pass. Evidence probes: 0 differences in 12.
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
We had evidence for the problem. We still needed evidence for Jira. Three people describe losing track of who agreed to what, and none of them writes Jira. Two name what they use: Bluedot and Ninety. Jira threads in the same search are about backlog noise and AI bloat. That is about these posts only. It doesn't show nobody wants the product, and it gives no build-or-pass verdict. It says what to ask next.

## 60-second recording (the current replay)
| Time | Show | Say (your own words) |
|---|---|---|
| 0–8 | The idea typed in, replay starts | "I wanted to build this: meeting notes into Jira tickets." |
| 8–20 | Three people worth asking, the highlighted quote, the two counts | "Three people have the problem, in their own words. Jira isn't checked yet." |
| 20–32 | Check for Jira. Let "0 of 3" and "3 → 0" stand | "Which of them actually use Jira? None of them says so. One uses Bluedot, one uses Ninety." |
| 32–45 | Pick the team lead, edit the question, Use this question | "So I don't pitch Jira. I ask where their work goes today." |
| 45–55 | Could I charge for this? The assistant's three hours, then the cost question for someone else | "Time spent isn't money offered. This person already told me the time." |
| 55–60 | The receipt | "Real posts through Monid, about a cent. I know what to test before I build." |

Say "recorded" on screen if you use the replay. The receipt reads 32 posts, 8 threads read and $0.0118 on opening, and more after the money question, because it runs its own searches. Quote what is on screen.
