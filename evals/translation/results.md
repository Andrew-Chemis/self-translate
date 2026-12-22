# Translation quality eval

Run date: 2026-12-18

App: https://self-translate.amplify.app. Target language: ja. Model: us.anthropic.claude-haiku-4-5-20251001-v1:0. Estimated spend: about $0.188 (an estimate from server/costs.ts, not a bill).

Each fixed English sentence is translated by the app, then the translation is submitted to the Say it meaning check as if a learner had said it. The verdict is the model back-translating its own output, so a high agreement rate shows round-trip consistency and does not prove the Japanese or Spanish is natural. A human reviewer has not read these results.

| Level     | Sentences | Correct | Close | Off | Errors | Agreement |
| --------- | --------- | ------- | ----- | --- | ------ | --------- |
| beginner  | 10        | 10      | 0     | 0   | 0      | 100%      |
| everyday  | 10        | 9       | 1     | 0   | 0      | 90%       |
| challenge | 10        | 10      | 0     | 0   | 0      | 100%      |
| **All**   | 30        | 29      | 1     | 0   | 0      | 97%       |

## Failures

| Id  | English                                | Translation                | Back-translation | Verdict | Note                                                                                             |
| --- | -------------------------------------- | -------------------------- | ---------------- | ------- | ------------------------------------------------------------------------------------------------ |
| e03 | Is this seat taken, or can I sit here? | ここ、座ってもいいですか？ | May I sit here?  | close   | You omitted 'is this seat taken' but asked permission to sit, which conveys most of the meaning. |
