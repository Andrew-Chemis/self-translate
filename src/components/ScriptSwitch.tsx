import type { Script } from '../../shared/script.ts'
import { Segmented } from './Segmented.tsx'

/** How Japanese is written: as it is, in kana, or in romaji. */
export function ScriptSwitch({
  value,
  onSelect,
}: {
  value: Script
  onSelect: (script: Script) => void
}) {
  return (
    <Segmented
      label="Writing"
      className="compact"
      value={value}
      onSelect={onSelect}
      options={[
        { value: 'kanji', label: '漢字', lang: 'ja', name: 'Kanji' },
        { value: 'kana', label: 'かな', lang: 'ja', name: 'Kana' },
        { value: 'romaji', label: 'abc', name: 'Romaji' },
      ]}
    />
  )
}
