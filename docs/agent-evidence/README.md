# Agent evidence

The competition asks entrants to show that the aws-amplify agent skill was used. This repository has no such evidence yet, and none will be invented: the grader check B6 fails until a real log is committed here.

## What to put here

One file, `aws-amplify-skill.txt`, holding the genuine output of installing and using the skill. It must name the skill (`aws-amplify`).

## How to produce it

1. Install the skill and keep the terminal output:

   ```bash
   aws agent-toolkit add-skill --skill-name aws-amplify 2>&1 | tee aws-amplify-skill.txt
   ```

2. Redact the log before committing. Remove or replace every 12-digit AWS account ID, access key, session token, ARN account segment and email address. `pnpm check:secrets` scans for these and `pnpm verify` runs it.
3. Optionally add a short note below the log (a plain-text line starting with `Note:`) saying which session or commit used the skill. Do not edit the tool's output itself.
4. Save it as `docs/agent-evidence/aws-amplify-skill.txt` and run `pnpm grade`. B6 should pass.

Do not paste a log from another project or write one by hand.
