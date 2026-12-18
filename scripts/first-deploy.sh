#!/usr/bin/env bash
# One-time setup of a fresh AWS account, then the first deploy. Safe to re-run.
# Usage: scripts/first-deploy.sh --profile <aws-profile> --repo <github-org>/<github-repo> [--region us-west-2]
#        [--budget-email <address> [--budget-usd 10]] [--model <id>] [--app-url <https://...>]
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

while [ $# -gt 0 ]; do
  case "$1" in
    --profile) PROFILE="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --region) REGION="$2"; shift 2 ;;
    --budget-email) BUDGET_EMAIL="$2"; shift 2 ;;
    --budget-usd) BUDGET_USD="$2"; shift 2 ;;
    --model) MODEL_ID="$2"; shift 2 ;;
    --app-url) APP_URL="$2"; shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done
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
aws cloudformation deploy --stack-name "$STACK_NAME" --template-file infra/bootstrap.yaml \
  --capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset \
  --parameter-overrides "GitHubOrg=${REPO%%/*}" "GitHubRepo=${REPO##*/}" "AppName=$APP_NAME" \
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

step "Warm the Try it examples (every phrase, both languages)"
if [ -n "$APP_URL" ]; then
  node scripts/warm-examples.mjs "$APP_URL" || echo "Some examples failed to warm; run scripts/warm-examples.mjs $APP_URL again."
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

step "Done. Finish the GitHub side with:"
echo "  gh secret set AWS_DEPLOY_ROLE_ARN --repo $REPO --body '$deploy_role'"
echo "  gh variable set AWS_REGION --repo $REPO --body '$REGION'"
echo "  gh variable set APP_URL --repo $REPO --body '<production URL printed above>'"
