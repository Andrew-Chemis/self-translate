# Build notes

Append-only. Facts only. Dates are 2026-12-16 unless stated.

## What broke or surprised

- `natural` is a reserved word in PostgreSQL. `create table ... natural text` fails with a syntax error at "natural". The migration was run on PGlite (PostgreSQL 17) in a scratch directory outside the repo, which caught it. Columns are `natural_text` and `literal_text`; the API still returns `natural` and `literal`.
- The first `PcmDownsampler` tracked its read position as a running float. A test that feeds the same audio whole and in odd-sized chunks produced different samples at about output index 159, because rebasing the float position moved a window edge by one sample. It now derives window edges from integer arithmetic on the rates and the count of emitted samples.
- `node server/index.ts` (Node type stripping) fails: `@aws-crypto/sha256-js` resolves to an ESM build with extensionless internal imports (`ERR_MODULE_NOT_FOUND`). The server is therefore always run from the esbuild bundle; `dev:server` builds it first and has no watch mode.
- The adapter runs the package.json `build` script before packaging, and rejects a TypeScript entrypoint when tracing is on. `build` is therefore `vite build && node scripts/build-server.mjs` (esbuild bundles `server/index.ts` into `build/server/index.mjs`), and `package` is the adapter command. The brief's "build (the adapter build command)" maps to `package`; `amplify.jsonc` `deploy.build` holds the same adapter command.
- pnpm 12 refuses to finish an install while esbuild's build script is unapproved (`ERR_PNPM_IGNORED_BUILDS`). `pnpm-workspace.yaml` sets `allowBuilds: esbuild: false`; esbuild works without its postinstall.
- oxlint's React rules (`react/refs`, `react/immutability`, `react/set-state-in-effect`) rejected the first component structure (audio player created during render, setState inside effects). Audio is now created lazily inside click handlers in `PhraseSession`.
- `gh api` was refused for the third-party action repositories in this session. Action commit SHAs were read with `git ls-remote --tags` against the public repositories instead.
- The `claude-api` reference has no Bedrock section in the TypeScript README. Client choice came from `shared/model-migration.md` (Bedrock section): `AnthropicBedrockMantle` from `@anthropic-ai/bedrock-sdk` with `anthropic.`-prefixed ids. It signs for the `bedrock-mantle` service, which may need IAM actions beyond `bedrock:InvokeModel*`.
- Gen 3 has no secret key: server code reaches the Data API as `service_role` by SigV4-signing with the runtime role's credentials (backend-keys.txt). The brief's "backend secret key" is implemented that way.
- The publishable key only exists after the first deploy, so a prebuilt first deploy cannot inline it. The browser falls back to `GET /api/config`, which returns the URL and key from the server's environment.

## Not verified (no AWS calls were made, no browser or device was available)

- No AWS API was called. Bedrock, Polly, Transcribe, the Gen 3 backend and the deploy pipeline were not exercised.
- The UI was type-checked, linted and bundled but not rendered in a browser. iOS Safari behaviour (AudioContext unlock, AudioWorklet, MediaRecorder `audio/mp4`, play-after-fetch in History) is implemented from known constraints and untested.
- The SQL migrations ran on PGlite with stub `auth` schema, roles and `auth.uid()`; `consume_usage` caps and `whoami()` were exercised there. RLS policies were not exercised against the real backend.
- `infra/bootstrap.yaml` passes `cfn-lint`; it was not deployed.
- `.github/workflows/*.yml` parse as YAML; the tag-bump script was run against a scratch git repository for first tag, patch, minor, `!:` and `BREAKING CHANGE` cases. Workflows were not run on GitHub.
- A failed translation or synthesis still counts against the caps (the count is taken before the model call).

## TODO(verify-gen3)

1. `amplify.jsonc`: whether `trustedOrigins` needs the deployed URL for sign-up verification links.
2. `migrations/..._create_usage_daily.sql`: whether `service_role` needs explicit table grants.
3. `server/services/db.ts`: error shape for a refused bearer token in `whoami`; `rpc()` via the signed client runs functions as `service_role`; `/health` on the backend URL as the keep-alive touch.
4. `server/config.ts`: whether `AWS_REGION` is set in the Amplify runtime.
5. `src/lib/backend.ts`: whether `var download` provides `AMPLIFY_BACKEND_URL` and the publishable key at build time.
6. `infra/bootstrap.yaml`: exact deploy-role action list (currently `amplifygen3:*`), `bedrock-mantle` IAM actions, log group naming for the runtime role.
7. Not marked in code: how `aws amplifygen3 local run` starts a second (API) server; the README tells the developer to run `pnpm run dev:server` themselves.

## Launch waves 1 and 2 (2026-12-16)

