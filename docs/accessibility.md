# Accessibility

Target: WCAG 2.1 level AA everywhere and level AAA where it is practical. Every claim below has a test, or is marked as checked by reading.

## How it is tested

`pnpm run build && pnpm run test:visual` runs two accessibility specs over every state a visitor can reach (Try it list, an open example, Say it recording, own sentence, Costs, Privacy and help, Sign in, and the signed-in Practice, History, Review and Account screens on the mock backend), in light and dark, at 390 and 1280 px wide.

- `tests/visual/a11y.spec.mjs` runs axe-core with the tags wcag2a, wcag2aa, wcag21a, wcag21aa, best-practice and wcag2aaa. Any violation fails, at any impact. The wcag2aaa tag switches on `color-contrast-enhanced`, so 7:1 for body text and 4.5:1 for large text is part of the gate.
- `tests/visual/a11y-manual.spec.mjs` covers what axe cannot decide, with the probes in `tests/visual/a11y-checks.mjs`. It also runs at 320 px.
- `pnpm grade` repeats the axe scan as checks E1 (violations), E4 (names) and E5 (contrast, AAA).

## Criteria met

| Criterion                         | How it is met                                                                                                                                                                                                                         | Test                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1.1.1 Non-text content            | Icons are `aria-hidden`; every control has a name                                                                                                                                                                                     | axe                           |
| 1.3.1 Info and relationships      | One banner, main, nav and footer; one h1; headings never skip a level; tables have header cells; every input has a label                                                                                                              | axe, `structure`              |
| 1.3.5 Identify input purpose      | `autocomplete` on email and password                                                                                                                                                                                                  | axe                           |
| 1.4.1 Use of colour               | A matched word is underlined solid and read as "matched"; a missed word is underlined wavy and read as "missed"; grades are words; the active step has `aria-current`                                                                 | by reading, axe               |
| 1.4.3 / 1.4.6 Contrast            | Palette in `src/styles.css` (white and ink, one indigo, green and red only in grading, both with soft fills) gives at least 7:1 for text on every surface, in both schemes; furigana is 12 px muted text and is held to the same gate | axe (wcag2aaa)                |
| 1.4.4 Resize text, 1.4.10 Reflow  | Layout is fluid; no sideways scroll at 320 px                                                                                                                                                                                         | `reflow` at 320               |
| 1.4.11 Non-text contrast          | Control and field borders use `--control-border` (3:1 or better); focus ring is 3 px in the brand colour                                                                                                                              | by reading, `focusRings`      |
| 1.4.12 Text spacing               | With line height 1.5, letter spacing 0.12em, word spacing 0.16em and paragraph spacing 2em nothing clips or scrolls sideways; at 320 px status lines may wrap onto two reserved lines                                                 | `textSpacing`                 |
| 2.1.1 Keyboard                    | Every control is a native button, link or field; the segmented controls and tabs use arrow keys                                                                                                                                       | `focusRings`                  |
| 2.2.1 / 2.2.3 Timing              | No session or page time limit. The only limit is the 15 second recording cap, which the typed answer avoids                                                                                                                           | by reading                    |
| 2.3.3 Animation from interactions | `prefers-reduced-motion: reduce` stops every animation and smooth scroll; the suite runs with it on                                                                                                                                   | `noMotion`                    |
| 2.4.1 Bypass blocks               | A skip link is the first tab stop and moves focus to main (also on About)                                                                                                                                                             | `skipLink`                    |
| 2.4.2 / 2.4.6 Titles and headings | Descriptive page title; headings name their section                                                                                                                                                                                   | axe                           |
| 2.4.7 / 2.4.13 Focus              | Every control shows a 3 px outline with a 2 px offset; inside clipped groups the ring is inset and changes colour on the active segment                                                                                               | `focusRings`                  |
| 2.5.5 Target size (AAA)           | Every control is at least 44 by 44 px                                                                                                                                                                                                 | `targetSize`                  |
| 3.1.1 / 3.1.2 Language            | `lang="en"` on the page; Japanese text sits under `lang="ja"` (romaji under `ja-Latn`) and Spanish target text under `lang="es"`                                                                                                      | `japaneseTags`, `spanishTags` |
| 3.3.2 Labels                      | Every input has a visible label or an `aria-label`                                                                                                                                                                                    | axe                           |
| 4.1.3 Status messages             | Status lines, the playing state and the transcript are live regions (`output`, `role="status"`, `role="alert"`) that are always mounted                                                                                               | by reading                    |

The UI rule still holds: states change only colour, background, outline and opacity, never border width, font weight or content width, and the 0 px geometric tolerance is untouched.

Selection is ink on white, inverted; the indigo is for the primary action and for what is playing. A graded word carries a tick or a cross, a solid or a wavy underline and screen reader text, besides its colour. Furigana is real `ruby` and `rt` markup inside `lang="ja"` text. A word button that shows ruby is named from its content plus a hidden meaning, so its name contains the visible text (2.5.3).

## Known gaps

- Furigana comes from the model's reading of each word; where trimming the shared kana fails, one ruby covers the whole word, and a wrong reading would be shown as given.
- 2.5.5: words inside a running sentence (`.sentence-word`) are inline targets, which the criterion exempts. They are smaller than 44 px. The same words are also 44 px buttons in the Words and phrase lists.
- 2.2.1: the recording stops after 15 seconds, a limit of the transcription session. Typing is the way round it.
- 1.4.8 Visual presentation: there is no control to pick foreground and background colours; the app follows the system light or dark scheme only.
- 3.1.5 Reading level: copy is short but not checked against a lower secondary reading level.
- 3.1.3 / 3.1.4: no glossary for unusual words or abbreviations beyond the Privacy and help page.
- 1.2.x: the app has no recorded media of its own. The audio it plays is the spoken form of text shown beside it. The demo video is outside the app and carries its own captions.
- Not tested with a real screen reader or switch device in this build. The checks above are automated or by reading.
- axe covers the states listed above on the mock backend. A live run of `pnpm grade --live` scans only the anonymous states.
