#!/usr/bin/env node
// The AI grader scan: what an automated scorer could see of this entry, as records with a status.
//   pnpm grade                    repo checks plus the built dist with the mock layer (no network)
//   pnpm grade --live <url>       adds a fetch tier and a real-browser tier against a deployed URL;
//                                 a localhost URL is a dry run that uses the mock layer and spends nothing
//   pnpm grade --live <localhost url> --real   skips the mock layer, for a local app with a backend behind it
//   pnpm grade --live <url> --voice   also the voice path (fake media, one Transcribe presign)
//   pnpm grade --judge-pack       writes grade-out/judge/ for a model from another family, with the
//                                 first-screen pitch pack (first-screen-390.png, -1280.png and its prompt)
//   pnpm grade --judge bedrock --profile <p> [--judge-model <id>]   runs that pack on your machine (about 2 cents)
// Writes grade-out/report.json (one record per check), summary.md and meta.json. Exits 0 unless --strict.
import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { ROOT } from './lib/repo.mjs'
import { MANUAL, absoluteLinks, repoChecks, rec } from './grade/checks-repo.mjs'
import { secondRepoChecks } from './grade/checks-second.mjs'
import {
  BROWSER_IDS,
  browserTier,
  fetchTier,
  isLocalUrl,
  makeBudget,
  makeDeadline,
} from './grade/checks-page.mjs'

const OUT = `${ROOT}grade-out/`
const isMain = process.argv[1] === fileURLToPath(import.meta.url)
let cli
try {
  // Imported by the tests, the script has no command line of its own.
  cli = parseArgs({
    args: isMain ? process.argv.slice(2) : [],
    options: {
      live: { type: 'string' },
      real: { type: 'boolean' },
      voice: { type: 'boolean' },
      strict: { type: 'boolean' },
      'judge-pack': { type: 'boolean' },
      judge: { type: 'string' },
      profile: { type: 'string' },
      'judge-model': { type: 'string' },
    },
  }).values
} catch (err) {
  console.error(`${err.message}\nFor example: pnpm grade --live https://self-translate.amplify.app`)
  process.exit(2)
}
const liveUrl = cli.live?.replace(/\/$/, '')
const strict = Boolean(cli.strict)
const voice = Boolean(cli.voice)
const SOFT_MS = liveUrl ? 90_000 : 60_000
const HARD_MS = 110_000

const RANK = { FAIL: 5, WARN: 4, PASS: 3, SKIP: 2, INFO: 1, MANUAL: 0 }
const WEIGHT = { PASS: 1, WARN: 0.5, FAIL: 0 }
const GROUPS = {
  A: 'Reachability and gates',
  B: 'README and repo legibility',
  C: 'Live-app behaviour',
  D: 'AWS evidence',
  E: 'Accessibility, performance, SEO',
  F: 'Article and video readiness',
  G: 'Bias-aware writing',
  H: 'Second look',
}

/** One record per id: the worst status wins, and evidence from every source is kept. */
export function mergeById(records) {
  const byId = new Map()
  for (const r of records) {
    const prev = byId.get(r.id)
    if (!prev) {
      byId.set(r.id, r)
      continue
    }
    const [hi, lo] = RANK[r.status] > RANK[prev.status] ? [r, prev] : [prev, r]
    byId.set(r.id, {
      ...hi,
      evidence: [hi.evidence, lo.evidence].filter(Boolean).join(' | '),
    })
  }
  return [...byId.values()]
}

/** PASS counts 1, WARN 0.5, FAIL 0; SKIP, INFO and MANUAL are not scored. */
export function groupScores(records) {
  const out = {}
  for (const r of records) {
    const g = (out[r.group] ??= { score: 0, scored: 0, skipped: 0 })
    if (r.status === 'SKIP') g.skipped++
    else if (r.status in WEIGHT) {
      g.score += WEIGHT[r.status]
      g.scored++
    }
  }
  return out
}

const line = (r) =>
  `- **${r.id}** (${r.sourced ? 'sourced' : 'inferred'}) ${r.value || ''}${r.threshold ? ` (needs: ${r.threshold})` : ''}${r.evidence ? ` - ${r.evidence}` : ''}`

