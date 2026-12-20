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
- 237 tests, typecheck and production build pass. They include 37 stance sentences and the title-case premise cases from the independent review at db90c5e (`test/stance.review.test.ts`).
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

## 60-second recording (live first, replay as fallback)
Record on your own machine with keys in `.env` (`npm run demo`), so the hunt is live. If a live hunt is slow or thin, use the replay for 8–45 and say "recorded".

| Time | Show | Say (your own words) |
|---|---|---|
| 0–6 | Landing. Type "A tool that turns meeting notes into Jira tickets" in the hero box, Find who to ask | "I have an idea. Before I build it, who should I talk to?" |
| 6–16 | The hunt streams: status lines, then the screen draws while the answer arrives. Open "Where this came from" for a second | "Monid finds and runs the Reddit and Hacker News tools." On a live hunt, point at a thread's "via Monid" line: "Each post says which Monid tool fetched it." The recording predates that line, so skip it if you use the replay. |
| 16–26 | The Decision: the problem in their words, then Check Jira fit, and the count strikes to 0 | "Three people have the problem. None of them uses Jira: the problem is real, my premise isn't proven." |
| 26–36 | Ask about their current workflow, pick one person, edit the question, Ask this, Copy question | "So I ask where the work goes today, in their words, without pitching." |
| 36–46 | Could I charge for this? A new OpenUI view: what they already pay, what's free, money claims that were dropped | "A different question gets a different screen, not a longer chat." |
| 46–56 | Back to conversations: the filter and draft are still there. Copy research note | "I leave with evidence, the open premise, the next question and every source." |
| 56–60 | The receipt line: posts, threads read, AI steps on the OpenUI Gateway, Monid cost | Read the cost off the screen ("about a cent" held for the recorded hunt). "Hunch never posts for you." |

Read numbers off the screen; a live hunt's counts differ from the recording's (54 found, 32 kept, 8 read, 5 AI steps, $0.0118).

## What changes state, and how
| Action | What happens | Model calls |
|---|---|---|
| 14 / 30 / 90 days, lens switch back, Show everyone, Not a fit, undo, drafts | OpenUI bound state ($days, $view) or app state, rendered at once | 0 |
| Check Jira fit, a typed change | An OpenUI Lang patch for one panel, grafted into the screen (`server/graft.ts`). Replayed from the recording in the sample | 1 live, 0 in replay |
| Could I charge for this? | New Monid searches, then a generated money view merged as a patch | Monid searches + 1, recorded in the sample |
| Latest posts | An OpenUI `Query` to the `latest_posts` tool | 0 models, 1 Monid search live |
