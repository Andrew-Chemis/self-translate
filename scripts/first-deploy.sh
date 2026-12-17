#!/usr/bin/env bash
# One-time setup of a fresh AWS account, then the first deploy. Safe to re-run.
# Usage: scripts/first-deploy.sh --profile <aws-profile> --repo <github-org>/<github-repo> [--region us-west-2]
#        [--budget-email <address> [--budget-usd 10]]
set -euo pipefail

APP_NAME=self-translate
STACK_NAME=self-translate-bootstrap
REGION=us-west-2
MODEL_PROFILE=${MODEL_PROFILE:-us.anthropic.claude-haiku-5-5}
PROFILE=""
REPO=""
BUDGET_EMAIL=""
BUDGET_USD=10

while [ $# -gt 0 ]; do
  case "$1" in
    --profile) PROFILE="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    --region) REGION="$2"; shift 2 ;;
    --budget-email) BUDGET_EMAIL="$2"; shift 2 ;;
    --budget-usd) BUDGET_USD="$2"; shift 2 ;;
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
runtime_role="$(output RuntimeRoleArn)"

step "Amplify app $APP_NAME"
if ! aws amplifygen3 app get --app "$APP_NAME" >/dev/null 2>&1; then
  aws amplifygen3 create --name "$APP_NAME" --role-permissions-mode full
fi
for env in production preview; do
  aws amplifygen3 env edit --app "$APP_NAME" --env "$env" \
    --role-arn "$runtime_role" --role-permissions-mode full
done

step "First call to $MODEL_PROFILE (sets up model access for the account)"
aws bedrock-runtime converse --model-id "$MODEL_PROFILE" \
  --messages '[{"role":"user","content":[{"text":"Reply with OK."}]}]' \
  --query 'output.message.content[0].text' --output text

step "First deploy to production"
pnpm install --frozen-lockfile
aws amplifygen3 var download --app "$APP_NAME" --env production
pnpm run package
aws amplifygen3 deploy --app "$APP_NAME" --env production --prebuilt

step "Done. Finish the GitHub side with:"
echo "  gh secret set AWS_DEPLOY_ROLE_ARN --repo $REPO --body '$deploy_role'"
echo "  gh variable set AWS_REGION --repo $REPO --body '$REGION'"
echo "  gh variable set APP_URL --repo $REPO --body '<production URL printed above>'"
