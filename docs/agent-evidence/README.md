# Agent evidence

The competition asks for proof that the aws-amplify agent skill was installed and used in building the app. `aws-amplify-skill.txt` holds the output of the install, unedited, and dated notes on what the skill was used for. The app was first deployed before the skill was installed, and the file says so. `backend-rebuild.md` compares the backend before and after it was rebuilt with the skill.

## Adding to it

- Add a dated `Note:` when the skill changes a decision: what was read, what changed, what was kept against its advice. Record only what happened, and never edit the tool's output.
- Remove every AWS account ID, access key, session token, ARN account segment and email address. `pnpm check:secrets` scans for these and `pnpm verify` runs it.
- The grader check B6 passes while the file names the skill.
