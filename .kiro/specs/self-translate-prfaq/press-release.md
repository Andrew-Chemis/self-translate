# Hear yourself speak Japanese

**Self-translate lets an English speaker say what they actually mean and hear it back in Japanese, Spanish or Italian, broken down word by word, so practice starts from their own sentences instead of a textbook's.**

SEATTLE, January 15, 2027. Language learners spend hours on phrases they will never say, and freeze when they need the sentence in their head. Self-translate, a free web app, turns the sentence you just said in English into the language you are learning, explains how it is built, and has you say it back, all in under ten seconds.

## Problem

A learner already knows what they want to say: "I'd like a table by the window." Phrasebooks and flashcard apps give them someone else's sentences. Translation apps give them the answer but not the structure, so the learner copies characters they can't read and word orders they can't explain, and forgets them by tomorrow. Practicing out loud is awkward alone, and nothing plays their attempt back next to a native model.

## Solution

**Speak, then hear it.** Open the app on a phone or laptop, tap the big button and say one or two sentences in English. Your words appear on screen as you talk. A moment later you hear the sentence in natural Japanese, spoken by a neural voice, with a slow-replay button for the tricky parts.

**See how it is built.** Every translation comes three ways: the natural sentence a native speaker would say, a literal version that keeps the Japanese word order in English, and a word-by-word gloss with the kana reading, romaji and meaning of each word and particle. You know what you meant, so the only new thing is the language itself.

**Say it back.** Record yourself repeating the sentence and play your attempt next to the target. Listen, adjust, try again. An optional check shows what the speech engine heard and marks the words it recognised. It is a transcript check, not a pronunciation score.

**Keep what matters.** Create a free account and every sentence is saved to your private history with its audio. Mark the hard ones "practice again" and come back to that list tomorrow on any device.

**Try it before signing up.** The Try it page works with no account: three example sentences and a few live recordings a day, so anyone can hear the loop in under a minute.

## Stance

Self-translate never keeps your voice. Recordings stream straight to speech recognition and are discarded; only the text and the generated target audio are saved, and only you can see them. There is no scoring, no streaks and no ads.

## Pricing

Free. Daily limits (30 sentences per person) keep running costs to a few cents per learner per day. There is no paid tier.

## Quotes

"I built this because my Japanese stalled on sentences I could say perfectly well in English. Hearing my own sentence in Japanese, with the particles spelled out, finally made the grammar stick," said the builder.

"I said 'my train was late so I missed the meeting' and heard exactly how a coworker in Tokyo would say it. I practiced it three times on the walk to the office." (Illustrative customer quote.)

## Availability

Available today at the app's public URL in any modern browser, installable to the home screen on iPhone and Android.

## Customer FAQ

**Do I need to install anything?** No. It runs in Safari, Chrome or Edge. You can add it to your home screen like an app.

**Which languages?** You speak English. You can learn Japanese, Spanish or Italian, and switch at any time.

**Is my voice stored?** No. Audio goes to speech recognition while you talk and is not saved. Your history holds the text and the generated audio only.

**Does it grade my pronunciation?** No. You compare your recording with the target by ear. Scoring is a possible later addition.

**What if the transcript is wrong?** Edit the English text before translating, or type a sentence instead of speaking.

**How accurate are the translations?** They come from a large language model and are usually natural, but not checked by a human. The literal version and gloss help you spot when something looks off.

**Is there a limit?** 30 sentences per account per day. Try it without an account is capped per day across all visitors.

**Can I delete my data?** Yes. Delete any sentence from your history, or your whole account from the account screen.

## Internal FAQ

**Who is this for?** Adult English speakers at beginner to intermediate level in Japanese, Spanish or Italian who want to practice sentences they would really say. For the competition, also the judges and an AI scorer who must reach the app without help.

**Why these constraints?** The competition requires a live public app on Amplify's free plan, so cost has to be bounded with caps, and judges need a no-account path. Not storing voices keeps privacy simple and storage inside the free database allowance.

**How does it make money?** It doesn't. Running cost is the target: about a cent per sentence across speech recognition, the model and speech synthesis, plus $0 for Amplify on the Basic plan.

**What exists today?**

| Area                         | Today                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| Speak and live transcript    | Built (tested in Chromium with a mocked service; not yet against Amazon Transcribe or on iOS) |
| Natural, literal, gloss      | Built (mocked model in tests; not yet run against Bedrock)                                    |
| Target audio and slow replay | Built (mocked Polly)                                                                          |
| Repeat and compare           | Built                                                                                         |
| Try it without an account    | Built                                                                                         |
| Sign up, sign in, sign out   | Partial: email and password with verification; no password reset                              |
| History and practice again   | Built (not yet run against the Gen 3 backend)                                                 |
| Delete a sentence            | Built                                                                                         |
| Delete account               | Not built                                                                                     |
| Daily caps                   | Built                                                                                         |
| Installable app              | Built                                                                                         |
| Live deployment              | Not built: waiting on the first deploy                                                        |
| Keep-alive through judging   | Built (workflow; not yet run)                                                                 |

**What stops us launching tomorrow?** The first deploy, and an end-to-end run on a real iPhone against real AWS services.

**What is out of scope?** Native apps, pronunciation scoring, other source languages, voice cloning, payments.
