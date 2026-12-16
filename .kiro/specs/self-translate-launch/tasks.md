# Self-translate launch tracker

Status: active

Tracks launch work; it designs nothing. Inputs: [intent](../self-translate-prfaq/intent.md), [gap analysis](../self-translate-prfaq/gap-analysis.md).

## Wave 1: before the first deploy

- [ ] 1. Stop at the transcript; Translate is a separate tap (F-03)
  - direct
- [ ] 2. Examples served from a server cache outside the anonymous cap (F-26, F-28)
  - direct
- [ ] 3. Count Transcribe presigns against a daily cap; raise default caps (F-27, F-53, F-06)
  - direct
- [ ] 4. Health fails when the backend is down (F-64)
  - direct
- [ ] 5. Log provider status and code only; retry malformed output once; refund failed slots (F-47, F-14, F-52)
  - direct
- [ ] 6. Machine-translation notice (F-13)
  - direct

## Wave 2: account lifecycle and trust

- [ ] 7. Delete account, password reset, change password (F-35, F-33, F-36)
  - direct
- [ ] 8. Account screen: sentences left today; sign-up prompt on Try it (F-34, F-54, F-29)
  - direct
- [ ] 9. Privacy notice and help page (F-48, F-66)
  - direct
- [ ] 10. Budget alert in the bootstrap template; README uses first-deploy.sh (F-56, F-70)
  - direct
- [ ] 11. Load more history past 200 (F-39)
  - direct

## Wave 3: after the first deploy

- [ ] 12. First deploy to staging (F-63)
  - Manual: owner runs scripts/first-deploy.sh
- [ ] 13. Live smoke check of transcript, translation, audio, sign-up (F-02, F-08, F-65)
  - direct
- [ ] 14. Real iPhone and Android pass (F-07, F-59)
  - Manual: owner
- [ ] 15. Measure latency and cost per sentence (F-15, F-55)
  - direct
- [ ] 16. Flip the repo public (F-69)
  - Manual: owner

## Press-release amendments

- "one live recording a visit" becomes "a few live recordings a day".

## Doc drift

- README "Deploy your own" to point at scripts/first-deploy.sh (item 10).
