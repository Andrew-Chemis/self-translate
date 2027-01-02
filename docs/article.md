# Self-translate: learn a language from the sentences you say, on Amplify's free plan

"I left my phone in the taxi." You may need that sentence tonight, and your language course has a lesson about ordering coffee.

[Self-translate](https://self-translate.amplify.app) starts from your sentence. Say or type it in English, and a few seconds later you hear it in Japanese, Spanish or Italian. Then the app teaches you to say it yourself. It's free to use, and it needs no account and no microphone to try.

I built it for the AWS Amplify Your Ideas Competition, in the daily life enhancement category.

**Demo video:** TODO video URL (owner: add after upload)

## The problem it solves

I've been learning Japanese for a long time, and this is the problem I have. I wanted to record a sentence of my own, in English or in Japanese, have it turned into the other language, and learn it. I couldn't find an app that does that.

Translation apps come close, but they stop at the answer. They give you the right words once, at full speed, and don't help you learn or remember them. Most courses help you remember, but they pick the sentences. Neither one gets your own sentence into your mouth.

It's for someone who has started a language, has things to say today, and has nobody patient enough to repeat one sentence ten times.

## What it does with one sentence

Type "I left my phone in the taxi" and choose Japanese. You get タクシーに携帯を忘れました, polite enough to tell the taxi company.

1. **Hear it.** Play it at normal speed or slowly. Tap any word to hear only that word and see its meaning. Japanese can be shown in kanji, kana or Latin letters.
2. **Build it up.** The app plays the last piece, _wasuremashita_, and waits for you to repeat it. Then _keitai o wasuremashita_. Then the whole sentence.
3. **Say it.** The Japanese disappears and you answer from the English. I typed "train" instead of "taxi" on purpose, and it told me what my answer meant: "I forgot my phone on the train."
4. **Get it back.** The app shows which word you missed, and the whole sentence returns in your next practice.

It also works the other way round: say something in the language you're learning, see what it means in English, and confirm or correct it. There are 32 sample phrases for anyone who wants to look around first.

When you speak an answer, the app shows which words the speech engine heard. It never grades your accent, because a transcript can't tell you that.

## The aha moment: the timings do the teaching

Slow playback, single words and build-up sound like a job for many recordings. They need one.

Amazon Polly can return speech marks: the moment each word starts in the audio. With those, tapping a word plays a slice of the recording. Build up plays longer and longer slices, always ending at the last word. Slow is the browser playing the same file at 0.7x. Two Polly calls per sentence, one for the audio and one for the marks, cover every listening feature in the app.

## How it runs on AWS

![Self-translate architecture on AWS Amplify Gen 3: phone, Amplify hosting, compute, Postgres and auth, Amazon Transcribe, Amazon Bedrock and Amazon Polly, with the deploy path](architecture.svg)

- **AWS Amplify Gen 3** hosts the site and runs the API, a Postgres database with row-level security, and email sign-in.
- **Amazon Transcribe** turns speech into text. The browser streams audio straight to it through a short-lived signed URL, so the function doesn't spend the free plan's 5 vCPU-hours a month holding connections open.
- **Claude on Amazon Bedrock** translates, and checks whether your answer means the same thing.
- **Amazon Polly** speaks, and supplies the word timings.

The sample phrases are generated once after each deploy and stored. In one smoke test a stored phrase loaded in 0.47 s, against 4.0 s for a new one.

## I built the backend twice

The app was already live when I installed AWS's `aws-amplify` agent skill, so the skill did not write the first version. I then had my coding agent rebuild the database and account deletion with the skill loaded, and compared the two on Amplify's local stack.

|                                                   | First version     | With the skill |
| ------------------------------------------------- | ----------------- | -------------- |
| Delete account                                    | failed with a 401 | works          |
| Functions that bypass row-level security          | 9 of 15           | 0 of 10        |
| Tables shared between learners                    | 1                 | 0              |
| Tables with a limit on what one learner can store | 1                 | 5              |

The first row matters most: my delete account button had never worked. The unit tests passed because they mocked the reply. The skill says to run real sign-ins on the local stack, and there the button failed.

The skill also put a preview in front of production. Each deploy goes to a preview environment first, where a script signs in as a throwaway learner, saves a sentence, checks that a visitor can't read it, and deletes the account. If a step fails, production isn't touched. The free plan includes the second environment.

It didn't fix everything. Row-level security and email verification were already right, and I measured no speed difference. The [full comparison](https://github.com/Andrew-Chemis/self-translate/blob/main/docs/agent-evidence/backend-rebuild.md) is in the repository.

## How I built it with a coding agent

I worked with Claude Code from a written brief, in a repository that checks the agent's work. One command, `pnpm verify`, runs the formatter, linter, type checker, unit tests, build, a secret scan and a browser suite, cheapest first, and stops at the first failure. The browser suite measures the page while a sentence plays and fails if anything moves by a pixel, because a button that shifts under your thumb is a bad place to practice.

Before a release, a fresh reviewer with no context sees only the press release and the screenshots, and says what is confusing.

The agent made mistakes. It named a database column `natural`, which is a reserved word in Postgres, and a scratch database refused the migration. Its first audio converter produced different samples depending on how the recording was split. Its formatter added trailing commas that Amplify's config file doesn't accept, and only Amplify's local stack noticed. Each one is written down in the repository's build notes, next to what is still untested.

## What it costs to run

Amplify's Basic plan is $0, and past its allowances the backend pauses instead of billing. The AI services bill per use. These are estimates for a typical sentence: 6 seconds of speech and 40 characters of translation.

| Per use                    | Claude Haiku 4.5 (live) | Claude Haiku 5.5 (planned) |
| -------------------------- | ----------------------- | -------------------------- |
| Transcribe, 6 s            | $0.0024                 | $0.0024                    |
| Polly, 2 calls             | $0.0013                 | $0.0013                    |
| Claude                     | $0.0029                 | $0.0003                    |
| **One spoken sentence**    | **$0.0066**             | **$0.0040**                |
| One spoken answer, checked | up to $0.0045           | up to $0.0026              |

| A month of                                | Haiku 4.5 | Haiku 5.5 |
| ----------------------------------------- | --------- | --------- |
| 10 sentences and 10 checked answers a day | $3.32     | $1.97     |
| 100 of each a day                         | $33.24    | $19.74    |
| Every daily cap full, every day           | $199.44   | $118.44   |

Daily caps make the last row the ceiling. The app has a public Costs page that shows the day's use against them. I'm on Haiku 4.5 because my accounts have no quota for Haiku 5.5 yet.

Prices were read on December 17, 2026: [Amplify](https://aws.amazon.com/amplify/pricing/), [Transcribe](https://aws.amazon.com/transcribe/pricing/), [Polly](https://aws.amazon.com/polly/pricing/), [Bedrock](https://aws.amazon.com/bedrock/pricing/).

## What I learned, and what I'd do differently

- **I'd install the skill on day one.** I installed it late and built the backend twice.
- **I'd test signed-in features against a real sign-in service from the start.** A mocked reply proves that the app agrees with itself.
- **I'd build less.** I hid the streak and the weekly proof until a learner has finished a practice, because a first visit has one job: get one sentence said.

## Tips for other builders

- Run `aws amplifygen3 local run` before your first deploy. It catches configuration errors that unit tests accept.
- Install the skill with `aws agent-toolkit add-skill --skill-name aws-amplify`.
- If GitHub Actions can't sign in to AWS, check the OIDC subject. GitHub puts numeric IDs in the subject for repositories created after July 15, 2026, so the `repo:owner/name` form in most examples is refused.
- If your app speaks, ask Polly for speech marks. The marks are a second call, billed like the audio, and they let you highlight, replay and slice by word.

## Try it

- App: [self-translate.amplify.app](https://self-translate.amplify.app)
- Code (MIT): [github.com/Andrew-Chemis/self-translate](https://github.com/Andrew-Chemis/self-translate)

What did you say today?

#AWSAmplifyCompetition #daily-life-enhancement
