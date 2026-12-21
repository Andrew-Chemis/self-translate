import type { LangCode } from '../../shared/languages.ts'
import type { Span } from '../../shared/types.ts'

/** One piece of the landing page's sentence, and where it sounds in `public/demo/<lang>.mp3`. */
interface DemoPiece {
  text: string
  romaji?: string
  meaning: string
  span: Span
}

interface Demo {
  /** Between pieces: Japanese has no spaces. */
  space: '' | ' '
  /** Width of the whole sentence in ems, so the widest step fills its column at every size. */
  ems: number
  pieces: readonly DemoPiece[]
}

export const DEMO_ENGLISH = 'I think I lost my bag on the train.'

const piece = (
  text: string,
  meaning: string,
  startMs: number,
  endMs: number,
  romaji?: string,
): DemoPiece => ({ text, meaning, span: { startMs, endMs }, ...(romaji ? { romaji } : {}) })

/**
 * The sample phrase `e-lost-my-bag` as the app translated and spoke it. Text, word timings and
 * audio are one saved response, so the page needs no call to the API to show or play it.
 */
export const DEMOS: Record<LangCode, Demo> = {
  ja: {
    space: '',
    ems: 17.4,
    pieces: [
      piece('電車で', 'on the train', 125, 625, 'densha de'),
      piece('カバンを', 'bag', 625, 1062, 'kaban o'),
      piece('落とした', 'dropped', 1062, 1562, 'otoshita'),
      piece('気がします', 'I have a feeling', 1562, 2376, 'ki ga shimasu'),
    ],
  },
  es: {
    space: ' ',
    ems: 18.6,
    pieces: [
      piece('Creo que', 'I think that', 62, 500),
      piece('perdí', 'I lost', 500, 750),
      piece('mi bolsa', 'my bag', 750, 1250),
      piece('en el tren', 'on the train', 1250, 1920),
    ],
  },
  it: {
    space: ' ',
    ems: 20.2,
    pieces: [
      piece('Penso di', 'I think', 62, 562),
      piece('aver perso', 'I lost', 562, 1200),
      piece('la borsa', 'the bag', 1200, 1675),
      piece('sul treno', 'on the train', 1675, 2544),
    ],
  },
}

/** The samples the landing page lists: two of each level, six in all, the most one preview call takes. */
export const LANDING_SAMPLES = [
  'b-water-please',
  'b-where-is-bathroom',
  'e-speak-slowly',
  'e-check-please',
  'c-rained-all-day',
  'c-recommended-dish',
] as const
