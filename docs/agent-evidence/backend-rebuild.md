# The backend, before and after the skill

The first backend was built before the `aws-amplify` skill was installed. On 2026-12-22 its schema, account deletion and Data API calls were rebuilt with the skill loaded. This page compares the two.

Both versions ran on the real local stack (`aws amplifygen3 local run`: Postgres 17, sign-in, the Data API and a mail catcher in Docker) with accounts that signed up, opened the emailed link and signed in. "Before" is commit 276a0fa. The new version then ran on the app's deployed preview, over the old one. Nothing here was measured in production.

## What changed

|                                                               | Before                         | After                                          |
| ------------------------------------------------------------- | ------------------------------ | ---------------------------------------------- |
| Delete account                                                | Fails: `401 UNAUTHORIZED`      | Works: password checked, account and rows gone |
| A learner's attempt can point at another learner's sentence   | Yes (`201`)                    | No (`409`)                                     |
| 21,000 practice attempts sent by one learner in one request   | All stored (`201`)             | Refused (`400`) past 20,000                    |
| Tables shared between learners                                | 1, a catalog of words          | 0                                              |
| Functions that bypass row-level security (`security definer`) | 9 of 15                        | 0 of 10                                        |
| Functions a learner can call                                  | 6                              | 3                                              |
| Tables                                                        | 9                              | 8                                              |
| Row-level security policies                                   | 20                             | 16                                             |
| `local db lint --level performance`                           | 1 foreign key without an index | none                                           |
| Where the current schema is written                           | 16 migrations, 1,077 lines     | 1 migration, 488 lines                         |

Lint also prints two `no_api_grant` warnings before and after. They name the two tables only the server may read, which is intended.

The 16 older migrations are still in the folder, because an applied migration is never edited. The new one copies the rows and drops the old tables. Copied from a filled database, every table had the same row count and the saved sentences the same checksum.

## What the skill did

- **It asks for private tables with an owner on every row.** The first version kept a word catalog shared by all learners, which needed functions that bypass row-level security to fill and prune it. An earlier review had already found that catalog readable by anyone, and a patch closed it. Without the catalog, that kind of leak has nowhere to start. A word's id already holds its language, kind and spelling.
- **It asks for a test on the local stack.** Running the real sign-in service showed that Delete account failed. The app sent the user's token, and the service accepts only its own session cookie there. The unit tests passed because they mocked the answer.
- **It documents deleting a user from the server.** `createServerAdmin` replaced a hand-written request whose shape had been guessed.
- **It says a full free-plan database pauses the backend.** Only saved sentences had a limit. Five tables have one now, and the sixth is bounded by the length of a sentence.
- **It asks for an index on every foreign key.** One was missing. The linter it names found that one, and one more in the first draft of the rebuild.
- **It says to check a preview before production,** because a site rollback does not roll back the database. `deploy.yml` deploys each build to preview, runs `scripts/check-preview.mjs` there, and goes on to production only if it passes. It passes on the deployed preview, and on the local stack it stopped when saving was broken on purpose.

## What it did not improve

- The basics were already right: row-level security and grants on every table, `(select auth.uid())` in policies, required email verification, and a least-privilege runtime role. Another learner's reads returned nothing before and after.
- It did not find the catalog leak. An earlier review did, before the skill was installed.
- It warns that a resent verification link can end on the backend's own page. That did not happen here.
- No speed difference was measured, so none is claimed.

## Trial on the deployed preview

On 2026-12-22 commit 8e54be6, the live version, was deployed to preview, and two test learners saved data through it. Commit 4f007f8 was then deployed over it.

|                    | Live version | Rebuilt version |
| ------------------ | ------------ | --------------- |
| Migrations applied | 16 in 25 s   | 1 in 24 s       |
| Deployment         | 40 s         | 34 s            |

Every phrase, phrase part, learner part, attempt, session and proof of both learners read back identical. `scripts/check-preview.mjs` passed all 10 checks, including account deletion with the deployed role. The test rows held placeholder audio, and sign-up email, translation and speech were not part of the trial.

## Checked after the rebuild

Two learners, one visitor and the app's own server, on the local stack:

```
learner B reads A's phrases, parts, attempts, sessions, proofs   200 []
learner B links a word or an attempt to A's phrase               409
learner B writes a row owned by A                                409
learner B edits or deletes A's phrase                            200 [] (no row changed)
visitor reads phrases                                            401
learner calls a server function                                  403
learner reads a server table                                     403
300 phrases, then one more                                       201, then 400
delete account: no session / wrong password / right password     401 / 400 / 200
sign in after deletion                                           401
```

In a browser at phone width: create an account, open the emailed link, sign in, reload, try to delete with a wrong password, delete with the right one. The automated tests are `tests/db/backend.sql`, `tests/migrationsPostgres.test.ts` and `tests/app.test.ts`.
