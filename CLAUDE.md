# self-translate

Learn a language by translating your own sentences. React + Vite PWA, a Hono server, AWS Amplify
Gen 3. Read `docs/build-notes.md` first; it is append-only and lists what is unverified.

## The loop

- While working: `pnpm verify --quick` (format, lint, typecheck, unit tests, cfn-lint, amplify.jsonc,
  secret scan, hackathon rules; a few seconds, no network).
- Before every push: `pnpm verify` (adds build, package and the Playwright screenshot suite).
  The pre-push hook scans the added lines of every pushed commit for secrets, then runs the quick form; `pnpm install` wires it through `prepare`.
- After a change to copy, HTML or docs: `pnpm grade` (about 9 s, writes the git-ignored `grade-out/`). After a deploy: `pnpm grade --live <app URL>`, which spends about 1 cent.
- Before each deploy: a blind review. A fresh reviewer with no context reads only the press
  release (`.kiro/specs/self-translate-blind-prfaq/press-release.md`) and the screenshots, then
  says what is confusing or missing. Fix, then deploy.
- Screenshot refresh: `pnpm run build && pnpm run test:visual` writes PNGs to the ignored
  `tests/visual/out/`; look at them. A UI change that moves a control fails the geometric
  assertions in `tests/visual/`; fix the layout, never loosen the 0 px tolerance.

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

## Prohibitions

- No push, no PR, no AWS calls from a working session; no `--no-verify`; no history rewrites.
- No secrets, account IDs or email addresses in files (`scripts/check-secrets.mjs` scans).
- Never edit an existing migration; a new one is timestamped after the latest in `migrations/`.
- `amplify.jsonc` keeps no trailing commas.
- Keep anonymous Try it fully usable. No Storybook, no Atomic Design.
- No emojis in code, copy or docs.
- UI states change colour, background, outline and opacity only: never border-width, font-weight
  or content width. Status lines are always mounted.

## Deploys

Only through `scripts/first-deploy.sh` (first time; it warms the examples at the end) or the
GitHub workflow `.github/workflows/deploy.yml`. After a deploy that changes prompts or phrases,
run `node scripts/warm-examples.mjs <app URL>`.
