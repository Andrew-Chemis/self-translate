export function SignUpPrompt({ onSignUp }: { onSignUp: () => void }) {
  return (
    <p className="signup muted">
      Create a free account to save your sentences.{' '}
      <button className="link" onClick={onSignUp}>
        Sign up
      </button>
    </p>
  )
}
