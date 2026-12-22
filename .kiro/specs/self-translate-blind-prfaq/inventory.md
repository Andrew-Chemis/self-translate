# Inventory: Self-translate (blind pass)

Read from code on 2026-12-17. Statuses rest on files opened, not on docs. Nothing is deployed and nothing has run on a real iPhone, so WORKING below means "wired end to end in code and covered by mocked tests", never "seen running against AWS".

Not read, by the blind rules: `.kiro/specs/self-translate-prfaq/`, `.kiro/specs/self-translate-launch/`, `docs/build-notes.md`.

## Server

Hono app, one bundle, run by the Amplify Node adapter (`server/index.ts:15-35`, `amplify.jsonc:6`). Six routes.

### Routes

- **Translate and speak a sentence** (`POST /api/phrases`): WORKING. Validates text (1 to 300 chars) and language, spends a cap slot, calls Claude then Polly, saves for a signed-in caller. `server/app.ts:153-202`.
- **Sign a Transcribe streaming URL** (`POST /api/transcribe-url`): WORKING. Refuses when the caller is already over the sentence cap; presigns have their own counter. `server/app.ts:74-99`, `server/services/transcribeUrl.ts:16`.
- **Fixed example phrases** (`POST /api/examples`): PARTIAL. Cached in process memory only (`server/app.ts:67`); each cold instance regenerates on first tap and spends a shared budget of 30 a day (`server/config.ts:45-48`, `server/app.ts:128`). Enough cold starts in a day and the no-account examples answer 429.
- **Daily usage for the signed-in user** (`GET /api/usage`): WORKING. `server/app.ts:143-151`.
- **Backend URL and publishable key for the browser** (`GET /api/config`): WORKING. `server/app.ts:69-72`.
- **Health check that also touches the backend** (`GET /api/health`): PARTIAL. The backend `/health` path comes from an article, not the docs. `server/app.ts:34-37`, `server/services/db.ts:130-146`.

### Translation and speech

- **Natural, literal and gloss in one model call**: WORKING. JSON-schema output, one retry on unparseable output, refusals returned as 422. `server/services/translate.ts:7-29`, `:64-75`, `:109-164`.
- **User text treated as data, not instructions**: WORKING (prompt-level only). `server/services/translate.ts:56`.
- **Neural audio, one voice per language** (Kazuha, Lupe): WORKING. One MP3 for the whole sentence; no word timings, no per-chunk audio. `server/services/speak.ts:21-31`, `shared/languages.ts:15-41`.
- **Model**: `anthropic.claude-haiku-5-5` through the Bedrock Mantle endpoint. `server/config.ts:21`, `infra/bootstrap.yaml:148-151`.

### Data model

- **`phrases`**: owner, language, English, natural, literal, gloss (jsonb), voice, base64 MP3 in a text column, practice-again flag, last-practiced time. Row-level security on all four verbs; rows cascade when the user is deleted. `migrations/20261216000000_create_phrases.sql:1-36`.
- **`usage_daily`**: per day, per kind (sentence, presign, example), per owner; RLS with no policies. `migrations/20261216000001_create_usage_daily.sql:1-16`, `migrations/20261217000000_usage_kinds_and_refund.sql:3-8`.
- No reference data. Example sentences are three fixed English strings, the same for both languages. `shared/languages.ts:22-26`, `:36-40`.

### Auth

- **Email and password with required email verification**: PARTIAL. Config only; email delivery on a deployed backend is unverified. `amplify.jsonc:12-16`.
- **Server acts as the user by forwarding their JWT**: PARTIAL. The error shape for a refused token is untested against a real backend. `server/services/db.ts:36-61`.
- **Trusted origins**: PARTIAL. Only `http://localhost:5173` is listed; whether the deployed URL is trusted by default is an open TODO. `amplify.jsonc:18-20`.

### Cost controls

