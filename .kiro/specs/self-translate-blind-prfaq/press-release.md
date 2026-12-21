# Self-translate: learn the sentences you actually say

**English speakers learning Japanese, Spanish or Italian say a sentence from their own day, then
take it apart and rebuild it by ear until they can say it themselves.**

SEATTLE, January 15, 2027. A learner can spend twenty minutes a day for a year on
textbook sentences about someone else's train ticket and still not be able to say what
they said to a coworker that morning. Self-translate, a free web app that opens today,
starts from the learner's own words: say one or two English sentences, and in a few
seconds hear them in Japanese, Spanish or Italian, see how the sentence is built, and practise it
piece by piece.

## Problem

Courses choose the sentences. Translators answer and move on. Echo apps play your
sentence back in another language, which proves it can be said but does not teach you to
say it: a twelve-word Japanese sentence heard once at full speed is noise to a beginner.
The learner is left with a sentence they care about and no way into it. They cannot see
why the words come in that order, cannot hear where one word ends and the next begins,
and have nothing to compare their own attempt against.

## Solution

**Say it, and see it three ways.** Tap Speak and say a sentence in English. The
transcript appears as you talk; fix a word if it misheard, then tap Translate. The result
has three views: a natural translation, a literal version that keeps the target
language's word order in English, and a word-by-word list with kana and romaji for
Japanese. Play the audio at normal speed or slowly. You can type instead of speaking.

**Or start in their language.** Switch Speak to "Try it in Japanese" (or Spanish, or Italian)
and say what you can, with no prompt. The app shows what the speech check heard and what it means
in English, and asks whether that is what you meant. Yes is about meaning: it keeps a natural way
to say it, and shows your sentence beside that one when they differ. No asks for the English you
had in mind, then sets your sentence beside one that says it. Missing words are marked and sent to
Today, and words in another order are marked as that. The meaning is a machine translation of the
words heard, never a judgement of how they sounded.

**Build it up by ear.** This is the part we have not seen elsewhere. Each word in the
list is tied to its moment in the audio, so tapping a word plays just that word, and the
word lights up as the full sentence plays. Tap Build up and the app teaches the sentence
the way a good tutor does, from the end backwards: the last chunk, then the last two,
then three, with a pause after each for you to repeat, until you are saying the whole
sentence. The literal view moves in step, so you hear and see the word order at once.

**Hear yourself next to the target.** Record your attempt and tap "Compare".
The two play back to back, and your ear does the judging, the way it would with a teacher
across the table. An optional check shows what the speech engine heard and names the words it
did not hear. It shows what a speech engine heard, never a grade. The recording stays in your
browser and is gone when you close the page.

**Say it back, in your script.** Flip a phrase to Say it and the English sentence becomes the
prompt: say it, type it, or tap it together from pieces in the target language. The app checks
whether your sentence means the same as the original, and shows the meaning it understood and
which of your words it heard, typed or placed. For Japanese, a writing switch shows kanji, kana
or romaji on every screen.

**Miss, drill, Today, proof.** When a check misses, the app says which words were not heard
and offers one next step: drill the first sound not heard, or build up from where you
stopped. What you missed comes back on the Today tab, where a short daily session reviews
the parts you keep missing, with a streak that counts days, not volume. Once a week, a proof
is a short conversation with an AI partner who uses your own phrases; it counts how many of
your own words you used, not whether each reply fits the question, and saves that count so you
can compare it with the last one. Without a
microphone the same loop works by typing, typing romaji or tapping pieces into a word bank.

**Come back to your own phrasebook.** With a free account, every sentence is saved
privately. Tick "Practice again" on the hard ones, and the Practice again session walks
you through that list: listen, build up, repeat, compare, next. After a month the list
is a phrasebook nobody else has, made of things you said.

**See what it costs to run.** A public Costs page shows today's sentences against the
daily limits and the measured AWS cost per sentence. The same figures are in the README,
so anyone deploying their own copy knows the bill before they start.

## Stance

There is no pronunciation grade. We show what a speech engine heard, and Say it checks
whether your sentence means the same, not how it sounds; a number from a machine would claim
more than it knows. It does not clone your voice. It never stores a recording: speech is
streamed for transcription and dropped. What is kept is words, review dates and proof
counts: on this device for a visitor, in the account for a learner. Saved sentences are private to the account that made them. It is for English speakers: you start
from an English sentence, or try one in Japanese, Spanish or Italian and read what it means in
English. Every result says it is machine translation and not checked by a person.
There are no ads, no trackers and no native app to install.

## Pricing

Free. There is no trial, no paid tier and no card field. A visitor without an account
can play the examples and translate their own sentences from a shared daily pool. A free
account, with an email address and a password, gets 30 sentences a day and a saved
history. The limits exist to keep the running cost small and are shown on the Costs page.

## Quotes

