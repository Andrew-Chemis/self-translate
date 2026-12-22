#!/usr/bin/env bash
# One-time setup of a fresh AWS account, then the first deploy. Safe to re-run.
# Usage: scripts/first-deploy.sh --profile <aws-profile> --repo <github-org>/<github-repo> [--region us-west-2]
#        [--budget-email <address> [--budget-usd 10]] [--model <id>] [--app-url <https://...>]
#        scripts/first-deploy.sh --dry-run   (checks the AWS CLI commands and flags below with `help`; deploys nothing)
set -euo pipefail

APP_NAME=self-translate
STACK_NAME=self-translate-bootstrap
REGION=us-west-2
# Same default as DEFAULT_MODEL_ID in server/config.ts.
MODEL_ID=${MODEL_ID:-anthropic.claude-haiku-5-5}
PROFILE=""
REPO=""
BUDGET_EMAIL=""
BUDGET_USD=10
APP_URL=""
DRY_RUN=0

# Every `aws` command this script runs, with the flags it passes. --dry-run reads each one's `help`
# and fails when a command or flag is gone; tests/deployGates.test.mjs fails when the script uses a
# command or flag that is not listed here. `amplifygen3 logs get` is the command scripts/scan-logs.mjs runs and the
# `service-quotas` rows are scripts/check-bedrock-quota.sh's.
CLI_TABLE=(
  "iam list-open-id-connect-providers|--query --output"
  "cloudformation describe-stack-resource|--stack-name --logical-resource-id"
  "cloudformation deploy|--stack-name --template-file --capabilities --no-fail-on-empty-changeset --parameter-overrides"
  "cloudformation describe-stacks|--stack-name --query --output"
  "amplifygen3 app get|--app"
  "amplifygen3 create|--name --role-permissions-mode"
  "amplifygen3 env edit|--app --env --role-arn --role-permissions-mode"
  "amplifygen3 env get|--app --env --output"
  "amplifygen3 var set|--app --scope --env"
  "amplifygen3 var download|--app --env"
  "amplifygen3 deploy|--app --env --prebuilt"
  "amplifygen3 logs get|--app --env --log-type --start-time"
  "bedrock-runtime converse|--model-id --messages --query --output"
  "service-quotas list-service-quotas|--service-code --profile --region --query --output"
  "service-quotas get-service-quota|--service-code --quota-code --profile --region --query --output"
)

dry_run() {
  command -v aws >/dev/null 2>&1 || { echo "The aws CLI is not on PATH." >&2; return 1; }
  export AWS_PAGER=""
  local bad=0 row cmd flags help flag
  for row in "${CLI_TABLE[@]}"; do
    cmd="${row%%|*}"
    flags="${row#*|}"
    # shellcheck disable=SC2086
    if ! help="$(aws $cmd help 2>&1 </dev/null | sed $'s/.\b//g')"; then
      echo "MISSING command: aws $cmd"
      bad=1
      continue
    fi
    for flag in $flags; do
      if grep -Eq -e "(^|[[ |])${flag}([] <|]|\$)" <<<"$help"; then
        echo "ok      aws $cmd $flag"
      else
        echo "MISSING flag:   aws $cmd $flag"
        bad=1
      fi
    done
  done
  if [ "$bad" -ne 0 ]; then
    echo "The AWS CLI no longer matches this script. Fix the commands above, then run --dry-run again." >&2
    return 1
  fi
  echo "Every command and flag the script uses is in the installed AWS CLI ($(aws --version 2>&1 | cut -d' ' -f1)). No AWS call was made."
}

while [ $# -gt 0 ]; do
  case "$1" in
    --profile) PROFILE="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --region) REGION="$2"; shift 2 ;;
    --budget-email) BUDGET_EMAIL="$2"; shift 2 ;;
    --budget-usd) BUDGET_USD="$2"; shift 2 ;;
    --model) MODEL_ID="$2"; shift 2 ;;
    --app-url) APP_URL="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done
