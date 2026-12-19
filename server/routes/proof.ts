import { ApiError } from '../errors.ts'
import { langFrom, str } from '../request.ts'
import {
  PROOF_LEARNER_TURNS,
  PROOF_MAX_PARTNER_CHARS,
  PROOF_MAX_PARTS,
  PROOF_MAX_TEXT_CHARS,
  SCENARIOS,
  type ProofLine,
  type ProofPart,
  type ProofTurnInput,
  type Scenario,
} from '../../shared/proof.ts'

const bad = (message: string) => new ApiError('bad_request', 400, message)

const isScenario = (value: string): value is Scenario =>
  (SCENARIOS as readonly string[]).includes(value)

/** A trimmed string, cut to `max` rather than refused; a value that is not a string is refused. */
function text(value: unknown, max: number): string {
  if (typeof value !== 'string') throw bad('That conversation turn cannot be used.')
  return value.trim().slice(0, max)
}

/**
 * Earlier turns come from the client, so they are only data for the model: bounded in number and
 * length, and a partner line is cut to the longest line the partner speaks.
 */
function readTurns(value: unknown): ProofLine[] {
  if (!Array.isArray(value) || value.length > 2 * PROOF_LEARNER_TURNS + 1) {
    throw bad('That conversation is too long.')
  }
  return value.map((raw) => {
    const t = (raw ?? {}) as Record<string, unknown>
    if (t.who !== 'partner' && t.who !== 'learner')
      throw bad('That conversation turn cannot be used.')
    const max = t.who === 'partner' ? PROOF_MAX_PARTNER_CHARS : PROOF_MAX_TEXT_CHARS
    const line = text(t.text, max)
    if (line === '') throw bad('That conversation turn cannot be used.')
    return { who: t.who, text: line }
  })
}

function readParts(value: unknown): ProofPart[] {
  if (!Array.isArray(value) || value.length > PROOF_MAX_PARTS) throw bad('Too many words in play.')
  return value.map((raw) => {
    const p = (raw ?? {}) as Record<string, unknown>
    const id = text(p.id, 80)
    const surface = text(p.surface, 60)
    if (id === '' || surface === '') throw bad('That word cannot be used.')
    return { id, surface }
  })
}

/** The checked body of a proof turn; anything off is a 400 before a slot is spent. */
export function readProofInput(body: Record<string, unknown>): ProofTurnInput {
  const scenario = str(body, 'scenario')
  if (!isScenario(scenario)) throw bad('Unknown conversation scenario.')
  return {
    scenario,
    lang: langFrom(body.lang),
    turns: readTurns(body.turns ?? []),
    reply: text(body.reply ?? '', PROOF_MAX_TEXT_CHARS),
    parts: readParts(body.parts ?? []),
  }
}
