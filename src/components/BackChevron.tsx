import { ChevronLeft } from './Icons.tsx'

/** The 44 px back control of a phrase screen; it returns to the composer or the sample list. */
export function BackChevron({ onBack }: { onBack: () => void }) {
  return (
    <button className="back-chevron" aria-label="New sentence" onClick={onBack}>
      <ChevronLeft />
    </button>
  )
}
