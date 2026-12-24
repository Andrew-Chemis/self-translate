// Repo-side checks for the AI grader scan (see docs/deploy.md). Each check is a pure function over
// text, and returns records: {id, group, sourced, status, value, threshold, evidence}.
// status is PASS, WARN, FAIL, SKIP, INFO or MANUAL. `sourced` is true when the check comes from a
// published rule rather than from inference about the grader.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Checks that come from a published rule; every other check is inferred. */
const SOURCED = new Set(['A1', 'A2', 'A6', 'A7', 'B1', 'B6', 'F1', 'F2', 'F3', 'F6'])

export const rec = (id, status, value, threshold, evidence = '') => ({
  id,
  group: id[0],
  sourced: SOURCED.has(id),
  status,
  value,
  threshold,
  evidence,
})
/** WARN when the condition holds, else FAIL. */
const warnOr = (warn) => (warn ? 'WARN' : 'FAIL')
/** WARN when the condition holds, else PASS. */
const passOrWarn = (warn) => (warn ? 'WARN' : 'PASS')
const verdict = (id, ok, value, threshold, evidence) =>
  rec(id, ok ? 'PASS' : 'FAIL', value, threshold, evidence)

/** Words in a text: tokens with a letter or digit, so table pipes and rules do not count. */
export const wordCount = (text) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
export const stripFences = (md) => md.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, '')
const stripTags = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ')

function attrs(tag) {
  const out = {}
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g))
    out[m[1].toLowerCase()] = m[3] ?? m[4]
  return out
}
const tagsOf = (html, name) =>
  [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gis'))].map((m) => attrs(m[0]))
const meta = (html, key, value) =>
  tagsOf(html, 'meta')
    .find((a) => a[key]?.toLowerCase() === value)
    ?.content?.trim() ?? ''

export const SERVICE_NAMES = ['Amplify', 'Bedrock', 'Polly', 'Transcribe']

/** A3 and E3: what a fetch without JavaScript sees in the raw HTML. */
export function checkHtmlMeta(html) {
  const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? '').trim()
  const description = meta(html, 'name', 'description')
  const noscript = [...html.matchAll(/<noscript>([\s\S]*?)<\/noscript>/gi)]
    .map((m) => stripTags(m[1]))
    .join(' ')
  const words = wordCount(noscript)
  const missing = SERVICE_NAMES.filter((s) => !new RegExp(s, 'i').test(noscript))
  const problems = []
  if (title.length <= 20) problems.push(`title is ${title.length} chars`)
  if (description.length < 80 || description.length > 160)
    problems.push(`description is ${description.length} chars`)
  if (words < 80) problems.push(`noscript has ${words} words`)
  if (missing.length) problems.push(`noscript does not name ${missing.join(', ')}`)
  const a3 = verdict(
    'A3',
    problems.length === 0,
    `title ${title.length}, description ${description.length}, noscript ${words} words`,
    'title over 20; description 80 to 160; noscript 80+ words naming the 4 services',
    problems.join('; '),
  )

  const lacking = []
  if (!/<html[^>]*\slang="[a-z-]+"/i.test(html)) lacking.push('lang')
  if (!meta(html, 'name', 'viewport')) lacking.push('viewport')
  for (const p of ['og:title', 'og:description', 'og:image', 'og:url'])
    if (!meta(html, 'property', p)) lacking.push(p)
  if (!tagsOf(html, 'link').some((a) => a.rel === 'canonical' && a.href)) lacking.push('canonical')
  const e3 = verdict(
    'E3',
    lacking.length === 0,
    lacking.length ? `missing ${lacking.join(', ')}` : 'all present',
    'lang, viewport, og:title, og:description, og:image, og:url, canonical',
    lacking.length ? `missing: ${lacking.join(', ')}` : '',
  )
  return [a3, e3]
}

