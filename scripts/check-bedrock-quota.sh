#!/usr/bin/env bash
# Prints the Bedrock tokens-per-minute quota of the Claude Haiku 5.5 model, from Service Quotas.
# Read-only and free: list-service-quotas (or get-service-quota with --quota-code) changes nothing.
# Usage: scripts/check-bedrock-quota.sh --profile <aws-profile> [--region us-west-2]
#        [--pattern <regex>] [--quota-code <L-xxxxxxxx>]
# The quota code is not in the repo. Without --quota-code the script lists every Bedrock quota and
# keeps the names matching --pattern (default: tokens per minute and Haiku 5.5, case-insensitive). If
# nothing matches, read the full list with --pattern . and pass the code you want. Unverified: the
# quota name has not been read from a real account (docs/build-notes.md).
set -euo pipefail

PROFILE=""
REGION=us-west-2
PATTERN='tokens per minute.*haiku[ -]?5[ .-]?5|haiku[ -]?5[ .-]?5.*tokens per minute'
QUOTA_CODE=""

while [ $# -gt 0 ]; do
  case "$1" in
    --profile) PROFILE="$2"; shift 2 ;;
    --region) REGION="$2"; shift 2 ;;
    --pattern) PATTERN="$2"; shift 2 ;;
    --quota-code) QUOTA_CODE="$2"; shift 2 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done
[ -n "$PROFILE" ] || { sed -n '4,5p' "$0" | sed 's/^# //'; exit 2; }

if [ -n "$QUOTA_CODE" ]; then
  aws service-quotas get-service-quota --service-code bedrock --quota-code "$QUOTA_CODE" \
    --profile "$PROFILE" --region "$REGION" \
    --query 'Quota.[QuotaName,QuotaCode,Value,Adjustable]' --output text
  exit 0
fi

rows="$(aws service-quotas list-service-quotas --service-code bedrock \
  --profile "$PROFILE" --region "$REGION" \
  --query 'Quotas[].[QuotaName,QuotaCode,Value,Adjustable]' --output text)"
matches="$(grep -Ei -e "$PATTERN" <<<"$rows" || true)"
if [ -z "$matches" ]; then
  echo "No Bedrock quota name matches /$PATTERN/ in $REGION." >&2
  echo "Rerun with --pattern . to list them all, then pass the code with --quota-code." >&2
  exit 1
fi
printf 'Quota name\tCode\tValue\tAdjustable\n%s\n' "$matches"
echo "A value of 0 means calls to the model are throttled; ask for an increase in the Service Quotas console." >&2
