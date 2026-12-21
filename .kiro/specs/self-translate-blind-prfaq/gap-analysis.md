# Launch gap analysis: Self-translate

## How it was graded

Read on 2026-12-21 at commit 5449646. The press release was rewritten for launch day, a reviewer who saw only the release and the intent derived 53 features from it, and three reviewers graded those against the code. The lead then opened the code behind the findings ranked below and checked the platform claims against the AWS user guide. **Good**: present, reachable and does what the row says. **Weak**: short of the row. **Missing**: not there. **Harmful**: a visitor sees the product contradict its promise. Effort: S under a day, M a few days. Nothing here was run against the live site.

## Tally

| Tier            | Good | Weak | Missing |
| --------------- | ---- | ---- | ------- |
| Launch-critical | 20   | 19   | 2       |
| Launch          | 4    | 7    | 0       |
| Post-launch     | 0    | 0    | 1       |
| Total           | 24   | 26   | 3       |

The learning loop itself is Good almost everywhere. The Weak rows sit around it: what is remembered, what is private, and whether anyone has run it for real. None of them needs a new feature.

## Is it overengineered?

Partly. The core is small and good; the surface around it is wide. The release was written without the features below, and it lost nothing a first-time visitor would miss.

| Feature                                                | Verdict                                       | Why                                                                                         |
| ------------------------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Speak or type, hear, slow, tap a word, kana and romaji | Keep                                          | The product                                                                                 |
| Build up                                               | Keep, lead with it                            | The one part we have not seen elsewhere; innovation breaks ties                             |
| Say it, spoken or typed                                | Keep                                          | The proof that it worked                                                                    |
| Today                                                  | Keep                                          | The reason to come back                                                                     |
| From Japanese                                          | Keep                                          | The owner asked for it; it is a switch, not a tab                                           |
| Weekly proof                                           | Hide until a learner has finished one session | A visitor has no phrases to be tested on, yet Today offers it first                         |
| Streak and week dots                                   | Hide until the first finished session         | Seven empty circles are the first thing on an empty screen                                  |
| Literal and Words tabs                                 | Fold into one view                            | The pieces under the sentence already show order and meaning; the tabs say it twice more    |
| Check in the Learn dock                                | Cut                                           | Say it does the same check with the answer hidden, which is the honest test                 |
| Word tiles                                             | Keep, one tap further away                    | The only way to answer in Japanese with no microphone or keyboard, but they show the answer |
| Sound-level drill                                      | Keep, no longer named                         | It is what "practise the word you missed" does                                              |
| Costs page                                             | Keep in the footer                            | The competition scores running costs                                                        |
| Voice cloning, more languages, data export             | Do not build                                  | Not needed to win or to launch                                                              |

Hiding and folding are reversible. Cutting is the owner's decision.

## Harmful, fix first

