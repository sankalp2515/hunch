# What Hunch's checks do

`npm run measure` counts this from saved live hunts. No model, no network.

## Result, 19 Dec 2026
18 live hunts on 4 ideas: invoice reminders, meeting notes to Jira, a UI SDK for AI apps, and Hunch's own idea.

| | Count |
|---|---|
| Model quotes found word for word in a fetched post | 148 of 153 |
| People the model called worth asking that the checks stopped | 27 of 62 |
| Claims that someone pays or would pay, dropped or refiled as not supported | 89 of 112 |

Why people were stopped: 13 quotes came from someone else in the thread, 11 posts were older than 14 days, and 1 each for already solved, sells the same thing, and no matching words.

## What this does not show
- **It is not accuracy.** It counts how often the rules overruled the model. Nobody has yet labelled these threads by hand, so some stops may be wrong.
- **The hunts are not independent.** Several repeat the same idea, and prompts were being improved between them.
- **It is not a human result.** No founder has been timed. Nothing here supports "saves X minutes".
- Recordings stay on the machine that made them, because they hold other people's posts. `fixtures/demo.json` is the one that ships.

## Changing the screen
Same saved evidence, 12 tries each unless noted, two models:

| | Edit the whole screen | Write one panel, then graft it |
|---|---|---|
| "Could I charge for this?" | 8 of 12 | 12 of 12 |
| Any other change | 1 of 8 | 12 of 12 |

"Right" means the merged program parses, has one inbox, and has a money view if that was the question.

## Earlier baseline
On 18 Dec a chatbot without web access was asked the same three questions and named nobody ([answers](baseline/)). That compares live search with no search, so it says nothing about the interface. The fair test gives people the same evidence as text and as Hunch, and is still to be done.
