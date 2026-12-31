# Accessibility

Target: WCAG 2.1 level AA everywhere and level AAA where it is practical. Every claim below has a test, or is marked as checked by reading.

## How it is tested

`pnpm run build && pnpm run test:visual` runs two accessibility specs over every state a visitor can reach (the Speak screen, an open sample, Say it recording, own sentence, Costs, Privacy and help, Sign in, and the signed-in Practice, History, Review and Account screens on the mock backend), in light and dark, at 390 and 1280 px wide.

- `tests/visual/a11y.spec.mjs` runs axe-core with the tags wcag2a, wcag2aa, wcag21a, wcag21aa, best-practice and wcag2aaa. Any violation fails, at any impact. The wcag2aaa tag switches on `color-contrast-enhanced`, so 7:1 for body text and 4.5:1 for large text is part of the gate.
- `tests/visual/a11y-manual.spec.mjs` covers what axe cannot decide, with the probes in `tests/visual/a11y-checks.mjs`. It also runs at 320 px.
- `pnpm grade` repeats the axe scan as checks E1 (violations), E4 (names) and E5 (contrast, AAA).

## Criteria met

| Criterion                          | How it is met                                                                                                                                                                                                                                                                 | Test                        |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| 1.1.1 Non-text content             | Icons are `aria-hidden`; every control has a name                                                                                                                                                                                                                             | axe                         |
| 1.3.1 Info and relationships       | One banner, main, nav and footer; one h1; headings never skip a level; tables have header cells; every input has a label                                                                                                                                                      | axe, `structure`            |
| 1.3.5 Identify input purpose       | `autocomplete` on email and password                                                                                                                                                                                                                                          | axe                         |
| 1.4.1 Use of colour                | A matched word is underlined solid and read as "matched"; a missed word is underlined wavy and read as "missed"; grades are words; the active step has `aria-current`                                                                                                         | by reading, axe             |
| 1.4.3 / 1.4.6 Contrast             | Palette in `src/styles.css` (white and ink, one indigo, green and red in grading with soft fills, and one colour each for Record, Check and Compare) gives at least 7:1 for text on every surface, in both schemes; furigana is 12 px muted text and is held to the same gate | axe (wcag2aaa)              |
| 1.4.4 Resize text, 1.4.10 Reflow   | Layout is fluid; no sideways scroll at 320 px; under 500 px of height the bars leave their fixed place                                                                                                                                                                        | `reflow` at 320             |
| 1.4.11 Non-text contrast           | Control and field borders use `--control-border` (3:1 or better); focus ring is 3 px in the brand colour                                                                                                                                                                      | by reading, `focusRings`    |
| 1.4.12 Text spacing                | With line height 1.5, letter spacing 0.12em, word spacing 0.16em and paragraph spacing 2em nothing clips or scrolls sideways; at 320 px status lines may wrap onto two reserved lines                                                                                         | `textSpacing`               |
| 2.1.1 Keyboard                     | Every control is a native button, link or field; arrow keys move focus in the segmented controls and never select                                                                                                                                                             | `focusRings`                |
| 2.2.1 / 2.2.3 Timing               | No session or page time limit. The only limit is the 15 second recording cap, which the typed answer avoids                                                                                                                                                                   | by reading                  |
| 2.3.3 Animation from interactions  | `prefers-reduced-motion: reduce` stops every animation and smooth scroll; the suite runs with it on                                                                                                                                                                           | `noMotion`                  |
| 2.4.1 Bypass blocks                | A skip link is the first tab stop and moves focus to main (also on About)                                                                                                                                                                                                     | `skipLink`                  |
| 2.4.2 / 2.4.6 Titles and headings  | Descriptive page title; headings name their section                                                                                                                                                                                                                           | axe                         |
| 2.4.7 / 2.4.13 Focus               | Every control shows a 3 px outline with a 2 px offset; inside clipped groups the ring is inset and changes colour on the active segment                                                                                                                                       | `focusRings`                |
| 2.4.11 / 2.4.12 Focus not obscured | Scrolling stops short of the fixed bars; at 320x256, a laptop at 400% zoom, no keyboard stop sits behind one                                                                                                                                                                  | `a11y-manual.spec.mjs`      |
| 2.5.5 Target size (AAA)            | Every control is at least 44 by 44 px                                                                                                                                                                                                                                         | `targetSize`                |
| 3.1.1 / 3.1.2 Language             | `lang="en"` on the page; Japanese text sits under `lang="ja"` (romaji under `ja-Latn`) and Spanish and Italian target text under `lang="es"` and `lang="it"`                                                                                                                  | `japaneseTags`, `latinTags` |
| 3.3.2 Labels                       | Every input has a visible label or an `aria-label`                                                                                                                                                                                                                            | axe                         |
| 4.1.3 Status messages              | Status lines, the playing state and the transcript are live regions (`output`, `role="status"`, `role="alert"`) that are always mounted                                                                                                                                       | by reading                  |

