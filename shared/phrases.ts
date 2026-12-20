import type { LangCode } from './languages.ts'

export type Difficulty = 'beginner' | 'everyday' | 'challenge'

export const DIFFICULTIES: readonly Difficulty[] = ['beginner', 'everyday', 'challenge']

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  beginner: 'Beginner',
  everyday: 'Everyday',
  challenge: 'Challenge',
}

/** The worked pair on the first screen: a warmed example, shown as static text so it paints with no network call. */
export interface WorkedPair {
  /** The id of a phrase in SAMPLE_PHRASES; its audio is the example's cached audio. */
  id: string
  english: string
  /** The target text in pieces; a piece with a reading gets furigana. */
  target: ReadonlyArray<readonly [text: string, reading?: string]>
}

export const WORKED_PAIRS: Record<LangCode, WorkedPair> = {
  ja: {
    id: 'b-water-please',
    english: 'Water, please.',
    target: [['水', 'みず'], ['を'], ['ください。']],
  },
  es: { id: 'b-water-please', english: 'Water, please.', target: [['Agua, por favor.']] },
  it: { id: 'b-water-please', english: 'Water, please.', target: [["Un'acqua, per favore."]] },
}

interface SamplePhrase {
  /** Stable key for caches and the example_phrases table. Never reuse or renumber an id. */
  id: string
  level: Difficulty
  english: string
}

const p = (id: string, level: Difficulty, english: string): SamplePhrase => ({
  id,
  level,
  english,
})

/** The English is the same for every target language. Caches are keyed by id, not position. */
export const SAMPLE_PHRASES: readonly SamplePhrase[] = [
  p('b-nice-to-meet-you', 'beginner', 'Nice to meet you.'),
  p('b-this-is-an-apple', 'beginner', 'This is an apple.'),
  p('b-cats-and-dogs', 'beginner', 'I like cats and dogs.'),
  p('b-thank-you-very-much', 'beginner', 'Thank you very much.'),
  p('b-where-is-bathroom', 'beginner', 'Where is the bathroom?'),
  p('b-good-morning', 'beginner', 'Good morning.'),
  p('b-my-name-is-sam', 'beginner', 'My name is Sam.'),
  p('b-i-am-hungry', 'beginner', 'I am hungry.'),
  p('b-water-please', 'beginner', 'Water, please.'),
  p('b-how-much-is-this', 'beginner', 'How much is this?'),
  p('b-see-you-tomorrow', 'beginner', 'See you tomorrow.'),
  p('b-i-am-happy', 'beginner', 'I am happy today.'),
  p('e-where-is-station', 'everyday', 'Where is the nearest train station?'),
  p('e-table-for-two', 'everyday', 'Could we have a table for two, please?'),
  p('e-no-onions', 'everyday', 'I would like the soup without onions.'),
  p('e-speak-slowly', 'everyday', 'Could you speak a little more slowly?'),
  p('e-what-time-open', 'everyday', 'What time does the museum open?'),
  p('e-card-accepted', 'everyday', 'Do you accept credit cards?'),
  p('e-need-a-doctor', 'everyday', 'I need to see a doctor.'),
  p('e-bus-stop', 'everyday', 'Does this bus go to the city center?'),
  p('e-check-please', 'everyday', 'Could I have the check, please?'),
  p('e-lost-my-bag', 'everyday', 'I think I lost my bag on the train.'),
  p('e-wifi-password', 'everyday', 'What is the wifi password?'),
  p('e-just-looking', 'everyday', 'I am just looking, thank you.'),
  p('c-nearest-station', 'challenge', 'Could you tell me where the nearest station is?'),
  p('c-recommended-dish', 'challenge', 'I would like to try the dish you recommended.'),
  p('c-rained-all-day', 'challenge', 'It has been raining all day, so I stayed home.'),
  p('c-missed-the-train', 'challenge', 'If I had left earlier, I would not have missed the train.'),
  p('c-wonder-if-open', 'challenge', 'I wonder whether the shop is still open on Sundays.'),
  p('c-been-learning', 'challenge', 'I have been learning this language for about three months.'),
  p('c-too-spicy', 'challenge', 'The food was delicious, but it was a little too spicy for me.'),
  p(
    'c-change-reservation',
    'challenge',
    'Would it be possible to change my reservation to Friday evening?',
  ),
]

const PHRASES_PER_PAGE = 3

export function phrasesAt(level: Difficulty): SamplePhrase[] {
  return SAMPLE_PHRASES.filter((s) => s.level === level)
}

export function findPhrase(id: unknown): SamplePhrase | undefined {
  return typeof id === 'string' ? SAMPLE_PHRASES.find((s) => s.id === id) : undefined
}

export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (DIFFICULTIES as readonly string[]).includes(value)
}

export const DIFFICULTY_KEY = 'self-translate.difficulty'

/**
 * Picks up to `count` phrases of a level at random, avoiding the `current` ids when
 * enough others exist. `random` returns [0, 1) and is injectable for tests.
 */
export function pickPhrases(
  level: Difficulty,
  count: number = PHRASES_PER_PAGE,
  current: readonly string[] = [],
  random: () => number = Math.random,
): SamplePhrase[] {
  const all = phrasesAt(level)
  const fresh = all.filter((s) => !current.includes(s.id))
  const pool = fresh.length >= count ? fresh : all
  const deck = [...pool]
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j] as SamplePhrase, deck[i] as SamplePhrase]
  }
  return deck.slice(0, count)
}
