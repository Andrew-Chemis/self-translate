import { ChevronRight } from './Icons.tsx'

/** A sample phrase to open: the English, and its translation once the preview has arrived. */
export function ExampleRow({
  english,
  target,
  targetLang,
  onOpen,
}: {
  english: string
  target: string
  targetLang: string
  onOpen: () => void
}) {
  return (
    <button type="button" className="example-btn" onClick={onOpen}>
      <span className="example-text">
        <span className="example-en" lang="en">
          {english}
        </span>
        <span className="example-target muted small" lang={targetLang}>
          {target}
        </span>
      </span>
      <span className="example-go muted" aria-hidden="true">
        <ChevronRight />
      </span>
    </button>
  )
}
