import { ApiError, logProviderError } from '../errors.ts'

/** The slice of the Anthropic SDK that the services use, so tests can inject a fake. */
export interface MessagesClient {
  messages: {
    create(params: Record<string, unknown>, options?: RequestOptions): Promise<MessageLike>
  }
}

/** Per-request overrides the Anthropic SDK accepts as its second argument. */
export interface RequestOptions {
  timeout?: number
  maxRetries?: number
}

/** Platform limit on one function invocation. */
export const FUNCTION_LIMIT_MS = 60_000
/** Time for one SDK request before it is abandoned. */
export const MODEL_TIMEOUT_MS = 20_000
/** Most SDK-level retries per request, before the deadline trims them. */
export const MODEL_MAX_RETRIES = 1
/** Time kept back for the Polly call that follows a translation. */
export const SPEECH_BUDGET_MS = 25_000

/** Whether a second parse attempt still leaves one full model call and the speech budget. */
export function canRetryParse(remainingMs: number): boolean {
  return remainingMs >= MODEL_TIMEOUT_MS + SPEECH_BUDGET_MS
}

/** SDK retries that fit after the first try, with the speech budget kept back. */
export function sdkRetriesFor(remainingMs: number): number {
  const tries = Math.floor((remainingMs - SPEECH_BUDGET_MS) / MODEL_TIMEOUT_MS)
  return Math.max(0, Math.min(MODEL_MAX_RETRIES, tries - 1))
}

/** The model's text as a JSON object; anything else is an unusable output. */
export function parseJsonObject(text: string): Record<string, unknown> {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('model output is not valid JSON')
  }
  if (typeof raw !== 'object' || raw === null) throw new Error('model output is not an object')
  return raw as Record<string, unknown>
}

/** Claude 4.5 models reject `effort` and do not think unless asked; later ones think by default. */
export function supportsEffort(modelId: string): boolean {
  return !/claude-(haiku|sonnet|opus)-4-5/.test(modelId)
}

/** Tokens kept for thinking, which counts against max_tokens and would otherwise cut the answer off. */
export const THINKING_TOKENS = 2000

/** One request for a JSON answer of at most `answerTokens`, with room to think on models that do. */
export function modelRequest(
  modelId: string,
  spec: { system: string; user: string; schema: object; answerTokens: number },
) {
  const thinks = supportsEffort(modelId)
  return {
    model: modelId,
    max_tokens: spec.answerTokens + (thinks ? THINKING_TOKENS : 0),
    system: spec.system,
    messages: [{ role: 'user', content: spec.user }],
    output_config: {
      ...(thinks ? { effort: 'low' } : {}),
      format: { type: 'json_schema', schema: spec.schema },
    },
  }
}

export interface MessageLike {
  stop_reason: string | null
  content: Array<{ type: string; text?: string }>
  stop_details?: { category?: string | null; explanation?: string | null } | null
  usage?: { input_tokens?: number; output_tokens?: number } | null
}

interface ModelCall<T> {
  /** Log prefix and the stem of the error code. */
  scope: 'translate' | 'check' | 'proof'
  request: ReturnType<typeof modelRequest>
  parse(text: string): T
  /** Parse failures are retried until this many attempts have been made. */
  attempts: number
  /** Time for one request; defaults to what leaves room for the speech that follows. */
  timeoutMs?: number
  /** Epoch ms by which the whole function must finish; defaults to the limit from now. */
  deadline?: number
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

/** Retries only when the output cannot be parsed and the deadline leaves room; provider errors and refusals are final. */
export async function callModel<T>(client: MessagesClient, call: ModelCall<T>): Promise<T> {
  const { scope, messages } = call
  const deadline = call.deadline ?? Date.now() + FUNCTION_LIMIT_MS
  for (let attempt = 1; ; attempt++) {
    let message: MessageLike
    try {
      // oxlint-disable-next-line eslint/no-await-in-loop -- a retry must wait for the failed attempt
      message = await client.messages.create(call.request, {
        timeout: Math.min(
          call.timeoutMs ?? MODEL_TIMEOUT_MS,
          Math.max(1000, deadline - Date.now()),
        ),
        maxRetries: sdkRetriesFor(deadline - Date.now()),
      })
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
    if (attempt >= call.attempts || !canRetryParse(deadline - Date.now())) {
      throw new ApiError(`${scope}_failed`, 502, messages.unreadable)
    }
  }
}
