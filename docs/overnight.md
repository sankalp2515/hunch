# Overnight note (20 Dec, stopped about 03:50 IST)

The session's usage limit was reached early, so the overnight run stopped after the first milestone.

## What got done
- `cd82257` Evaluation fixes:
  - an author who left the tool is never counted as a fit or put first;
  - warnings when searches or thread reads fail;
  - tool names written in lowercase or missing from the known list;
  - a stream that breaks mid-reply is retried;
  - no second paid Monid run;
  - a `/api/status` route;
  - the landing page and app lead with the live app;
  - wider layout.
- `1e34c52` Readiness review fixes:
  - leaving a tool and complaining about it are now told apart (22 cases in tests);
  - generic words can no longer become the premise;
  - billing guard;
  - a 270-second hunt deadline;
  - lines in posts addressed to an AI are removed.
- Not yet committed: an accessibility pass.
  - The app had no `h1`: there is now one, hidden visually.
  - Thread and footer links are at least 24px tall.
  - The landing page had no issues on the automated check.
- 179 tests pass, the typecheck is clean, the build works, and the replay figures are unchanged.

## Against the judging criteria (my judgement, not a measurement)
- **Usefulness:** strong on the replay. It is unproven live in production, because Vercel has no keys.
- **Interface fit:** strong. Each question gets its own screen (who to ask, the tool check, pricing, the research note).
- **UX polish:** good at 1920, 1366 and 375 wide. Arrow-key movement between the view tabs is still missing.
- **Independent review:** "Limited Pilot Only", 3.05 out of 5, before the second round of fixes.

## Still missing
- Arrow keys on the view switcher (`library.tsx:707`).
- Which Monid tool fetched each quote (needs a new recording).
- The demo script in `docs/handoff.md` needs updating for the new landing flow.

## Needs you
1. Add `THESYS_API_KEY` and `MONID_API_KEY` in Vercel (`npx vercel env add … production`), and set a Monid budget cap.
2. Commit the accessibility changes, then push and deploy.
3. Run about 5 live hunts on different ideas (about $0.01 each), so there is evidence beyond the one recording.
4. Record the 1-minute video, make the public post tagging @openuidev, and submit before Mon 21 Dec, 1:29 PM IST. Tick "Best Use of Monid".
