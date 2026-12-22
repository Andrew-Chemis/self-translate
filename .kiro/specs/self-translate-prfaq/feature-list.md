# Feature list: Self-translate

This list was derived only from `intent.md` and `press-release.md`. The product definition is the release's customer-facing sections (the release body and the Customer FAQ) plus the intent's Constraints and Done means; the Internal FAQ's "what exists today" table was read as context and did not decide inclusion or rank. Rows marked "implied" are things a free public web app with open sign-up must carry to launch on AWS Amplify for competition judges: onboarding, the account lifecycle, privacy and security, cost control, operability, support and accessibility. Tiers: **Launch-critical** means a release or intent promise breaks without it (there is no app store, so the equivalent gate is the competition's Done means); **Launch** means promised or strongly expected on launch day; **Post-launch** means worth building after the first release.

## Speak and transcribe

| ID   | Feature                                  | What the user gets                                                       | Tier            | Source                                                        |
| ---- | ---------------------------------------- | ------------------------------------------------------------------------ | --------------- | ------------------------------------------------------------- |
| F-01 | Record button                            | One large button starts and stops recording one or two English sentences | Launch-critical | "tap the big button and say one or two sentences"             |
| F-02 | Live streaming transcript                | English words appear on screen while they speak, via Amazon Transcribe   | Launch-critical | "Your words appear on screen as you talk."                    |
| F-03 | Edit transcript before translating       | Fix a misheard word before spending a translation                        | Launch          | "Edit the English text before translating"                    |
| F-04 | Type instead of speaking                 | Enter a sentence by keyboard when speaking is not possible               | Launch          | "or type a sentence instead of speaking"                      |
| F-05 | Microphone permission handling           | A clear prompt, and a recovery path to typing if permission is denied    | Launch-critical | implied: mobile Safari blocks the loop without mic permission |
| F-06 | Recording length limit                   | Recording stops at a set length, so a sentence stays short and cheap     | Launch          | implied: bounds transcription cost per sentence               |
| F-07 | iPhone Safari and desktop Chrome support | The full speak, hear, repeat loop works on both                          | Launch-critical | "works on an iPhone in mobile Safari and on desktop Chrome"   |

## Translate and explain

| ID   | Feature                       | What the user gets                                                                 | Tier            | Source                                                       |
| ---- | ----------------------------- | ---------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------ |
| F-08 | Natural translation           | The sentence as a native speaker would say it, from Claude on Amazon Bedrock       | Launch-critical | "the natural sentence a native speaker would say"            |
| F-09 | Literal word-order version    | English that keeps the target language's word order                                | Launch-critical | "a literal version that keeps the Japanese word order"       |
| F-10 | Japanese word-by-word gloss   | Kana reading, romaji and meaning for each word and particle                        | Launch-critical | "kana reading, romaji and meaning of each word and particle" |
| F-11 | Spanish translation and gloss | The same three views for Spanish, with gloss fields suited to Spanish              | Launch-critical | "You can learn Japanese or Spanish"                          |
| F-12 | Switch target language        | Change between Japanese and Spanish at any time                                    | Launch          | "You can learn Japanese or Spanish, and switch at any time." |
| F-13 | Machine-translation notice    | Told plainly that translations are model output, not human-checked                 | Launch          | "not checked by a human"                                     |
| F-14 | Output validation and retry   | A malformed model answer is retried or shown as a clear error, never a broken view | Launch          | implied: three views depend on structured model output       |
| F-15 | Fast turnaround               | Sentence spoken to target audio playing in under ten seconds                       | Launch          | "all in under ten seconds"                                   |

## Target audio

| ID   | Feature                                   | What the user gets                                                   | Tier            | Source                                                |
| ---- | ----------------------------------------- | -------------------------------------------------------------------- | --------------- | ----------------------------------------------------- |
| F-16 | Neural voice playback                     | The translated sentence spoken by an Amazon Polly neural voice       | Launch-critical | "spoken by a neural voice"                            |
| F-17 | Slow replay                               | Replay the target at a slower speed                                  | Launch          | "a slow-replay button for the tricky parts"           |
| F-18 | Voice per target language                 | A native voice for Japanese and one for Spanish                      | Launch          | implied: two target languages need two voices         |
| F-19 | Playback that respects mobile audio rules | Audio plays on iPhone without silent failures from autoplay blocking | Launch-critical | implied: iOS Safari blocks audio not started by a tap |

## Repeat and compare

