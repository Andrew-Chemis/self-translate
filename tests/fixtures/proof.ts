// What the mocked proof partner says, shared by the screenshot suite's mock layer and the sample-data checks.
import type { Scenario } from '../../shared/proof.ts'

export interface PartnerLine {
  line: string
  reading: string
  romaji: string
  english: string
}

/** The line the partner opens each scenario with: the way that setting really starts. */
export const OPENERS: Record<Scenario, PartnerLine> = {
  'Meeting someone for the first time': {
    line: 'はじめまして。',
    reading: 'はじめまして。',
    romaji: 'hajimemashite.',
    english: 'Nice to meet you.',
  },
  'Ordering a drink at a cafe': {
    line: 'いらっしゃいませ。',
    reading: 'いらっしゃいませ。',
    romaji: 'irasshaimase.',
    english: 'Welcome.',
  },
  'Asking where something is': {
    line: 'こんにちは。どうしましたか。',
    reading: 'こんにちは。どうしましたか。',
    romaji: 'konnichiwa. doushimashita ka.',
    english: 'Hello. What is the matter?',
  },
  'Shopping for a small gift': {
    line: 'いらっしゃいませ。',
    reading: 'いらっしゃいませ。',
    romaji: 'irasshaimase.',
    english: 'Welcome.',
  },
}

/** The replies after the opening line, in order; the last one closes the conversation. */
export const REPLY_LINES: readonly PartnerLine[] = [
  {
    line: 'お名前は何ですか。',
    reading: 'おなまえはなんですか。',
    romaji: 'onamae wa nan desu ka.',
    english: 'What is your name?',
  },
  {
    line: 'どうぞ、こちらです。',
    reading: 'どうぞ、こちらです。',
    romaji: 'douzo, kochira desu.',
    english: 'Please, this way.',
  },
  {
    line: 'ありがとうございました。',
    reading: 'ありがとうございました。',
    romaji: 'arigatou gozaimashita.',
    english: 'Thank you very much.',
  },
]

/** The Italian partner: the opener of each scenario (polite Lei) and the replies, with no reading or romaji. */
export const ITALIAN_OPENERS: Record<Scenario, PartnerLine> = {
  'Meeting someone for the first time': {
    line: 'Piacere. Come si chiama?',
    reading: '',
    romaji: '',
    english: 'Nice to meet you. What is your name?',
  },
  'Ordering a drink at a cafe': {
    line: 'Buongiorno! Cosa desidera?',
    reading: '',
    romaji: '',
    english: 'Good morning! What would you like?',
  },
  'Asking where something is': {
    line: 'Buongiorno. Posso aiutarla?',
    reading: '',
    romaji: '',
    english: 'Hello. Can I help you?',
  },
  'Shopping for a small gift': {
    line: 'Buongiorno! Cerca qualcosa in particolare?',
    reading: '',
    romaji: '',
    english: 'Hello! Are you looking for something in particular?',
  },
}

export const ITALIAN_REPLY_LINES: readonly PartnerLine[] = [
  { line: 'Di dove è?', reading: '', romaji: '', english: 'Where are you from?' },
  { line: 'Prego, da questa parte.', reading: '', romaji: '', english: 'Please, this way.' },
  {
    line: 'Grazie mille e arrivederci!',
    reading: '',
    romaji: '',
    english: 'Thank you very much, and goodbye!',
  },
]

/** The partner's line after `learnerTurns` learner replies: the opener, then each reply line, then the last again. */
export function partnerLine(scenario: string, learnerTurns: number, lang = 'ja'): PartnerLine {
  const openers: Record<string, PartnerLine> = lang === 'it' ? ITALIAN_OPENERS : OPENERS
  const replies = lang === 'it' ? ITALIAN_REPLY_LINES : REPLY_LINES
  const opener = openers[scenario] ?? (openers['Meeting someone for the first time'] as PartnerLine)
  return learnerTurns === 0
    ? opener
    : (replies[Math.min(learnerTurns, replies.length) - 1] as PartnerLine)
}

/**
 * Which opening lines belong to a scenario. `fits` names what that setting opens with; `clashes`
 * names openings of another setting, which a blind reader notices at once ("Nice to meet you" in a shop).
 */
export const OPENER_FITS: Record<Scenario, { fits: RegExp; clashes: RegExp }> = {
  'Meeting someone for the first time': {
    fits: /nice to meet|my name|hello/i,
    clashes: /welcome|what would you like|shop/i,
  },
  'Ordering a drink at a cafe': {
    fits: /welcome|what would you like|order/i,
    clashes: /nice to meet|my name/i,
  },
  'Asking where something is': {
    fits: /hello|help|matter|excuse|looking|lost/i,
    clashes: /nice to meet|what would you like/i,
  },
  'Shopping for a small gift': {
    fits: /welcome|looking for|help you/i,
    clashes: /nice to meet|what would you like/i,
  },
}