- **Private words are public (F-37, F-34).** `register_phrase_parts` copies each word of a saved sentence into `public.parts`, and `parts_select_all` lets anyone read that table (`migrations/20261219000001_learning_companion.sql:28`). A name or a medical word from a private sentence is exposed, and stays after deletion.
- **"Never stores a recording" is not true yet (F-36).** Amazon Transcribe [stores and uses voice input by default](https://docs.aws.amazon.com/transcribe/latest/dg/opt-out.html) unless the AWS organization has an AI services opt-out policy. The app cannot fix this; the owner can.
- **Password reset should fail on the live site (F-31).** The email links to `/reset-password`, and `amplify.jsonc` has no [`spa_fallback`](https://docs.aws.amazon.com/amplify/latest/userguide/redirects.html), which Amplify needs to serve a client-side route.
- **Your own sentence is forgotten (F-24, F-27, F-35).** A visitor's typed or spoken sentence is never tracked (`src/components/PracticePanel.tsx:83`), so the product's main promise works only for samples. For a signed-in learner, a sample's misses go to the device, not the account (`src/screens/Speak.tsx:180`). Signing up drops what the device held.
- **A tapped word has no meaning (F-12).** The sentence plays the word; only a screen reader gets the meaning (`src/components/ResultCard.tsx:341`).
- **The privacy page is wrong (F-39).** It says nothing is saved without an account, while progress is kept on the device, and it omits reviews, attempts and proofs (`src/screens/Privacy.tsx:36`).
- **The source is not public (F-50).** The README, the About page and the release link to a private repository.

## Launch-critical gaps, ranked

| Rank | IDs              | Work                                                                | Effort | Why here                                                                          |
| ---- | ---------------- | ------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------- |
| 1    | F-50, F-48       | Merge PR 1 to `main`, make the repository public                    | S      | No public source, no valid entry; it also frees Actions and starts the keep-alive |
| 2    | F-52             | Skill record, video, article                                        | M      | Required by the rules, and only the owner can do them                             |
| 3    | F-37, F-34, F-36 | Close the `parts` table; set the opt-out policy                     | S      | Privacy promises, false today                                                     |
| 4    | F-30, F-31, F-45 | `spa_fallback`; sign up, reset and record once on real phones       | S      | Never recorded as working                                                         |
| 5    | F-24, F-27       | Keep a visitor's own sentences; file sample practice in the account | S      | The main promise                                                                  |
| 6    | F-12, F-21, F-19 | Meaning on tap; stop storing a correct answer's words as misses     | S      | First-minute quality                                                              |
| 7    | F-28, F-29       | Finish From Japanese                                                | M      | Built at 8b11cc9; test it live                                                    |
| 8    | F-41, F-42       | Per-visitor daily limit; enforce the sentence cap in the database   | M      | One visitor can empty the pool in front of a judge                                |

Judges start the week of January 18, and an app that is not live does not move on, so ranks 1 to 4 come before any polish.

## What to work on next

- **Wave 1, code, now:** ranks 3 to 6 and 8, plus the privacy and Costs page wording.
- **Wave 2, simplify:** the hide and fold rows above, once the owner agrees.
- **Wave 3, owner:** the manual list below, then freeze the code.

Press release amendments: misses come back "the same day, then at longer gaps", which is what the scheduler does and is good practice.

## Manual operator actions

Merge and publish the repository; opt out of AI data use; accept or drop the Haiku 5.5 quota; test sign-up and two phones; record the skill install; record the video; publish the article; join the hackathon and submit. The owner's page holds the steps and links.

## Full verdicts

| ID   | Feature                                            | Tier            | Verdict | Effort | Gap                                                                                                     |
| ---- | -------------------------------------------------- | --------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------- |
| F-01 | Landing page that explains the offer               | Launch-critical | Good    |        |                                                                                                         |
| F-02 | Full loop without an account                       | Launch-critical | Good    |        |                                                                                                         |
| F-03 | Sample sentences                                   | Launch-critical | Good    |        |                                                                                                         |
| F-04 | Language choice: Japanese, Spanish, Italian        | Launch-critical | Good    |        |                                                                                                         |
| F-05 | Search and link-preview metadata                   | Launch          | Good    |        |                                                                                                         |
| F-06 | Speak a sentence in English                        | Launch-critical | Good    |        |                                                                                                         |
| F-07 | Type a sentence                                    | Launch-critical | Good    |        |                                                                                                         |
| F-08 | Correct the transcript before translating          | Launch-critical | Good    |        |                                                                                                         |
| F-09 | Natural translation within a few seconds           | Launch-critical | Good    |        |                                                                                                         |
| F-10 | Microphone permission and speech failure handling  | Launch          | Weak    | S      | Microphone errors do not point to typing, and tapping Speak clears typed text                           |
| F-11 | Sentence audio at normal and slow speed            | Launch-critical | Good    |        |                                                                                                         |
| F-12 | Tap a word for its sound and meaning               | Launch-critical | Weak    | S      | Harmful: a tapped word plays, but its meaning is not shown                                              |
| F-13 | Japanese readings above the characters             | Launch-critical | Good    |        |                                                                                                         |
| F-14 | Kana or romaji display                             | Launch          | Good    |        |                                                                                                         |
| F-15 | Machine-translation note on every result           | Launch-critical | Good    |        |                                                                                                         |
| F-16 | Build-up from the last piece                       | Launch-critical | Good    |        |                                                                                                         |
| F-17 | Pause after each piece                             | Launch-critical | Good    |        |                                                                                                         |
| F-18 | Record and compare                                 | Launch-critical | Good    |        |                                                                                                         |
| F-19 | Recall from the English prompt                     | Launch-critical | Weak    | S      | Typing an answer offers the hidden sentence as tiles; Today opens sentences with the answer showing     |
| F-20 | Spoken or typed answer                             | Launch-critical | Good    |        |                                                                                                         |
| F-21 | Meaning check that accepts other correct sentences | Launch-critical | Weak    | S      | A different correct sentence passes, but its other words are stored as misses                           |
| F-22 | Words heard                                        | Launch-critical | Good    |        |                                                                                                         |
| F-23 | One tap to practise a missed word                  | Launch          | Weak    | S      | No practise button when the word counts differ (Spanish, Italian)                                       |
| F-24 | Today tab with due words and sentences             | Launch-critical | Weak    | S      | Harmful: a visitor's own sentences never reach Today; signed-in sample practice is filed as a visitor's |
| F-25 | Review scheduling                                  | Launch-critical | Weak    | S      | Misses are due again within minutes; the release promised a later day (release amended)                 |
| F-26 | Nothing-due message                                | Launch          | Good    |        |                                                                                                         |
| F-27 | Progress on the device without an account          | Launch-critical | Weak    | S      | Harmful: only samples keep progress on the device                                                       |
| F-28 | Speak in the language being learned                | Launch-critical | Missing | M      | In progress on the same branch                                                                          |
| F-29 | Meaning confirmation and comparison                | Launch-critical | Missing | M      | In progress on the same branch                                                                          |
| F-30 | Open sign-up and sign-in by email and password     | Launch-critical | Weak    | S      | Built; no recorded sign-up on the live app                                                              |
| F-31 | Email verification and password reset              | Launch-critical | Weak    | S      | Harmful: no `spa_fallback`, so the emailed /reset-password link should answer 404                       |
| F-32 | Saved sentence history                             | Launch-critical | Good    |        |                                                                                                         |
| F-33 | Delete one sentence                                | Launch-critical | Good    |        |                                                                                                         |
| F-34 | Delete the account                                 | Launch-critical | Weak    | S      | Words taken from saved sentences outlive the account                                                    |
| F-35 | Carry device progress into a new account           | Post-launch     | Missing | M      | Harmful: Today says "Sign up to keep it", and the new account starts empty                              |
| F-36 | Recordings never stored                            | Launch-critical | Weak    | S      | Harmful: Amazon Transcribe keeps voice input by default unless the AWS organization opts out            |
| F-37 | Private sentences per account                      | Launch-critical | Weak    | S      | Harmful: words from private sentences are readable by anyone through `parts`                            |
| F-38 | No ads and no trackers                             | Launch-critical | Good    |        |                                                                                                         |
| F-39 | Privacy page and contact route                     | Launch          | Weak    | S      | Harmful: the page says nothing is saved without an account, and omits reviews, attempts and proofs      |
| F-40 | Daily allowance of 30 sentences per account        | Launch-critical | Good    |        |                                                                                                         |
| F-41 | Shared daily pool for visitors                     | Launch-critical | Weak    | S      | One visitor can drain the shared pool                                                                   |
| F-42 | Global daily cap enforced on the server            | Launch-critical | Weak    | M      | Direct database inserts skip the 300-sentence cap; recording length is limited only in the browser      |
| F-43 | Limit-reached message                              | Launch          | Weak    | S      | Does not say that samples still work when the pool is empty                                             |
| F-44 | Public Costs page                                  | Launch-critical | Weak    | S      | No visitor-pool row; the proof length is wrong                                                          |
| F-45 | iPhone Safari and desktop Chrome support           | Launch-critical | Weak    | S      | No recorded pass on a real iPhone or Android phone                                                      |
| F-46 | Accessible controls and readable text              | Launch          | Good    |        |                                                                                                         |
| F-47 | Translation, reading and gloss quality check       | Launch          | Weak    | M      | 30 of 96 samples checked, Japanese only, by a model                                                     |
| F-48 | Availability through judging                       | Launch-critical | Weak    | S      | The keep-alive is not on `main` and Actions is over budget                                              |
| F-49 | Failure alerts and a budget alert                  | Launch          | Weak    | S      | No outage alarm; whether a budget alert exists is unknown                                               |
| F-50 | Public MIT-licensed repository                     | Launch-critical | Weak    | S      | Harmful: the repository is private and `main` holds a license and a README                              |
| F-51 | README and one-script deploy                       | Launch-critical | Weak    | S      | The default model has no quota in a new account                                                         |
| F-52 | Demo video and Builder Center article              | Launch-critical | Weak    | M      | Video not recorded; article unpublished, with estimated costs                                           |
| F-53 | Owner's list of manual steps                       | Launch          | Weak    | S      | Steps were spread over four files (now one page)                                                        |