| ID   | Feature                          | What the user gets                                                  | Tier            | Source                                          |
| ---- | -------------------------------- | ------------------------------------------------------------------- | --------------- | ----------------------------------------------- |
| F-20 | Record an attempt                | Record themselves repeating the target sentence                     | Launch-critical | "Record yourself repeating the sentence"        |
| F-21 | Side-by-side playback            | Play their attempt and the target one after the other               | Launch-critical | "play your attempt next to the target"          |
| F-22 | Unlimited retries                | Repeat attempts as often as they like without using the daily limit | Launch          | "Listen, adjust, try again."                    |
| F-23 | Attempts kept on the device only | Attempt recordings are never uploaded and are discarded after use   | Launch-critical | "Self-translate never keeps your voice."        |
| F-24 | No scoring                       | Comparison is by ear, with no grade, score or streak                | Launch          | "A transcript check, not a pronunciation score" |

## Try it without an account

| ID   | Feature                       | What the user gets                                                               | Tier            | Source                                         |
| ---- | ----------------------------- | -------------------------------------------------------------------------------- | --------------- | ---------------------------------------------- |
| F-25 | Try it page                   | The loop works with no account, reachable from the home page                     | Launch-critical | "The Try it page works with no account"        |
| F-26 | Three example sentences       | Hear the full breakdown of three ready examples at no cost                       | Launch          | "three example sentences"                      |
| F-27 | One live recording per visit  | Try the loop once with their own sentence                                        | Launch          | "one live recording a visit"                   |
| F-28 | Global daily cap for visitors | A clear message when the shared no-account limit is reached, examples still work | Launch-critical | "capped per day across all visitors"           |
| F-29 | Path to sign-up               | A prompt from Try it to create a free account                                    | Launch          | implied: Try it is the entry point to accounts |

## Accounts

| ID   | Feature                         | What the user gets                                    | Tier            | Source                                                      |
| ---- | ------------------------------- | ----------------------------------------------------- | --------------- | ----------------------------------------------------------- |
| F-30 | Sign up with email and password | A free account, verified by email                     | Launch-critical | "Login stays simple: email and password."                   |
| F-31 | Verification email delivery     | The code or link arrives promptly and outside spam    | Launch-critical | implied: open sign-up fails if verification mail is lost    |
| F-32 | Sign in and sign out            | Persistent session across visits, and a way to end it | Launch-critical | "Create a free account"                                     |
| F-33 | Password reset                  | Regain access by email after forgetting the password  | Launch          | implied: account lifecycle; a locked-out user loses history |
| F-34 | Account screen                  | See email, today's usage and settings in one place    | Launch          | "from the account screen"                                   |
| F-35 | Delete account                  | Remove the account and all its sentences and audio    | Launch-critical | "or your whole account from the account screen"             |
| F-36 | Change password                 | Update the password while signed in                   | Post-launch     | implied: account lifecycle                                  |

## History and practice again

| ID   | Feature                    | What the user gets                                                | Tier            | Source                                                           |
| ---- | -------------------------- | ----------------------------------------------------------------- | --------------- | ---------------------------------------------------------------- |
| F-37 | Saved history              | Every sentence saved with its text, breakdown and generated audio | Launch-critical | "every sentence is saved to your private history with its audio" |
| F-38 | Mark "practice again"      | Flag or unflag a hard sentence                                    | Launch-critical | "Mark the hard ones \"practice again\""                          |
| F-39 | Practice again list        | A list of flagged sentences to work through                       | Launch-critical | "come back to that list tomorrow"                                |
| F-40 | Access on any device       | History and list follow the account across devices                | Launch          | "on any device"                                                  |
| F-41 | Replay from history        | Open a saved sentence and replay audio, literal and gloss         | Launch          | implied: history is for practice, not just a log                 |
| F-42 | Delete a sentence          | Remove any single sentence from history                           | Launch-critical | "Delete any sentence from your history"                          |
| F-43 | Filter history by language | See only Japanese or only Spanish sentences                       | Post-launch     | implied: two target languages share one history                  |
| F-44 | Export history             | Download their sentences as a file                                | Post-launch     | implied: data portability for a free service                     |

## Privacy, trust and safety

| ID   | Feature                        | What the user gets                                                 | Tier            | Source                                                     |
| ---- | ------------------------------ | ------------------------------------------------------------------ | --------------- | ---------------------------------------------------------- |
| F-45 | Per-account data isolation     | No one else, including other users, can read their phrases         | Launch-critical | "Each account's phrases are private."                      |
| F-46 | No raw recordings stored       | Audio streams to recognition and is discarded, nowhere persisted   | Launch-critical | "Raw recordings are never stored."                         |
| F-47 | Logs without user content      | Service logs hold no transcripts, translations or audio            | Launch          | implied: private phrases must not leak through logs        |
| F-48 | Privacy notice and terms       | A page stating what is stored, for how long, and the rules of use  | Launch          | implied: public open sign-up collects email addresses      |
| F-49 | No ads or third-party trackers | Pages load no advertising or tracking scripts                      | Launch          | "There is no scoring, no streaks and no ads."              |
| F-50 | Model misuse safeguards        | Input length limits and a prompt that only translates and explains | Launch          | implied: open sign-up exposes the model to arbitrary input |
| F-51 | Sign-up abuse protection       | Mass account creation cannot exhaust shared capacity               | Post-launch     | implied: open sign-up; global cap already bounds cost      |

