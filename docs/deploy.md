# Deploy and configuration

Needs the AWS CLI v2.44 or later (the `amplifygen3` commands), `gh`, pnpm, Docker for local runs, and an AWS account you do not use for anything else.

## Local development

```bash
pnpm install
aws amplifygen3 local run          # Postgres, auth and Data API in Docker, applies migrations/, starts Vite
```

`local run` prints the local backend URL and publishable key. Put them in `.env`:

```
AMPLIFY_BACKEND_URL=...
AMPLIFY_BACKEND_PUBLISHABLE_KEY=...
```

In a second terminal run the API (Vite proxies `/api` to it on port 8787):

```bash
eval "$(aws configure export-credentials --profile <profile> --format env)"   # real AWS credentials for Bedrock, Polly, Transcribe
pnpm run dev:server
```

The AI calls always go to real AWS (cost applies); the database and auth are local.

Node.js 24+. Scripts: `dev`, `dev:server`, `build`, `package` (the adapter build that produces `.amplify/`), `test`, `test:visual`, `lint`, `format`, `format:check`, `typecheck`, `icons`, `og`, `check:secrets`, `check:pushed`, `check:jsonc`, `check:hackathon`, `grade`, `verify`, `prepare`.

### Checks before every push

`pnpm verify --quick` runs while you work and `pnpm verify` before every push, the independent stages side by side, reported in stage order, stopping at the first failure: format, lint, typecheck, unit tests, the production dependency audit, build, the bundle budget, package, `cfn-lint` on `infra/bootstrap.yaml` (skipped when the binary is missing), the no-trailing-comma check on `amplify.jsonc`, a scan for secrets, account IDs and email addresses, the hackathon-rules check (`scripts/check-hackathon.mjs`), the honesty check (`scripts/check-honesty.mjs`), the prose check (`scripts/check-prose.mjs`: history phrasing, filler and emojis in tracked `.md` and `.html`), knip (unused files, exports and dependencies) and the screenshot suite in `tests/visual/`. `scripts/verify.mjs` holds the list. `--quick` skips the audit, build, bundle budget, package and the screenshot suite. `pnpm install` points git at `.githooks/`, whose pre-push hook runs `verify --quick` with no network access.

The screenshot suite serves the built `dist/` with `vite preview` and drives it with the Playwright library and a committed mock layer (`tests/visual/mocks.mjs`: backend, Transcribe socket, microphone and a silent MP3 made in code). It needs no `@playwright/test` and downloads no browser: it uses the pre-installed Playwright (set `PLAYWRIGHT_MODULE` to its path if it is not found). `loop.spec.mjs` is the reachability gate for the companion loop: at 390x844, with the microphone refused (typed answer) or absent (word bank) and no account, it taps from a sample phrase to a miss, opens the drill, moves the page clock to the missed word's due time, opens Today and takes the proof, and after each tap requires the answering element to sit wholly inside the viewport and not under a fixed bar. The walk takes 9 taps typed and 10 with the word bank; `TAP_CEILING` (12) leaves two taps of slack, so a new confirmation or tab detour fails the suite before a visitor gives up. Its gate is geometric assertions (nothing moves while a sentence plays, the card keeps its height through Build up, no wrapped button text, layout shift under 0.01); screenshots are written to the ignored `tests/visual/out/`.

Before a deploy, `node scripts/blind-review.mjs` prepares the blind review. It calls no model and spends nothing: it copies the press release (`.kiro/specs/self-translate-blind-prfaq/press-release.md`) and the screenshots from `tests/visual/out/` into a temp folder, writes `PROMPT.md` there from `scripts/blind-review-prompt.md`, and prints both paths. Give that folder to a fresh reviewer that has no other context. It exits 1 with "rebuild screenshots" when the press release is missing or fewer than 20 screenshots (`--min <n>`) are newer than the latest commit or uncommitted edit under `src/` or `shared/`; run `pnpm run build && pnpm run test:visual` first.

After a deploy, `node scripts/warm-examples.mjs <app URL>` fills the example store (every sample phrase, all three languages, three at a time); `scripts/first-deploy.sh` runs it after the deployed-commit gate. It exits 1 and lists the ids when any example ends `audio_failed` (the Polly HTTP/2 breakage once warmed 11 of 64 when there were two languages) or fewer than all warm, and 3 when only a usage cap stopped some.

## Deploy your own

**Before the script, once per AWS account:** fill in the Bedrock use-case form. In the Bedrock console open the model catalog, choose the Claude model the app uses (`anthropic.claude-haiku-5-5` by default), submit Anthropic's use-case form and accept the agreement. Until that is done the first Claude call is refused and the deploy stops.