/** The README text before its second heading and after the H1. */
const intro = (md) => md.replace(/^# .*\n/, '').split(/^## /m)[0]

export function checkReadmeText(readme) {
  const out = []
  const words = wordCount(stripFences(readme))
  out.push(verdict('G1', words <= 800, words, '800 words or fewer, code fences excluded', ''))
  const todo = readme.match(/\b(TBD|TODO)\b/)
  out.push(
    verdict(
      'G2',
      !todo,
      todo ? todo[0] : 'none',
      'no TBD or TODO in the README',
      todo ? 'found in README.md' : '',
    ),
  )
  out.push(
    verdict('G4', /^#{2,3} .*known limits/im.test(readme), '', 'a "Known limits" heading', ''),
  )
  const first = intro(readme).split(/\s+/).filter(Boolean).slice(0, 120).join(' ')
  const has = {
    problem: /(cannot|can't|struggle|hard to|nobody|no one|never|still)\b/i.test(first),
    solution: /(say or type|translate|hear it back|hear it)/i.test(first),
    audience: /(learners|learning|for those|for people|students)/i.test(first),
  }
  const lacking = Object.keys(has).filter((k) => !has[k])
  out.push(
    verdict(
      'B3',
      lacking.length === 0,
      lacking.length ? `lacks ${lacking.join(', ')}` : 'problem, solution, audience',
      'all three in the first 120 words before the first heading',
      '',
    ),
  )
  const run = readme.match(/^#{2,3} .*(run|local development|getting started).*$/im)
  const after = run ? readme.slice(run.index) : ''
  const fence = after.match(/```(?:bash|sh|shell)?[^\n]*\n([\s\S]*?)```/)
  const commands = fence
    ? fence[1]
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#')).length
    : 0
  out.push(
    verdict(
      'B5',
      fence !== null && commands > 0 && commands <= 5,
      fence ? `${commands} commands` : 'no run section or fence',
      '5 commands or fewer in the first bash fence',
      '',
    ),
  )
  return out
}

const SERVICES = [
  ['transcribe', /transcribe/i, /transcribestreaming\./i],
  ['bedrock', /bedrock/i, /@anthropic-ai\/bedrock-sdk|@aws-sdk\/client-bedrock/],
  ['polly', /polly/i, /@aws-sdk\/client-polly/],
  ['amplify', /amplify/i, /@aws-amplifygen3\//],
]

/** Services whose client or endpoint a source file uses. */
function importedServices(sources) {
  const found = new Set()
  for (const text of sources) {
    for (const [key, , used] of SERVICES) if (used.test(text)) found.add(key)
    for (const m of text.matchAll(/@aws-sdk\/client-([a-z0-9-]+)/g))
      if (!SERVICES.some(([k]) => k === m[1])) found.add(m[1])
  }
  return found
}

/** Rows of the first markdown table whose header starts with "Service". */
function serviceTable(md) {
  const lines = md.split('\n')
  const start = lines.findIndex((l) => /^\|\s*Service\s*\|/i.test(l))
  if (start < 0) return null
  const header = lines[start]
    .split('|')
    .slice(1, -1)
    .map((c) => c.trim().toLowerCase())
  const rows = []
  for (const l of lines.slice(start + 2)) {
    if (!l.startsWith('|')) break
    rows.push(
      l
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim()),
    )
  }
  return { header, rows }
}

export const keyOf = (name) => SERVICES.find(([, re]) => re.test(name))?.[0] ?? name.toLowerCase()

export function claimedServices(md) {
  const t = serviceTable(md)
  return new Set((t?.rows ?? []).map((r) => keyOf(r[0] ?? '')))
}

export function aboutServices(html) {
  const rows = [...html.matchAll(/<tr>\s*<td>([\s\S]*?)<\/td>/gi)].map((m) =>
    stripTags(m[1]).trim(),
  )
  return new Set(rows.map(keyOf))
}

const same = (a, b) => a.size === b.size && [...a].every((x) => b.has(x))

const lackingServices = (text) => SERVICE_NAMES.filter((s) => !new RegExp(s, 'i').test(text))

/** B2, D5, D1 and D4: the README table against the imports and the About page. */
export function checkServices({ readme, about, sources, root = '.' }) {
  const claimed = claimedServices(readme)
  const imported = importedServices(sources)
  const table = serviceTable(readme)
  const out = []
  const unclaimed = [...imported].filter((s) => !claimed.has(s))
  const missingCols = ['service', 'role', 'file', 'route'].filter((c) => !table?.header.includes(c))
  const fileCol = table?.header.indexOf('file') ?? -1
  const gone = []
  if (fileCol >= 0)
    for (const r of table.rows)
      for (const f of r[fileCol].match(/`([^`]+)`/g) ?? [])
        if (!existsSync(join(root, f.replaceAll('`', '')))) gone.push(f)
  const b2Problems = [
    ...(table ? [] : ['no service table']),
    ...(missingCols.length ? [`columns missing: ${missingCols.join(', ')}`] : []),
    ...(unclaimed.length ? [`imported but not in the table: ${unclaimed.join(', ')}`] : []),
    ...(gone.length ? [`files that do not exist: ${gone.join(', ')}`] : []),
  ]
  out.push(
    verdict(
      'B2',
      b2Problems.length === 0,
      `${claimed.size} services in the table`,
      'every service imported is claimed, with role, file and route',
      b2Problems.join('; '),
    ),
  )
  const extra = [...claimed].filter((s) => !imported.has(s))
  out.push(
    verdict(
      'D5',
      extra.length === 0,
      extra.length ? `not imported: ${extra.join(', ')}` : 'all imported',
      'every service claimed is imported in the code',
      '',
    ),
  )
  const lacking = [
    ...lackingServices(readme).map((s) => `README lacks ${s}`),
    ...lackingServices(about).map((s) => `About lacks ${s}`),
  ]
  out.push(
    verdict(
      'D1',
      lacking.length === 0,
      lacking.length ? lacking.join(', ') : 'named in both',
      'Amplify, Bedrock, Polly and Transcribe named in the README and About',
      '',
    ),
  )
  const aboutSet = aboutServices(about)
  out.push(
    verdict(
      'D4',
      same(aboutSet, claimed),
      `About ${[...aboutSet].toSorted().join(', ')}; README ${[...claimed].toSorted().join(', ')}`,
      'the About service list matches the README table',
      '',
    ),
  )
  return out
}

/** Relative links and images in a Markdown file that point at nothing. */
function brokenRelativeLinks(md, dir) {
  const bad = []
  for (const m of md.matchAll(/!?\[[^\]]*\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/g)) {
    const target = (m[1] ?? m[2]).split('#')[0]
    if (!target || /^([a-z]+:|\/\/|#)/i.test(target)) continue
    if (!existsSync(join(dir, target))) bad.push(target)
  }
  return bad
}

/** Files the owner generates after the redesign; the README may link them before they exist (H10 reports them). */
const PENDING_ARTIFACTS = new Set(['docs/media/demo.gif'])

export function absoluteLinks(md) {
  return [
    ...new Set(
      [...md.matchAll(/https?:\/\/[^\s)<>"'`]+/g)].map((m) => m[0].replace(/[.,;]+$/, '')),
    ),
  ]
}

const ARTICLE_URLS = [
  'https://self-translate.amplify.app',
  'https://github.com/Andrew-Chemis/self-translate',
]

/** F1, F2, F5, F6 and the article half of G2. */
export function checkArticle(md) {
  const out = []
  const body = stripFences(md)
  const words = wordCount(body)
  const costHeading = /^#{1,4} .*cost/im.test(md)
  out.push(
    verdict(
      'F1',
      words >= 500 && costHeading,
      `${words} words${costHeading ? ', cost heading' : ', no cost heading'}`,
      '500+ words and a cost heading',
      '',
    ),
  )
  const tags = [...md.matchAll(/(?<![\w#&/])#([A-Za-z][\w]*(?:-[\w]+)+)/g)].map((m) => m[1])
  out.push(
    verdict(
      'F2',
      tags.length === 1 && tags[0] === 'daily-life-enhancement',
      tags.length ? tags.map((t) => `#${t}`).join(' ') : 'none',
      'exactly one category tag, #daily-life-enhancement',
      '',
    ),
  )
  const missing = ARTICLE_URLS.filter((u) => !md.includes(u))
  out.push(
    verdict(
      'F5',
      missing.length === 0,
      missing.length ? `missing ${missing.join(', ')}` : 'both linked',
      'links to the app and the repo',
      '',
    ),
  )
  const sections = md.split(/^(?=## )/m)
  const process = sections.find((s) => /^## .*(process|built it|agent)/i.test(s))
  const pw = process ? wordCount(process.replace(/^## .*\n/, '')) : 0
  const named = process ? /Claude Code|coding agent/i.test(process) : false
  out.push(
    verdict(
      'F6',
      pw >= 150 && named,
      process
        ? `${pw} words${named ? ', names the agent' : ', does not name the agent'}`
        : 'no process section',
      'a process section of 150+ words that names the agent',
      '',
    ),
  )
  const todos = md.split('\n').filter((l) => /\b(TBD|TODO)\b/.test(l))
  const onlyVideo = todos.length > 0 && todos.every((l) => /video/i.test(l))
  out.push(
    rec(
      'G2a',
      todos.length === 0 ? 'PASS' : warnOr(onlyVideo),
      todos.length ? `${todos.length} line(s)` : 'none',
      'no TBD or TODO in the article',
      onlyVideo ? 'owner action: the demo video link' : todos.join(' | '),
    ),
  )
  return out
}

const sec = (h, m, s, ms) => +h * 3600 + +m * 60 + +s + +ms / 1000

/** The last cue's end time in seconds, and the text of the first cue. */
export function parseSrt(srt) {
  const cues = [
    ...srt.matchAll(
      /(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)\s*\n([\s\S]*?)(?:\n\n|\n*$)/g,
    ),
  ]
  return cues.map((c) => ({
    start: sec(c[1], c[2], c[3], c[4]),
    end: sec(c[5], c[6], c[7], c[8]),
    text: c[9].replace(/\s+/g, ' ').trim(),
  }))
}

/** The video opens on its hook, so the competition is named within this many seconds. */
const OPENING_SECONDS = 15

/** F3 (the part a file can show) and F4. */
export function checkVideoFiles({ srt, description }) {
  const out = []
  const cues = srt ? parseSrt(srt) : []
  const last = cues.at(-1)?.end ?? 0
  const opening = cues
    .filter((c) => c.start < OPENING_SECONDS)
    .map((c) => c.text)
    .join(' ')
  const hashtagFirst = /^\s*#AWSAmplifyCompetition\b/.test(description ?? '')
  const problems = []
  if (!cues.length) problems.push('no captions')
  else {
    if (last >= 180) problems.push(`last cue ends at ${last.toFixed(0)} s`)
    if (!/Amplify Your Ideas/.test(opening))
      problems.push(`no "Amplify Your Ideas" in the first ${OPENING_SECONDS} s`)
  }
  if (!hashtagFirst) problems.push('description does not start with #AWSAmplifyCompetition')
  out.push(
    verdict(
      'F3',
      problems.length === 0,
      cues.length ? `${cues.length} cues, ends ${last.toFixed(0)} s` : 'no captions',
      'last cue before 3:00; "Amplify Your Ideas" in the first 15 s; the hashtag first',
      problems.join('; '),
    ),
  )
  const todo = /\b(TBD|TODO)\b/.test(description ?? '')
  out.push(
    rec(
      'F4',
      cues.length === 0 || !description ? 'FAIL' : passOrWarn(todo),
      cues.length ? `${cues.length} cues` : 'none',
      'captions and a description exist',
      todo ? 'owner action: description still has a TODO link' : '',
    ),
  )
  return out
}

/** The files a source scan reads: app code, not tests. */
function sourceFiles(root) {
  const out = []
  const walk = (dir) => {
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`
      if (e.isDirectory()) walk(p)
      else if (/\.(ts|tsx)$/.test(e.name)) out.push(p)
    }
  }
  for (const d of ['server', 'src', 'shared']) walk(d)
  return out
}

const read = (root, f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : null)

/** Every repo-side record except the ones that need check-hackathon or the secret scan (see grade.mjs). */
export function repoChecks(root) {
  const readme = read(root, 'README.md') ?? ''
  const article = read(root, 'docs/article.md')
  const about = read(root, 'public/about.html') ?? ''
  const out = []
  out.push(...checkHtmlMeta(read(root, 'index.html') ?? ''))
  out.push(...checkReadmeText(readme))
  out.push(
    ...checkServices({ readme, about, sources: sourceFiles(root).map((f) => read(root, f)), root }),
  )
  const broken = [
    ...brokenRelativeLinks(readme, root).filter((t) => !PENDING_ARTIFACTS.has(t)),
    ...(article
      ? brokenRelativeLinks(article, join(root, 'docs'))
      : ['docs/article.md is missing']),
  ]
  out.push(
    verdict(
      'B4',
      broken.length === 0,
      `${broken.length} broken`,
      '0 broken relative links',
      broken.join(', '),
    ),
  )
  out.push(
    ...(article
      ? checkArticle(article)
      : [rec('F1', 'FAIL', 'no article', 'docs/article.md exists')]),
  )
  out.push(
    ...checkVideoFiles({
      srt: read(root, 'docs/video/captions.srt'),
      description: read(root, 'docs/video/description.txt'),
    }),
  )
  const evidence = read(root, 'docs/agent-evidence/aws-amplify-skill.txt')
  out.push(
    rec(
      'B6',
      evidence && /aws-amplify/i.test(evidence) ? 'PASS' : 'FAIL',
      evidence ? 'file present' : 'no log committed',
      'docs/agent-evidence/aws-amplify-skill.txt names the aws-amplify skill',
      evidence ? '' : 'owner action: see docs/agent-evidence/README.md',
    ),
  )
  const workflows = existsSync(join(root, '.github/workflows/ci.yml'))
  const tests =
    existsSync(join(root, 'tests')) &&
    readdirSync(join(root, 'tests')).some((f) => /\.test\./.test(f))
  out.push(
    verdict(
      'B7',
      workflows && tests,
      `ci.yml ${workflows ? 'yes' : 'no'}, tests ${tests ? 'yes' : 'no'}`,
      'ci.yml and tests/ present',
      '',
    ),
  )
  const manifest = existsSync(join(root, '.amplify/deployment-manifest.json'))
  const jsonc = existsSync(join(root, 'amplify.jsonc'))
  out.push(
    rec(
      'D3',
      jsonc && manifest ? 'PASS' : warnOr(jsonc),
      `amplify.jsonc ${jsonc ? 'yes' : 'no'}, manifest ${manifest ? 'yes' : 'no'}`,
      'amplify.jsonc and .amplify/deployment-manifest.json exist',
      manifest ? '' : 'run pnpm run package to produce the manifest',
    ),
  )
  return out
}

export const MANUAL = [
  ['A7', 'The repository is public (the license file is checked automatically)'],
  ['F3', 'The video says the competition name aloud and runs under 3 minutes'],
  [
    'G3',
    'A model from another family scores the README and article about the same (use --judge-pack)',
  ],
  ['C3', 'Audio works on a real phone'],
  ['E2', 'One PageSpeed run on the public URL after the final deploy'],
].map(([id, note]) => rec(id, 'MANUAL', '', '', note))