## Limits and cost

| ID   | Feature                                   | What the user gets                                          | Tier            | Source                                                            |
| ---- | ----------------------------------------- | ----------------------------------------------------------- | --------------- | ----------------------------------------------------------------- |
| F-52 | Per-account daily cap                     | 30 sentences per account per day                            | Launch-critical | "30 sentences per account per day"                                |
| F-53 | Global daily cap                          | Total daily spend is bounded across all users               | Launch-critical | "per-user and global daily caps bound cost"                       |
| F-54 | Remaining-today display and limit message | See sentences left today and a clear message when out       | Launch          | implied: a cap the user cannot see reads as a failure             |
| F-55 | Running cost measurement                  | Real cost per sentence across Transcribe, Bedrock and Polly | Launch          | "a 500+ word Builder Center article reporting real running costs" |
| F-56 | Spend alarm                               | Owner is alerted before spend passes a set amount           | Launch          | "no standing monthly charge without the owner's yes"              |
| F-57 | Free-plan hosting only                    | Runs on the Amplify Basic plan with no paid add-ons         | Launch-critical | "free Basic plan"                                                 |

## Platform and accessibility

| ID   | Feature                         | What the user gets                                                           | Tier            | Source                                                 |
| ---- | ------------------------------- | ---------------------------------------------------------------------------- | --------------- | ------------------------------------------------------ |
| F-58 | Installable web app             | Add to the home screen on iPhone and Android                                 | Launch          | "installable to the home screen on iPhone and Android" |
| F-59 | Edge and Android Chrome support | The loop works in the other browsers the FAQ names                           | Launch          | "It runs in Safari, Chrome or Edge."                   |
| F-60 | Responsive layout               | Usable one-handed on a phone and on a laptop screen                          | Launch-critical | "Open the app on a phone or laptop"                    |
| F-61 | Accessibility basics            | Keyboard use, screen-reader labels, readable contrast, text beside all audio | Launch          | implied: public web app reachable by anyone            |
| F-62 | Readable error states           | Plain messages when a service fails, with a retry                            | Launch          | implied: three external services can each fail         |

## Operations and support

| ID   | Feature                   | What the user gets                                                       | Tier            | Source                                                                  |
| ---- | ------------------------- | ------------------------------------------------------------------------ | --------------- | ----------------------------------------------------------------------- |
| F-63 | Live public URL           | The app at a public URL on AWS Amplify (Gen 3), us-west-2                | Launch-critical | "A live public URL on AWS Amplify (Gen 3)"                              |
| F-64 | Available through judging | The app stays up and working through 2027-02-12                          | Launch-critical | "reachable by judges and an AI scorer without an account"               |
| F-65 | End-to-end smoke check    | A repeatable check of the loop against the real AWS services             | Launch          | implied: judges must reach a working app unaided                        |
| F-66 | Help page and contact     | FAQ answers and a way to report a problem                                | Launch          | implied: a public app needs a support channel                           |
| F-67 | Flag a bad translation    | Report a translation that looks wrong                                    | Post-launch     | "The literal version and gloss help you spot when something looks off." |
| F-68 | Aggregate usage counts    | Owner sees daily sentence and sign-up totals with no per-person tracking | Post-launch     | implied: analytics within the no-tracking stance                        |

## Open source and deployment

| ID   | Feature                         | What the user gets                                       | Tier            | Source                                     |
| ---- | ------------------------------- | -------------------------------------------------------- | --------------- | ------------------------------------------ |
| F-69 | Public repo with an OSI license | Anyone can read and reuse the code                       | Launch-critical | "A public GitHub repo with an OSI license" |
| F-70 | Deployable README               | Another person can deploy their own copy from the README | Launch-critical | "a README someone else can deploy from"    |

The repository also must hold no secrets or account IDs ("No secrets or account IDs in the public repo."); this is a condition on F-69 and F-70 rather than a separate feature.

## Deliberately excluded

- Native iOS or Android apps and app-store listings (intent non-goal).
- Pronunciation scoring (intent non-goal; release says "a possible later addition").
- Source languages other than English (intent non-goal).
- Voice cloning (intent non-goal for v1).
- Payments or paid tiers (intent non-goal; release "There is no paid tier").
- Streaks, gamification and ads (release Stance).
- Sign-in with social or third-party identity providers (intent: email and password only).
- Storing user recordings for later comparison (intent: raw recordings never stored).
- Human review of translations (release says model output is not human-checked).
- The demo video and the Builder Center article: competition deliverables, not product features; F-55 supplies the cost data the article needs.

## Count per tier

- Launch-critical: 33
- Launch: 31
- Post-launch: 6
- Total: 70
