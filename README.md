# Self-translate

Learn a language by translating your own sentences. Say one or two English sentences, see the live transcript, then get the translation in Japanese or Spanish: a natural version, a literal word-order version, a word-by-word gloss (with kana reading and romaji for Japanese), and audio in a neural voice. Play it, play it slowly, build it up phrase by phrase, record yourself repeating it, and listen to your attempt next to the target. Switch a phrase to **Say it** to say or type it from the English and get a meaning check plus the words the speech engine recognised (a transcript check, not a pronunciation score). Phrases are saved privately per account and come back for spaced review.

Live app: https://self-translate.amplify.app

Built for the AWS "Amplify Your Ideas" competition. Tag: **#AWSAmplifyCompetition**. Category: **#daily-life-enhancement**.

Try it needs no account: every example, "Say your own sentence" and Say it work for an anonymous visitor.

A phone-first installable PWA (React + Vite + TypeScript) on AWS Amplify Gen 3.

## Architecture

```mermaid
flowchart LR
  B[Browser PWA] -- "POST /api/transcribe-url" --> S[Hono server on Amplify]
  S -- "SigV4 presigned wss URL" --> B
  B -- "16 kHz PCM, event-stream frames" --> T[Amazon Transcribe streaming]
  B -- "POST /api/phrases (user JWT)" --> S
  S -- "structured output" --> C[Claude on Amazon Bedrock]
  S -- "neural mp3" --> P[Amazon Polly]
  S -- "insert as the user (RLS)" --> D[(Amplify backend: Postgres 17 + auth)]
  B -- "history, practice flags (RLS)" --> D
  S -- "usage caps (service_role)" --> D
```

- **Transcription** runs in the browser: Web Audio captures the mic, downsamples to 16 kHz 16-bit mono, frames it with `@smithy/eventstream-codec` and streams it to a presigned Transcribe WebSocket (capped at 15 s). The server only signs the URL.
- **Translation** is one Claude call that returns schema-validated JSON (`output_config.format`), then one Polly neural synthesis. Slow playback is `playbackRate = 0.7` in the browser, not a second synthesis.
- **Data**: the server forwards the user's JWT, so row-level security decides what they can save or read. Usage counters live in `usage_daily` and are written only by the server with the runtime role's signed requests.
- **Caps** (env, defaults): 30 sentences per user per day, 150 anonymous, 600 in total; Transcribe presigns are counted separately at about twice those. Say it's meaning check has its own `check` counter (60 per user, 150 anonymous, 600 in total), so it never drains the sentence pool. The Try it examples are generated once, stored for everyone and have their own budget (80 a day, enough for every sample phrase in both languages). A failed translation gives its slot back. Over a cap the API returns 429 with a plain-language message.
- **Languages**: Japanese (Polly Kazuha) and Spanish (Polly Lupe, es-US) share one code path; see `shared/languages.ts`.

## Local development

Requires Node.js 24+, pnpm, Docker, and the AWS CLI v2 with the `amplifygen3` commands.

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

Scripts: `dev`, `dev:server`, `build`, `package` (the adapter build that produces `.amplify/`), `test`, `test:visual`, `lint`, `format`, `format:check`, `typecheck`, `verify`.

### Checks before every push

`pnpm verify --quick` runs while you work and `pnpm verify` before every push, cheapest stage first, stopping at the first failure: format, lint, typecheck, unit tests, build, package, `cfn-lint` on `infra/bootstrap.yaml` (skipped when the binary is missing), the no-trailing-comma check on `amplify.jsonc`, a scan for secrets, account IDs and email addresses, the hackathon-rules check (`scripts/check-hackathon.mjs`) and the screenshot suite in `tests/visual/`. `--quick` skips build, package and the screenshot suite. `pnpm install` points git at `.githooks/`, whose pre-push hook runs `verify --quick` with no network access.

The screenshot suite serves the built `dist/` with `vite preview` and drives it with the Playwright library and a committed mock layer (`tests/visual/mocks.mjs`: backend, Transcribe socket, microphone and a silent MP3 made in code). It needs no `@playwright/test` and downloads no browser: it uses the pre-installed Playwright (set `PLAYWRIGHT_MODULE` to its path if it is not found). Its gate is geometric assertions (nothing moves while a sentence plays, the card keeps its height through Build up, no wrapped button text, layout shift under 0.01); screenshots are written to the ignored `tests/visual/out/`.

After a deploy, `node scripts/warm-examples.mjs <app URL>` fills the example store (every sample phrase, both languages, sequentially); `scripts/first-deploy.sh` runs it at the end.

## Deploy your own

Requires the AWS CLI v2.44 or later (the `amplifygen3` commands), `gh`, pnpm, and an AWS account you do not use for anything else.

**Before the script, once per AWS account:** fill in the Bedrock use-case form. In the Bedrock console open the model catalog, choose the Claude model the app uses (`anthropic.claude-haiku-5-5` by default), submit Anthropic's use-case form and accept the agreement. Until that is done the first Claude call is refused and the deploy stops.

