# Published latency

Run date: 2026-12-18

App: https://self-translate.amplify.app. Model: us.anthropic.claude-haiku-4-5-20251001-v1:0. 10 requests of each kind, one every 3.3 s, from one network location with a Node fetch. The first example request of a day may be a cache miss, and the first request after idle includes a cold start; neither is removed from the figures.

| Call                       | Requests | Failed | p50    | p95    | Slowest |
| -------------------------- | -------- | ------ | ------ | ------ | ------- |
| Example (stored)           | 10       | 0      | 0.07 s | 0.11 s | 0.11 s  |
| Translate a typed sentence | 10       | 0      | 1.54 s | 1.97 s | 1.97 s  |
| Say it meaning check       | 10       | 10     | n/a    | n/a    | n/a     |

Say it meaning check stopped at a usage cap (429 cap_ip: the translation eval had used this network's 30 anonymous checks for the day); run it from a fresh network or the next UTC day.

With 10 requests the p95 is the slowest or second slowest request, so read it as a rough bound.
