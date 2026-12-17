# Blind gap analysis: Self-translate

## How it was graded

A blind run of the working-backwards method on 2026-12-17, every step on Claude Fable: one reviewer inventoried the code and wrote the press release without access to the earlier review; a firewalled reviewer derived 70 features from that release and the owner's intent only; three verifiers graded them against the code with `file:line` evidence. The lead opened the code behind every Harmful row and every bug claim below. Nothing is deployed yet, so rows that need AWS to prove are Weak at best. Effort: S under a day, M a few days, L a week or more.

## Tally

| Tier        | Good | Weak | Missing |
| ----------- | ---- | ---- | ------- |
| All 70 rows | 16   | 42   | 12      |

Most Weak rows are complete code that has not met a live backend. The Missing rows cluster in one place: the release's headline, "build up by ear", has no code at all.

## Harmful

**F-53, Costs page.** The release says limits and running costs are shown on a public Costs page; there is no page and no endpoint that returns a day's totals (`src/App.tsx:13`). The competition article must report costs, so this is also the cheapest proof for judges.

## Bugs found along the way

- `src/lib/audio.ts:65-82`: the silent unlock clip fires the shared `ended` and `pause` handlers, so the first play can clear the Playing state and run "Target then yours" before the target starts.
- `src/components/AttemptRecorder.tsx:91-95`: compare creates the target audio after an `await`, outside the iOS tap gesture.
- `server/services/usage.ts:39`: when the example budget runs out, the visitor is told the whole app hit its limit, and the sign-up prompt never shows.
- `server/services/speak.ts:42-46`: the Polly failure message says the text is still shown, but no translation renders.
- `scripts/first-deploy.sh` and README do not mention the one-time Bedrock use-case form, which is what stopped the staging deploy.

## Recommended features, ranked

| Rank | IDs                          | Feature                                                                                                                                                                                      | Effort | Why                                                                                       |
| ---- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------- |
| 1    | F-17 to F-23, F-25           | Build up by ear: word timings from Polly speech marks, tap a word to hear it, the current word highlighted, and back-chaining from the last chunk to the full sentence with pauses to repeat | M      | The originality story against BabbleBack and Franca; 25% of the score and the tie-breaker |
| 2    | F-53, F-59, F-68             | Public Costs page: today's sentence, recording and example counts, cost per sentence from published prices, and logged cap hits                                                              | S      | Harmful row; the article must report costs                                                |
| 3    | F-31, F-30, F-33             | Examples stored in the database once generated, with their own message when the example budget is spent                                                                                      | S      | The no-account path is what the AI scorer uses                                            |
| 4    | F-47, F-43                   | Practice-again session: step through flagged sentences with play, build-up and compare; History rows get compare too                                                                         | S      | Gives "practice again" a loop, not just a filter                                          |
| 5    | F-49, F-54                   | Per-IP request limit on the API, per server instance                                                                                                                                         | S      | One script can empty the anonymous pool                                                   |
| 6    | F-24, F-62, F-14, F-06, F-70 | The bugs above, a character counter, Speak label-in-name                                                                                                                                     | S      | Craft score                                                                               |
| 7    | F-61, F-64, F-69             | Keep-alive every 3 days, README names the Bedrock form, issues link set at build                                                                                                             | S      | Ship gate through judging                                                                 |

## Not recommended now

Video and article (F-66, F-67) are the owner's. Measured costs (F-65) need a live week. Custom email sending to lift the ~100 auth emails a day stays a manual decision.

## Full verdicts

Per-row verdicts and evidence are in the three verifier reports from 2026-12-17 (F-01 to F-25, F-26 to F-47, F-48 to F-70); the counts above come from them.
