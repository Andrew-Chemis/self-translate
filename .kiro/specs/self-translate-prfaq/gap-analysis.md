# Gap analysis: Self-translate

## How it was graded

A firewalled subagent derived 70 features from `intent.md` and `press-release.md` only. Three verifiers graded them against the code on 2026-12-16, citing `file:line`; the lead opened the code for every Harmful row and every launch-critical gap. Good: present, reachable, does what the row says. Weak: present but short, unverified against real services, or reachable only by a modified client. Missing: not built. Effort: S under a day, M a few days, L a week or more. Nothing has been deployed yet, so every row that needs AWS to prove it is Weak at best.

## Tally

| Tier                                                                                                                                                                                                                                                                                          | Good | Weak | Missing |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ---- | ------- |
| Launch-critical                                                                                                                                                                                                                                                                               | 22   | 10   | 1       |
| Launch                                                                                                                                                                                                                                                                                        | 12   | 12   | 7       |
| Post-launch                                                                                                                                                                                                                                                                                   | 1    | 1    | 4       |
| The product loop is built: 22 of 33 launch-critical rows are Good. Of the 11 launch-critical gaps, six (F-02, F-07, F-08, F-31, F-63, F-64) close only with a real deploy and a real iPhone. The rest are small code fixes, and one (F-35) is a promise the release makes that no code keeps. |

## Harmful

**F-03, auto-translate on stop.** `src/components/PracticePanel.tsx` chains `rec.done` straight into `submit(finalText)`, so a misheard sentence is translated, spoken and saved before the user can fix it, and it spends one of their 30 daily sentences. The release promises "Edit the English text before translating." Fix: stop at the transcript and let the user press Translate.

## Launch-critical gaps, ranked

| Rank | IDs                          | Feature                           | Verdict | Effort | Why it ranks here                                                                       |
| ---- | ---------------------------- | --------------------------------- | ------- | ------ | --------------------------------------------------------------------------------------- |
| 1    | F-63, F-08, F-02             | Live URL, translation, transcript | Weak    | M      | Ship gate: nothing qualifies until it runs on AWS                                       |
| 2    | F-26, F-28, F-27, F-53, F-06 | Caps that cannot lock judges out  | Weak    | S      | Examples and presigns spend the shared anonymous cap; one visitor can block every judge |
| 3    | F-64                         | Available through judging         | Weak    | S      | Health always says ok, so the keep-alive cannot notice a paused backend                 |
| 4    | F-35                         | Delete account                    | Missing | M      | Broken release promise                                                                  |
| 5    | F-07                         | iPhone Safari                     | Weak    | M      | Primary platform, never run                                                             |
| 6    | F-31                         | Verification email                | Weak    | M      | Shared sender allows 100 auth emails a day; judges who sign up after that cannot verify |
| 7    | F-69, F-70                   | Public repo, deployable README    | Weak    | S      | Submission requirement; README skips first-deploy.sh                                    |

Good launch-critical rows: F-01, F-05, F-09, F-10, F-11, F-16, F-19, F-20, F-21, F-23, F-25, F-30, F-32, F-37, F-38, F-39, F-42, F-45, F-46, F-52, F-57, F-60.

## What to work on next

**Wave 1, before the first deploy (all S):** F-03 stop at the transcript; F-26 and F-28 serve the three examples from a server cache that bypasses the anonymous cap; F-27, F-53 and F-06 count presigns against a daily cap; F-64 make health fail when the backend is down; F-47 log status and code only; F-13 machine-translation notice; F-14 retry once on malformed output; F-52 refund a slot when the call fails; raise the default caps so judges have headroom.

**Wave 2, account lifecycle and trust:** F-35 delete account, F-33 password reset, F-36 change password, F-34 and F-54 sentences left today on the account screen, F-29 sign-up prompt on Try it, F-48 privacy notice, F-66 help and contact, F-56 budget alert in the bootstrap template, F-70 README uses the script, F-39 load more history.

