/** A placeholder card shown while data loads. `reserve` holds the height of the card it stands for. */
export function Skeleton({ lines = 3, reserve }: { lines?: number; reserve?: string }) {
  return (
    <div
      className="skeleton"
      role="status"
      aria-busy="true"
      style={reserve ? { minHeight: reserve } : undefined}
    >
      <span className="sr-only">Loading</span>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="skeleton-line" aria-hidden="true" />
      ))}
    </div>
  )
}