export function summarize(records, manual, meta) {
  const scores = groupScores(records)
  const lines = [
    '# AI grader scan',
    '',
    `Mode: ${meta.mode}. Run took ${meta.seconds} s. Score: PASS 1, WARN 0.5, FAIL 0; SKIP, INFO and MANUAL are unscored.`,
    '',
    '## Group scores',
    '',
  ]
  lines.push('| Group | Score | Skipped |', '| --- | --- | --- |')
  for (const g of Object.keys(GROUPS)) {
    const s = scores[g]
    if (s) lines.push(`| ${g}. ${GROUPS[g]} | ${s.score}/${s.scored} | ${s.skipped} |`)
  }
  for (const [title, status] of [
    ['Failing', 'FAIL'],
    ['Warning', 'WARN'],
    ['Skipped', 'SKIP'],
    ['Info', 'INFO'],
  ]) {
    const list = records.filter((r) => r.status === status)
    if (list.length) lines.push('', `## ${title} (${list.length})`, '', ...list.map(line))
  }
  lines.push(
    '',
    `## Passing (${records.filter((r) => r.status === 'PASS').length})`,
    '',
    records
      .filter((r) => r.status === 'PASS')
      .map((r) => r.id)
      .join(', '),
  )
  lines.push(
    '',
    '## Manual checks (unscored)',
    '',
    ...manual.map((r) => `- **${r.id}** ${r.evidence}`),
  )
  if (meta.spent)
    lines.push(
      '',
      '## Spend',
      '',
      `Live calls: ${JSON.stringify(meta.spent)} (limits ${JSON.stringify(meta.limits)}).`,
    )
  return lines.join('\n') + '\n'
}

function write(records, manual, meta) {
  mkdirSync(OUT, { recursive: true })
  writeFileSync(`${OUT}report.json`, JSON.stringify([...records, ...manual], null, 2) + '\n')
  writeFileSync(`${OUT}summary.md`, summarize(records, manual, meta))
  writeFileSync(`${OUT}meta.json`, JSON.stringify(meta, null, 2) + '\n')
}

/** Checks that already exist as scripts: the licence and README rules, and the secret scan. */
async function hackathonRecords() {
  const { checkLicense, checkReadme } = await import('./check-hackathon.mjs')
  const { scanRepo } = await import('./check-secrets.mjs')
  const license = checkLicense(readFileSync(`${ROOT}LICENSE`, 'utf8'))
  const readme = checkReadme(readFileSync(`${ROOT}README.md`, 'utf8'), { final: true })
  const secrets = scanRepo()
  return [
    rec(
      'A7',
      license.length ? 'FAIL' : 'PASS',
      license.length ? license.join('; ') : 'MIT license',
      'an OSI license file',
      'whether the repository is public is a manual check',
    ),
    rec(
      'B1',
      readme.problems.length ? 'FAIL' : 'PASS',
      readme.problems.length
        ? `${readme.problems.length} missing`
        : 'URL, run, architecture, costs, competition and hashtag',
      'the README has the URL, how to run, architecture, costs, competition name and hashtag',
      readme.problems.join('; '),
    ),
    rec(
      'B8',
      secrets.length ? 'FAIL' : 'PASS',
      `${secrets.length} findings`,
      'no secrets, account IDs or emails',
      secrets
        .slice(0, 3)
        .map((f) => `${f.file}:${f.line}`)
        .join(', '),
    ),
  ]
}

async function loadPlaywright() {
  if (process.env.GRADE_NO_BROWSER) return null
  const { available, chromium } = await import('../tests/visual/playwright.mjs')
  return available ? { chromium } : null
}

