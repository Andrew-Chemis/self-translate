# Feature list: Self-translate

This list was derived only from `intent.md` and `press-release.md`, without looking at the code. The customer-facing sections of the release and the intent's constraints define the product. The Internal FAQ was used for context and for what the release leaves out. Implied rows appear only where launch needs them. **Launch-critical** means a release promise or a competition entry condition breaks without it (there is no app store here, so the competition terms take that role). **Launch** means promised or strongly expected on launch day. **Post-launch** means worth building after the first release. Tiers reflect what the product needs, not what is already built.

## Landing and first use

| ID   | Feature                                     | What the user gets                                                 | Tier            | Source                                                             |
| ---- | ------------------------------------------- | ------------------------------------------------------------------ | --------------- | ------------------------------------------------------------------ |
| F-01 | Landing page that explains the offer        | A first-time visitor knows what the app does and what to do next   | Launch-critical | "A first-time visitor understands the offer from the landing page" |
| F-02 | Full loop without an account                | A visitor can speak, hear, build up and say back before signing up | Launch-critical | "A visitor without an account can use the whole loop"              |
| F-03 | Sample sentences                            | A sentence to open and hear with no microphone and no typing       | Launch-critical | "Open a sample or type a sentence."                                |
| F-04 | Language choice: Japanese, Spanish, Italian | The learner picks the language they are learning, Japanese first   | Launch-critical | "hear it a few seconds later in Japanese, Spanish or Italian"      |
| F-05 | Search and link-preview metadata            | The public page can be found, and shared links say what it is      | Launch          | implied: strangers and an AI scorer arrive by link or search       |

## Say your sentence

| ID   | Feature                                           | What the user gets                                                      | Tier            | Source                                                            |
| ---- | ------------------------------------------------- | ----------------------------------------------------------------------- | --------------- | ----------------------------------------------------------------- |
| F-06 | Speak a sentence in English                       | Tap Speak and see the words transcribed                                 | Launch-critical | "Tap Speak and say it in English, or type it."                    |
| F-07 | Type a sentence                                   | The same loop with no microphone                                        | Launch-critical | "I can't use a microphone right now."                             |
| F-08 | Correct the transcript before translating         | A misheard word is fixed before it is translated                        | Launch-critical | "Fix a word if it misheard, then tap Translate."                  |
| F-09 | Natural translation within a few seconds          | The sentence as a speaker would say it                                  | Launch-critical | "In a few seconds you see the sentence and hear it"               |
| F-10 | Microphone permission and speech failure handling | A clear message and the typing route when recording is refused or fails | Launch          | implied: a blocked microphone would otherwise end the first visit |

## Hear and understand it

| ID   | Feature                                  | What the user gets                                     | Tier            | Source                                            |
| ---- | ---------------------------------------- | ------------------------------------------------------ | --------------- | ------------------------------------------------- |
| F-11 | Sentence audio at normal and slow speed  | The learner can hear where each word ends              | Launch-critical | "hear it, at normal speed or slowly"              |
| F-12 | Tap a word for its sound and meaning     | One word played alone, with what it means              | Launch-critical | "Tap any word to hear just that word"             |
| F-13 | Japanese readings above the characters   | Characters the learner cannot yet read become readable | Launch-critical | "Japanese shows its reading above the characters" |
| F-14 | Kana or romaji display                   | Japanese in the script the learner prefers             | Launch          | "or in kana or romaji if you prefer"              |
| F-15 | Machine-translation note on every result | The learner knows that no person checked the sentence  | Launch-critical | "Every result says it is machine translation"     |

## Build it up

| ID   | Feature                      | What the user gets                                          | Tier            | Source                                                      |
| ---- | ---------------------------- | ----------------------------------------------------------- | --------------- | ----------------------------------------------------------- |
| F-16 | Build-up from the last piece | The last piece, then the last two, up to the whole sentence | Launch-critical | "from the end backwards: the last piece, then the last two" |
| F-17 | Pause after each piece       | Time to repeat aloud before the next piece plays            | Launch-critical | "with a pause after each for you to repeat"                 |
| F-18 | Record and compare           | The learner's own voice played next to the target           | Launch-critical | "Record yourself and hear your voice next to the target."   |

