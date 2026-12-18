import { describe, expect, it } from 'vitest'
import type { PhraseResult } from '../shared/types.ts'
import {
  replaceResult,
  resultFor,
  sentenceToTranslate,
  withResult,
} from '../src/lib/langResults.ts'

const res = (lang: string, mp3 = 'a'): PhraseResult =>
  ({ target_lang: lang, audio_mp3: mp3 }) as PhraseResult

describe('per-language results', () => {
  it('keeps one result per language for the same sentence', () => {
    const ja = withResult(null, 'Hello.', res('ja'))
    const both = withResult(ja, 'Hello.', res('es'))
    expect(resultFor(both, 'ja')?.target_lang).toBe('ja')
    expect(resultFor(both, 'es')?.target_lang).toBe('es')
  })

  it('drops the old languages when the sentence changes', () => {
    const ja = withResult(null, 'Hello.', res('ja'))
    const next = withResult(ja, 'Bye.', res('es'))
    expect(resultFor(next, 'ja')).toBeNull()
  })

  it('never returns a result whose language differs from the one asked for', () => {
    const bad = { text: 'Hi.', results: { es: res('ja') } }
    expect(resultFor(bad, 'es')).toBeNull()
  })

  it('asks for a translation only for an unedited sentence with no result in the language', () => {
    const ja = withResult(null, 'Hello.', res('ja'))
    expect(sentenceToTranslate('Hello. ', 'es', ja)).toBe('Hello.')
    expect(sentenceToTranslate('Hello.', 'ja', ja)).toBeNull()
    expect(sentenceToTranslate('Hello there.', 'es', ja)).toBeNull()
    expect(sentenceToTranslate('Hello.', 'es', null)).toBeNull()
  })

  it('replaces a result only where one exists', () => {
    const ja = withResult(null, 'Hello.', res('ja'))
    expect(resultFor(replaceResult(ja, res('ja', 'b')), 'ja')?.audio_mp3).toBe('b')
    expect(replaceResult(ja, res('es'))).toBe(ja)
  })
})