- **Daily caps** (30 per user, 150 anonymous shared, 600 total; presigns about double): PARTIAL. The rules are atomic in SQL and tested in memory, but the service-role call that runs them is an unverified assumption. `server/config.ts:35-44`, `migrations/20261217000000_usage_kinds_and_refund.sql:13-57`, `server/services/db.ts:64-71`. If it fails, every sentence answers 503 (`server/services/db.ts:73-78`).
- **Slot refund when translation or speech fails**: WORKING. `server/app.ts:57-64`.
- **Anonymous use is one global pool, not per visitor**: PARTIAL. One visitor can use up the pool for everyone that day. `README.md:118`, `server/services/usage.ts:38-48`.
- **Monthly budget alert**: DORMANT. Created only when an email is passed. `infra/bootstrap.yaml:175-202`.

### Personal data and launch blockers

- **Raw recordings never reach the server**: WORKING. The browser streams to Transcribe; the server only signs. `server/app.ts:86-89`.
- **Logs carry status and codes only, never the sentence**: WORKING. `server/errors.ts:15-35`.
- **Account deletion**: PARTIAL. Enabled in config; the request body and bearer auth are guesses. `amplify.jsonc:17`, `src/lib/account.ts:11-38`.
- **Data export**: not built (no route, no screen).
- **Firewall and rate limiting**: none of our own. The Basic plan has no custom rules or rate limits (`/tmp/refs/pricing.txt`); the daily caps are the only bound.
- **Database storage**: each saved phrase holds its MP3 as base64 text (`migrations/20261216000000_create_phrases.sql:11-12`). Basic pauses a backend when a branch reaches 1 GiB. Nothing prunes audio.
- Payments, subscriptions, scheduled jobs, notifications, analytics, admin tooling: none.

### Deploy

- **Stages deployed**: none. First deploy is partway done in a staging account.
- **One-script first deploy** (roles, app, model access, deploy): PARTIAL, never completed. `scripts/first-deploy.sh:32-70`.
- **Deploy on push to main, with release tag**: DORMANT. `.github/workflows/deploy.yml:3-7`, `:59-60`.
- **Weekly keep-alive ping**: DORMANT, and the weekly cron leaves no margin against the 7-day pause. `.github/workflows/keep-alive.yml:4-6`.
- **PR checks** (typecheck, lint, format, test, build): WORKING on pull requests only. `.github/workflows/ci.yml:3-4`, `:27-31`.

## Client

React PWA, phone-first. Targets mobile Safari and desktop Chrome. No native apps.

- **First launch**: WORKING. Loads config, checks the session, lands on Try it. `src/App.tsx:30`, `:47-54`. If `/api/config` fails the app shows an error and a reload hint (`src/App.tsx:66-74`).
- **Try an example with no account and no microphone**: WORKING on the client; depends on the PARTIAL examples route. `src/screens/TryIt.tsx:19-38`, `:49-61`.
- **Say or type your own sentence with no account**: WORKING. `src/screens/TryIt.tsx:82-85`.
- **Speak and see a live transcript**: PARTIAL. Web Audio to 16 kHz PCM to a presigned Transcribe socket, 15 s limit; never run on a real iPhone. `src/lib/recorder.ts:81-110`, `:201`, `:283`.
- **Fix the transcript, then translate**: WORKING. Recording stops at the transcript; typing works without a microphone. `src/components/PracticePanel.tsx:105-126`, `:208-225`.
- **Natural, literal and word-by-word views** (kana and romaji for Japanese): WORKING. `src/components/ResultCard.tsx:23-27`, `:53-84`.
- **"Machine translation" notice on every result**: WORKING. `src/components/ResultCard.tsx:86`.
- **Play and play slowly** (0.7 rate, same audio): WORKING. `src/lib/audio.ts:1`, `:50`.
- **Record yourself, play yours, play target then yours**: PARTIAL. Works for a fresh result; the attempt lives in a blob URL and is gone on reload. Unproven on iOS. `src/components/AttemptRecorder.tsx:46-76`, `:85-102`.
- **Tap a word to hear it; hear the sentence built up in pieces**: not built.
- **Sign up, verify, sign in**: PARTIAL, waiting on real email delivery. `src/screens/Auth.tsx:30-44`.
- **Forgot and reset password**: PARTIAL. Needs the static host to serve `index.html` for `/reset-password`. `src/screens/ResetPassword.tsx:6-9`.
- **Save a phrase, flag "practice again", mark practiced**: WORKING. `src/components/PracticePanel.tsx:34-73`, `src/lib/phrases.ts:49-59`.
- **History: list, filter by language and flag, search, details, delete**: WORKING. Search covers loaded rows only. `src/screens/History.tsx:152-183`, `src/lib/phrases.ts:31-41`.
- **Practise again from History**: PARTIAL. A saved phrase can be played and played slowly (`src/screens/History.tsx:35-46`), but History has no repeat recorder and no session that walks the flagged list.
- **Daily usage shown in Account**: WORKING. `src/screens/Account.tsx:154-159`.
- **Change password, delete account**: PARTIAL (see server). `src/screens/Account.tsx:11-75`, `:77-128`.
- **Privacy and help page**: WORKING; the contact link is empty unless `VITE_ISSUES_URL` is set at build. `src/screens/Privacy.tsx:3`, `:50-60`.
- **Cap reached**: WORKING. Plain message, with a sign-up prompt for visitors. `server/services/usage.ts:109-115`, `src/components/PracticePanel.tsx:232-234`.
- **Install to home screen**: PARTIAL. Manifest, icons and a shell-only service worker exist; no install prompt or hint. `public/manifest.webmanifest`, `src/main.tsx:14-16`.
- **Offline**: the shell loads; every job needs the network. `public/sw.js:3`, `:23`.
- **Paywall, purchase, notifications, onboarding tour**: none (payments are a non-goal).
- **Store readiness**: not applicable.
- **End-to-end tests**: none. 93 unit tests in 11 files mock every AWS and backend call (`tests/app.test.ts:58-378`). No browser test covers the microphone, the Transcribe socket, audio unlock or sign-up.