The main path is one script. It creates the roles, creates the Amplify app, attaches each environment's own runtime role (`self-translate-runtime` to `production`, `self-translate-runtime-preview` to `preview`), makes the first Claude call so model access is set up, sets `TRANSLATE_MODEL_ID` on both environments, and does the first production deploy:

```bash
scripts/first-deploy.sh --profile <aws-profile> --repo <github-org>/<github-repo> \
  [--region us-west-2] [--budget-email <address> [--budget-usd 10]] [--model <id>]
```

- `--dry-run` deploys nothing and needs no profile: it runs `aws <command> help` for every `aws` command and flag the script uses (its `CLI_TABLE`, plus the `amplifygen3 logs get` and `service-quotas` commands of the scripts below) and exits 1 naming any that the installed CLI lacks. Run it after upgrading the CLI.
- After the deploy the script runs three gates, exits 1 if any fails, and also takes a live grade that does not fail the deploy. **Deployed commit:** `scripts/check-deployed-commit.mjs` polls `/api/health` for up to 2 minutes until `commit` equals `git rev-parse --short HEAD`; a miss stops the script. **Audio:** the `warm-examples.mjs` rules above. **Server logs:** `scripts/scan-logs.mjs` reads the runtime logs since the deploy started (`aws amplifygen3 logs get --app self-translate --env production --log-type runtime --start-time <deploy start>`, or the command in `LOGS_COMMAND` with `{app}`, `{env}` and `{since}` filled in), fails on any `[speak]`, `[speak-marks]`, `[unhandled]` or 5xx line and prints the WARN count; exit 2 (logs unreadable) only warns. **Live grade:** `pnpm grade --live`.
- `--model <id>` is the Claude model the server calls (default `anthropic.claude-haiku-5-5`, the server's default). The script stores it as `TRANSLATE_MODEL_ID` and probes it before deploying; a bare id is probed through its `us.` profile on bedrock-runtime because the AWS CLI has no Mantle call. A new AWS account can have a quota of 0 tokens per minute for new Claude models, which shows up as throttling on the first call. The fallback is `--model us.anthropic.claude-haiku-4-5-20251001-v1:0`.
- `--budget-email` also creates a monthly cost budget for the whole account (default 10 USD) that emails at 80% spent and at a 100% forecast. Without it no budget is created.
- Every Amplify app starts with two environments, `production` and `preview`. The script deploys `production`. The `backend user` commands work on `preview` unless you pass `--env production`.
- **APP_URL**: the production URL is printed by the deploy. To read it again, run `aws amplifygen3 env get --app self-translate --env production`, which shows the environment's details.
- The script ends by printing three `gh` commands: set the `AWS_DEPLOY_ROLE_ARN` secret and the `AWS_REGION` and `APP_URL` variables (the keep-alive workflow needs `APP_URL`). After that, every push to `main` runs `deploy.yml`, which downloads the variables, builds, deploys the build to `preview`, checks it, deploys the same build to `production` and tags the release.
- **Preview gate:** `preview` has its own database and accounts. `scripts/check-preview.mjs` creates a throwaway learner there, saves and reads a sentence, checks that a visitor cannot read it, and deletes the account; a failure stops the run before production. It calls no paid service. Migrations are tested on preview's data, not on a copy of production's, so take `aws amplifygen3 db dump --env production` before one that drops or rewrites data: the free plan has no point-in-time recovery. Outside production the daily caps default to 20.
- **Google sign-in** needs a Web application OAuth client in the [Google Cloud console](https://console.cloud.google.com/auth/clients), with `<backend URL>/auth/callback/google` as an authorized redirect URI for each environment (`branch list --env <env>` and `branch get` show the URL). The client ID goes in `amplify.jsonc` under `backend.auth.socialProviders.google`; it is public. The client secret is a backend variable, set in both environments, or the deploy is refused: `printf %s "$SECRET" | aws amplifygen3 var set GOOGLE_CLIENT_SECRET --secret --scope BACKEND --env <env>`. `local run` needs a `GOOGLE_CLIENT_SECRET=` line with any value in `.secrets/client_secrets.env`. Without the `google` block the button says that Google sign-in is not set up.
- Auth emails (verification, password reset) are sent from Amplify's shared no-reply sender, which allows about 100 auth emails per AWS account, Region and UTC day across all its backends. Past that, sign-ups cannot verify until the next UTC day; for more, set up your own SMTP server in `amplify.jsonc` (see the Amplify auth email docs).

<details>
<summary>Manual fallback</summary>

1. Create the roles (add `BudgetAlertEmail=<address>` and optionally `BudgetAmountUsd=<n>` for the budget):

   ```bash
   aws cloudformation deploy --stack-name self-translate-bootstrap \
     --template-file infra/bootstrap.yaml --capabilities CAPABILITY_NAMED_IAM \
     --parameter-overrides GitHubOrg=<org> GitHubRepo=<repo> AppName=self-translate \
       GitHubOwnerId=$(gh api repos/<org>/<repo> --jq .owner.id) \
       GitHubRepoId=$(gh api repos/<org>/<repo> --jq .id) \
       CreateOidcProvider=true   # false plus ExistingOidcProviderArn=<arn> if the account has one
   aws cloudformation describe-stacks --stack-name self-translate-bootstrap --query 'Stacks[0].Outputs'
   ```

2. Create the Amplify app, switch both environments to full permissions and attach each environment's own runtime role (see "Permissions for an app with a backend" in the Amplify docs):

   ```bash
   aws amplifygen3 create --name self-translate
   aws amplifygen3 env edit --env production --role-permissions-mode full
   aws amplifygen3 env edit --env production --role-arn <RuntimeRoleArn>
   aws amplifygen3 env edit --env preview --role-permissions-mode full
   aws amplifygen3 env edit --env preview --role-arn <RuntimePreviewRoleArn>
   ```

3. Open the Bedrock console once and invoke the chosen Claude model so the AWS Marketplace subscription is in place (the app's role cannot subscribe for itself).
4. In the GitHub repository set the secret `AWS_DEPLOY_ROLE_ARN` (the `DeployRoleArn` output) and the variables `AWS_REGION` (default `us-west-2`) and `APP_URL`.
5. Push to `main`.

</details>

Server configuration, all optional: `TRANSLATE_MODEL_ID` (default `anthropic.claude-haiku-5-5`), `BEDROCK_REGION` / `AWS_REGION` (default `us-west-2`), `CAP_PER_USER_DAILY`, `CAP_TOTAL_DAILY`, `CAP_ANONYMOUS_DAILY` (sentences), `CAP_ANONYMOUS_PER_IP_DAILY` (anonymous sentences per IP per day, default 40; 0 turns it off), `CAP_PRESIGN_PER_USER_DAILY`, `CAP_PRESIGN_TOTAL_DAILY`, `CAP_PRESIGN_ANONYMOUS_DAILY` (Transcribe presigns), `CAP_CHECK_PER_USER_DAILY`, `CAP_CHECK_TOTAL_DAILY`, `CAP_CHECK_ANONYMOUS_DAILY` (Say it meaning checks), `CAP_PROOF_PER_USER_DAILY` (default 24), `CAP_PROOF_TOTAL_DAILY` (400), `CAP_PROOF_ANONYMOUS_DAILY` (100) (weekly proof turns; a proof is 4 calls), `CAP_PROOF_ANONYMOUS_PER_IP_DAILY` (anonymous proof turns per IP per day, default 10, two proofs; 0 turns it off), `CAP_EXAMPLE_DAILY` (uncached Try it examples, default 120: every sample phrase in all three languages, with room to regenerate), `PRESIGN_EXPIRY_SECONDS` (15 to 60), `RATE_LIMIT_PER_IP_PER_MINUTE` (default 20 per server instance on the paid endpoints; 0 turns it off), `CAP_CHECK_ANONYMOUS_PER_IP_DAILY` (anonymous Say it checks per IP per day, default 30; 0 turns it off), `MAX_SAVED_PHRASES` (saved phrases per user, default 300, which is also the most the database accepts; past it the result is shown with "History is full: delete some phrases to save new ones" and is not saved). Build-time `VITE_ISSUES_URL` overrides the issues link on the Privacy and help page, which defaults to this repository.

The deploy role can reach every backend in its account (Amplify's backend actions are not resource-scoped), so deploy into an account you do not use for anything else.

## The grader scan

`pnpm grade` scores what an automated scorer could see of this entry. It runs the repo checks and the built `dist/` against the mock layer in about 16 s, and writes `grade-out/report.json` (one record per check), `summary.md` and `meta.json`. `grade-out/` is git-ignored. It exits 0 unless `--strict` is passed.

- `pnpm grade --live <url>` adds a fetch tier (timing, https, the served HTML, absolute links, `/about`, `/api/health`, `/api/costs`) and a real-browser tier. A live run spends at most 2 cached examples, 1 typed translate and 1 typed check (about 1 cent), finishes in 90 s and is cut off at 110 s. Without Playwright every browser check reports SKIP. A localhost URL is a dry run: it uses the mock layer and spends nothing.
- `--voice` adds the voice path (fake media and one Transcribe presign).
- `pnpm grade --judge-pack` writes `grade-out/judge/` (the prompt, README, article and screenshots) to paste into a model from a different family. `--judge bedrock --profile <p>` runs the pack through Bedrock on your machine; it is off by default and never part of verify or CI.

A 429 `rate_limited` answered to the live run waits and retries up to three times (10, 20 and 30 s); a `cap_*` answer makes that check SKIP with "capped", never FAIL.

Owner actions the scan cannot do for you: add the demo video and article URLs, and run PageSpeed once on the public URL after the last deploy.

### Group H, "Second look"

`pnpm grade` records H1 to H17 and H19 to H21; `pnpm verify --quick` runs the repo-only ones through `check-hackathon`.

| Id  | What                                                                                                                                                                                                                             | Where it runs                                  | Needs the owner                                                          |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------ |
| H1  | Load to the first example audio playing, under 8 s                                                                                                                                                                               | page (mocked, or real with `--live`)           | no                                                                       |
| H2  | First-screen pack: `first-screen-390.png`, `-1280.png` and a prompt, in `grade-out/judge/`                                                                                                                                       | `--judge-pack`; `--judge bedrock` also runs it | the model call                                                           |
| H3  | `public/llms.txt` format and service list against the README table                                                                                                                                                               | repo                                           | no                                                                       |
| H4  | Phrase counts, per-sentence cost, model and service names agree across README, article, About, llms.txt, `server/costs.ts`, `shared/phrases.ts` and `/api/health`; live, `/api/costs` also names the model `/api/health` reports | repo; live adds `/api/health`                  | `--live`                                                                 |
| H5  | `/api/health` `commit` against `git rev-parse --short HEAD` or `origin/main`; a mismatch warns                                                                                                                                   | live                                           | `--live`                                                                 |
| H6  | The mocked API answering 500, never answering, and offline each show a message; the shell loads offline                                                                                                                          | page                                           | no                                                                       |
| H7  | A fresh signed-in user finds guidance text on Practice, History and Review                                                                                                                                                       | page, mock layer only                          | no                                                                       |
| H8  | Emoji, markup and an instruction-like sentence render as text; the 300 character limit holds; the prompts wrap user text                                                                                                         | page and `tests/hostile.test.ts`               | no                                                                       |
| H9  | The Translate button centre sits in the bottom 60% of 390x844; a warning only                                                                                                                                                    | page                                           | no                                                                       |
| H10 | `docs/media/demo.gif` exists, is under 2 MB and is linked at the top of the README                                                                                                                                               | repo                                           | `node scripts/make-demo-gif.mjs` when the UI changes                     |
| H11 | `evals/translation/results.md` exists and is dated within 30 days                                                                                                                                                                | repo                                           | `node evals/translation/run.mjs --url <app URL>`                         |
| H12 | The same example fetched twice has identical text and audio hash                                                                                                                                                                 | live; a unit test locally                      | `--live`                                                                 |
| H13 | CSP, HSTS, nosniff, Referrer-Policy and Permissions-Policy on the page (preview and live) and on the API (live)                                                                                                                  | fetch                                          | `--live`                                                                 |
| H14 | Manifest fields and icons; a service worker registers and the shell loads offline                                                                                                                                                | repo and page                                  | no                                                                       |
| H15 | Target-language text carries `lang`; `<ruby>` exists when readings show                                                                                                                                                          | page                                           | no                                                                       |
| H16 | `docs/latency.md` exists and is dated within 30 days                                                                                                                                                                             | repo                                           | `node scripts/measure-latency.mjs --url <app URL>`                       |
| H17 | `docs/costs.md` equals `node scripts/project-costs.mjs`; each free-plan limit is marked                                                                                                                                          | repo                                           | no                                                                       |
| H19 | `docs/sample-quality.md` exists, is dated within 30 days and lists no `off` verdict for a warmed example's own natural text                                                                                                      | repo                                           | `node scripts/warm-examples.mjs <app URL> --check-samples --max-usd <n>` |
| H20 | No UI copy, README, press release, `docs/article.md` or `public/llms.txt` claims to grade pronunciation (see below)                                                                                                              | repo                                           | no                                                                       |
| H21 | Sample data pairs up: each sample phrase has a Japanese, a Spanish and an Italian fixture from one entry, each proof opener fits its scenario, no partner line repeats (see below)                                               | repo                                           | no                                                                       |

The GIF is generated from the mock layer, so it spends nothing, but it records the current UI: regenerate it after a UI change (`pnpm run build && node scripts/make-demo-gif.mjs`). The eval and the latency script call the deployed app and spend real money. Both print an estimate from `server/costs.ts` and refuse to run above `--max-usd`. On Haiku 4.5 the eval is about 19 cents and the latency run about 6 cents; on Haiku 5.5 about 5 cents and 2 cents. Pass `--max-usd` to run on 4.5.

### Honesty wording lint (H20)

`node scripts/check-honesty.mjs` (a `pnpm verify --quick` stage) scans `src/**/*.ts(x)` and `shared/**/*.ts` (comment lines skipped, only copy counts), `public/*.html`, `README.md`, `docs/article.md`, `public/llms.txt` and the press release. The app shows the words a speech engine heard, never a grade, so it fails on "pronunciation score", "score your pronunciation", "accent score", "weakest sound", "still fails", and a percent next to "heard" or "recognised" (on the same line, in the next line, or across a tag: `<dt>Words recognised</dt><dd>{percent}%</dd>`). A percent beside "used" is allowed: the proof counts the learner's own words, not sounds. A negation earlier in the same sentence ("this is not a pronunciation score") makes a disclaimer, not a claim. A deliberate use carries `honesty-ok` on its line. Rules: `scripts/lib/honesty.mjs`.

### Sample data consistency (H21)

`tests/sampleData.test.mjs` and grader check H21 read the catalogue (`shared/phrases.ts`), the fixture lexicon (`tests/fixtures/phrases.ts`) and the proof fixtures (`tests/fixtures/proof.ts`) through `scripts/lib/sample-data.mjs`. Per sample phrase id: a `ja` and an `es` entry exist; the gloss words spell the natural text; at least one gloss meaning shares a content word (first four letters) with the English, which catches a translation taken from another phrase; no two entries share a Japanese or a Spanish text. Per proof scenario in `SCENARIOS`: an opener exists, matches the `fits` words declared in `OPENER_FITS` and none of its `clashes` words, and the opener plus the reply after each learner turn repeat no line. The screenshot mock answers `/api/examples` with a 400 for an id that is not a sample phrase, so a screenshot never pairs one phrase's English with another's translation.

### Sample phrase quality (H19)

`node scripts/warm-examples.mjs <app URL> --check-samples --max-usd 0.05` warms every example, then submits each example's natural text to `/api/check` as the learner's answer against the English and flags any verdict other than `correct` (a cold call once produced "お会いしましたね" for "Nice to meet you"). It prints its estimate first and refuses above `--max-usd`. It uses the anonymous check cap (30 a day per IP) and pauses 3.3 s between calls, stops cleanly at a cap, and writes `docs/sample-quality.md`. The table keeps the newest check per example, so a full pass of 96 takes four days or four networks; unchecked examples go first. Paid and owner-run: it is not part of verify or a deploy.

### Bedrock quota

`scripts/check-bedrock-quota.sh --profile <p> [--region us-west-2]` prints the Claude Haiku 5.5 tokens-per-minute quota from Service Quotas (`list-service-quotas --service-code bedrock`, names matched by `--pattern`; `--quota-code` reads one quota). Read-only and free; owner-run. A value of 0 means throttling on the first call. The quota code is not in the repo and the name pattern is unverified (see build-notes).

### Security headers

The Hono app sets Content-Security-Policy, Strict-Transport-Security, X-Content-Type-Options, Referrer-Policy and Permissions-Policy on every `/api` response (`shared/securityHeaders.ts`, one source). Static files get them three ways. `vite preview` sends them (`vite.config.ts`, so the checks and the screenshot suite run under the policy). The built `index.html` carries the policy as a `<meta http-equiv>` tag, injected at build time, which browsers enforce wherever the file is served. And `scripts/add-headers-route.mjs` adds a `headers` route to `.amplify/deployment-manifest.json` after the adapter runs (in `package` and in `amplify.jsonc` `deploy.build`). The route target comes from the manifest JSON schema bundled in `@aws-amplifygen3/adapter-nodejs`; no documentation read said how the platform applies it, so whether the static host sends those headers is unverified. `pnpm grade --live` reports a WARN, not a FAIL, when only the static host lacks them.
