# Self-translate

Courses teach sentences about someone else's day, never yours. Self-translate is for learners of Japanese, Spanish or Italian who want their own: say or type your own English sentence, and hear it back in Japanese, Spanish or Italian three ways (natural, literal word order, word by word) with neural audio you can slow down, tap word by word and build up from the last chunk. Then switch to Say it, see only the English, and say or type the translation.

![Self-translate on a phone: open an example, hear it, build it up, say it back](docs/media/demo.gif)

Live app: https://self-translate.amplify.app

Built for the AWS Builder Center "Amplify Your Ideas" competition. **#AWSAmplifyCompetition**, category **#daily-life-enhancement**. Source under the MIT license: https://github.com/Andrew-Chemis/self-translate

Speak needs no account and no microphone: samples and typing work for visitors. [About](public/about.html), [article](docs/article.md), [deploy and configuration](docs/deploy.md).

## What it does

- **The other way round**: say something in the language you are learning, read its English and confirm or correct it.
- **Speak**: 32 sample phrases in three levels, generated once after each deploy and stored, so they load without a model call (0.47 s cached against 4.0 s uncached in one smoke test).
- **Learn**: the natural sentence, the meaning of each word as it sounds and the literal word order on one screen, with a kanji, kana and romaji toggle for Japanese.
- **Slow, word taps, Build up**: slow is 0.7x playback in the browser; Polly word marks place each word in the audio.
- **Say it**: the target is hidden. Claude checks the meaning and Transcribe shows the words it heard, marked heard or not heard. It shows what a speech engine heard, never a grade. A word bank replaces the microphone.
- **Miss, drill, Today, proof**: a miss names the missed words and offers a drill or a Build up. Sentences that hold a missed word return on Today, and a weekly proof is an AI role-play that counts your own words used.
- **History and review** with a free account: private phrases (300 at most) and spaced review.

## Architecture

![Self-translate on AWS Amplify Gen 3](docs/architecture.svg)

A phone-first PWA (React, Vite, TypeScript) on AWS Amplify Gen 3: static hosting, one compute function (a Hono server on `/api`), Postgres with row-level security and email sign-in. The browser streams audio straight to Transcribe using a URL the server signs, so the function never holds a socket open. One Claude call returns schema-validated JSON, then two Polly calls return audio and word marks.

### AWS services, by file and route

| Service                     | Role                                                  | File                                                                                     | Route                                              |
| --------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Amazon Transcribe streaming | Live transcript of your speech; the Say it word check | `server/services/transcribeUrl.ts`, `src/lib/useTranscribe.ts`                           | `POST /api/transcribe-url`                         |
| Amazon Bedrock (Claude)     | Translation both ways; the Say it meaning check       | `server/services/translate.ts`, `server/services/meaning.ts`, `server/services/check.ts` | `POST /api/phrases`, `/api/examples`, `/api/check` |
| Amazon Polly                | Neural audio (Kazuha, Lupe) and word marks            | `server/services/speak.ts`                                                               | `POST /api/speech`                                 |
| AWS Amplify Gen 3           | Hosting, compute, Postgres with RLS, sign-in          | `server/services/db.ts`, `migrations/`                                                   | `GET /api/usage`, `/api/health`                    |

## Run it locally

Needs Node.js 24+, pnpm, Docker and the AWS CLI v2.44+. Bedrock, Polly and Transcribe always go to real AWS, so cost applies.

```bash
pnpm install
aws amplifygen3 local run   # terminal 1: Postgres, auth and the Data API in Docker; starts Vite
eval "$(aws configure export-credentials --profile <profile> --format env)"   # terminal 2
pnpm run dev:server
```

Before the last two lines, put the `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` that `local run` prints into `.env`. Run `pnpm verify` before every push (stages in [docs/deploy.md](docs/deploy.md), which also covers deploying your own copy). Accessibility: [docs/accessibility.md](docs/accessibility.md).

## Running costs

All figures are estimates from `server/costs.ts`: one typical sentence is 6 s of recording, 40 characters of audio and 400 input and 500 output tokens, at prices read on 2026-12-17. The Amplify Basic plan is $0 and the backend pauses past its allowances instead of billing. The server logs token counts so a billed week can replace these.

| Item (estimate)                 | Per sentence, Haiku 4.5 (live) | Per sentence, Haiku 5.5 (planned) |
| ------------------------------- | ------------------------------ | --------------------------------- |
| Transcribe streaming, 6 s       | $0.0024                        | $0.0024                           |
| Polly neural, 2 calls           | $0.0013                        | $0.0013                           |
| Claude                          | $0.0029                        | $0.0003                           |
| **Total**                       | **$0.0066**                    | **$0.0040**                       |
| Say it check, spoken, at most   | $0.0045                        | $0.0026                           |
| A full day at every default cap | $6.65                          | $3.95                             |

Projected monthly costs at 100 and 1,000 users a day are in [docs/costs.md](docs/costs.md). Daily caps bound the worst case: 30 sentences per user, 150 anonymous, 600 in total, with Say it checks and examples on their own counters. The Costs page shows today's usage against them.

## Known limits

- Anonymous per-IP limits are best-effort: each server instance counts in its own memory, so the real ceiling is the limit times the instances running.
- Haiku 5.5 is the default model, but its quota was 0 in the accounts checked, so the live app runs Haiku 4.5.
- Checks show what a speech engine heard, not a grade. Translations are machine output and can be wrong.
- The parts that need no account are checked on the live app. Signed-in use and real phones are covered by automated tests with mocks only; `docs/build-notes.md` lists what is unverified.

## License

MIT. See `LICENSE`.