- Usage counters are now per kind (`sentence`, `presign`, `example`) in `usage_daily`; migration `20261217000000_usage_kinds_and_refund.sql` adds the column, rebuilds the unique index, replaces `consume_usage` (new `p_kind` argument) and adds `refund_usage` and `usage_today`. It was not run on PGlite or a real backend.
- Default caps: 30 sentences per user, 150 anonymous, 600 total per day; presigns 60, 300 and 1200; examples 30 per day in their own counter. Presign expiry defaults to 60 s and is clamped to 15 to 60 s.
- Examples: `POST /api/examples {index, targetLang}` serves only `shared/languages.ts` examples, caches per server instance (in-flight promise, dropped on failure) and a miss spends the `example` counter, never the anonymous sentence cap. The cache is lost on every cold start.
- A failed translate or speak refunds its slot (not for a model refusal). A failed presign refunds its presign slot. A failed refund is logged and swallowed.
- Provider failures log name, code, HTTP status and request id only. Model text, refusal explanations and database error messages are never logged. The translate call retries once when the output does not parse, and not on provider errors or refusals.
- `/api/health` answers 503 with `ok: false` when the backend ping reports `down`; `unconfigured` (local development) stays 200. `keep-alive.yml` tries five times with growing sleeps.
- History fetches 51 rows per request (`range`) to learn whether more exist; "practice again" and language filters are applied in the database. The search box filters only the rows already loaded.
- `phrases.owner_id` and `usage_daily.owner_id` reference `auth."user"(id)` with `on delete cascade`, so deleting a user removes both; `tests/migrations.test.ts` checks this statically.
- `VITE_ISSUES_URL` (build-time) is the Privacy and help page's issues link; unset, the page names the repository without a link, so no owner name is committed.
- Password reset redirects to `<origin>/reset-password`; the app reads `?token=` there. The static host's fallback to `index.html` for that path is unverified.
- `infra/bootstrap.yaml` passes `cfn-lint`; the budget resource exists only when `BudgetAlertEmail` is set.

## TODO(verify-gen3) added

