# With and without Hunch

Run on 18 Dec 2026. Counts come from a script over the saved files, not by hand.

## The question
"I am thinking of building X. Is it worth building? Find me 5 real people on Reddit or Hacker News who have this problem right now. For each, give a link to their post and quote their exact words."

Asked for three hunches:
1. An SDK that lets AI apps answer with real UI instead of walls of text
2. Invoice reminders for freelancers
3. A tool that turns meeting notes into Jira tickets

## Without Hunch: a plain chatbot
Claude Sonnet through the Claude Code CLI, with no web tools available. The full answers are in `baseline/`.

| Hunch | Real people named | Reddit or HN links | Quotes |
|---|---|---|---|
| 1 | 0 | 0 | 0 |
| 2 | 0 | 0 | 0 |
| 3 | 0 | 0 | 0 |

It did not invent anyone. All three answers said it could not search and would not make up quotes. Each gave search tips and a general opinion instead.

## With Hunch
The saved sample for hunch 1 (`fixtures/demo.json`): real posts fetched on 18 Dec, and a screen written by the same model family using Hunch's prompt.

| | Hunch |
|---|---|
| People named | 10 |
| Each linked to the post it came from | 10 of 10 |
| Quotes shown | 10, read from the fetched post, never written by the model |
| Verdict | "Dig deeper": real pain, but crowded and nobody says they'd pay, with 11 posts behind three signals |

## What this shows, and what it does not
- A chatbot without live data cannot name the people who have your problem. Hunch can, and every card links to the real post.
- Hunch cannot invent a quote. The model only cites a post id, and the app reads the words and link from the fetched post. A made-up id renders nothing (tested).
- This is three questions, not a benchmark. Hunches 2 and 3 have not been run through live Hunch yet, because that needs the Monid and model keys. Run them before quoting a three-for-three figure.