if [ "$DRY_RUN" -eq 1 ]; then dry_run; exit $?; fi
[ -n "$PROFILE" ] && [ -n "$REPO" ] || { sed -n '3p' "$0"; exit 2; }

export AWS_PROFILE="$PROFILE" AWS_REGION="$REGION" AWS_DEFAULT_REGION="$REGION"
cd "$(dirname "$0")/.."
step() { printf '\n== %s\n' "$*"; }

step "Bootstrap roles (CloudFormation stack $STACK_NAME)"
existing_oidc="$(aws iam list-open-id-connect-providers --query \
  "OpenIDConnectProviderList[?ends_with(Arn, 'token.actions.githubusercontent.com')].Arn | [0]" --output text)"
if [ "$existing_oidc" != "None" ] && ! aws cloudformation describe-stack-resource --stack-name "$STACK_NAME" \
  --logical-resource-id GitHubOidcProvider >/dev/null 2>&1; then
  oidc_params=(CreateOidcProvider=false "ExistingOidcProviderArn=$existing_oidc")
else
  oidc_params=(CreateOidcProvider=true)
fi
owner_id="$(gh api "repos/$REPO" --jq .owner.id)"
repo_id="$(gh api "repos/$REPO" --jq .id)"
aws cloudformation deploy --stack-name "$STACK_NAME" --template-file infra/bootstrap.yaml \
  --capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset \
  --parameter-overrides "GitHubOrg=${REPO%%/*}" "GitHubRepo=${REPO##*/}" \
  "GitHubOwnerId=$owner_id" "GitHubRepoId=$repo_id" "AppName=$APP_NAME" \
  "Region=$REGION" "BudgetAmountUsd=$BUDGET_USD" "BudgetAlertEmail=$BUDGET_EMAIL" "${oidc_params[@]}"
output() {
  aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
deploy_role="$(output DeployRoleArn)"
runtime_role_production="$(output RuntimeRoleArn)"
runtime_role_preview="$(output RuntimePreviewRoleArn)"

step "Amplify app $APP_NAME"
if ! aws amplifygen3 app get --app "$APP_NAME" >/dev/null 2>&1; then
  aws amplifygen3 create --name "$APP_NAME" --role-permissions-mode full
fi
# One runtime role per environment, so preview cannot reach production's backend.
aws amplifygen3 env edit --app "$APP_NAME" --env production \
  --role-arn "$runtime_role_production" --role-permissions-mode full
aws amplifygen3 env edit --app "$APP_NAME" --env preview \
  --role-arn "$runtime_role_preview" --role-permissions-mode full

step "First call to $MODEL_ID (sets up model access for the account)"
# The server sends bare ids (anthropic.claude-haiku-5-5) to the Mantle endpoint and profile or
# versioned ids to bedrock-runtime (usesRuntimeEndpoint in server/services/translate.ts). The AWS CLI
# has no Mantle command (verified with aws 2.44), so a bare id is probed through the us. profile of
# the same model on bedrock-runtime; that triggers the same one-time access setup, but it does not
# prove the Mantle path or its quota.
probe_id="$MODEL_ID"
case "$MODEL_ID" in
  us.* | eu.* | apac.* | global.* | *:*) ;;
  *) probe_id="us.$MODEL_ID"; echo "Probing $probe_id on bedrock-runtime (no Mantle call in the AWS CLI)." ;;
esac
aws bedrock-runtime converse --model-id "$probe_id" \
  --messages '[{"role":"user","content":[{"text":"Reply with OK."}]}]' \
  --query 'output.message.content[0].text' --output text

step "Model id for the server (TRANSLATE_MODEL_ID)"
# A plaintext variable takes its value as an argument; only --secret reads stdin.
for env in production preview; do
  aws amplifygen3 var set TRANSLATE_MODEL_ID "$MODEL_ID" --app "$APP_NAME" --scope ALL --env "$env"
done