8. `src/lib/account.ts`: body (`callbackURL`) and bearer authentication of `POST /auth/delete-user`.
9. Static hosting must serve `index.html` for `/reset-password` (the reset link's landing route); not covered by the docs read.

## Check timings (clean install, local sandbox)

| Command                                       | Time  |
| --------------------------------------------- | ----- |
| `pnpm install --frozen-lockfile` (warm store) | 2.4 s |
| `pnpm run typecheck`                          | 0.6 s |
| `pnpm run lint`                               | 0.1 s |
| `pnpm run format:check`                       | 0.1 s |
| `pnpm run test` (9 files, 71 tests)           | 1.1 s |
| `pnpm run build`                              | 0.8 s |
| `pnpm run package` (build + adapter, offline) | 5.3 s |

## Build-up, costs, examples and limits pass (2026-12-17)

- Gloss entries carry an integer `chunk`; the parser renumbers chunks densely in order, joins only adjacent equal numbers and gives an entry with no valid number its own chunk (`normalizeChunks` in `shared/align.ts`). Rows without chunks get the same treatment on the client.
- Polly word marks are a second `SynthesizeSpeech` call (`OutputFormat: 'json'`, `SpeechMarkTypes: ['word']`, same text, voice and engine); `start` and `end` are UTF-8 byte offsets, converted to string indexes by `byteToCharIndex`. Marks carry no end time, so each mark runs until the next mark's `time`, the last until the end of the MP3.
- The MP3 length comes from walking MPEG Layer III frame headers (`server/services/mp3.ts`); with an unreadable header it falls back to 6 bytes per millisecond (about 48 kbps), a guess.
- A gloss word is located in the natural text ignoring spaces, punctuation, symbols and case, so an emoji or a symbol gloss word matches nothing and forces the estimated fallback. Marks that merge or split words are handled by placing characters linearly inside each mark's interval. Marks failing or no match: timings are estimated by character length and `estimated: true` is returned and shown on the card.
- Timings are stored in `phrases.timings` (migration `20261217000001`). History uses them only when their word count equals the gloss length.
- If the marks call fails, the audio is still returned and timings are estimated; a failed audio call no longer fails the request. `/api/phrases` then answers 200 with `audio_failed: true`, empty audio, no timings, and does not save or refund the slot; `POST /api/speech` retries it, costs one sentence slot, refunds it if it fails again, and saves for a signed-in user.
- Examples persist in `example_phrases` through `example_get` and `example_put` (service_role functions, RLS on, no policies). A spent example budget returns `cap_example`; `decide()` reports `example` for the example kind. An example whose audio failed is neither stored nor cached and its slot is refunded.
- Every cap hit logs one line `{"event":"cap_hit","kind":...,"scope":...}`.
- `usage_costs_today()` feeds `GET /api/costs`; prices live in `server/costs.ts`, all estimates dated 2026-12-17 and unverified against the AWS pricing pages.
- Per-IP limit: token bucket per server instance, first `x-forwarded-for` entry, 20 a minute by default (`RATE_LIMIT_PER_IP_PER_MINUTE`, 0 is off), on `/api/phrases`, `/api/examples`, `/api/transcribe-url` and `/api/speech`. Requests with no header share one bucket.
- `consume_usage` calls `prune_usage_daily()` on every counted use, deleting rows older than 30 days. Migration `20261217000002` also replaces `consume_usage` (same signature) and was not run: no PostgreSQL server was available here, so none of the new SQL has executed.
- Audio: one `HTMLAudioElement` per phrase, unlocked in the first tap, reused; spans are played by setting `currentTime` and stopped by a frame tick with a timer as backup. The silent unlock clip's `ended` and `pause` events are ignored because they only count while a real playback run exists.
- Not run: no browser or iPhone was available, so build-up, highlight and span seeking are covered by a fake `Audio` in tests only.
- keep-alive uses `*/3` in the day-of-month field, so the gap is 3 days except around month ends (1 to 2 days).
- Check timings: `pnpm run test`: 15 files, 174 tests.

## TODO(verify-gen3) added

10. `server/services/db.ts`: `example_get`, `example_put` and `usage_costs_today` are called through `rpc()` on the signed client, assuming they run as `service_role` like `consume_usage`.

## UI and learning pass (2026-12-17)

- Speed is a mode, not two buttons: `self-translate.speed` (`normal` or `slow`, rate 1 or 0.7) in localStorage, read through `PrefsProvider`. Tapping a segment, the active one included, plays the whole sentence, which replaces any play or Build up in progress, so a mid-play switch restarts. Word, chunk, Build up, Compare and the History row button all go through `playInMode` (`src/lib/speed.ts`). Slow word taps run 60 ms longer. Build up's repeat pause is `(span * 1.5 + 600) / rate`.
- Script: `self-translate.script` (`kanji`, `kana`, `romaji`), shown only for languages with readings. Kanji keeps `natural` verbatim and cuts it into tappable words with `locateWords`; a word it cannot find (punctuation, emoji) stays plain text. Kana and romaji are built from the gloss. Romaji text is tagged `ja-Latn`. History search also matches `reading`.
- The language picker is a `日本語 | Español` radio group in the header on the same `self-translate.lang` key. On Try it the open example is derived from `(language, index)`, so a switch loads the same example in the new language. History's language filter starts at the header language and follows it.
- Migration `20261217000005_practice_tracking.sql` adds `practice_count`, `interval_days`, `next_review_at`, check constraints (NOT VALID, like 000003), a partial index, the column-level update grant for all three, and `record_practice(uuid)`, a security invoker function that adds one practice atomically under RLS. Not run: no PostgreSQL server was available.
- Practice counts once per phrase per visit to a card (Build up finished or Compare played), so replaying Compare does not inflate it. Anonymous Try it passes no `practiceId`, so nothing is written.
- Review: Again sets interval 1 and due in 10 minutes; Got it goes 1, 2, 4 and so on to a cap of 60, and unflags. Due means flagged, or `next_review_at` has passed; the session sorts by due date, flagged phrases with no date first. Mastery: New (never practised), Learning (interval under 7), Known (7 or more).
- The Practice screen's week dots come from `last_practiced_at` on each phrase, so a phrase practised on two days shows only its latest day; no `practice_days` table was added.
- `/api/costs` reports `modelId` and `modelPriced`; prices are keyed by model id pattern in `server/costs.ts` (Haiku 5.5 and 4.5, both 1 and 5 USD per MTok, estimates dated 2026-12-17). An unlisted model shows its id with no price.
- Not run: no browser was available, so sticky play bar, focus and scroll, and the dark-mode highlight contrast were checked by reading the CSS only.

## Sample levels, "heard as" check and translate gate (2026-12-17)

- Sample phrases live in `shared/phrases.ts` as `{id, level, english}` (12 Beginner, 12 Everyday, 8 Challenge); `LanguageConfig.examples` is gone. The English is shared by Japanese and Spanish. Ids are stable keys: never reuse or renumber one. `/api/examples` takes `{phraseId, targetLang}` and rejects unknown ids; the per-instance cache, `ExampleStore` and `example_phrases` key by `(target_lang, phrase id)`.
- Migration `20261217000006` deletes the index-keyed rows, replaces `example_index` with `phrase_id`, and recreates `example_get` and `example_put` as `(text, text[, jsonb])` with `search_path = ''` and service_role-only grants. Every example is generated again on first use, which spends the example budget once per phrase and language. Not run: no PostgreSQL server was available.
- Try it: difficulty (`self-translate.difficulty`, default `beginner`) lives in `PrefsProvider`. Three phrases show at a time; Shuffle and a level change pick from the level in the browser (`pickPhrases`, avoiding the phrases on screen when enough others remain). A rolled difficulty change does not close the open example.
- `/api/transcribe-url` accepts an optional `language` of `en-US`, `ja-JP` or `es-US` (the targets' `bcp47`); anything else is a 400 before any slot is spent. It charges the same presign counters as before.
- The attempt is only kept as a MediaRecorder blob (no PCM is captured while recording it), so the check decodes it with `OfflineAudioContext(1, 1, 16000).decodeAudioData`, which resamples to 16 kHz, then streams 100 ms chunks every 25 ms (about 4x real time) and the empty end event, and waits for the service to close (8 s cap). The pacing is a guess.
- Match math is in `shared/match.ts`. Japanese: target kana from gloss `reading` (the word when it has none), transcript NFKC-folded, katakana to hiragana, punctuation removed, character LCS. Spanish: lowercase, accents and punctuation removed, word LCS. Percent is `LCS / max(target length, transcript length)`, so extra heard text lowers it. A target word is matched when all its characters (Japanese) or the word itself (Spanish) are in the LCS; punctuation is neutral. A kanji transcript scores low against a kana target; this is accepted, not corrected.
- Failure shows "Couldn't check this time". The match is labelled as what the speech engine understood, not a pronunciation grade. Anonymous Try it can run the check (it spends the anonymous presign cap) and stores nothing.
- Migration `20261217000007` adds `phrases.best_match smallint` with a 0 to 100 check, a column-level update grant to `authenticated`, and `record_match(uuid, smallint)` (security invoker) which only raises the value. Not run. The History screen does not show the value yet.
- Translate (`src/lib/translateGate.ts`): disabled while the trimmed text equals the last successful translation in the same language this session; a failed translation does not set it. The hint "Edit the sentence to translate again." shows while that is the reason. PracticePanel is the only Translate button.
- Not run: no browser or microphone, so decoding of iOS `audio/mp4`, Transcribe's acceptance of `ja-JP` or `es-US` streaming, the send rate, and the on-screen colours were not exercised. No AWS call was made.

## Say it, price fix, timeouts and phrase cap (2026-12-17)

- Say it (`src/components/SayIt.tsx`): the English sentence is the prompt, the target text stays hidden until graded, and an optional Hint shows the first gloss chunk (`firstChunkHint`). Entry points: a "Say it" button under every `PhraseSession` (History row details, Try it samples, the current Practice result; it replaces the card so the target is not visible) and a Practice-tab mode "Translate | Say it" that draws a saved phrase of the header language, due ones first, with Next phrase. Recording reuses `TranscribeRecorder` with `getTranscribeUrl(anonymous, bcp47)`, so it spends the presign counters like any recording.
- Two signals. The word check is `scoreMatch` unchanged (Japanese in kana, Spanish accent-folded words), rendered green or red with the transcript as "Heard as". The meaning check is `POST /api/check {english, transcript, lang}`: one Haiku call, `max_tokens` 300, effort `low` except for Haiku 4.5, structured output `{back_translation, verdict, note}`, both texts passed as JSON data and declared data in the system prompt. It counts one `sentence` slot through `charge`, is covered by the per-IP limiter, and refunds on any failure other than a model refusal (same rule as translate). No retry: the learner can say it again. Bad bodies are a 400 before a slot is spent. The server never receives the target text.
- Grade (`shared/grade.ts`, `combineGrade`): Correct when the verdict is correct or the word match is 85% or more; otherwise Close for verdict close, or verdict off with a match of 60 or more; otherwise Try again. If the meaning check failed (including a cap hit), the grade rests on the word match alone (50 or more is Close) and a notice says so. The 60 and 50 thresholds are guesses. The screen says it shows what the speech engine understood, not pronunciation.
- Signed in with a saved phrase: `record_practice`, then `gradePhraseById` (reads the stored interval, then Got it for Correct, Again for Close or Try again) and `record_match`. Failures are silent. No migration was needed.
- Not run: no browser, microphone or model call, so Transcribe streaming for `ja-JP` and `es-US`, the model's verdicts and the layout were not exercised.
- `server/costs.ts`: Haiku 5.5 is now 0.10 and 0.50 USD per million tokens (input, output), the list price. No Bedrock regional premium was modelled in the file, so none was added. Haiku 4.5 stays at 1 and 5. The 2026-12-17 note above that gives 5.5 as 1 and 5 is superseded. Still unverified against the AWS price page.
- Timeouts: Bedrock clients (Mantle and runtime) get `timeout` 20 s and `maxRetries` 1 (worst case about 40 s plus the one parse retry in translate, which is a separate call). Polly gets `requestHandler: {requestTimeout: 10 s, connectionTimeout: 3 s}` and `maxAttempts: 2`. Both are asserted on the constructed config in tests; no network call was made.
- Saved-phrase cap: `MAX_SAVED_PHRASES` (default 300). `saveFor` counts the owner's phrases (`select count`, head, through the user's own RLS client) before the insert; at or over the cap the result is returned with the warning "History is full: delete some phrases to save new ones" and nothing is inserted. A failing count is treated as not full, so the insert and RLS still decide. The check and insert are not atomic, so two parallel saves can exceed the cap by one. README and the Privacy page mention it.

## UX review pass, retries, verify loop (2026-12-17)

- UX review (`fable-ux-review-2026-12-17.md`) items 1 to 25 are in. One phrase card (`PhraseCard`) holds the English prompt, a Learn | Say it segment and the writing toggle; `ResultCard` is the Learn body and `SayIt` the Say it body, so Say it is a mode, not a stacked card. Primitives: `Segmented` (14 px icon slot, no weight or border change), `StatusLine`, `Notice`, `Recorder` and `TranscriptSlot`, `ActionBar`, `WordMarks`.
- Try it has three views (list, example, own sentence); the list collapses while a phrase is open and `< Examples` returns. Practice shows the progress strip and the composer; a translation replaces the composer (`< New sentence` brings it back), so at most one `.record` exists per page. The Practice "Translate | Say it" toggle and `SayItPractice` are gone: Review opens each phrase on Say it, and the docked Again and Got it bar pre-selects from the Say it grade (`reviewMode` skips the automatic review grade so it is not applied twice). History rows are a list; Details opens the phrase full screen with Delete in its header.
- `scoreMatch` for Japanese compares the transcript twice (as readings and as surface words); a word counts when either matches and the percentage is the better of the two. A kanji transcript is therefore a match; the earlier "accepted, not corrected" note is superseded. A Correct grade never shows red words.
- Say it takes a typed answer ("Type it instead"), which goes through the same grading, so a visitor without a microphone can use it. The grade label for the lowest grade is "Not yet".
- Layout rules in `CLAUDE.md`: the playing state is an icon in the tapped speed segment plus an out-of-flow live region; no sticky playbar; status lines, the Build up steps row, the transcript slot (4.5 rem) and the mode row keep their height in every state.
- `check` usage kind: `/api/check` counts on its own counter (`CAP_CHECK_*`, defaults 60, 600, 150) so Say it no longer drains the visitor sentence pool. Migration `20261217000008_usage_check_kind.sql` widens the `usage_daily.kind` check and adds `check` to `usage_costs_today()`; it was not run (no PostgreSQL server here). `/api/costs` reports `checks` and `checksTotal`.
- `speak` runs the whole call once more after a transient network error (`ERR_HTTP2_SESSION_ERROR`, `ECONNRESET`, `ETIMEDOUT`, socket hang up, a timeout name or message) after 150 ms; provider errors such as throttling are not retried. A retry spends no extra slot.
- `/api/costs` showing the same price for Haiku 4.5 and 5.5 came from the deployed build predating the 5.5 price fix (both were 1 and 5 USD). The table in `server/costs.ts` was already right; the id patterns now also match `haiku-4.5` and `haiku_4_5` spellings, and a test asserts the two model lines differ by exactly 10x.
- `CAP_EXAMPLE_DAILY` defaults to 80 (31 sample phrases x 2 languages = 62 examples, with room to regenerate). `scripts/warm-examples.mjs <baseUrl>` posts every phrase id in both languages sequentially, 3.2 s apart because the per-IP limit is 20 a minute, retries a rate-limited call once and exits 1 if any failed. `scripts/first-deploy.sh` runs it after the deploy (URL from `--app-url` or the deploy output; it was not run against AWS).
- `pnpm verify` stages: format:check, lint, typecheck, unit tests, build, package, cfn-lint (SKIP when missing), amplify.jsonc trailing commas, secret and account-ID scan, hackathon rules, screenshot suite. `--quick` skips build, package and the suite. `scripts/verify.mjs` runs package.json scripts through `sh` with `node_modules/.bin` on `PATH`, not through pnpm, so the pre-push hook needs no network.
- Screenshot suite: `tests/visual/` (`mocks.mjs` mock layer, `run.mjs` starts `vite preview` on a free port and runs the `*.spec.mjs` files with `node --test`). Only the `playwright` library is installed (no `@playwright/test`), so there are no committed baselines: screenshots go to the ignored `tests/visual/out/` and the geometric assertions are the gate. Mutating the CSS (bold active segment, no min-width on Build up, no status-line height) made 6 of them fail. Chromium plays the silent MP3 generated in code (417-byte zero frames).
- The README "Live app:" line says TBD until a deploy; `check-hackathon.mjs` warns, and fails with `--final`.
- Not run: no real browser, microphone or iPhone; no AWS call; no PostgreSQL for migration 8; the two-column layout (900 px and up) is covered by one geometric test at 1280x800 only.

## PR review fixes (2026-12-17)

- `speak` no longer re-runs the whole call. Polly gets `maxAttempts` 3 with an 8 s request timeout (SDK retries), the audio and marks calls run independently (a marks failure never re-runs the audio call), and one 25 s deadline aborts both. Past the deadline audio failure is `speech_failed` and marks become null. This supersedes the retry and the 10 s and 2-attempt Polly settings in the notes above. Not run against AWS.
- Secret scan (`scripts/lib/repo.mjs`): 12-digit IDs match with `(?<!\d)\d{12}(?!\d)`; `secret[_-]?access[_-]?key` in any assignment form (a value containing EXAMPLE is AWS's documentation placeholder and passes); `sk-ant-`, `ghp_`, `github_pat_`, `gho_`, `xox[abpr]-` token prefixes; private key blocks. Each rule has a test with values built at run time.
- Pre-push (`.githooks/pre-push`, `scripts/check-pushed.mjs`) reads git's ref pairs from stdin and scans the added lines of every commit being pushed (new branches: commits not on `origin/main`), so a secret removed by a later commit still blocks, then runs `verify --quick`. CI also runs `check:secrets` and `check:hackathon`. The check scripts detect their own entry point with `process.argv[1]` and no longer need Node 24.2.
- `check-hackathon` builds the real app (bundled with esbuild, because the AWS packages do not all resolve under plain Node) with fake dependencies and asserts that anonymous POSTs to `/api/examples`, `/api/phrases`, `/api/check`, `/api/transcribe-url` and `/api/speech` are not 401.
- Client IP (`server/rateLimit.ts`): `cloudfront-viewer-address` with its port stripped, then the last `x-forwarded-for` entry (CloudFront appends the viewer). `TODO(verify-gen3)`: both are assumptions about the Amplify Gen 3 edge. Supersedes "first x-forwarded-for entry" above.
- Anonymous `/api/check` has a per-IP daily cap, `CAP_CHECK_ANONYMOUS_PER_IP_DAILY` (default 30, 0 is off), counted in memory per server instance: best-effort, the real ceiling is the cap times the instances running. It answers 429 `cap_ip`.
- Migration `20261217000008` now drops the constraint without `if exists` (it has never been deployed).
- `scripts/first-deploy.sh` takes the app URL from `aws amplifygen3 env get --output json` (the docs show no `--output json` for `deploy`, only a CLI-wide note), then from the deploy output. `TODO(verify-gen3)`: the JSON field holding the URL is not documented; the script takes the first https value under a url or domain key.
- Code: one `errorMessage` in `src/lib/errors.ts`; `useTranscribe` (`src/lib/useTranscribe.ts`) owns recording phase, partial, countdown and recorder for Say it and Practice; `useLatest`; Try it's view is one union; `PhraseSession` keeps the playing flag and the sounding word in a small external store (`src/lib/playback.ts`) that only the sentence, word list, chunk list and speed picker subscribe to, so a word highlight no longer re-renders the card.
- `shared/match.ts` Japanese: one alignment over the sentence where each word may be matched by its reading or its surface form (a mixed kanji and kana transcript now matches word by word); percent and marks come from that pass. Percent is `common / max(path length, heard length)`.
- Fixtures: `tests/fixtures/` (frames from `src/lib/eventstream.ts`'s `encodeFrame`, MPEG frame and silent clip builders, the lexicon and `phraseResult`) serve the unit tests and the screenshot mocks; `tests/fixtures.test.ts` holds them to the real decoder and aligner.
- Screenshot suite: reduced motion is emulated, fixed sleeps became `settle()` and condition waits, the speech mock delay is `state.speechDelay` (default 0), the specs are split into 7 files and run `min(files, cores)` at a time, and the mock clip is 1.5 s. Every geometric assertion and its 0 px tolerance is unchanged. `pnpm verify` went from 47.7 s to 23.5 s on 4 cores.

## AI grader scan (2026-12-17)

- `pnpm grade` (`scripts/grade.mjs`, `scripts/grade/`) records one status per check A1 to G4 from `/mnt/project-files/self-translate/reviews/ai-grader-plan-2026-12-17.md`. Local run: about 16 s. `--live <url>` has a fetch tier and a browser tier; a localhost URL is a dry run on the mock layer. The non-mocked browser path was run only against a `vite preview` with no API behind it (it failed cleanly in 49 s); it has never run against the deployed app. `--judge bedrock` and the absolute-link HEAD checks were not run (no AWS call, and the sandbox proxy blocks the app host).
- Checks that stay red or amber until the owner acts: B6 (no aws-amplify skill log; none was invented), the demo video and article links (G2a, F4), B4 on a live run (the repository URL answered 404 from the sandbox, so it is probably still private), A7 public repository, PageSpeed.
- `check-hackathon` now also runs the grader's text checks (HTML meta and noscript, README word count and shape, service table against imports, article, captions); B6 and the video TODO are warnings there.
- `/api/health` returns `services`, `caps` and `version` besides `ok` and `backend`; the 503 on a down backend is unchanged. `translate` logs `input_tokens` and `output_tokens` per model call; a billed week of logs can replace the cost estimates.
- axe-core (wcag2a, wcag2aa) runs over six states in both schemes at 390 and 1280 in `tests/visual/a11y.spec.mjs`. It found no violation after the recording button text changed to `--danger-text`; reverting that colour made it fail in dark mode (white on #ff8a80, about 2.2:1).
- README rewritten from the d7 draft (word count excludes code fences and table pipes); deploy and configuration moved to `docs/deploy.md`. The article is `docs/article.md`. The voiceover caption for the cost line says "by my estimate"; say it that way when recording.
- Every cost figure is an estimate from `server/costs.ts`; none is measured.

## Accessibility and lint pass (2026-12-18)

- axe now runs wcag2a, wcag2aa, wcag21a, wcag21aa, best-practice and wcag2aaa (color-contrast-enhanced) with every impact failing, over 11 states (the six anonymous ones, Sign in, and Practice, History, Review and Account on the mock backend). Before: 12 AA and best-practice nodes (heading-order, label-content-name-mismatch) and 248 AAA contrast nodes in the first six states. After: 0 and 0. `pnpm grade` E5 now gates on AAA contrast.
- Palette in `src/styles.css` moved to 7:1 or better for all text: muted, brand, danger and ok in both schemes, plus `--control-border` for control boundaries (3:1). The brand blue is darker in light mode (`#154c73`); `public/about.html` carries the same values. The PNG icons and manifest `theme_color` still use the old blue.
- New probes (`tests/visual/a11y-checks.mjs`, run by `a11y-manual.spec.mjs`): 44 px targets, focus ring on every tab stop, skip link, landmarks and heading order, reflow at 320 px, text spacing override, reduced motion, `lang` on Japanese and Spanish text. They found and drove: an h3 with no h2, aria-labels that did not contain the visible text, chunk readings without `lang`, the Difficulty switch overflowing at 320 px (segmented controls now wrap), and status lines clipping under text spacing (at 360 px and below they reserve two lines).
- Segmented, tabs and status lines keep their 0 px geometry at 390 and 1280. `.seg:focus-visible` draws its ring inset because the group clips.
- Lint: `.oxlintrc.json` adds unicorn, import, promise and jsx-a11y; suspicious is an error and perf a warning; max-depth 4, max-params 5, complexity 25, no-nested-ternary, eqeqeq, prefer-const, no-else-return, consistent-type-imports. Config-level offs, each with a reason in the file: `unicorn/prefer-add-event-listener`, `react/no-array-index-key`, `no-await-in-loop` in tests and scripts, `consistent-function-scoping` in tests. Zero errors and zero warnings.
- `exactOptionalPropertyTypes` is on in `tsconfig.json`; `noUncheckedIndexedAccess` already was. Optional props that receive `undefined` say so in their type.
- Status text that was `role="status"` on a span or paragraph is now an `output` element (same live region, enforced by jsx-a11y). `output` is `display: block` globally.
- oxfmt already covers md, json, css, html and yml (`pnpm exec oxfmt --check` reads 160 files).
- Not run: a real screen reader, a real keyboard on a phone, forced-colours mode.
- `scripts/warm-examples.mjs` now runs three requests at a time and waits 15 s only after a `rate_limited` 429; `scripts/verify.mjs` runs the read-only stages together (quick form about 3.5 s) and the screenshot suite beside `package`. Neither was run against AWS.

## Redesign: ink, white and one indigo (2026-12-18)

- Direction approved from `site-drafts/redesign`. Tokens in `src/styles.css`: white and near-black pages (no cream), `--surface-2` as the one filled surface (the stage), indigo `--brand` for the primary action and the playing word, green and red with soft fills only in grading. Radii are 6, 8 and 12 px; nothing is pill-shaped. States still change colour, background, outline and opacity only.
- Selected segments are ink on white. Tabs and nav carry a 3 px bar that changes colour. At 900 px and up the header and the nav share one grid row (the DOM order is unchanged) and Try it is two columns.
- Furigana: `shared/furigana.ts` trims the kana a word and its reading share and puts the rest in `ruby`/`rt`; where that leaves nothing it falls back to one ruby over the word. `.target` has a fixed 2.0 line height in every script and in Spanish, so the card height does not change on a script switch or Build up. A ruby word button is named from its content.
- The record button is a 64 px bar with a microphone icon; the pulse is an opacity pulse on the icon. The grade icon box is always mounted (opacity 0 until graded). Marked words carry a tick or cross and a legend.
- Try it opens with the headline, a static worked pair (`WORKED_PAIRS` in `shared/phrases.ts`, Japanese `b-water-please`) and the examples. Empty states with a next step: History, Review (nothing due) and Practice for a new user. Three axe states cover them.
- Test assertions changed because the design moved things on purpose: `wrappedButtons` skips `rt` text (furigana sits above its base); the Say it spec reads the `dt` labels Meaning and Words recognised (a definition list replaced "Meaning:" lines); the Try it list spec reads `.caveat` (the paragraph moved below the examples). No tolerance was loosened.
- The about page, index.html (no-JS view), manifest `theme_color`, icons and og.png use the new palette.
- Unverified: the worked pair's Japanese matches the warmed `b-water-please` result only by assumption (run `node scripts/warm-examples.mjs <app URL>` after a deploy and compare); no real device, screen reader or iPhone Safari ruby rendering; the Say it record bar sits in the top half at 390x844 (centre y 286), so it is not in the thumb zone; only Try it's primary action is (y 671).

## Group H checks, headers, offline shell (2026-12-18)

- `pnpm grade` gains Group H (H1 to H17, table in `docs/deploy.md`). `verify --quick` runs the repo-only ones through `check-hackathon`. Nothing here ran against a live app: the live halves of H4, H5, H12 and H13 and the model calls of H2, H11 and H16 await the owner.
- H4 found real disagreements and the documents were corrected to the code. `server/costs.ts` prices Transcribe at 0.024 USD a minute (0.0024 for 6 s); the README and article used 0.0010, so every total was low: Haiku 4.5 is 0.0066 a sentence (was 0.0055) and Haiku 5.5 0.0040 (was 0.0026). The Haiku 4.5 line is 0.0029 because the 10 percent regional premium the old table included is not modelled in the code. The Challenge level has 8 phrases, not 7, so the sample set is 32 phrases and 64 examples (the docs said 31 and 62). Warming the examples needs no recording: about 0.27 USD, not 0.34. The monthly figures in the article now come from `scripts/project-costs.mjs`. The caption "about half a cent" became "under a cent".
- `/api/health` also reports `commit` (the short SHA that `scripts/build-server.mjs` bakes in with an esbuild `define`, from `GIT_COMMIT`, then `AWS_COMMIT_ID`, then git), `phrases` (the sample phrase count) and `estimate` (model id and per-sentence USD). Whether Amplify's build sets `AWS_COMMIT_ID` or has a `.git` directory is unverified; without either the commit is `unknown` and H5 warns.
- Response headers: see "Security headers" in `docs/deploy.md`. The CSP allows `https:` in `connect-src` because the Gen 3 backend host is read from `/api/config` at run time, and `wss://*.amazonaws.com:8443` for Transcribe (CSP cannot wildcard the middle label). It has no `unsafe-eval` and no inline scripts. The screenshot suite had used `addScriptTag` and `new Function` in the page; both now go through `page.evaluate(string)`, which the policy does not govern. All 66 specs pass under the policy.
- Offline shell: the service worker used to cache only `/` and a few files, so a first offline reload had HTML and no JavaScript, and a host sending `Vary: Origin` (vite preview does) made every cached asset miss. The worker now precaches the `/assets/` files named in the HTML and matches with `ignoreVary`. H6 and H14 reload offline and fail on an empty `#root`.
- The client now gives up on an API call after 65 s (`REQUEST_TIMEOUT_MS` in `src/lib/api.ts`) with "The server took too long to answer", where it waited for ever before. The server's own limit is 60 s.
- `buildRequest` wraps the sentence in `<sentence>` tags that the system prompt names as data; a typed closing tag is defused. The check call already passed both texts as JSON. `tests/hostile.test.ts` covers the wrapping, the 300 character limit at the API (400 before any model call), hostile text passing through as data, the headers and repeatable examples.
- The manifest declares the 512 icon is declared for `any` and `maskable` separately. The icon PNGs still use the old blue and a disc on a solid fill, whose maskable safe zone was not checked.
- `scripts/make-demo-gif.mjs` ran once against the pre-redesign UI (106 KB) and the output was deleted: regenerate after the redesign. `gifenc` is a new dev dependency (lockfile updated without touching `node_modules`; install it before running the script). The README links `docs/media/demo.gif` before it exists; B4 skips that one path and H10 warns.
- Cost of the owner's live runs, from `server/costs.ts` (estimates): the 30-sentence eval is about 19 cents on Haiku 4.5, because `/api/phrases` also calls Polly, so the brief's 5 cent target holds only on Haiku 5.5; the latency script is about 6 cents on 4.5. Both refuse to run above `--max-usd`.
- The eval's `/api/check` step runs as an anonymous visitor, whose per-IP daily cap is 30 checks, so one run uses all of it; the script stops cleanly at a cap.
- Not verified: how the platform applies a manifest `headers` route; whether the live host sends the page headers; any live number.
- Worst-case time: `callModel` now takes a deadline (default the 60 s function limit from the call). It skips the parse retry unless the 20 s model timeout plus the 25 s speech budget remain, and trims the SDK retry to what fits; with those constants the first call gets no SDK retry. Not verified against live Bedrock timing.
