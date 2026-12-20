import type { LangCode } from './languages.ts'

interface Letter {
  text: string
  vowel: boolean
}

/** How one language reads letters, which two vowels split, and where a run of consonants breaks. */
interface Rules {
  letters: (word: string) => Letter[]
  isHiatus: (a: string, b: string) => boolean
  /** How many of the consonants between two vowels stay with the first syllable. */
  codaLength: (run: string[]) => number
}

function syllabify(word: string, rules: Rules): string[] {
  const letters = rules.letters(word.toLowerCase().replace(/[^\p{L}]/gu, ''))
  const nuclei: Array<{ from: number; to: number }> = []
  letters.forEach((l, i) => {
    if (!l.vowel) return
    const last = nuclei.at(-1)
    const prev = letters[i - 1]
    if (last && last.to === i - 1 && prev && !rules.isHiatus(prev.text, l.text)) last.to = i
    else nuclei.push({ from: i, to: i })
  })
  if (nuclei.length < 2) return letters.length > 0 ? [letters.map((l) => l.text).join('')] : []

  // Each boundary is the index of the first letter of the next syllable.
  const starts = [0]
  for (let n = 1; n < nuclei.length; n++) {
    const gapFrom = (nuclei[n - 1] as { to: number }).to + 1
    const gapTo = (nuclei[n] as { from: number }).from
    const run = letters.slice(gapFrom, gapTo).map((l) => l.text)
    starts.push(gapFrom + rules.codaLength(run))
  }
  return starts.map((s, k) =>
    letters
      .slice(s, starts[k + 1] ?? letters.length)
      .map((l) => l.text)
      .join(''),
  )
}

const SPANISH_STRONG = new Set('aeoáéó')
const SPANISH_WEAK = new Set('iuüíú')
const SPANISH_ACCENTED_WEAK = new Set('íú')
const SPANISH_ONSETS = new Set([
  'pl',
  'bl',
  'fl',
  'gl',
  'cl',
  'pr',
  'br',
  'fr',
  'gr',
  'cr',
  'tr',
  'dr',
])

/** Letters with ch, ll, rr, qu and silent-u gu (before e, i) as single consonants, and a final y as a vowel. */
function spanishLetters(word: string): Letter[] {
  const letters: Letter[] = []
  const chars = [...word]
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i] as string
    const next = chars[i + 1] ?? ''
    const pair = c + next
    if (pair === 'ch' || pair === 'll' || pair === 'rr') {
      letters.push({ text: pair, vowel: false })
      i++
    } else if ((c === 'q' || c === 'g') && next === 'u' && /[eéií]/.test(chars[i + 2] ?? '')) {
      letters.push({ text: pair, vowel: false })
      i++
    } else if (c === 'y') {
      letters.push({ text: c, vowel: i === chars.length - 1 })
    } else {
      letters.push({ text: c, vowel: SPANISH_STRONG.has(c) || SPANISH_WEAK.has(c) })
    }
  }
  return letters
}

const SPANISH: Rules = {
  letters: spanishLetters,
  /** Two adjacent vowels form one syllable unless both are strong or the weak one carries the accent. */
  isHiatus: (a, b) =>
    (SPANISH_STRONG.has(a) && SPANISH_STRONG.has(b)) ||
    SPANISH_ACCENTED_WEAK.has(a) ||
    SPANISH_ACCENTED_WEAK.has(b),
  codaLength: (run) => {
    if (run.length <= 1) return 0
    return SPANISH_ONSETS.has(run.slice(-2).join('')) ? run.length - 2 : run.length - 1
  },
}

const ITALIAN_STRONG = new Set('aeoàèéòó')
const ITALIAN_ACCENTED_WEAK = new Set('ìíùú')
const ITALIAN_VOWELS = new Set('aeiouàèéìíòóùú')
const ITALIAN_FRONT = new Set('ieèéìí')
/** A stop or fricative that can open a cluster with l or r, as in pl, bl, fr, tr, vr. */
const ITALIAN_BEFORE_LIQUID = new Set('pbfvcgtd')

/**
 * Letters with the digraphs and trigraphs as single consonants: ch and gh, gn, gl before i (gli), qu,
 * and sc before i or e. The i of ci, gi, sci and gli stays a vowel and joins the vowel after it; an i
 * between two vowels (aiuto, gioia, maiale) is a glide that opens the next syllable.
 */
function italianLetters(word: string): Letter[] {
  const letters: Letter[] = []
  const chars = [...word]
  const consonant = (text: string) => letters.push({ text, vowel: false })
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i] as string
    const next = chars[i + 1] ?? ''
    const pair = c + next
    if (pair === 'ch' || pair === 'gh' || pair === 'gn' || pair === 'qu') {
      consonant(pair)
      i++
    } else if (pair === 'gl' && chars[i + 2] === 'i') {
      consonant(pair)
      i++
    } else if (pair === 'sc' && ITALIAN_FRONT.has(chars[i + 2] ?? '')) {
      consonant(pair)
      i++
    } else if (c === 'i' && letters.at(-1)?.vowel === true && ITALIAN_VOWELS.has(next)) {
      consonant(c)
    } else {
      letters.push({ text: c, vowel: ITALIAN_VOWELS.has(c) })
    }
  }
  return letters
}

/** How many of the consonants between two Italian vowels start the next syllable: the longest legal onset. */
function italianOnsetLength(run: string[]): number {
  let from = run.length - 1
  for (let prev = run[from - 1]; prev !== undefined; prev = run[from - 1]) {
    const first = run[from] as string
    const liquid = (first === 'r' || first === 'l') && ITALIAN_BEFORE_LIQUID.has(prev)
    if ((prev === 's' && first !== 's') || (from === run.length - 1 && liquid)) from--
    else break
  }
  return run.length - from
}

const ITALIAN: Rules = {
  letters: italianLetters,
  /** A strong vowel beside a strong vowel, or an accented weak one beside a strong one, is a hiatus; the rest (più, giù included) are diphthongs. */
  isHiatus: (a, b) =>
    (ITALIAN_STRONG.has(a) && ITALIAN_STRONG.has(b)) ||
    (ITALIAN_ACCENTED_WEAK.has(a) && ITALIAN_STRONG.has(b)) ||
    (ITALIAN_STRONG.has(a) && ITALIAN_ACCENTED_WEAK.has(b)),
  codaLength: (run) => (run.length === 0 ? 0 : run.length - italianOnsetLength(run)),
}

const RULES: Partial<Record<LangCode, Rules>> = { es: SPANISH, it: ITALIAN }

/** Rule-based syllables of one lowercase word, keeping accents (gustaría: gus, ta, rí, a); a language without rules gets the word whole. */
export function latinSyllables(lang: LangCode, word: string): string[] {
  const rules = RULES[lang]
  return rules ? syllabify(word, rules) : [word]
}
