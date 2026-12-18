import { ApiError, logProviderError } from '../errors.ts'

/** The slice of the Anthropic SDK that the services use, so tests can inject a fake. */
export interface MessagesClient {
  messages: {
    create(params: Record<string, unknown>): Promise<MessageLike>
  }
}

export interface MessageLike {
  stop_reason: string | null
  content: Array<{ type: string; text?: string }>
  stop_details?: { category?: string | null; explanation?: string | null } | null
  usage?: { input_tokens?: number; output_tokens?: number } | null
}

export interface ModelCall<T> {
  /** Log prefix and the stem of the error code. */
  scope: 'translate' | 'check'
  request: Record<string, unknown>
  parse(text: string): T
  /** Parse failures are retried until this many attempts have been made. */
  attempts: number
  /** User-facing text for each failure. */
  messages: { unavailable: string; refused: string; incomplete: string; unreadable: string }
}

/** Token counts only, so a billed week of CloudWatch logs can replace the cost estimate. */
function logUsage(scope: string, message: MessageLike) {
  const { input_tokens: input, output_tokens: output } = message.usage ?? {}
  if (Number.isFinite(input) && Number.isFinite(output)) {
    console.info(`[${scope}] usage input_tokens=${input} output_tokens=${output}`)
  }
}

/** Retries only when the output cannot be parsed; provider errors and refusals are final. */
export async function callModel<T>(client: MessagesClient, call: ModelCall<T>): Promise<T> {
  const { scope, messages } = call
  for (let attempt = 1; ; attempt++) {
    let message: MessageLike
    try {
      // oxlint-disable-next-line eslint/no-await-in-loop -- a retry must wait for the failed attempt
      message = await client.messages.create(call.request)
    } catch (err) {
      logProviderError(scope, err)
      throw new ApiError(`${scope}_failed`, 502, messages.unavailable)
    }
    logUsage(scope, message)

    if (message.stop_reason === 'refusal') {
      console.error(`[${scope}] refusal`, JSON.stringify(message.stop_details?.category ?? null))
      throw new ApiError('refused', 422, messages.refused)
    }
    if (message.stop_reason === 'max_tokens') {
      console.error(`[${scope}] stopped at max_tokens`)
      throw new ApiError(`${scope}_failed`, 502, messages.incomplete)
    }

    const block = message.content.find((b) => b.type === 'text' && typeof b.text === 'string')
    let problem = ''
    if (!block?.text) {
      problem = `no text block (${message.content.map((b) => b.type).join(',')})`
    } else {
      try {
        return call.parse(block.text)
      } catch (err) {
        problem = (err as Error).message
      }
    }
    console.error(`[${scope}] unusable output on attempt ${attempt}: ${problem}`)
    if (attempt >= call.attempts) {
      throw new ApiError(`${scope}_failed`, 502, messages.unreadable)
    }
  }
}
