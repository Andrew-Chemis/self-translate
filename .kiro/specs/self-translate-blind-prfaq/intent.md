# Intent: Self-translate

## Outcome

A public web app where an English speaker says one or two sentences, sees them transcribed, and hears them back in the language they are learning (Japanese first, then Spanish and Italian) with a natural translation, a literal word-order version and a word-by-word gloss. They repeat the sentence and listen to their attempt next to the target. Signed-in users keep a private phrase history with a "practice again" list.

## Why now

Entry for the AWS "Amplify Your Ideas" competition, due 2027-01-15 11:59 PM PT, judged through 2027-02-12. Source: the competition terms the owner pasted on 2026-12-16 and the planning thread.

## Done means

- A live public URL on AWS Amplify (Gen 3), free Basic plan, reachable by judges and an AI scorer without an account, through 2027-02-12.
- The speak, hear, repeat loop works on an iPhone in mobile Safari and on desktop Chrome.
- A public GitHub repo with an OSI license and a README someone else can deploy from.
- A demo video under 3 minutes and a 500+ word Builder Center article reporting real running costs.
- A first-time visitor understands the offer from the landing page and reaches a sentence they can hear without help.
- The owner has one list of every step only they can do.

## Non-goals

- New features after the "From Japanese" direction. The owner's worry (2026-12-21): the entry may be overengineered and carry too many features. The launch work removes or hides; it does not add.
- Native iOS or Android apps, app-store listings.
- Pronunciation scoring.
- Source languages other than English.
- Voice cloning in v1 (a separate, researched phase; the app works without it).
- Payments or paid tiers.

## Constraints

- AWS-native pipeline: Transcribe, Claude on Amazon Bedrock, Polly. Region us-west-2.
- Cheapest option wins; no standing monthly charge without the owner's yes.
- Open sign-up is required by the competition, so per-user and global daily caps bound cost.
- Raw recordings are never stored. Each account's phrases are private.
- No secrets or account IDs in the public repo.
- Login stays simple: email and password.

## Open

- Non-blocking: how the Gen 3 backend behaves on first deploy (auth email delivery, service-role writes) is unverified.
- Non-blocking: whether judges try the signed-in path or only the no-account path.
