/** The one line that says what a check is, with a link to the longer answer. */
export function CheckNote() {
  return (
    <p className="muted small check-note">
      This shows what a speech engine heard, not a grade.{' '}
      <a className="link foot-link" href="/about.html#how-checking-works">
        How checking works
      </a>
    </p>
  )
}