async function pageRecords({ url, deadline, budget }) {
  const dryRun = !url || (isLocalUrl(url) && !cli.real)
  let preview = null
  let base = url
  if (!url) {
    if (!existsSync(`${ROOT}dist/index.html`)) {
      return [...BROWSER_IDS, 'C5'].map((id) =>
        rec(id, 'SKIP', '', '', 'dist/ is missing: run pnpm run build first'),
      )
    }
    const { freePort, startPreview } = await import('../tests/visual/preview.mjs')
    preview = await startPreview(await freePort())
    base = preview.base
  }
  process.env.VISUAL_BASE_URL = base
  try {
    const links = absoluteLinks(
      ['README.md', 'docs/article.md']
        .filter((f) => existsSync(`${ROOT}${f}`))
        .map((f) => readFileSync(`${ROOT}${f}`, 'utf8'))
        .join('\n'),
    ).filter((u) => !/localhost|example\.com|127\.0\.0\.1/.test(u))
    const records = await fetchTier({
      base,
      links,
      dryRun,
      deadline,
      readme: readFileSync(`${ROOT}README.md`, 'utf8'),
      budget,
    })
    records.push(
      ...(await browserTier({
        base,
        mocked: dryRun,
        live: !dryRun,
        voice,
        deadline,
        playwright: await loadPlaywright(),
        budget,
      })),
    )
    return records
  } finally {
    preview?.stop()
  }
}

async function judgePack() {
  const dir = `${OUT}judge/`
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(`${dir}screens`, { recursive: true })
  copyFileSync(`${ROOT}scripts/grade/judge-prompt.md`, `${dir}prompt.md`)
  copyFileSync(`${ROOT}scripts/grade/first-screen-prompt.md`, `${dir}first-screen-prompt.md`)
  copyFileSync(`${ROOT}README.md`, `${dir}README.md`)
  copyFileSync(`${ROOT}docs/article.md`, `${dir}article.md`)
  const playwright = await loadPlaywright()
  if (!playwright || !existsSync(`${ROOT}dist/index.html`)) {
    console.log(
      'judge pack: prompt, README and article written; no screenshots (needs Playwright and dist/).',
    )
    return dir
  }
  const { freePort, startPreview } = await import('../tests/visual/preview.mjs')
  const preview = await startPreview(await freePort())
  process.env.VISUAL_BASE_URL = preview.base
  try {
    const { makeEnv } = await import('../tests/visual/mocks.mjs')
    const { STATES } = await import('../tests/visual/axe.mjs')
    const browser = await playwright.chromium.launch({
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    })
    // H2: the first screen alone, at phone and desktop width, for the one-sentence question.
    for (const [w, h] of [
      [390, 844],
      [1280, 800],
    ]) {
      const first = await makeEnv({ browser, scheme: 'light', w, h })
      try {
        await first.go('/')
        await first.page.screenshot({ path: `${dir}first-screen-${w}.png` })
      } finally {
        await first.close()
      }
    }
    const e = await makeEnv({ browser, scheme: 'light', w: 390, h: 844 })
    try {
      let n = 1
      for (const [name, open] of STATES) {
        await open(e)
        await e.page.screenshot({
          path: `${dir}screens/${String(n++).padStart(2, '0')}-${name}.png`,
        })
      }
    } finally {
      await browser.close()
    }
  } finally {
    preview.stop()
  }
  console.log(`judge pack written to ${dir}`)
  return dir
}

/** One `aws bedrock-runtime converse` call; writes the answer to `out` and prints it. Returns an exit code. */
function converse({ dir, profile, modelId, content, out }) {
  const messages = `${dir}messages.json`
  writeFileSync(messages, JSON.stringify([{ role: 'user', content }]))
  const res = spawnSync(
    'aws',
    [
      'bedrock-runtime',
      'converse',
      '--profile',
      profile,
      '--model-id',
      modelId,
      '--messages',
      `file://${messages}`,
      '--output',
      'json',
    ],
    { encoding: 'utf8', maxBuffer: 1 << 26 },
  )
  rmSync(messages, { force: true })
  if (res.status !== 0) {
    console.error(res.stderr.split('\n').slice(0, 3).join('\n'))
    return 1
  }
  const answer = JSON.parse(res.stdout)
    .output.message.content.map((c) => c.text ?? '')
    .join('')
  writeFileSync(`${dir}${out}`, answer + '\n')
  console.log(answer)
  return 0
}