## Plans

Sources: `intent.md`, `README.md`, code TODOs, commit subjects. The earlier review specs and `docs/build-notes.md` were not read.

### In the author's words

- Target user: "an English speaker" learning Japanese first, Spanish second (intent).
- Problem and promise: "Learn a language by translating your own sentences" (`README.md:1-3`).
- What sets it apart: "a natural version, a literal word-order version, a word-by-word gloss" and "listen to your attempt next to the target. No scoring." (`README.md:3`).
- Business model: none. "Payments or paid tiers" are a non-goal; "cheapest option wins" (intent).

### Desired, not built

- Demo video under 3 minutes; Builder Center article of 500+ words with real running costs (intent, Done means). No draft in the repo.
- Measured costs: every cell is "TBD" (`README.md:105-114`).
- Voice cloning: "a separate, researched phase" (intent, Non-goals).
- Seven `TODO(verify-gen3)` items waiting on a real deploy: `server/config.ts:30`, `server/services/db.ts:43`, `:66`, `:132`, `src/lib/backend.ts:10`, `src/lib/account.ts:14`, `src/screens/ResetPassword.tsx:6`, plus `amplify.jsonc:18` and `migrations/20261216000001_create_usage_daily.sql:15`.

### What "launch" means

A public URL on the free Basic plan that judges and an AI scorer reach without an account through 2027-02-12; the loop working on iPhone Safari and desktop Chrome; a public MIT repo someone else can deploy from; the video and the article (intent).

### Known launch problems

- Not deployed; no real-device run; all AWS calls mocked in tests.
- Shared auth email sender allows about 100 emails a day per account (`README.md:72`); sign-up needs a verified email.
- The anonymous pool is global (`README.md:118`). An AI scorer has no microphone, so its path is the examples and the typed sentence.
- Close prior art: BabbleBack (speak, hear it echoed) and Franca (typed phrases in a cloned voice). The repo does not say how this differs.

### Doc drift

- `README.md:120` points readers of a public repo at `docs/build-notes.md` for the unverified items; whether that file suits a public audience was not checked.
- `README.md:71` says set `APP_URL` after the deploy prints it; no URL exists yet.
- The Privacy page states the caps as fixed numbers (`src/screens/Privacy.tsx:42-46`) while they are env-configurable (`server/config.ts:35-48`).
- `LICENSE` is MIT, as the intent asks; the README does not mention the license.
