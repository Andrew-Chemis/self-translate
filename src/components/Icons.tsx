/** Small inline icons. All are decorative: the text beside them carries the meaning. */
const base = { viewBox: '0 0 16 16', width: 14, height: 14, focusable: false, 'aria-hidden': true }
const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

export function CheckIcon() {
  return (
    <svg {...base}>
      <path d="M3 8.5l3.5 3.5L13 4.5" {...stroke} />
    </svg>
  )
}

export function CrossIcon() {
  return (
    <svg {...base}>
      <path d="M4 4l8 8M12 4l-8 8" {...stroke} />
    </svg>
  )
}

export function NearIcon() {
  return (
    <svg {...base}>
      <path
        d="M2.5 6.5c2-2 3.5-2 5.5 0s3.5 2 5.5 0M2.5 11c2-2 3.5-2 5.5 0s3.5 2 5.5 0"
        {...stroke}
      />
    </svg>
  )
}

export function MicIcon() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" focusable="false" aria-hidden="true">
      <rect x="7" y="2" width="6" height="10" rx="3" fill="currentColor" />
      <path d="M4 9.5a6 6 0 0012 0M10 15.5V18" {...stroke} strokeWidth={2} />
    </svg>
  )
}

export function PlayGlyph() {
  return (
    <svg viewBox="0 0 14 14" width="14" height="14" focusable="false">
      <path d="M3 1.5v11l9-5.5z" fill="currentColor" />
    </svg>
  )
}

export function PlayingBars() {
  return (
    <span className="bars">
      <i />
      <i />
      <i />
    </span>
  )
}

const chevron = {
  viewBox: '0 0 24 24',
  width: 22,
  height: 22,
  focusable: false,
  'aria-hidden': true,
}

export function ChevronLeft() {
  return (
    <svg {...chevron}>
      <path d="M15 6l-6 6 6 6" {...stroke} />
    </svg>
  )
}

export function ChevronRight() {
  return (
    <svg {...chevron} width={20} height={20}>
      <path d="M9 6l6 6-6 6" {...stroke} />
    </svg>
  )
}
