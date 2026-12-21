# Self-translate: learn the sentences you actually say

**English speakers learning Japanese, Spanish or Italian say a sentence from their own day, hear
it in the new language, and practise it until they can say it back.**

SEATTLE, January 15, 2027. A learner can study every day for a year and still not be able to say
what they told a coworker that morning, because the course chose the sentences. Self-translate, a
free web app that opens today, starts from the learner's own words: say one sentence in English,
hear it a few seconds later in Japanese, Spanish or Italian, and practise it piece by piece until
it is yours.

## Problem

Courses choose the sentences. Translators answer and move on. The learner who wants to say "sorry
I'm late, the bus didn't come" gets a correct translation, plays it once at full speed, and hears
noise. They cannot tell where one word ends and the next begins, they cannot say it back, and by
the next morning it is gone. So they return to the course and learn to order a train ticket.

## Solution

**Say your sentence.** Tap Speak and say it in English, or type it. Fix a word if it misheard,
then tap Translate. In a few seconds you see the sentence and hear it, at normal speed or slowly.
Tap any word to hear just that word and see what it means. Japanese shows its reading above the
characters, or in kana or romaji if you prefer.

**Build it up.** This is the part we have not seen elsewhere. The app teaches the sentence the way
a good tutor does, from the end backwards: the last piece, then the last two, then three, with a
pause after each for you to repeat, until you are saying the whole thing. Record yourself and hear
your voice next to the target.

**Say it back.** The translation disappears and the English becomes the prompt. Say it or type it.
The app tells you whether your sentence means the same as the original and which words it heard. A
different correct sentence counts. If it missed a word, one tap takes you to practise that word.

**What you missed comes back.** The Today tab brings back the words and sentences you missed,
first the same day, then after longer and longer gaps. Most sessions take a few minutes. When
nothing is due, it says so.

**Try it the other way round.** When you already know how to say something, say it in the language
you are learning. The app shows what it heard and what that means in English, and asks whether it
is what you meant. If not, it shows your sentence next to the right one.

## Stance

There is no pronunciation grade. The app shows what a speech engine heard, and a number from a
machine would claim more than it knows. It never stores a recording: speech is streamed for
transcription and dropped. Saved sentences are private to the account that made them. Every result
says it is machine translation and not checked by a person. There are no ads and no trackers.

## Pricing

Free. There is no trial, no paid tier and no card field. A visitor without an account can use the
whole loop, from a shared daily pool. A free account gets 30 sentences a day and keeps them. The
daily limits keep the running cost small, and a public Costs page shows today's use against them.

## Quotes

"Every tool I tried either picked the sentences for me or handed me a translation and left. I
wanted to take one sentence I had actually said and stay with it until I could say it." (The
builder)

"I said 'sorry I'm late, the bus didn't come' on Monday morning. By Wednesday I could say it in
Japanese without looking." (Illustrative customer quote, not a real person)

## Availability

Open today at https://self-translate.amplify.app, on phones and desktop browsers. The source is
MIT-licensed on GitHub, with a one-script deploy to AWS Amplify.

## Customer FAQ

**Do I need an account?** No. An account keeps your sentences and gives you your own daily
allowance. Without one, your progress stays on that device.

**I can't use a microphone right now. Can I still try it?** Yes. Open a sample or type a sentence.
You can type your answers too.

**How is this different from a translator?** A translator stops at the answer. Here the answer is
the start: you hear any word, build the sentence up from its last piece, and say it back.

**Will it tell me if my pronunciation is right?** No. It plays the target and then you, and you
listen. It shows the words it heard, which is not the same as a verdict.

**Are the translations correct?** Usually, not always. They come from a language model and nobody
checks them. The note under every result says so.

**What do you keep about me?** Your email, the sentences you save with their generated audio, your
review dates and a daily count. Never your voice. You can delete one sentence, or the account.

**Why is there a daily limit?** Each sentence costs a little to translate and speak, and sign-up is
open to everyone. Limits reset at midnight UTC.

## Internal FAQ

**Who is this for?** An English-speaking adult learning Japanese (first), Spanish or Italian, past
the alphabet stage, who has things to say and no patient partner. For the competition: judges and
an AI scorer who arrive with no account and, for the scorer, no microphone.

**Why these constraints?** The competition requires a public URL and open sign-up on Amplify's free
plan, so cost is bounded by caps, not by trust. No stored recordings keeps the privacy story to one
line. No pronunciation grade keeps the claims honest.

**How does it make money?** It does not. Payments are a non-goal. The owner pays, bounded by daily
caps and an optional budget alert.

**What did this release leave out on purpose?** The weekly proof (a role-play with an AI partner),
the streak, the word bank, the three translation tabs and the sound-level drill are built, and
this release does not name them. A feature the release can do without is a candidate to hide or
cut; the gap analysis says which.

**What exists today?** Read on 2026-12-21 at commit 5449646.

| Area                                             | Today                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| Speak or type, fix, translate, hear              | Built and live; the owner reported a record delay, since reworked  |
| Tap a word, slow, readings and scripts           | Built and live                                                     |
| Build up, record, compare                        | Built and live; no recorded run of the phone checklist             |
| Say it back, spoken or typed                     | Built and live                                                     |
| Today brings back misses                         | Built and live; the signed-in store has no live end-to-end test    |
| The other way round ("From Japanese")            | Not built on this commit; in progress on the same branch           |
| Sign up, verify, sign in, reset, delete          | Partial: built, no recorded run against the live backend           |
| Daily limits and Costs page                      | Built and live; the per-sentence cost is an estimate, not measured |
| Stays up through judging                         | Partial: the keep-alive workflow cannot run (see below)            |
| Public source                                    | Not done: the repository is private                                |
| Demo video, Builder Center article, skill record | Not done: drafts exist, the owner records and publishes            |

**What stops us launching tomorrow?** The repository is private, and its default branch holds only
a license and a README, so neither the source nor the scheduled keep-alive is in place. GitHub
Actions is over its budget, so CI has not run on any commit. Nobody has recorded a sign-up on the
live app, or a pass on a real phone. The video and article are unpublished.

**What is out of scope?** Native apps, pronunciation scoring, source languages other than English,
voice cloning, payments, data export, a fourth language, and any new feature before the entry is
submitted.
