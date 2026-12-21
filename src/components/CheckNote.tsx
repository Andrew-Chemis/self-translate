const CHECKED = {
  voice: 'This shows what a speech engine heard, not a grade.',
  typed: 'This checks the words you typed, not a grade.',
  bank: 'This checks the pieces you placed, not a grade.',
}

/** The one line that says what a check is, with a link to the longer answer. */
export function CheckNote({
  source = 'voice',
  count,
}: {
  source?: keyof typeof CHECKED
  /** How many words matched, said first and quietly. */
  count?: string
}) {
  return (
    <p className="muted small check-note">
      {count && `${count} `}
      {CHECKED[source]}{' '}
      <a className="link foot-link" href="/about.html#how-checking-works">
        How checking works
      </a>
    </p>
  )
}
