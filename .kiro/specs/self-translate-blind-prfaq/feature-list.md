# Feature list: Self-translate

This list was derived only from `intent.md` and `press-release.md`. The product definition is the release's customer-facing sections and Customer FAQ plus the intent's Constraints and Done-means; the Internal FAQ's "what exists today" table was read as context and did not decide membership or rank. Rows marked "implied" are things a public, open-sign-up web app of this kind must carry to launch where the intent says it launches. The product has no app store, so the competition's entry rules stand in for the store. **Launch-critical** means the entry is ineligible without it or a release promise breaks. **Launch** means promised or strongly expected on launch day. **Post-launch** means worth building after the first release.

## Capture

| ID   | Feature                                          | What the user gets                                                          | Tier            | Source                                                     |
| ---- | ------------------------------------------------ | --------------------------------------------------------------------------- | --------------- | ---------------------------------------------------------- |
| F-01 | Speak button with microphone capture             | Tap Speak and say one or two English sentences                              | Launch-critical | "Tap Speak and say a sentence in English"                  |
| F-02 | Live streaming transcript                        | Words appear on screen while the user is still talking                      | Launch-critical | "The transcript appears as you talk"                       |
| F-03 | Editable transcript before translating           | Fix a misheard word, then tap Translate                                     | Launch-critical | "fix a word if it misheard, then tap Translate"            |
| F-04 | Typed input                                      | Type a sentence instead of speaking; the rest works the same                | Launch-critical | "You can type instead of speaking"                         |
| F-05 | Microphone permission prompt and denial recovery | A clear path to typing or examples when the microphone is blocked or absent | Launch          | implied: browsers gate the microphone; the scorer has none |
| F-06 | Input length limit with a message                | A sentence that is too long is refused with a reason, not cut silently      | Launch          | "says one or two sentences"                                |
| F-07 | Target language picker, remembered               | Choose Japanese or Spanish once; Japanese is the default                    | Launch-critical | "Japanese first, Spanish second"                           |

## Translation result

| ID   | Feature                                      | What the user gets                                              | Tier            | Source                                              |
| ---- | -------------------------------------------- | --------------------------------------------------------------- | --------------- | --------------------------------------------------- |
| F-08 | Natural translation view                     | The sentence as a speaker of the target language would say it   | Launch-critical | "a natural translation"                             |
| F-09 | Literal word-order view                      | English words in the target language's order                    | Launch-critical | "keeps the target language's word order in English" |
| F-10 | Word-by-word gloss                           | A list of each target word with its meaning                     | Launch-critical | "a word-by-word gloss"                              |
| F-11 | Kana and romaji for Japanese words           | Each Japanese word shown in script, kana and Latin letters      | Launch-critical | "with kana and romaji for Japanese"                 |
| F-12 | Machine-translation notice on every result   | A note that no person checked the translation                   | Launch-critical | "Every result says it is machine translation"       |
| F-13 | Result in a few seconds, with progress shown | A visible working state between Translate and the result        | Launch          | "in a few seconds hear them in Japanese or Spanish" |
| F-14 | Translation failure message with retry       | A plain error and a retry when the model or voice service fails | Launch          | implied: three chained services will sometimes fail |

## Audio and build-up

| ID   | Feature                                  | What the user gets                                                      | Tier            | Source                                                  |
| ---- | ---------------------------------------- | ----------------------------------------------------------------------- | --------------- | ------------------------------------------------------- |
| F-15 | Target audio at normal speed             | Hear the whole sentence in the target language                          | Launch-critical | "hears them back in the language they are learning"     |
| F-16 | Slow playback                            | Hear the same sentence slowed down                                      | Launch-critical | "Play the audio at normal speed or slowly"              |
| F-17 | Word timings tied to the audio           | Each word in the list knows its start and end in the audio              | Launch-critical | "Each word in the list is tied to its moment"           |
| F-18 | Tap a word to hear it                    | Tapping a word plays just that word                                     | Launch-critical | "tapping a word plays just that word"                   |
| F-19 | Word highlight during playback           | The current word lights up as the sentence plays                        | Launch-critical | "the word lights up as the full sentence plays"         |
| F-20 | Build up from the last chunk             | The last chunk, then the last two, then three, up to the whole sentence | Launch-critical | "from the end backwards: the last chunk"                |
| F-21 | Repeat pause after each chunk            | A gap sized for the user to say the chunk aloud                         | Launch-critical | "with a pause after each for you to repeat"             |
| F-22 | Literal view moves in step with build-up | The word order is seen as it is heard                                   | Launch-critical | "The literal view moves in step"                        |
| F-23 | Build-up controls                        | Pause, replay the current chunk, step back, stop                        | Launch          | implied: a timed drill needs a way to stop or redo      |
| F-24 | Audio unlock on iPhone Safari            | Playback starts on the first tap, with no silent failure                | Launch-critical | "works on an iPhone in mobile Safari"                   |
| F-25 | Sensible chunking per language           | Chunks break at phrase boundaries, not mid-word or mid-particle         | Launch          | implied: build-up quality depends on where chunks break |

