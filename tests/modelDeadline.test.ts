import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  callModel,
  canRetryParse,
  FUNCTION_LIMIT_MS,
  MODEL_TIMEOUT_MS,
  modelRequest,
  sdkRetriesFor,
  SPEECH_BUDGET_MS,
  type MessagesClient,
  type RequestOptions,
} from '../server/services/model.ts'

const messages = { unavailable: 'u', refused: 'r', incomplete: 'i', unreadable: 'bad' }
const junk = { stop_reason: 'end_turn', content: [{ type: 'text', text: 'not json' }] }

function slowClient(takesMs: number) {
  const seen: Array<RequestOptions | undefined> = []
  const client: MessagesClient = {
    messages: {
      create: async (_params, options) => {
        seen.push(options)
        vi.advanceTimersByTime(takesMs)
        return junk
      },
    },
  }
  return { client, seen }
}

const call = (deadline = Date.now() + FUNCTION_LIMIT_MS) => ({
  scope: 'translate' as const,
  request: modelRequest('m', { system: '', user: '', schema: {}, answerTokens: 1 }),
  parse: (t: string): string => {
    JSON.parse(t)
    return t
  },
  attempts: 2,
  messages,
  deadline,
})

describe('model deadline', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('derives the retry rules from the constants', () => {
    expect(canRetryParse(MODEL_TIMEOUT_MS + SPEECH_BUDGET_MS)).toBe(true)
    expect(canRetryParse(MODEL_TIMEOUT_MS + SPEECH_BUDGET_MS - 1)).toBe(false)
    expect(sdkRetriesFor(FUNCTION_LIMIT_MS)).toBe(
      Math.max(
        0,
        Math.min(1, Math.floor((FUNCTION_LIMIT_MS - SPEECH_BUDGET_MS) / MODEL_TIMEOUT_MS) - 1),
      ),
    )
    expect(sdkRetriesFor(0)).toBe(0)
  })

  it('never lets timeouts plus the speech budget pass the function limit', () => {
    const worst = MODEL_TIMEOUT_MS * (1 + sdkRetriesFor(FUNCTION_LIMIT_MS)) + SPEECH_BUDGET_MS
    expect(worst).toBeLessThanOrEqual(FUNCTION_LIMIT_MS)
  })

  it('retries the parse when the first answer was quick', async () => {
    const { client, seen } = slowClient(1_000)
    await expect(callModel(client, call())).rejects.toThrow('bad')
    expect(seen).toHaveLength(2)
  })

  it('skips the parse retry when a slow first answer leaves too little time', async () => {
    const { client, seen } = slowClient(FUNCTION_LIMIT_MS - MODEL_TIMEOUT_MS - SPEECH_BUDGET_MS + 1)
    await expect(callModel(client, call())).rejects.toThrow('bad')
    expect(seen).toHaveLength(1)
  })

  it('caps the SDK retries to what the remaining time allows', async () => {
    const { client, seen } = slowClient(0)
    await expect(callModel(client, call(MODEL_TIMEOUT_MS + SPEECH_BUDGET_MS))).rejects.toThrow(
      'bad',
    )
    expect(seen[0]).toEqual({ timeout: MODEL_TIMEOUT_MS, maxRetries: 0 })
  })

  it('gives a call without speech its own time, inside the function limit', async () => {
    const { client, seen } = slowClient(14_000)
    await expect(callModel(client, { ...call(), timeoutMs: 50_000 })).rejects.toThrow('bad')
    expect(seen.map((o) => o?.timeout)).toEqual([50_000, FUNCTION_LIMIT_MS - 14_000])
  })
})
