# Status note (Sun 20 Dec, about 14:00 IST)

The overnight run stalled at about 03:50 IST and resumed at 12:54 IST. Submissions close **Mon 21 Dec, 1:29 PM IST**.

## Done (all committed locally, none pushed or deployed)
| Commit | What |
|---|---|
| `cd82257` | Evaluation fixes; the landing page and app lead with the live app; wider layout; `/api/status` |
| `1e34c52` | Leaving a tool and complaining about it told apart (22 cases); generic plan words can't become the premise; billing guard; 270 s deadline; prompt-steering lines removed |
| `9c97383` | Screen-reader page title; standalone links at least 24px tall |
| `dc5e985` | Arrow keys, Home and End on the view tabs; focus alone never starts a paid search |
| `412786d` | Monid provenance: every post and read thread names the Monid tool that fetched it, on screen and in the research note |
| `db90c5e` | Live-first 60-second script (`docs/handoff.md`); submission drafts (`docs/submission.md`) |
| `0563e6d` | Final review fixes: each mention judged next to the name (the reviewer's 37 sentences now a test); a Title Case idea no longer makes "Tool" the premise; data rule and wider injection filter in every prompt; deadline setting typo-proof; doc claims corrected |

**Checks at `0563e6d`:**
- 237 tests pass, the typecheck is clean, the build works.
- Replay figures unchanged: 6 of 6 quotes, $0.0134.
- Browser: no sideways scroll at 375 px, no console errors, one `h1`, no target under 24 px. The landing page passes the automated accessibility audit.

## Independent final review (at `db90c5e`, before `0563e6d` fixed its findings)
- Readiness 3.50 out of 5, up from 3.05; offline coverage only. "Good enough to submit for the hackathon; limited pilot for production."
- Its rubric scores: Usefulness 4, Interface fit 4, UX polish 3.5. It said the biggest gains would come from fixing the stance misses and the Title Case premise (both now fixed), from Monid tool names visible in the recording, and from a live run on Vercel.

## Against the judging criteria (my judgement)
- **Usefulness, 4:**
  - the replay shows a real decision: the problem is real, the Jira premise isn't;
  - you leave with a question to ask and a research note.
  - It's still a 3 for anyone opening the deployed site, because live hunts fail there without keys.
- **Interface fit, 4–5:**
  - every question gets its own OpenUI screen (who to ask, the premise check, pricing, the research note);
  - each screen streams in as it is written;
  - state survives switching views.
- **UX polish, 4:**
  - loading, empty, partial and failure states are all covered;
  - the layout works at 1920, 1366 and 375 px;
  - keyboard access works.
- **Best Use of Monid:**
  - discovery, inspection, a price cap and fallback when a tool hits its limit, all visible on the receipt;
  - each post now names the Monid tool that fetched it.

## Still missing
- The recording predates provenance, so the replay shows no Monid tool names; a live hunt does.
- Sarcasm still counts as a mention, which is accepted.
- The rate limit is per server instance; a Monid budget cap is the real ceiling.
- Tool names and posts sent back by the browser on a follow-up are shape-checked, not proven; a visitor can only fool their own screen.

## Needs you
1. **Keys in Vercel:**
   - `npx vercel env add THESYS_API_KEY production`
   - `npx vercel env add MONID_API_KEY production`
   - and set a Monid budget cap.
2. **Push and deploy** the nine local commits (`cd82257` to the latest).
3. **A few live hunts** on different ideas, about $0.01 each, so there is evidence beyond the one recording. Re-recording the sample would add provenance to the replay, but needs your OK.
4. **Video:** record the 60-second video from `docs/handoff.md`, live on your machine with `npm run demo`.
5. **Post and submit:**
   - post with the text in `docs/submission.md`, tagging @openuidev, after checking Monid's handle;
   - submit in the Application track, ticking Best Use of Monid.
