import { useState } from 'react'
import type { BankToken } from '../../shared/wordBank.ts'
import { joinTokens } from '../../shared/wordBank.ts'
import type { Script } from '../../shared/script.ts'

/** What a tile shows in the chosen script; the assembled text always uses the tile's own text. */
function shown(token: BankToken, script: Script, hasReadings: boolean): string {
  if (!hasReadings || script === 'kanji') return token.text
  if (script === 'kana') return token.reading || token.text
  return token.romaji || token.reading || token.text
}

/**
 * Tap tiles to build the answer without a microphone or a keyboard: a tray for the answer, the
 * bank below it. Tapping a placed tile takes it back. `glue` joins the tiles into text.
 */
export function WordBank({
  tokens,
  script,
  hasReadings,
  lang,
  glue,
  label,
  disabled = false,
  emptyText = 'Tap the pieces in order.',
  onChange,
}: {
  tokens: readonly BankToken[]
  script: Script
  hasReadings: boolean
  lang: string
  glue: string
  label: string
  disabled?: boolean
  /** What the empty tray says. */
  emptyText?: string
  onChange: (text: string) => void
}) {
  const [placed, setPlaced] = useState<string[]>([])
  const byId = new Map(tokens.map((t) => [t.id, t]))
  const update = (next: string[]) => {
    setPlaced(next)
    onChange(
      joinTokens(
        next.flatMap((id) => byId.get(id) ?? []),
        glue,
      ),
    )
  }
  const free = tokens.filter((t) => !placed.includes(t.id))
  const tile = (t: BankToken, onTap: () => void, name: string) => (
    <button
      key={t.id}
      className="btn tile"
      lang={lang}
      disabled={disabled}
      aria-label={`${name}: ${shown(t, script, hasReadings)}`}
      onClick={onTap}
    >
      {shown(t, script, hasReadings)}
    </button>
  )
  return (
    // A fieldset would add its own border and min-width; this is only a named group of tiles.
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
    <div className="bank" role="group" aria-label={label}>
      <div className="bank-tray">
        {placed.length === 0 && <span className="muted small">{emptyText}</span>}
        {placed.flatMap((id) => {
          const t = byId.get(id)
          return t ? [tile(t, () => update(placed.filter((p) => p !== id)), 'Remove')] : []
        })}
      </div>
      <div className="bank-pieces">
        {free.map((t) => tile(t, () => update([...placed, t.id]), 'Add'))}
        <button
          className="btn small"
          disabled={disabled || placed.length === 0}
          onClick={() => update([])}
        >
          Clear
        </button>
      </div>
    </div>
  )
}