## Compare your attempt

| ID   | Feature                          | What the user gets                                                    | Tier            | Source                                                 |
| ---- | -------------------------------- | --------------------------------------------------------------------- | --------------- | ------------------------------------------------------ |
| F-26 | Record an attempt                | Record yourself saying the target sentence                            | Launch-critical | "Record your attempt"                                  |
| F-27 | Target then yours playback       | The target and the attempt play back to back                          | Launch-critical | "tap \"Target then yours\". The two play back to back" |
| F-28 | Attempt held in the browser only | The attempt is never uploaded and is gone when the page closes        | Launch-critical | "your practice attempts never leave the browser"       |
| F-29 | No pronunciation score           | The user listens and judges; the optional check is a transcript check | Launch-critical | "It is a transcript check, not a pronunciation score"  |

## Without an account

| ID   | Feature                                        | What the user gets                                                       | Tier            | Source                                                    |
| ---- | ---------------------------------------------- | ------------------------------------------------------------------------ | --------------- | --------------------------------------------------------- |
| F-30 | Ready-made examples in both languages          | Tap an example and get the full result with no microphone or account     | Launch-critical | "A visitor without an account can play the examples"      |
| F-31 | Examples that never run out                    | Examples are stored results and do not draw on any daily cap             | Launch-critical | "reachable by judges and an AI scorer without an account" |
| F-32 | Anonymous translation from a shared daily pool | Translate your own sentence without signing up, while the pool lasts     | Launch-critical | "translate their own sentences from a shared daily pool"  |
| F-33 | Pool-empty state                               | A message naming the reset time, with examples and sign-up still offered | Launch          | implied: a shared pool will empty during judging          |
| F-34 | Full loop for anonymous results                | Build-up, word taps and compare work the same without an account         | Launch-critical | "Everything after the transcript works the same"          |

## Account lifecycle

| ID   | Feature                              | What the user gets                                    | Tier            | Source                                                   |
| ---- | ------------------------------------ | ----------------------------------------------------- | --------------- | -------------------------------------------------------- |
| F-35 | Open sign-up with email and password | Anyone can create a free account                      | Launch-critical | "Login stays simple: email and password"                 |
| F-36 | Email verification                   | A code or link by email confirms the address          | Launch-critical | implied: open sign-up needs proof of the address         |
| F-37 | Sign in and sign out                 | A session that lasts across visits and can be ended   | Launch-critical | implied: accounts need a session                         |
| F-38 | Password reset by email              | A forgotten password can be replaced                  | Launch          | implied: password login needs recovery                   |
| F-39 | Account page                         | Shows the email, today's count and the delete control | Launch          | "the whole account from the Account page"                |
| F-40 | Account deletion                     | Removes the account, its sentences and their audio    | Launch-critical | "Delete one sentence from History, or the whole account" |

## History and practice

| ID   | Feature                             | What the user gets                                                   | Tier            | Source                                     |
| ---- | ----------------------------------- | -------------------------------------------------------------------- | --------------- | ------------------------------------------ |
| F-41 | Automatic private save              | Every sentence a signed-in user translates is saved with its audio   | Launch-critical | "every sentence is saved privately"        |
| F-42 | Per-account data isolation          | No account can read another account's sentences or audio             | Launch-critical | "Each account's phrases are private"       |
| F-43 | History list                        | Browse saved sentences and reopen one with all three views and audio | Launch-critical | "keep a private phrase history"            |
| F-44 | Filter history by language and flag | Find Japanese or Spanish sentences, or only the flagged ones         | Launch          | implied: two languages share one history   |
| F-45 | Delete one sentence                 | Remove a single saved sentence and its audio                         | Launch-critical | "Delete one sentence from History"         |
| F-46 | Practice again flag                 | Tick the hard sentences                                              | Launch-critical | "Tick \"Practice again\" on the hard ones" |
| F-47 | Practice again session              | Walks the flagged list: listen, build up, repeat, compare, next      | Launch-critical | "listen, build up, repeat, compare, next"  |

## Limits and cost

