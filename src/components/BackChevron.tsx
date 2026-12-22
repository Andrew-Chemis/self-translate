import { useBrowserBack } from '../lib/useBrowserBack.ts'
import { ChevronLeft } from './Icons.tsx'

/** The 44 px back control of a phrase screen, with its words beside the chevron. The browser's Back does the same. */
export function BackChevron({ onBack }: { onBack: () => void }) {
  useBrowserBack(onBack)
  return (
    <button className="back-chevron" onClick={onBack}>
      <ChevronLeft />
      <span>New sentence</span>
    </button>
  )
}
