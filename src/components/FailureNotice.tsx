import { Notice } from './Notice.tsx'
import { SignUpPrompt } from './SignUpPrompt.tsx'

export interface Failure {
  message: string
  code: string
}

/** A failed request, with the way past the visitors' daily cap when that is what stopped it. */
export function FailureNotice({
  failure,
  anonymous,
  onSignUp,
  onRetry,
}: {
  failure: Failure | null
  anonymous: boolean
  onSignUp?: (() => void) | undefined
  onRetry?: (() => void) | undefined
}) {
  if (!failure) return null
  return (
    <>
      <Notice kind="error" onRetry={onRetry}>
        {failure.message}
      </Notice>
      {anonymous && failure.code === 'cap_anonymous' && onSignUp && (
        <SignUpPrompt onSignUp={onSignUp} />
      )}
    </>
  )
}
