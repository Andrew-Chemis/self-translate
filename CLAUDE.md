# self-translate

Learn a language by translating your own sentences. React + Vite PWA, a Hono server, AWS Amplify
Gen 3. Read `docs/build-notes.md` first; it is append-only and lists what is unverified.

## The loop

- While working: `pnpm verify --quick` (format, lint, typecheck, unit tests, cfn-lint, amplify.jsonc,
  secret scan, hackathon rules, prose check, knip; a few seconds, no network). The pre-commit hook runs
  the same quick form on every commit.
- Before every push: `pnpm verify` (about 33 s; adds `pnpm audit --prod`, which skips offline, build, the
  bundle budget in `scripts/check-bundle.mjs`, package and the Playwright screenshot suite).
  The pre-push hook scans the added lines of every pushed commit for secrets, then runs the quick form; `pnpm install` wires both hooks through `prepare`.
- Editing a `.md` or `.html` file triggers `.claude/hooks/prose-check.mjs`, which reports history
  phrasing, filler and emojis from `.claude/hooks/prose-patterns.json`; `scripts/check-prose.mjs`
  fails verify on the same patterns. Mark a deliberate use with `<!-- prose-ok -->`.
  `docs/build-notes.md` and `.kiro/specs/` are exempt.
- After a change to copy, HTML or docs: `pnpm grade` (about 16 s, writes the git-ignored `grade-out/`; groups A to H, A to G from the first scan and H "Second look", table in `docs/deploy.md`). After a deploy: `pnpm grade --live <app URL>`, which spends about 1 cent.
- Owner-run paid steps, never part of verify or a working session: `node evals/translation/run.mjs --url <app URL>` (grader H11) and `node scripts/measure-latency.mjs --url <app URL>` (H16) call the deployed app, print an estimate and refuse to run above `--max-usd`; `pnpm grade --judge bedrock` costs about 2 cents. `node scripts/project-costs.mjs --write` regenerates `docs/costs.md` for free.
- Security headers come from `shared/securityHeaders.ts` (API, `vite preview`, the `index.html` meta tag) and `scripts/add-headers-route.mjs` (static host); see `docs/deploy.md`.
- Before each deploy: a blind review. `node scripts/blind-review.mjs` (no model call; it fails with
  "rebuild screenshots" when the PNGs are older than `src/`) gathers the press release
  (`.kiro/specs/self-translate-blind-prfaq/press-release.md`) and the screenshots into a temp folder
  with a prompt. A fresh reviewer with no context reads only that folder, then
  says what is confusing or missing. Fix, then deploy.
  Also walk `docs/phone-checklist.md` on a real Android Chrome and iPhone Safari.
- Screenshot refresh: `pnpm run build && pnpm run test:visual` writes PNGs to the ignored
  `tests/visual/out/`; look at them. A UI change that moves a control fails the geometric
  assertions in `tests/visual/`; fix the layout, never loosen the 0 px tolerance.
  `buttons.spec.mjs` watches every visible control through its state changes and fails on any box change;
  `toggles.spec.mjs` switches language, script, speed and mode on three flows and checks the shown text and the request counts.
  `loop.spec.mjs` walks sample phrase, miss, drill, Today with the item due, proof at 390x844 with no microphone and no
  account, requires each result inside the viewport and not under a fixed bar, and fails above its tap ceiling (`TAP_CEILING`).

## The landing page

A browser that has not opened a phrase or signed in (`src/lib/visitor.ts`) gets the landing page at `/`: the
composer of `src/screens/Speak.tsx` inside `src/components/Landing.tsx`, styled in `src/landing.css`.
`vite.config.ts` prerenders it into `dist/index.html`, and `public/boot.js` hides that copy from returning
learners. Its demo sentence is a recorded sample (`src/lib/demo.ts`, `public/demo/`), so it calls no API.
Specs open the app itself unless they pass `firstVisit: true` to `makeEnv`. `node scripts/make-og.mjs`
redraws the share card.

## Hackathon rules (AWS "Amplify Your Ideas")

- Deadline: Jan 15 2027, 11:59pm PT.
- A live public Amplify app on the free plan, reachable by judges and an AI scorer: Try it must
  work with no account and no microphone (typed Say it).
- A public repo under an OSI license (MIT) with a README: app URL, how to run, architecture,
  running costs, the competition name and #AWSAmplifyCompetition.
- A video under 3 minutes that says the competition aloud and puts #AWSAmplifyCompetition first
  in its description.
- An article of 500+ words that includes running costs.
- A single category tag (#daily-life-enhancement).
- Judging: innovation, craft, usefulness and storytelling, 25% each.

`scripts/check-hackathon.mjs` enforces the repo-side rules; `--final` also requires the app URL.

## Deploy gates

`scripts/first-deploy.sh` ends in four gates and exits non-zero if one fails: `/api/health` `commit` equals `git rev-parse --short HEAD` within 2 minutes (`scripts/check-deployed-commit.mjs`, stops the script); `warm-examples.mjs` exits 1 and lists the ids if any example ends `audio_failed` or fewer than all warm (3 means only a usage cap stopped some, a warning); `scripts/scan-logs.mjs` fails on a `[speak]`, `[speak-marks]`, unhandled or 5xx runtime-log line since the deploy start and prints the WARN count; `pnpm grade --live` follows. `scripts/first-deploy.sh --dry-run` checks every `aws` command and flag against the CLI's `help`; keep its `CLI_TABLE` in step with the script (`tests/deployGates.test.mjs` fails otherwise). Against the live app, a 429 `rate_limited` waits and retries three times through `scripts/lib/http.mjs`, and a `cap_*` answer is "capped" (SKIP in grade), never FAIL. `--check-samples` on warm-examples is paid and owner-run (needs `--max-usd`); `scripts/check-bedrock-quota.sh` is owner-run and read-only.

## Prohibitions

- No push, no PR, no AWS calls from a working session; no `--no-verify`; no history rewrites.
- No secrets, account IDs or email addresses in files (`scripts/check-secrets.mjs` scans).
- Never edit an existing migration; a new one is timestamped after the latest in `migrations/`.
- `amplify.jsonc` keeps no trailing commas.
- Keep anonymous Try it fully usable. No Storybook, no Atomic Design.
- No emojis in code, copy or docs.
- Accessibility target and tests: `docs/accessibility.md` (WCAG AAA palette, skip link, 44 px targets).
- UI states change colour, background, outline and opacity only: never border-width, font-weight
  or content width. Status lines are always mounted.

## Deploys

Only through `scripts/first-deploy.sh` (first time; it warms the examples at the end) or the
GitHub workflow `.github/workflows/deploy.yml`. After a deploy that changes prompts or phrases,
run `node scripts/warm-examples.mjs <app URL>`.
