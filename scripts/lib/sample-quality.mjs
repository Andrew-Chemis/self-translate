// docs/sample-quality.md: the verdict the meaning check gives each warmed example's own natural text.
export const SAMPLE_QUALITY_FILE = 'docs/sample-quality.md'
const HEADER = ['Language', 'Id', 'English', 'Natural', 'Verdict', 'Back-translation', 'Checked']

const cell = (s) =>
  String(s ?? '')
    .replace(/\|/g, '/')
    .replace(/\s+/g, ' ')
    .trim()

/** Rows of one run or several, newest check per language and id wins. */
export function mergeRows(previous, fresh) {
  const byKey = new Map()
  for (const r of [...previous, ...fresh]) byKey.set(`${r.lang}:${r.id}`, r)
  return [...byKey.values()]
}

export const flagged = (rows) => rows.filter((r) => r.verdict !== 'correct')

export function renderSampleQuality({ date, url, modelId, rows, total }) {
  const bad = flagged(rows)
  return [
    '# Sample phrase quality',
    '',
    `Run date: ${date}`,
    '',
    `App: ${url}. Model: ${modelId ?? 'unknown'}. ${rows.length} of ${total} examples checked.`,
    '',
    'Each warmed sample example (every sample phrase, each language) has its natural text submitted to the Say it meaning check as the learner answer against the English. A verdict other than `correct` means the cached example may teach a wrong or odd sentence, so read it and fix the phrase or the prompt. The check is the model back-translating, so `correct` is consistency and not proof of naturalness. The anonymous check cap is 30 a day per IP, so a full pass takes several runs; the table keeps the newest check per example and `Checked` is its date.',
    '',
    '## Flagged',
    '',
    bad.length === 0
      ? 'None.'
      : bad
          .map((r) => `- ${r.lang} ${r.id}: ${r.verdict}, "${r.natural}" read back as "${r.back}"`)
          .join('\n'),
    '',
    '## Results',
    '',
    `| ${HEADER.join(' | ')} |`,
    `| ${HEADER.map(() => '---').join(' | ')} |`,
    ...rows.map(
      (r) =>
        `| ${[r.lang, r.id, r.english, r.natural, r.verdict, r.back, r.date].map(cell).join(' | ')} |`,
    ),
    '',
  ].join('\n')
}

/** The Run date and result rows of a rendered file; unreadable text gives no date and no rows. */
export function parseSampleQuality(text) {
  const runDate = /^Run date:\s*(\d{4}-\d{2}-\d{2})/m.exec(text ?? '')?.[1] ?? null
  const section = (text ?? '').split(/^## Results$/m)[1] ?? ''
  const rows = []
  for (const line of section.split('\n')) {
    if (!line.startsWith('|')) continue
    const cells = line
      .slice(1, line.lastIndexOf('|'))
      .split('|')
      .map((c) => c.trim())
    if (cells.length !== HEADER.length || cells[0] === HEADER[0] || /^-+$/.test(cells[0])) continue
    const [lang, id, english, natural, verdict, back, date] = cells
    rows.push({ lang, id, english, natural, verdict, back, date })
  }
  return { runDate, rows }
}
