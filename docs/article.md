# Self-translate: learning Japanese from the sentences I say, on Amplify Gen 3's free plan

Self-translate is for anyone learning Japanese, Spanish or Italian who has things to say and nobody patient enough to practice them with. I say an English sentence from my own day; a few seconds later I hear it in Japanese, see how it's built, slow it down, tap any word, and rebuild it by ear from the last chunk until I can say it myself. I built it for the AWS Builder Center "Amplify Your Ideas" competition on AWS Amplify Gen 3's free Basic plan, and it's live at [self-translate.amplify.app](https://self-translate.amplify.app) with no account needed.

## The problem

Courses choose the sentences. A year of textbook dialogue about someone else's train ticket still left me unable to say what I told a coworker that morning. Translators answer and move on, and echo apps play my sentence back once at full speed, which proves it can be said without teaching me to say it. A twelve-word Japanese sentence heard once is noise to a beginner.

## What I built

- **Speak**, with no account and no microphone: 32 sample phrases at three levels (12 Beginner, 12 Everyday, 8 Challenge), three on screen at a time, with Shuffle.
- **The other direction.** I speak Japanese with no prompt, see what was heard and what it means, and answer whether I meant it. If not, I write what I meant and get my sentence beside a correct one, with the missing words sent to review. No audio is made until I say yes.
- Every translation on one screen: the natural sentence, the meaning of the word that is sounding or tapped, and the literal version (the target word order, in English). Japanese has a kanji, kana and romaji toggle.
- Normal and slow speed modes. Slow is `playbackRate` 0.7 in the browser rather than a second synthesis, and tapping any word plays only that word, because Amazon Polly's word speech marks tie each word to its moment in the audio.
- **Build up** plays the last chunk, then the last two, then three, with a pause after each for me to repeat.
- **Learn | Say it.** Say it hides the target and shows only the English. I say it or type it, and get two signals: a meaning check from Claude, and the words the speech engine recognised, marked green or red under "Heard as". It shows what a speech engine heard, never a grade.
- With a free account, phrases save privately (300 per person) and come back for spaced review: Again brings a phrase back in 10 minutes, and Got it doubles the interval up to 60 days.
- A public Costs page with today's usage against the caps, and a Privacy page.

## How Amplify Gen 3 is used

Gen 3 runs most of the app. It serves the Vite build from its CDN, runs one Node.js compute function (my Hono server on `/api`, bundled with esbuild), and gives each environment a Postgres 17 branch with row-level security, a Data API and managed email sign-in. There's no secret key to leak: the server reaches the Data API as `service_role` by SigV4-signing with its runtime role, and user writes carry the user's own JWT, so SQL policies in `migrations/` decide what anyone can read.

GitHub Actions deploys through an OIDC role: one build goes to the preview environment, is checked there, and then goes to production. My first scripted deploy took 177 s, and 112 s of that was inside Amplify (77 s queued, 23 s for five migrations, 37 s building and deploying). `aws amplifygen3 local run` earned its keep on day one by rejecting an `amplify.jsonc` my formatter had filled with trailing commas, which every unit test had accepted.

Gen 3 has a Bedrock integration, but nothing for Polly or Transcribe, and the Mantle endpoint the Anthropic SDK calls authorizes `bedrock-mantle:CreateInference` rather than `bedrock:InvokeModel`. So each environment gets its own least-privilege runtime role from a CloudFormation template.

## Building the backend twice, the second time with the Amplify skill

The app was already live when I installed AWS's `aws-amplify` agent skill (version 3) on December 22, 2026, so the skill did not write the first version. I had the agent review the backend against it, then rebuild the database schema and account deletion with the skill loaded. That gave me two versions of the same backend to compare. I ran both on Amplify's local stack with accounts that signed up by email.

