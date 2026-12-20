// The honesty wording lint: the app shows the words a speech engine heard, never a pronunciation grade.
// Copy that claims otherwise is a defect. See docs/deploy.md ("Honesty wording lint", check H20).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const PERCENT = String.raw`(?:\d+(?:\.\d+)?|\{\w*[Pp]ercent\w*\})\s*%`
const HEARD = String.raw`(?:recogni[sz]ed|heard)`

/** Each rule names a claim; `re` matches it on one line. */
const RULES = [
  { id: 'pronunciation-score', re: /\bpronunciation\s+(?:score|grade|rating|accuracy)\b/i },
  {
    id: 'score-pronunciation',
    re: /\b(?:score|grade|rate|rating)\s+(?:your|my|the)\s+(?:pronunciation|accent)\b/i,
  },
  { id: 'accent-score', re: /\baccent\s+(?:score|grade|rating)\b/i },
  { id: 'weakest-sound', re: /\bweakest\s+(?:sounds?|syllables?)\b/i },
  { id: 'still-fails', re: /\bstill\s+fails?\b/i },
  // "Words recognised 85%", "85% recognised", "heard: 85%", also across a tag or onto the next line.
  // A percent beside "used" is another claim: the proof counts the learner's own words, not sounds.
  {
    id: 'percent-heard',
    re: new RegExp(`${HEARD}[^\\n.!?]{0,40}?${PERCENT}|${PERCENT}[^\\n.!?]{0,40}?${HEARD}`, 'i'),
  },
]

/** A negation earlier in the same sentence turns the claim into a disclaimer ("this is not a pronunciation score"). */
const NEGATION =
  /\b(?:no|not|never|nor|neither|without|cannot|can't|isn't|aren't|doesn't|don't|won't)\b/i
/** A line carrying this marker is a deliberate use, like `<!-- prose-ok -->` for prose. */
const MARKER = 'honesty-ok'

const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/

/** Findings in one text as `{line, rule, text}`. Code files skip comment lines: only copy is a claim. */
export function scanHonesty(text, { code = false } = {}) {
  const out = []
  const lines = text.split('\n')
  lines.forEach((line, i) => {
    if (line.includes(MARKER) || (code && COMMENT_LINE.test(line))) return
    for (const { id, re } of RULES) {
      const m = re.exec(`${line} ${lines[i + 1] ?? ''}`)
      if (!m || m.index >= line.length) continue
      const sentenceStart = Math.max(0, line.slice(0, m.index).search(/[^.!?]*$/))
      if (NEGATION.test(line.slice(sentenceStart, m.index))) continue
      out.push({ line: i + 1, rule: id, text: m[0] })
    }
  })
  return out
}

function walk(root, dir, pattern, out) {
  const abs = join(root, dir)
  if (!existsSync(abs)) return
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`
    if (e.isDirectory()) walk(root, rel, pattern, out)
    else if (pattern.test(rel)) out.push(rel)
  }
}

const HONESTY_FILES = [
  'README.md',
  'docs/article.md',
  'public/llms.txt',
  '.kiro/specs/self-translate-blind-prfaq/press-release.md',
]

/** Files whose text a visitor, a judge or a scorer reads as a claim about the product. */
export function honestyTargets(root) {
  const out = HONESTY_FILES.filter((f) => existsSync(join(root, f)))
  walk(root, 'src', /\.tsx?$/, out)
  walk(root, 'shared', /\.ts$/, out)
  walk(root, 'public', /^public\/[^/]+\.html$/, out)
  return out
}

/** Findings across every target as `{file, line, rule, text}`. */
export function honestyFindings(root) {
  const out = []
  for (const file of honestyTargets(root)) {
    const text = readFileSync(join(root, file), 'utf8')
    for (const f of scanHonesty(text, { code: /\.tsx?$/.test(file) })) out.push({ file, ...f })
  }
  return out
}