| ID   | Feature                                        | What the user gets                                                   | Tier            | Source                                               |
| ---- | ---------------------------------------------- | -------------------------------------------------------------------- | --------------- | ---------------------------------------------------- |
| F-48 | Per-account daily cap of 30 sentences          | A known daily allowance for each account                             | Launch-critical | "gets 30 sentences a day and a saved history"        |
| F-49 | Global daily cap                               | Total spend per day is bounded whatever the number of accounts       | Launch-critical | "per-user and global daily caps bound cost"          |
| F-50 | Midnight UTC reset                             | Limits reset at a stated time (Coordinated Universal Time)           | Launch          | "Limits reset at midnight UTC"                       |
| F-51 | Remaining allowance shown, cap-reached message | The user sees what is left and when it resets                        | Launch          | implied: a cap the user cannot see reads as a fault  |
| F-52 | Failed sentences do not count                  | A translation that errors does not use up the allowance              | Launch          | implied: fairness under a 30-a-day cap               |
| F-53 | Public Costs page                              | Today's sentences against the limits, and measured cost per sentence | Launch-critical | "A public Costs page shows today's sentences"        |
| F-54 | Sign-up and request abuse limits               | Scripted sign-ups cannot drain the global cap for everyone           | Launch          | implied: open sign-up with a shared global cap       |
| F-55 | Budget alert for the owner                     | A notice when Amazon Web Services (AWS) spend passes a set amount    | Post-launch     | "bounded by daily caps and an optional budget alert" |

## Privacy and trust

| ID   | Feature                      | What the user gets                                                              | Tier            | Source                                                |
| ---- | ---------------------------- | ------------------------------------------------------------------------------- | --------------- | ----------------------------------------------------- |
| F-56 | No recording stored anywhere | Speech is streamed for transcription and dropped                                | Launch-critical | "Raw recordings are never stored"                     |
| F-57 | No ads, no trackers          | No third-party scripts, analytics cookies or advertising                        | Launch-critical | "There are no ads, no trackers"                       |
| F-58 | Plain privacy page           | States what is kept (email, sentences, audio, daily count) and how to delete it | Launch          | "What do you keep about me?"                          |
| F-59 | Aggregate usage counts only  | Operating figures come from daily counters, not from visitor tracking           | Launch          | implied: the Costs page needs counts without trackers |

## Platform, deployment and competition entry

| ID   | Feature                                         | What the user gets                                                        | Tier            | Source                                                          |
| ---- | ----------------------------------------------- | ------------------------------------------------------------------------- | --------------- | --------------------------------------------------------------- |
| F-60 | Live public URL on AWS Amplify, free Basic plan | A working address through 2027-02-12                                      | Launch-critical | "A live public URL on AWS Amplify (Gen 3)"                      |
| F-61 | Keep-alive and uptime check                     | The site does not pause or go stale during judging                        | Launch-critical | "reachable by judges... through 2027-02-12"                     |
| F-62 | Works in iPhone Safari and desktop Chrome       | The whole loop runs on both, with a phone-sized layout                    | Launch-critical | "in mobile Safari on iPhone and in desktop Chrome"              |
| F-63 | Public repository with MIT license, no secrets  | Source anyone can read, with no keys or account identifiers in it         | Launch-critical | "No secrets or account IDs in the public repo"                  |
| F-64 | One-script deploy and deployer README           | Another person can stand up their own copy from the README                | Launch-critical | "a one-script deploy to AWS Amplify"                            |
| F-65 | Measured cost table in the README               | A deployer knows the bill before starting                                 | Launch-critical | "The same figures are in the README"                            |
| F-66 | Demo video under 3 minutes                      | Judges see the loop without using it                                      | Launch-critical | "A demo video under 3 minutes"                                  |
| F-67 | Builder Center article, 500+ words, real costs  | The written entry the competition requires                                | Launch-critical | "500+ word Builder Center article reporting real running costs" |
| F-68 | Owner-facing error and cap monitoring           | The owner learns of failures and cap exhaustion without watching the site | Launch          | implied: nobody else operates it during judging                 |
| F-69 | Contact or issue link for problems              | A user or judge can report a fault                                        | Launch          | implied: a public product needs a support route                 |
| F-70 | Keyboard and screen-reader basics               | Buttons are labelled and reachable; highlight is not colour-only          | Launch          | implied: a public page read by an automated scorer              |

## Deliberately excluded

- Native iPhone or Android apps and store listings (intent non-goal; "no native app to install").
- Pronunciation scoring or any right-or-wrong mark on an attempt (intent non-goal; release Stance).
- Voice cloning (intent non-goal for the first version).
- Source languages other than English.
- A third target language before 2027-02-12.
- Payments, paid tiers, trials, card fields.
- Sign-in through Google, Apple or other providers, and passkeys (intent: "email and password").
- Data export of history (release Internal FAQ, out of scope).
- Sharing a sentence or a phrasebook with another person (intent: phrases are private).
- Server-side storage of practice attempts, so no attempt history across visits.
- Human review of translations.
- Third-party analytics, advertising, or marketing email.
- Streaks, reminders, spaced-repetition scheduling and other course mechanics (the release sets the product against course-chosen sentences; the Practice again list is the only review tool).
- Any service with a standing monthly charge that the owner has not approved.

## Count per tier

| Tier            | Count |
| --------------- | ----- |
| Launch-critical | 50    |
| Launch          | 19    |
| Post-launch     | 1     |
| Total           | 70    |