|                                                   | Before            | With the skill |
| ------------------------------------------------- | ----------------- | -------------- |
| Delete account                                    | failed with a 401 | works          |
| Functions that bypass row-level security          | 9 of 15           | 0 of 10        |
| Tables shared between learners                    | 1                 | 0              |
| Functions a learner can call                      | 6                 | 3              |
| Tables with a limit on what one learner can store | 1                 | 5              |
| Foreign keys without an index                     | 1                 | 0              |

**It caught a button that never worked.** The skill sends you to `aws amplifygen3 local run` to test sign-in for real. There, Delete account answered 401: my app sent the user's token to an endpoint that accepts only a session cookie. The unit tests had passed because they mocked the reply. The skill documents an admin client for the server, so deletion now goes through my API, after a password check.

**It made the design smaller.** The first version kept one catalog of words for all learners, and needed functions that bypass row-level security to maintain it. An earlier review had found that anyone could read that catalog, and I had patched it. The skill's default is an owner on every row and no bypass functions. Following it, I dropped the catalog, and that kind of leak went with it.

**It knew the free plan.** A full database pauses the backend for everyone, and I had capped only saved sentences. One learner could store 21,000 practice attempts in a single request. Now everything a learner can write is bounded.

**It put a preview in front of production.** My first pipeline deployed straight from `main`. The skill warns that rolling the site back doesn't roll the database back, and says to check a preview first. Now each deploy runs its migrations on preview's own database, then a script signs in there as a throwaway learner, saves a sentence, confirms a visitor can't read it and deletes the account. If any step fails, production isn't touched. It fits the free plan, which includes two environments.

It didn't fix everything. Row-level security, grants, email verification and the runtime role were already right, and it changed none of them. It didn't find the catalog leak; the earlier review did. I measured no speed difference. The full comparison is in `docs/agent-evidence/backend-rebuild.md`.

## Architecture

![Self-translate architecture on AWS Amplify Gen 3: phone, Amplify hosting, compute, Postgres and auth, Amazon Transcribe, Amazon Bedrock and Amazon Polly, with the deploy path](architecture.svg)

1. `POST /api/transcribe-url` checks the caps and returns a presigned WebSocket URL.
2. The browser streams 16 kHz PCM straight to Amazon Transcribe, 15 s at most.
3. Transcribe streams the transcript back as I talk.
4. `POST /api/phrases` sends the English, counted against the daily caps.
5. One Claude call on Amazon Bedrock returns schema-checked JSON: natural, literal and gloss.
6. Two Polly calls return the neural MP3 and the word marks.
7. For a signed-in user, the phrase is saved under RLS.
8. The response carries the audio.

Step 2 is the decision I'd defend first. The Basic plan's 5 vCPU-hours a month cover the function and builds together, and relaying speech through the function would spend them holding sockets open.

The Speak samples are generated once after each deploy by `scripts/warm-examples.mjs` and stored, so a judge's first tap reads a saved row (0.47 s cached against 4.0 s uncached in my smoke test). Bedrock calls time out at 20 s. A deadline derived from the 60 s function limit and Polly's 25 s budget trims the SDK retry and skips the retry of an unparseable answer when too little time is left. Polly's client speaks HTTP/1.1, because one failed stream on a shared HTTP/2 session failed every concurrent call. A failed call ends inside the function's limit and refunds the visitor's slot, except a model refusal, which keeps its charge.

## What it costs to run

The Amplify Basic plan is $0; past its allowances the backend pauses rather than billing. Transcribe, Polly and Bedrock bill at their own rates. These are estimates from the typical-sentence profile in `server/costs.ts` (6 s of recording, 40 characters of translation, 400 input and 500 output tokens) until a billed week replaces them.

| Per use                                             | Claude Haiku 4.5 (live now) | Claude Haiku 5.5 (planned) |
| --------------------------------------------------- | --------------------------- | -------------------------- |
| Transcribe, 6 s                                     | $0.0024                     | $0.0024                    |
| Polly, 2 calls of 40 characters                     | $0.0013                     | $0.0013                    |
| Claude, 400 in and 500 out                          | $0.0029                     | $0.0003                    |
| **One spoken sentence**                             | **$0.0066**                 | **$0.0040**                |
| One spoken Say it check (300 output tokens at most) | up to $0.0045               | up to $0.0026              |