step "First deploy to production"
pnpm install --frozen-lockfile
aws amplifygen3 var download --app "$APP_NAME" --env production
pnpm run package
deploy_log="$(mktemp)"
deploy_started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
failures=()
aws amplifygen3 deploy --app "$APP_NAME" --env production --prebuilt | tee "$deploy_log"
# The deployed URL, unless --app-url names it. The docs show no --output json for `deploy` (only the
# CLI-wide note that --output json gives JSON), so the deploy stays in text mode and the URL comes
# from `env get --output json`; the text of the deploy output is the last resort.
# TODO(verify-gen3): the JSON field that holds the URL is not documented. The walk below takes the
# first https value under a key named like url or domain, then any https value.
if [ -z "$APP_URL" ]; then
  APP_URL="$(aws amplifygen3 env get --app "$APP_NAME" --env production --output json 2>/dev/null |
    node -e '
      let text = ""
      process.stdin.on("data", (d) => (text += d)).on("end", () => {
        let found = ""
        const pick = (v, key, strict) => {
          if (found) return
          if (typeof v === "string") {
            const ok = /^https:\/\/[^\s"]+$/.test(v) && (!strict || /url|domain/i.test(key))
            if (ok) found = v
          } else if (v && typeof v === "object") {
            for (const [k, x] of Object.entries(v)) pick(x, k, strict)
          }
        }
        try {
          const json = JSON.parse(text)
          pick(json, "", true)
          pick(json, "", false)
        } catch {}
        process.stdout.write(found)
      })' || true)"
fi
[ -n "$APP_URL" ] || APP_URL="$(grep -oE 'https://[^[:space:]"]+' "$deploy_log" | head -n 1 || true)"
rm -f "$deploy_log"

step "Deployed-commit gate (/api/health commit equals git HEAD)"
if [ -n "$APP_URL" ]; then
  node scripts/check-deployed-commit.mjs "$APP_URL" --timeout 120 || exit 1
else
  failures+=("no app URL: the commit, audio and log gates did not run (pass --app-url)")
fi

step "Warm the sample examples (every phrase, all languages) and the audio gate"
if [ -n "$APP_URL" ]; then
  warm_status=0
  node scripts/warm-examples.mjs "$APP_URL" || warm_status=$?
  case "$warm_status" in
    0) ;;
    3) echo "WARN: a usage cap stopped some examples; rerun scripts/warm-examples.mjs $APP_URL after it resets." ;;
    *) failures+=("audio gate: some examples failed or ended audio_failed (ids listed above); fix, then run scripts/warm-examples.mjs $APP_URL") ;;
  esac
else
  echo "No URL found in the deploy output. Run: node scripts/warm-examples.mjs <production URL>"
fi

step "Live check (grade scan against $APP_URL)"
if [ -n "$APP_URL" ]; then
  # The warm step spent the per-IP limiter; wait for it to refill before the scan calls the API.
  sleep 90
  pnpm grade --live "$APP_URL" || echo "The live grade scan failed; the deploy stands. Read grade-out/summary.md."
  [ ! -f grade-out/summary.md ] || cat grade-out/summary.md
else
  echo "No URL found. Run: pnpm grade --live <production URL>"
fi

step "Server log scan (compute logs since $deploy_started)"
scan_status=0
node scripts/scan-logs.mjs --app "$APP_NAME" --env production --since "$deploy_started" || scan_status=$?
case "$scan_status" in
  0) ;;
  2) echo "WARN: the logs could not be read; run node scripts/scan-logs.mjs --app $APP_NAME --env production --since $deploy_started" ;;
  *) failures+=("log scan: a [speak], [speak-marks], unhandled or 5xx line since $deploy_started (lines above)") ;;
esac

step "Done. Finish the GitHub side with:"
echo "  gh secret set AWS_DEPLOY_ROLE_ARN --repo $REPO --body '$deploy_role'"
echo "  gh variable set AWS_REGION --repo $REPO --body '$REGION'"
echo "  gh variable set APP_URL --repo $REPO --body '<production URL printed above>'"

if [ "${#failures[@]}" -gt 0 ]; then
  step "Deploy gates FAILED"
  printf '  %s\n' "${failures[@]}"
  exit 1
fi