**Wave 3, after the first deploy:** F-63, F-08, F-02 verify live; F-07 and F-59 real-device pass; F-65 smoke script against the live URL; F-15 and F-55 measure latency and cost per sentence for the article; F-31 decide on custom email.

**Press-release amendments:** "one live recording a visit" becomes "a few live recordings a day"; the account FAQ keeps deletion (Wave 2 builds it).

**Cheaper to drop than build:** F-44 export, F-51 captcha, F-67 report a translation, F-68 usage dashboard. All post-launch.

## Manual operator actions

The first deploy (`scripts/first-deploy.sh`), a real iPhone pass, flipping the repo public, the demo video and the Builder Center article. Not yet filed as issues: the repo is private and the owner has not confirmed issue creation.

## Full verdicts

| ID   | Feature                                   | Tier            | Verdict | Effort | Gap                                                                |
| ---- | ----------------------------------------- | --------------- | ------- | ------ | ------------------------------------------------------------------ |
| F-01 | Record button                             | Launch-critical | Good    |        |                                                                    |
| F-02 | Live streaming transcript                 | Launch-critical | Weak    | M      | Never run against real Transcribe                                  |
| F-03 | Edit transcript before translating        | Launch          | Weak    | S      | Harmful: auto-translates on stop, no chance to edit first          |
| F-04 | Type instead of speaking                  | Launch          | Good    |        |                                                                    |
| F-05 | Microphone permission handling            | Launch-critical | Good    |        |                                                                    |
| F-06 | Recording length limit                    | Launch          | Weak    | S      | 15 s limit is client-side; presigns uncounted                      |
| F-07 | iPhone Safari and desktop Chrome support  | Launch-critical | Weak    | M      | Never run on iOS Safari                                            |
| F-08 | Natural translation                       | Launch-critical | Weak    | M      | Mantle endpoint and model untested against Bedrock                 |
| F-09 | Literal word-order version                | Launch-critical | Good    |        |                                                                    |
| F-10 | Japanese word-by-word gloss               | Launch-critical | Good    |        |                                                                    |
| F-11 | Spanish translation and gloss             | Launch-critical | Good    |        |                                                                    |
| F-12 | Switch target language                    | Launch          | Good    |        |                                                                    |
| F-13 | Machine-translation notice                | Launch          | Missing | S      | No notice that translations are model output                       |
| F-14 | Output validation and retry               | Launch          | Weak    | S      | Malformed output is a clear error but never retried                |
| F-15 | Fast turnaround                           | Launch          | Weak    | M      | Serial path, no timing measured                                    |
| F-16 | Neural voice playback                     | Launch-critical | Good    |        |                                                                    |
| F-17 | Slow replay                               | Launch          | Good    |        |                                                                    |
| F-18 | Voice per target language                 | Launch          | Good    |        |                                                                    |
| F-19 | Playback that respects mobile audio rules | Launch-critical | Good    | S      | Compare-first tap may lose the iOS gesture                         |
| F-20 | Record an attempt                         | Launch-critical | Good    |        |                                                                    |
| F-21 | Side-by-side playback                     | Launch-critical | Good    |        |                                                                    |
| F-22 | Unlimited retries                         | Launch          | Good    |        |                                                                    |
| F-23 | Attempts kept on the device only          | Launch-critical | Good    |        |                                                                    |
| F-24 | No scoring                                | Launch          | Good    |        |                                                                    |
| F-25 | Try it page                               | Launch-critical | Good    |        |                                                                    |
| F-26 | Three example sentences                   | Launch          | Weak    | S      | Examples run Bedrock and Polly live and spend the anonymous cap    |
| F-27 | One live recording per visit              | Launch          | Weak    | S      | No per-visit limit; one visitor can drain the anonymous cap        |
| F-28 | Global daily cap for visitors             | Launch-critical | Weak    | S      | Examples fail once the anonymous cap is spent                      |
| F-29 | Path to sign-up                           | Launch          | Weak    | S      | No prompt to create an account                                     |
| F-30 | Sign up with email and password           | Launch-critical | Good    |        |                                                                    |
| F-31 | Verification email delivery               | Launch-critical | Weak    | M      | Shared sender, 100 auth emails a day per account; no resend button |
| F-32 | Sign in and sign out                      | Launch-critical | Good    |        |                                                                    |
| F-33 | Password reset                            | Launch          | Missing | M      | No password reset                                                  |
| F-34 | Account screen                            | Launch          | Weak    | S      | Account screen shows email and Sign out only                       |
| F-35 | Delete account                            | Launch-critical | Missing | M      | No delete account, though the release promises it                  |
| F-36 | Change password                           | Post-launch     | Missing | S      | No change password                                                 |
| F-37 | Saved history                             | Launch-critical | Good    |        |                                                                    |
| F-38 | Mark "practice again"                     | Launch-critical | Good    |        |                                                                    |
| F-39 | Practice again list                       | Launch-critical | Good    | S      | Only the newest 200 rows load                                      |
| F-40 | Access on any device                      | Launch          | Good    |        |                                                                    |
| F-41 | Replay from history                       | Launch          | Good    |        |                                                                    |
| F-42 | Delete a sentence                         | Launch-critical | Good    |        |                                                                    |
| F-43 | Filter history by language                | Post-launch     | Good    |        |                                                                    |
| F-44 | Export history                            | Post-launch     | Missing | S      | No export                                                          |
| F-45 | Per-account data isolation                | Launch-critical | Good    |        |                                                                    |
| F-46 | No raw recordings stored                  | Launch-critical | Good    |        |                                                                    |
| F-47 | Logs without user content                 | Launch          | Weak    | S      | Provider error bodies logged raw, may echo user text               |
| F-48 | Privacy notice and terms                  | Launch          | Missing | S      | No privacy notice or terms                                         |
| F-49 | No ads or third-party trackers            | Launch          | Good    |        |                                                                    |
| F-50 | Model misuse safeguards                   | Launch          | Good    |        |                                                                    |
| F-51 | Sign-up abuse protection                  | Post-launch     | Missing | M      | No abuse control beyond email verification                         |
| F-52 | Per-account daily cap                     | Launch-critical | Good    | S      | Failed calls still consume a slot                                  |
| F-53 | Global daily cap                          | Launch-critical | Weak    | S      | Transcribe presigns not counted                                    |
| F-54 | Remaining-today display and limit message | Launch          | Weak    | S      | No sentences-left display                                          |
| F-55 | Running cost measurement                  | Launch          | Missing | M      | No cost measurement; README costs TBD                              |
| F-56 | Spend alarm                               | Launch          | Missing | S      | No budget or alarm                                                 |
| F-57 | Free-plan hosting only                    | Launch-critical | Good    |        |                                                                    |
| F-58 | Installable web app                       | Launch          | Good    |        |                                                                    |
| F-59 | Edge and Android Chrome support           | Launch          | Weak    | S      | Not run on Edge or Android                                         |
| F-60 | Responsive layout                         | Launch-critical | Good    |        |                                                                    |
| F-61 | Accessibility basics                      | Launch          | Weak    | S      | No contrast or screen-reader pass                                  |
| F-62 | Readable error states                     | Launch          | Good    |        |                                                                    |
| F-63 | Live public URL                           | Launch-critical | Weak    | M      | Never deployed; Gen 3 assumptions open                             |
| F-64 | Available through judging                 | Launch-critical | Weak    | S      | Health always returns ok; keep-alive cannot fail                   |
| F-65 | End-to-end smoke check                    | Launch          | Missing | M      | No end-to-end check against real services                          |
| F-66 | Help page and contact                     | Launch          | Missing | S      | No help or contact                                                 |
| F-67 | Flag a bad translation                    | Post-launch     | Missing | S      | No way to report a bad translation                                 |
| F-68 | Aggregate usage counts                    | Post-launch     | Weak    | S      | Usage data only via psql                                           |
| F-69 | Public repo with an OSI license           | Launch-critical | Weak    | S      | Repo still private                                                 |
| F-70 | Deployable README                         | Launch-critical | Weak    | S      | README does not use first-deploy.sh                                |
