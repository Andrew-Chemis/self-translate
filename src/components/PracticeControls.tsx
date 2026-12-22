import { errorMessage } from '../lib/errors.ts'
import { recordPractice, setPracticeAgain } from '../lib/phrases.ts'

/** The Practice again checkbox and Mark practiced button for a saved phrase. */
export function PracticeControls({
  id,
  again,
  practiced = false,
  onAgain,
  onPracticed,
  onError,
}: {
  id: string
  again: boolean
  /** True once this visit has already counted a practice; the button then rests. */
  practiced?: boolean
  onAgain: (value: boolean) => void
  /** Called with the time the practice was recorded. */
  onPracticed: (at: string) => void
  onError: (message: string) => void
}) {
  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={again}
          onChange={(e) => {
            const value = e.target.checked
            onAgain(value)
            setPracticeAgain(id, value).catch((err: unknown) => {
              onAgain(!value)
              onError(errorMessage(err))
            })
          }}
        />
        Practice again
      </label>
      <button
        className="btn small"
        disabled={practiced}
        onClick={() => {
          recordPractice(id)
            .then(onPracticed)
            .catch((err: unknown) => onError(errorMessage(err)))
        }}
      >
        {practiced ? 'Marked as practiced' : 'Mark practiced'}
      </button>
    </>
  )
}
