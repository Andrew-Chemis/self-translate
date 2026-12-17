#!/usr/bin/env node
// Checks the repo against the AWS "Amplify Your Ideas" entry rules that a repository can show:
// an OSI license, a README with the pieces judges look for, no account ID, an anonymous Try it,
// and the free-tier guards. Pass --final to turn the "app URL not set yet" warning into a failure.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ROOT, SKIP_SCAN, readText, repoFiles, scanText } from './lib/repo.mjs'

const read = (file) => readFileSync(`${ROOT}${file}`, 'utf8')

/** The source of the handler registered for one route, up to the next route. */
export function routeSource(appSource, method, path) {
  const start = appSource.indexOf(`app.${method}('${path}'`)
  if (start < 0) return null
  const rest = appSource.slice(start + 1)
  const next = rest.search(/\n\s*app\.(?:get|post|put|delete|use|onError|notFound)\(/)
  return next < 0 ? rest : rest.slice(0, next)
}

export function checkLicense(license) {
  const problems = []
  if (!/^MIT License/m.test(license))
    problems.push('LICENSE is not the MIT License (an OSI license)')
  if (!/Permission is hereby granted, free of charge/.test(license))
    problems.push('LICENSE has no MIT grant text')
  return problems
}

export function checkReadme(readme, { final = false } = {}) {
  const problems = []
  const warnings = []
  const live = readme.match(/^\**Live app\**:?\s*(.*)$/im)
  if (!live) problems.push('README has no "Live app:" line with the app URL')
  else if (!/https?:\/\/\S+/.test(live[1])) {
    ;(final ? problems : warnings).push(
      'README "Live app:" has no URL yet (set it after the first deploy)',
    )
  }
  if (!/^#{2,3} .*(run|local development|getting started)/im.test(readme))
    problems.push('README has no section on how to run it')
  if (!/^#{2,3} .*architecture/im.test(readme)) problems.push('README has no architecture section')
  if (!/^#{2,3} .*cost/im.test(readme)) problems.push('README has no cost section')
  if (!/Amplify Your Ideas/.test(readme))
    problems.push('README does not name the competition ("Amplify Your Ideas")')
  if (!/#AWSAmplifyCompetition/.test(readme))
    problems.push('README does not carry the #AWSAmplifyCompetition tag')
  return { problems, warnings }
}

/** The routes judges use without an account must not demand a session. */
export function checkAnonymousRoutes(appSource) {
  const problems = []
  const routes = [
    ['post', '/api/examples'],
    ['post', '/api/phrases'],
    ['post', '/api/check'],
  ]
  for (const [method, path] of routes) {
    const body = routeSource(appSource, method, path)
    if (body === null) problems.push(`server/app.ts has no ${method.toUpperCase()} ${path}`)
    else if (/ApiError\(\s*'unauthorized'/.test(body))
      problems.push(`${path} requires sign-in; Try it must stay anonymous`)
  }
  if (!/sessionFrom\(c\.req\.header\('authorization'\)\)/.test(appSource)) {
    problems.push('server/app.ts no longer reads an optional session (sessionFrom)')
  }
  return problems
}

export async function checkGuards() {
  const problems = []
  const { loadConfig } = await import('../server/config.ts')
  const config = loadConfig({})
  for (const name of ['caps', 'presignCaps', 'exampleCaps', 'checkCaps']) {
    const caps = config[name]
    if (!caps) problems.push(`config has no ${name}`)
    else if (
      ![caps.perUser, caps.total, caps.anonymous].every((n) => Number.isInteger(n) && n > 0)
    ) {
      problems.push(`config ${name} must be positive numbers`)
    }
  }
  if (!(config.maxSavedPhrases > 0)) problems.push('MAX_SAVED_PHRASES default must be set above 0')
  if (!(config.ipRequestsPerMinute > 0)) problems.push('the per-IP rate limit default must be on')
  return problems
}

function noAccountId() {
  const problems = []
  for (const file of repoFiles()) {
    if (SKIP_SCAN.test(file)) continue
    const text = readText(file)
    if (text === null) continue
    for (const f of scanText(text)) {
      if (f.rule.startsWith('12-digit'))
        problems.push(`${file}:${f.line}: looks like an account ID: ${f.match}`)
    }
  }
  return problems
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const final = process.argv.includes('--final')
  const problems = []
  const warnings = []
  problems.push(...checkLicense(read('LICENSE')))
  const readme = checkReadme(read('README.md'), { final })
  problems.push(...readme.problems)
  warnings.push(...readme.warnings)
  problems.push(...noAccountId())
  problems.push(...checkAnonymousRoutes(read('server/app.ts')))
  problems.push(...(await checkGuards()))
  const pkg = JSON.parse(read('package.json'))
  if (pkg.license !== 'MIT') problems.push('package.json license must be "MIT"')
  for (const w of warnings) console.warn(`WARN ${w}`)
  if (problems.length === 0) {
    console.log(
      'Hackathon rules: OK (license, README, no account ID, anonymous Try it, free-tier guards).',
    )
  } else {
    for (const p of problems) console.error(`FAIL ${p}`)
    process.exit(1)
  }
}