## Say it back

| ID   | Feature                                            | What the user gets                                                      | Tier            | Source                                                           |
| ---- | -------------------------------------------------- | ----------------------------------------------------------------------- | --------------- | ---------------------------------------------------------------- |
| F-19 | Recall from the English prompt                     | The translation is hidden and the learner produces it                   | Launch-critical | "The translation disappears and the English becomes the prompt." |
| F-20 | Spoken or typed answer                             | Recall works with or without a microphone                               | Launch-critical | "You can type your answers too."                                 |
| F-21 | Meaning check that accepts other correct sentences | A right answer in different words counts                                | Launch-critical | "A different correct sentence counts."                           |
| F-22 | Words heard                                        | The learner sees which words the speech engine picked up, with no grade | Launch-critical | "which words it heard"                                           |
| F-23 | One tap to practise a missed word                  | A miss leads straight to practice                                       | Launch          | "one tap takes you to practise that word"                        |

## What you missed comes back

| ID   | Feature                                   | What the user gets                                                    | Tier            | Source                                                         |
| ---- | ----------------------------------------- | --------------------------------------------------------------------- | --------------- | -------------------------------------------------------------- |
| F-24 | Today tab with due words and sentences    | One place showing what to practise now                                | Launch-critical | "The Today tab brings back the words and sentences you missed" |
| F-25 | Review scheduling                         | Missed items return on a later day, near when they would be forgotten | Launch-critical | "on the day you are about to forget them"                      |
| F-26 | Nothing-due message                       | A clear end to the session                                            | Launch          | "When nothing is due, it says so."                             |
| F-27 | Progress on the device without an account | A returning visitor on the same device keeps their progress           | Launch-critical | "Without one, your progress stays on that device."             |

## Try it the other way round

| ID   | Feature                             | What the user gets                                                         | Tier            | Source                                         |
| ---- | ----------------------------------- | -------------------------------------------------------------------------- | --------------- | ---------------------------------------------- |
| F-28 | Speak in the language being learned | The app shows what it heard and what that means in English                 | Launch-critical | "say it in the language you are learning"      |
| F-29 | Meaning confirmation and comparison | If the meaning is wrong, the learner's sentence sits next to the right one | Launch-critical | "it shows your sentence next to the right one" |

## Account and saved sentences

| ID   | Feature                                        | What the user gets                                                | Tier            | Source                                                             |
| ---- | ---------------------------------------------- | ----------------------------------------------------------------- | --------------- | ------------------------------------------------------------------ |
| F-30 | Open sign-up and sign-in by email and password | Anyone can make an account and return to it                       | Launch-critical | "Login stays simple: email and password."                          |
| F-31 | Email verification and password reset          | The learner can finish sign-up and recover a lost password        | Launch-critical | implied: sign-up and recovery fail without delivered account email |
| F-32 | Saved sentence history                         | A signed-in learner finds past sentences and practises them again | Launch-critical | "An account keeps your sentences"                                  |
| F-33 | Delete one sentence                            | A saved sentence and its audio are removed                        | Launch-critical | "You can delete one sentence, or the account."                     |
| F-34 | Delete the account                             | The account and everything kept with it are removed               | Launch-critical | "You can delete one sentence, or the account."                     |
| F-35 | Carry device progress into a new account       | Practice done before sign-up is not lost                          | Post-launch     | implied: a trial learner who signs up expects to keep progress     |

## Privacy and trust

| ID   | Feature                        | What the user gets                                                   | Tier            | Source                                                         |
| ---- | ------------------------------ | -------------------------------------------------------------------- | --------------- | -------------------------------------------------------------- |
| F-36 | Recordings never stored        | Speech is transcribed and dropped                                    | Launch-critical | "Raw recordings are never stored."                             |
| F-37 | Private sentences per account  | No other account can read a learner's sentences                      | Launch-critical | "Each account's phrases are private."                          |
| F-38 | No ads and no trackers         | Any usage measure is an aggregate count with no visitor identifier   | Launch-critical | "There are no ads and no trackers."                            |
| F-39 | Privacy page and contact route | What is kept, where speech is processed, and how to report a problem | Launch          | implied: open sign-up collects email and needs a stated policy |