const png = (file) => ({
  image: { format: 'png', source: { bytes: readFileSync(file).toString('base64') } },
})

/** Runs the pack on the owner's machine: the full judge (about 2 cents), then the first-screen question. Not run by verify or CI. */
function judgeOnBedrock(dir, profile, modelId) {
  const text = ['prompt', 'README', 'article']
    .map(
      (f) =>
        `## ${f}\n\n${readFileSync(`${dir}${f === 'prompt' ? 'prompt.md' : f + '.md'}`, 'utf8')}`,
    )
    .join('\n\n')
  const shots = existsSync(`${dir}screens`) ? readdirSync(`${dir}screens`).toSorted() : []
  const full = converse({
    dir,
    profile,
    modelId,
    content: [{ text }, ...shots.map((f) => png(`${dir}screens/${f}`))],
    out: 'result.md',
  })
  const first = ['390', '1280'].map((w) => `${dir}first-screen-${w}.png`).filter(existsSync)
  if (first.length === 0) return full
  const second = converse({
    dir,
    profile,
    modelId,
    content: [{ text: readFileSync(`${dir}first-screen-prompt.md`, 'utf8') }, ...first.map(png)],
    out: 'first-screen-result.md',
  })
  return full || second
}
async function main() {
  if (cli['judge-pack'] || cli.judge !== undefined) {
    const dir = await judgePack()
    if (cli.judge !== undefined) {
      if (cli.judge !== 'bedrock' || !cli.profile) {
        console.error(
          'usage: pnpm grade --judge bedrock --profile <aws-profile> [--judge-model <id>]',
        )
        process.exit(2)
      }
      process.exit(
        judgeOnBedrock(
          dir,
          cli.profile,
          cli['judge-model'] ?? 'us.anthropic.claude-haiku-4-5-20251001-v1:0',
        ),
      )
    }
    return
  }
  const deadline = makeDeadline(SOFT_MS, HARD_MS)
  // The mocked voice path (local and dry runs) opens a third example; a real live run does so only with --voice.
  const budget = makeBudget({
    voice,
    withVoicePath: voice || !liveUrl || (isLocalUrl(liveUrl) && !cli.real),
  })
  let mode = 'local (repo checks and the mocked dist)'
  if (liveUrl) {
    mode =
      isLocalUrl(liveUrl) && !cli.real
        ? `dry run against ${liveUrl} (mock layer, no spend)`
        : `live ${liveUrl}${voice ? ' with voice' : ''}`
  }
  const records = []
  const finish = () => {
    const merged = mergeById(records)
    const meta = {
      mode,
      seconds: +(deadline.elapsed() / 1000).toFixed(1),
      spent: liveUrl ? budget.used : undefined,
      limits: liveUrl ? budget.max : undefined,
    }
    write(merged, MANUAL, meta)
    const scores = groupScores(merged)
    console.log(`grade (${mode}) in ${meta.seconds} s`)
    for (const g of Object.keys(GROUPS))
      if (scores[g]) console.log(`  ${g}. ${GROUPS[g]}: ${scores[g].score}/${scores[g].scored}`)
    const bad = merged.filter((r) => r.status === 'FAIL')
    console.log(
      `  ${bad.length} failing, ${merged.filter((r) => r.status === 'WARN').length} warning, ${merged.filter((r) => r.status === 'SKIP').length} skipped; see grade-out/summary.md`,
    )
    return bad.length
  }
  const hard = setTimeout(() => {
    records.push(
      rec(
        'A1',
        'FAIL',
        '',
        '',
        `hard timeout of ${HARD_MS / 1000} s reached; the report is partial`,
      ),
    )
    finish()
    process.exit(strict ? 1 : 0)
  }, HARD_MS)
  hard.unref()
  records.push(
    ...repoChecks(ROOT),
    ...(await secondRepoChecks(ROOT)),
    ...(await hackathonRecords()),
  )
  records.push(...(await pageRecords({ url: liveUrl, deadline, budget })))
  const failures = finish()
  process.exit(strict && failures ? 1 : 0)
}

if (isMain) await main()
