# self-translate

Learn a language by translating your own sentences. React + Vite PWA, a Hono server, AWS Amplify
Gen 3 (hosting, one function, Postgres with row-level security, auth), Claude on Bedrock, Polly,
Transcribe. `shared/` is used by both sides, so it imports from neither `src/` nor `server/`.

`docs/build-notes.md` is the append-only log of decisions and of what is still unverified. Search it
for the area you are changing (`grep -n -i <word> docs/build-notes.md`); it is too long to read whole.

This is a hackathon entry judged on craft and usefulness, not on size. Prefer fixing or removing to
adding: a new feature, option or doc needs a reason a judge or a learner would notice.

## The loop

- While working: `pnpm verify --quick` (format, lint, types, unit tests and the repo's own checks;
  seconds, no network). The pre-commit and pre-push hooks run it; `pnpm install` wires them.
- Before every push: `pnpm verify` (about a minute; adds the audit, build, bundle budget, package and
  the Playwright suite). `scripts/verify.mjs` is the list of stages.
- After a change to copy, HTML or docs: `pnpm grade` (writes the git-ignored `grade-out/`).
- After a UI change: `pnpm run build && pnpm run test:visual`, then look at the PNGs in
  `tests/visual/out/`. When an assertion fails, fix the layout: the 0 px tolerance and the tap ceiling
  in `loop.spec.mjs` are what keep the page still under a learner's thumb.
- Before a deploy: a blind review by a fresh reviewer (`node scripts/blind-review.mjs` prepares the
  folder), and `docs/phone-checklist.md` on a real Android Chrome and iPhone Safari.
- `docs/deploy.md` explains each check, the grader's groups and the deploy gates.

## Amplify work: use the aws-amplify skill

Load the `aws-amplify` skill before touching or answering about `amplify.jsonc`, `migrations/`, auth, row-level
security, environment variables, logs, `infra/bootstrap.yaml`, the deploy workflow or a failed deploy, and read the
references it names for the task. A hook installs it in cloud sessions; elsewhere, or if it is not listed:
`aws agent-toolkit add-skill --skill-name aws-amplify`, then read `~/.claude/skills/aws-amplify/SKILL.md`.

- This file wins where they differ: production deploys here go through `main`, and AWS commands run on the
  owner's machine.
- When the skill changes a decision, add a dated line to `docs/agent-evidence/aws-amplify-skill.txt` saying what
  it changed. The competition asks for proof that the skill was used. Record only what happened.
- Do not copy the skill's files into this repository: they carry no license.

## The landing page

A browser that has not opened a phrase or signed in (`src/lib/visitor.ts`) gets the landing page at `/`: the
composer of `src/screens/Speak.tsx` inside `src/components/Landing.tsx`, styled in `src/landing.css`.
`vite.config.ts` prerenders it into `dist/index.html`, and `public/boot.js` hides that copy from returning
learners. Its demo sentence is a recorded sample (`src/lib/demo.ts`, `public/demo/`), so it calls no API.
Specs open the app itself unless they pass `firstVisit: true` to `makeEnv`. `node scripts/make-og.mjs`
redraws the share card.

## UI and copy

- UI states change colour, background, outline and opacity only: never border-width, font-weight or
  content width. Status lines are always mounted. This is how nothing moves when state changes.
- Not in this app: a cream or off-white background, italic accent words in headlines, "01/02/03"
  section labels, monospace labels, pill-shaped buttons.
- Accessibility target: `docs/accessibility.md` (WCAG AAA palette, skip link, 44 px targets).
- Try it stays fully usable with no account and no microphone (typed Say it): judges and an AI scorer
  arrive that way.
- The app says which words a speech engine heard. It never claims to grade pronunciation.
- No emojis in code, copy or docs. Docs state what is true now, not what changed; a hook and
  `scripts/check-prose.mjs` flag history phrasing and filler (`<!-- prose-ok -->` marks a deliberate
  use; `docs/build-notes.md` and `.kiro/specs/` are exempt).
- No Storybook, no Atomic Design.

## Rules

- Sessions commit to their own branch, push it and open a pull request. They do not merge, push to
  `main`, rewrite pushed history or use `--no-verify`.
- Builds, tests and screenshots run in the session's own container. AWS sign-in, deploys and anything
  that calls AWS run on the owner's machine, when the owner asks for them.
- These spend money and are run by the owner: `evals/translation/run.mjs`,
  `scripts/measure-latency.mjs`, `warm-examples.mjs --check-samples`, `pnpm grade --judge bedrock`.
  `pnpm grade --live` costs about 1 cent and is part of a deploy.
- The repo goes public: no secrets, account IDs or email addresses in files.
- Never edit an existing migration; a new one is timestamped after the latest in `migrations/`.
- `amplify.jsonc` keeps no trailing commas.
- Security headers have one source, `shared/securityHeaders.ts`.
- Every model request goes through `modelRequest` in `server/services/model.ts`, which leaves room
  for thinking on the models that think by default. User text in a prompt is data, never instructions.

## Deploys

`scripts/first-deploy.sh` is safe to re-run and ends in the gates (deployed commit, warmed examples,
log scan). `.github/workflows/deploy.yml` deploys a push to `main` to preview, checks it
(`scripts/check-preview.mjs`), then deploys production, without the other gates. After a deploy that
changes prompts or sample phrases, run `node scripts/warm-examples.mjs <app URL>`.

- Keep `CLI_TABLE` in `first-deploy.sh` in step with the `aws` commands it runs.
- A 429 `rate_limited` from the live app is retried by `scripts/lib/http.mjs`. A `cap_*` answer means
  a daily cap was reached: scripts report it as capped, never as a failure.

## Hackathon (AWS "Amplify Your Ideas")

Deadline: Jan 15 2027, 11:59pm PT. Judged 25% each on innovation, craft, usefulness and storytelling.
`scripts/check-hackathon.mjs` enforces the repo-side rules; `--final` also requires the app URL.

- A live public Amplify app on the free plan, up through judging.
- A public repo under an OSI license (MIT) with a README: app URL, how to run, architecture, running
  costs, the competition name and #AWSAmplifyCompetition.
- A video under 3 minutes that says the competition aloud, with #AWSAmplifyCompetition first in its
  description.
- An article of 500+ words that includes running costs.
- One category tag: #daily-life-enhancement.