I'm on Haiku 4.5 because Haiku 5.5's tokens-per-minute quota was 0 in every account I checked; I've asked for 11M. The daily caps bound the worst case: 30 sentences per user, 150 anonymous and 600 in total, with Say it checks on their own counter (600 in total) so they never drain the sentence pool.

| Month   | Use                                | Haiku 4.5 | Haiku 5.5 |
| ------- | ---------------------------------- | --------- | --------- |
| Quiet   | 10 sentences and 10 checks a day   | $3.32     | $1.97     |
| Busy    | 100 sentences and 100 checks a day | $33.24    | $19.74    |
| Ceiling | every cap full, every day          | $199.44   | $118.44   |

Warming the 96 examples costs about $0.40 each time (Polly and Claude, no recording). Polly's free tier (1M characters a month for 12 months) covers about 12,500 sentences.

Every figure above is an estimate. The server logs the model's token counts, and a week of Cost Explorer data will replace the estimates, including the us-west-2 Transcribe rate (`server/costs.ts` assumes $0.024 a minute).

Prices read December 17, 2026: [Amplify pricing](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html), [Polly pricing](https://aws.amazon.com/polly/pricing/), [Transcribe pricing](https://aws.amazon.com/transcribe/pricing/), [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing) (the 10% regional endpoint premium is not modelled), [Bedrock pricing](https://aws.amazon.com/bedrock/pricing/).

## How I built it with a coding agent

I built it with Claude Code, working from a written brief in a repository that checks the agent's work. One command, `pnpm verify`, runs format, lint, typecheck, unit tests, build, packaging, a secret and account-ID scan, the competition-rules check, a prose check on the docs and a screenshot suite, cheapest first, and stops at the first failure. The suite drives the built app in Playwright with every network call, the microphone and the Transcribe socket mocked, and its geometric assertions (nothing moves while a sentence plays) are the gate. Mutating the CSS made 6 of them fail, so I know they bite. Before a release a fresh reviewer with no context reads only the press release and the screenshots and says what is confusing. The loop has to be fast to be used: the quick form takes seconds and runs on every commit, and the full run takes under two minutes because the specs run in parallel on condition waits instead of fixed sleeps.

The agent got three things wrong. `natural` is a reserved word in PostgreSQL, which broke its first migration until a scratch PGlite run caught it. Its first audio downsampler tracked position as a float and produced different samples for chunked and whole input. Its first components created audio during render, which oxlint rejected. `docs/build-notes.md` lists these and what was never verified.

## What I learned

Three tips for anyone starting on Gen 3:

- Run `aws amplifygen3 local run` before the first deploy. Mine caught the trailing commas in `amplify.jsonc` that every unit test had accepted.
- Copy the GitHub OIDC subject from your own repository. GitHub puts numeric IDs in the subject of repositories created after July 15, 2026, so the `repo:owner/name` form in most examples is refused at sign-in. Mine is in `infra/bootstrap.yaml`.
- Install the skill first: `aws agent-toolkit add-skill --skill-name aws-amplify`. I installed it late and built the backend twice.

## What's next

Haiku 5.5 goes live the day the quota arrives, which cuts the per-sentence cost by about 40 percent. Saved audio moves out of Postgres rows (about 31 KB of base64 each by my estimate) to `bytea` and later S3, so the 1 GiB branch limit stops being the first wall. `/api/health` reports which AWS services are configured, for anyone checking the app from a script.

## Links

- App: [self-translate.amplify.app](https://self-translate.amplify.app)
- Code (MIT): [github.com/Andrew-Chemis/self-translate](https://github.com/Andrew-Chemis/self-translate)
- Demo video: TODO YouTube URL (owner: add after upload)

#AWSAmplifyCompetition #daily-life-enhancement
