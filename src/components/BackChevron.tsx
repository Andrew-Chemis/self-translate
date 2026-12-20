import { ChevronLeft } from './Icons.tsx'

/** The 44 px back control of a phrase screen, with its words beside the chevron. */
export function BackChevron({ onBack }: { onBack: () => void }) {
  return (
    <button className="back-chevron" onClick={onBack}>
      <ChevronLeft />
      <span>New sentence</span>
    </button>
  )
}