The main path is one script. It creates the roles, creates the Amplify app, attaches each environment's own runtime role (`self-translate-runtime` to `production`, `self-translate-runtime-preview` to `preview`), makes the first Claude call so model access is set up, sets `TRANSLATE_MODEL_ID` on both environments, and does the first production deploy:

```bash
scripts/first-deploy.sh --profile <aws-profile> --repo <github-org>/<github-repo> \
  [--region us-west-2] [--budget-email <address> [--budget-usd 10]] [--model <id>]
```

- `--model <id>` is the Claude model the server calls (default `anthropic.claude-haiku-5-5`, the server's default). The script stores it as `TRANSLATE_MODEL_ID` and probes it before deploying; a bare id is probed through its `us.` profile on bedrock-runtime because the AWS CLI has no Mantle call. A new AWS account can have a quota of 0 tokens per minute for new Claude models, which shows up as throttling on the first call. The fallback is `--model us.anthropic.claude-haiku-4-5-20251001-v1:0`.
- `--budget-email` also creates a monthly cost budget for the whole account (default 10 USD) that emails at 80% spent and at a 100% forecast. Without it no budget is created.
- Every Amplify app starts with two environments, `production` and `preview`. The script deploys `production`. The `backend user` commands work on `preview` unless you pass `--env production`.
- **APP_URL**: the production URL is printed by the deploy. To read it again, run `aws amplifygen3 env get --app self-translate --env production`, which shows the environment's details.
- The script ends by printing three `gh` commands: set the `AWS_DEPLOY_ROLE_ARN` secret and the `AWS_REGION` and `APP_URL` variables (the keep-alive workflow needs `APP_URL`). After that, every push to `main` runs `deploy.yml`, which downloads the variables, builds, runs `aws amplifygen3 deploy --env production --prebuilt` and tags the release.
- Auth emails (verification, password reset, account deletion) are sent from Amplify's shared no-reply sender, which allows about 100 auth emails per AWS account, Region and UTC day across all its backends. Past that, sign-ups cannot verify until the next UTC day; for more, set up your own SMTP server in `amplify.jsonc` (see the Amplify auth email docs).

<details>
<summary>Manual fallback</summary>

1. Create the roles (add `BudgetAlertEmail=<address>` and optionally `BudgetAmountUsd=<n>` for the budget):

   ```bash
   aws cloudformation deploy --stack-name self-translate-bootstrap \
     --template-file infra/bootstrap.yaml --capabilities CAPABILITY_NAMED_IAM \
     --parameter-overrides GitHubOrg=<org> GitHubRepo=<repo> AppName=self-translate \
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

Server configuration, all optional: `TRANSLATE_MODEL_ID` (default `anthropic.claude-haiku-5-5`), `BEDROCK_REGION` / `AWS_REGION` (default `us-west-2`), `CAP_PER_USER_DAILY`, `CAP_TOTAL_DAILY`, `CAP_ANONYMOUS_DAILY` (sentences), `CAP_PRESIGN_PER_USER_DAILY`, `CAP_PRESIGN_TOTAL_DAILY`, `CAP_PRESIGN_ANONYMOUS_DAILY` (Transcribe presigns), `CAP_CHECK_PER_USER_DAILY`, `CAP_CHECK_TOTAL_DAILY`, `CAP_CHECK_ANONYMOUS_DAILY` (Say it meaning checks), `CAP_EXAMPLE_DAILY` (uncached Try it examples, default 80: enough for every sample phrase in both languages), `PRESIGN_EXPIRY_SECONDS` (15 to 60), `RATE_LIMIT_PER_IP_PER_MINUTE` (default 20 per server instance on the paid endpoints; 0 turns it off), `CAP_CHECK_ANONYMOUS_PER_IP_DAILY` (anonymous Say it checks per IP per day, default 30; 0 turns it off), `MAX_SAVED_PHRASES` (saved phrases per user, default 300; past it the result is shown with "History is full: delete some phrases to save new ones" and is not saved). Build-time `VITE_ISSUES_URL` sets the link on the Privacy and help page.

The deploy role can reach every backend in its account (Amplify's backend actions are not resource-scoped), so deploy into an account you do not use for anything else.

## Running costs

Measured costs: TBD

| Item                        | Per phrase | Per day at the default caps |
| --------------------------- | ---------- | --------------------------- |
| Claude (Bedrock)            | TBD        | TBD                         |
| Polly neural                | TBD        | TBD                         |
| Transcribe streaming        | TBD        | TBD                         |
| Amplify hosting and backend | TBD        | TBD                         |

## Known limits

- Anonymous callers are limited by global daily caps. Per IP there is a per-minute limit on the paid endpoints and a daily cap of 30 on anonymous Say it checks. Both are best-effort: each server instance counts in its own memory, so the real ceiling is the limit times the instances running, and the IP comes from CloudFront headers (`TODO(verify-gen3)`).
- The 15 s recording limit is enforced in the browser; the presigned URL itself lives for 60 s.
- Unverified items are marked `TODO(verify-gen3)` in the code and listed in `docs/build-notes.md`.