The UI rule still holds: states change only colour, background, outline and opacity, never border width, font weight or content width, and the 0 px geometric tolerance is untouched.

Selection is ink on white, inverted; the indigo is for the primary action and for what is playing. A graded word carries a tick or a cross, a solid or a wavy underline and screen reader text, besides its colour. In high contrast mode the selected segment, pressed button and tab take the system's highlight colour. Furigana is real `ruby` and `rt` markup inside `lang="ja"` text. A word button that shows ruby is named from its content plus a hidden meaning, so its name contains the visible text (2.5.3).

## Action colours

Colour grammar: red is every microphone button (Speak, Record yourself, Say it, Say your reply), green is Check and the step to Say it where the check runs, violet is Compare only, and the brand indigo is for actions that advance (Translate, Next, Start today's session, Take the proof). Record again is the red as an outline: its border and text use the fill colour on the page, at the ratios in the first column below. Record, Check and Compare each have one colour wherever they appear: the Learn dock, Say it, the sound drill and the proof reply. The label and icon stay, so colour is never the only cue (1.4.1). Fills double as the control boundary, so every fill is 3:1 or better against the page (1.4.11). Hover, press and the recording state change colour, background and outline only. A disabled button drops to 45% opacity with no hover or press change.

| Token (light)     | Fill      | Text on fill | Fill on white | Fill on stage (`#edf0f5`) |
| ----------------- | --------- | ------------ | ------------- | ------------------------- |
| `--record`        | `#a30f0f` | 7.98:1       | 7.98:1        | 6.98:1                    |
| `--record-hover`  | `#8c0b0b` | 9.69:1       | 9.69:1        | 8.48:1                    |
| `--record-press`  | `#740808` | 11.79:1      | 11.79:1       | 10.32:1                   |
| `--record-live`   | `#4d0606` | 15.62:1      | 15.62:1       | 13.68:1                   |
| `--check`         | `#0a5a29` | 8.38:1       | 8.38:1        | 7.33:1                    |
| `--check-hover`   | `#084a22` | 10.43:1      | 10.43:1       | 9.13:1                    |
| `--check-press`   | `#06391a` | 13.06:1      | 13.06:1       | 11.43:1                   |
| `--compare`       | `#6a1f94` | 9.39:1       | 9.39:1        | 8.22:1                    |
| `--compare-hover` | `#591a7d` | 11.24:1      | 11.24:1       | 9.84:1                    |
| `--compare-press` | `#481566` | 13.34:1      | 13.34:1       | 11.67:1                   |

| Token (dark)      | Fill      | Text `#0b0d12` on fill | Fill on page (`#0b0d12`) | Fill on stage (`#171b25`) |
| ----------------- | --------- | ---------------------- | ------------------------ | ------------------------- |
| `--record`        | `#ff9e96` | 9.79:1                 | 9.79:1                   | 8.68:1                    |
| `--record-hover`  | `#ffb4ad` | 11.46:1                | 11.46:1                  | 10.15:1                   |
| `--record-press`  | `#ffc8c3` | 13.24:1                | 13.24:1                  | 11.72:1                   |
| `--record-live`   | `#ff7468` | 7.36:1                 | 7.36:1                   | 6.52:1                    |
| `--check`         | `#86e5a7` | 12.75:1                | 12.75:1                  | 11.30:1                   |
| `--check-hover`   | `#9bedb8` | 14.07:1                | 14.07:1                  | 12.46:1                   |
| `--check-press`   | `#b3f3ca` | 15.35:1                | 15.35:1                  | 13.60:1                   |
| `--compare`       | `#d9b8ff` | 11.34:1                | 11.34:1                  | 10.04:1                   |
| `--compare-hover` | `#e5ccff` | 13.34:1                | 13.34:1                  | 11.81:1                   |
| `--compare-press` | `#efdfff` | 15.43:1                | 15.43:1                  | 13.66:1                   |

The recording state also draws a 3 px ring in the text colour (21:1 or better against the page), and the microphone icon pulses unless `prefers-reduced-motion` is set.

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
