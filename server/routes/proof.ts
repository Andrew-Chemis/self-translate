import { ApiError } from '../errors.ts'
import { langFrom } from '../request.ts'
import {
  PROOF_LEARNER_TURNS,
  PROOF_MAX_PARTS,
  PROOF_MAX_SCENARIO_CHARS,
  PROOF_MAX_TEXT_CHARS,
  type ProofLine,
  type ProofPart,
  type ProofTurnInput,
} from '../../shared/proof.ts'

const bad = (message: string) => new ApiError('bad_request', 400, message)

function text(value: unknown, max: number, allowEmpty = false): string {
  if (typeof value !== 'string') throw bad('That conversation turn cannot be used.')
  const t = value.trim()
  if ((!allowEmpty && t === '') || t.length > max)
    throw bad('That conversation turn cannot be used.')
  return t
}

function readTurns(value: unknown): ProofLine[] {
  if (!Array.isArray(value) || value.length > 2 * PROOF_LEARNER_TURNS + 1) {
    throw bad('That conversation is too long.')
  }
  return value.map((raw) => {
    const t = (raw ?? {}) as Record<string, unknown>
    if (t.who !== 'partner' && t.who !== 'learner')
      throw bad('That conversation turn cannot be used.')
    return { who: t.who, text: text(t.text, PROOF_MAX_TEXT_CHARS) }
  })
}

function readParts(value: unknown): ProofPart[] {
  if (!Array.isArray(value) || value.length > PROOF_MAX_PARTS) throw bad('Too many words in play.')
  return value.map((raw) => {
    const p = (raw ?? {}) as Record<string, unknown>
    return { id: text(p.id, 80), surface: text(p.surface, 60) }
  })
}

/** The checked body of a proof turn; anything off is a 400 before a slot is spent. */
export function readProofInput(body: Record<string, unknown>): ProofTurnInput {
  const turns = readTurns(body.turns ?? [])
  const reply = text(body.reply ?? '', PROOF_MAX_TEXT_CHARS, true)
  return {
    scenario: text(body.scenario, PROOF_MAX_SCENARIO_CHARS),
    lang: langFrom(body.lang),
    turns,
    reply,
    parts: readParts(body.parts ?? []),
  }
}