## Limits and cost

| ID   | Feature                                     | What the user gets                                                         | Tier            | Source                                                    |
| ---- | ------------------------------------------- | -------------------------------------------------------------------------- | --------------- | --------------------------------------------------------- |
| F-40 | Daily allowance of 30 sentences per account | A known allowance that resets at midnight UTC (Coordinated Universal Time) | Launch-critical | "A free account gets 30 sentences a day and keeps them."  |
| F-41 | Shared daily pool for visitors              | Visitors can use the app within a bounded total                            | Launch-critical | "from a shared daily pool"                                |
| F-42 | Global daily cap enforced on the server     | The service cannot run past its budget, and the caps cannot be bypassed    | Launch-critical | "per-user and global daily caps bound cost"               |
| F-43 | Limit-reached message                       | What ran out, when it resets, and what still works, such as samples        | Launch          | implied: a judge may arrive when the shared pool is empty |
| F-44 | Public Costs page                           | Today's use shown against the limits                                       | Launch-critical | "a public Costs page shows today's use against them"      |

## Quality and operation

| ID   | Feature                                      | What the user gets                                                | Tier            | Source                                                             |
| ---- | -------------------------------------------- | ----------------------------------------------------------------- | --------------- | ------------------------------------------------------------------ |
| F-45 | iPhone Safari and desktop Chrome support     | The loop works, including recording and playback, on both         | Launch-critical | "works on an iPhone in mobile Safari and on desktop Chrome"        |
| F-46 | Accessible controls and readable text        | The loop works by keyboard and screen reader, with visible labels | Launch          | implied: a public learning app must work with assistive technology |
| F-47 | Translation, reading and gloss quality check | A fixed sentence set in each language is reviewed before launch   | Launch          | implied: a wrong reading or word meaning teaches an error          |
| F-48 | Availability through judging                 | The public URL answers without an account through 2027-02-12      | Launch-critical | "reachable by judges and an AI scorer without an account"          |
| F-49 | Failure alerts and a budget alert            | The owner learns of an outage or unusual spend early              | Launch          | "bounded by daily caps and an optional budget alert"               |

## Open source and competition entry

| ID   | Feature                               | What the user gets                                                          | Tier            | Source                                         |
| ---- | ------------------------------------- | --------------------------------------------------------------------------- | --------------- | ---------------------------------------------- |
| F-50 | Public MIT-licensed repository        | Anyone can read and reuse the source, which holds no secrets or account IDs | Launch-critical | "The source is MIT-licensed on GitHub"         |
| F-51 | README and one-script deploy          | Someone else can run their own copy on AWS Amplify                          | Launch-critical | "with a one-script deploy to AWS Amplify"      |
| F-52 | Demo video and Builder Center article | Judges see the loop in under 3 minutes and read measured running costs      | Launch-critical | "A demo video under 3 minutes and a 500+ word" |
| F-53 | Owner's list of manual steps          | One list of every step only the owner can do                                | Launch          | "one list of every step only they can do"      |

## Deliberately excluded

Left out of the release on purpose, so not promised. The Internal FAQ calls such features candidates to hide or cut:

- Weekly proof, the role-play with an AI partner.
- Streak.
- Word bank.
- The three translation tabs. The natural translation (F-09) and word meanings on tap (F-12) remain; a separate literal word-order view does not.
- Sound-level drill.

Out of scope in the release or the intent:

- Pronunciation scoring or any pronunciation grade.
- Native iOS or Android apps and app-store listings.
- Source languages other than English. F-28 takes speech in the language being learned, as practice, and does not add a source language.
- A fourth language to learn.
- Voice cloning.
- Payments, paid tiers and trials.
- Data export.
- Stored recordings.
- Ads and trackers.
- Any other new feature before the entry is submitted.

## Count per tier

| Tier            | Count |
| --------------- | ----- |
| Launch-critical | 41    |
| Launch          | 11    |
| Post-launch     | 1     |
| Total           | 53    |