"Every tool I tried either picked the sentences for me or handed me a translation and
left. I wanted to take one sentence I had actually said and stay with it until I could
say it. The model, the voice and the transcription are ordinary AWS services; the work
was in slowing one sentence down enough to learn it." (The builder)

"I said 'sorry I'm late, the bus didn't come' on Monday morning. By Wednesday I could
say it in Japanese without looking, because I had built it up from the last word about
ten times." (Illustrative customer quote, not a real person)

## Availability

Open today at the public URL in the README, in mobile Safari on iPhone and in desktop
Chrome; the source is MIT-licensed on GitHub with a one-script deploy to AWS Amplify.

## Customer FAQ

**Do I need an account?** No. The samples and the Speak button work without one. An
account saves your sentences and gives you your own daily allowance.

**I can't use a microphone right now. Can I still try it?** Yes. Tap an example, or type
a sentence and tap Translate. Everything after the transcript works the same.

**How is this different from an app that echoes my sentence in another language?** An
echo stops at the playback. Here the playback is the start: you see the word order, hear
any single word, build the sentence up from its last chunk, and compare your own voice.

**Will it tell me if my pronunciation is right?** No. It plays the target and then you,
and you listen. If you need a verdict, ask a teacher or a native speaker.

**Are the translations correct?** Usually, not always. They come from a language model
and nobody checks them. The note under every result says so.

**What do you keep about me?** Your email, the sentences you save with their generated
audio, and a daily count. Never your voice. Delete one sentence from History, or the
whole account from the Account page.

**Why is there a daily limit?** Each sentence costs a little to translate and speak, and
sign-up is open to everyone. Limits reset at midnight UTC.

**Which languages?** Japanese, Spanish and Italian, for English speakers. Start from an English
sentence, or try one in any of the three and read it back in English.

## Internal FAQ

**Who is this for?** An English-speaking adult learning Japanese (first), Spanish or Italian, past
the alphabet stage, who has things to say and no patient partner. For the competition:
judges and an AI scorer who arrive with no account and, for the scorer, no microphone.

**Why these constraints?** The competition requires a public URL and open sign-up on
Amplify, so cost must be bounded by caps, not by trust. Transcribe, Claude on Bedrock
and Polly in us-west-2 keep it AWS-native. No stored recordings and private phrases keep
the privacy story short enough to say in one line. No scoring and no cloning keep the
claims honest and keep us out of Franca's ground; build-up is what separates us from
BabbleBack.

**How does it make money?** It does not. Payments are a non-goal. The cost is the
owner's, bounded by daily caps and an optional budget alert.

**What exists today?**

| Area                                           | Today                                                           |
| ---------------------------------------------- | --------------------------------------------------------------- |
| Speak, live transcript, fix, translate         | Partial: built, never run against AWS or on an iPhone           |
| Type a sentence instead                        | Built                                                           |
| Speak the target language and confirm it       | Built: never run against AWS or on an iPhone                    |
| Natural, literal, word-by-word views           | Built                                                           |
| Play and slow play                             | Built                                                           |
| Tap a word to hear it; highlight while playing | Built: word timings from speech marks, unproven on iOS          |
| Build up from the last chunk                   | Built: unproven on a real device                                |
| Record yourself, target then yours             | Partial: built for a fresh result, unproven on iOS              |
| No-account examples                            | Partial: cached per server instance, 30-a-day rebuild budget    |
| Sign up, verify, sign in, reset                | Partial: email delivery and trusted origin unverified           |
| Private history, filters, delete               | Built                                                           |
| Practice again flag                            | Built                                                           |
| Practice again session                         | Built: runs as the last step of Today's session                 |
| Daily caps and refunds                         | Partial: service-role call unverified on a real backend         |
| Account deletion                               | Partial: request shape is a guess                               |
| Costs page and measured costs                  | Partial: Costs page built, figures are estimates, none measured |
| Public URL, deploy pipeline, keep-alive        | Partial: scripts and workflows exist, first deploy unfinished   |
| Miss, drill, Today session, weekly proof       | Built: never run against AWS or on an iPhone                    |
| Demo video, Builder Center article             | Not built                                                       |

**What stops us launching tomorrow?** In order: there is no live URL; nine
`TODO(verify-gen3)` assumptions (service-role caps, auth email, trusted origins, the
reset path, account deletion) have never met a real backend, and a wrong guess on the
caps call turns every sentence into a 503; the loop has not run on an iPhone; the
headline feature, build-up with word timings, is built but has not run on a real device; the examples a scorer
will tap can run out of budget after cold starts; and the weekly keep-alive leaves no
margin against the Basic plan's 7-day pause. The video and article need real cost
numbers, which need a week of real use.

**What is out of scope?** Native apps and store listings, pronunciation scoring, learners
whose own language is not English, voice cloning, payments, data export, and a fourth target
language before the judging window closes on 2027-02-12.
