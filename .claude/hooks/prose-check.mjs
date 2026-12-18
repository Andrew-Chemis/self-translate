#!/usr/bin/env node
// Claude Code PostToolUse hook for Edit|Write: lints the lines just written to
// a .md or .html file for history narration, filler and emojis, and feeds the
// matches back as additionalContext. It never blocks.
//
// Scope: only changed lines (an Edit's new_string, or the whole Write), never
// code fences, inline code, CHANGELOG.md or kiro-system paths. A line carrying
// <!-- prose-ok --> is skipped. Patterns live in prose-patterns.json beside
// this file, shared with the chemis plugin's prose-check.sh.
//
// Copies live in several repos. The canonical one is shared-hooks/ in
// Andrew-Chemis/claude-plugins: change it there and run sync-shared-hooks.mjs.

import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_REPORTED = 20;

function loadPatterns() {
  const file = join(
    dirname(fileURLToPath(import.meta.url)),
    'prose-patterns.json',
  );
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const compile = (list) => list.map((p) => new RegExp(p, 'i'));
  return {
    history: compile(raw.history),
    filler: compile(raw.filler),
    emoji: raw.emojiRanges,
  };
}

function inScope(path) {
  if (!/\.(?:md|html)$/i.test(path)) return false;
  if (basename(path) === 'CHANGELOG.md') return false;
  return !path.split('/').includes('kiro-system');
}

/** First changed line (1-based) and count, or null when it cannot be placed. */
function locate(file, fragment) {
  const at = file.indexOf(fragment);
  if (at < 0) return null;
  const first = file.slice(0, at).split('\n').length;
  return { first, last: first + fragment.split('\n').length - 1 };
}

function findings(text, range, patterns, isHtml) {
  const out = [];
  let fence = false;
  let block = false;
  text.split('\n').forEach((line, i) => {
    const n = i + 1;
    if (/^\s*(?:```|~~~)/.test(line)) {
      fence = !fence;
      return;
    }
    if (isHtml) {
      if (/<(?:script|style|pre)\b/i.test(line)) block = true;
      const closed = /<\/(?:script|style|pre)>/i.test(line);
      if (block) {
        if (closed) block = false;
        return;
      }
    }
    if (fence || n < range.first || n > range.last) return;
    if (line.includes('<!-- prose-ok -->')) return;
    let prose = line.replace(/`[^`]*`/g, '');
    if (isHtml) prose = prose.replace(/<[^>]*>/g, '');
    for (const [kind, list] of [
      ['history', patterns.history],
      ['filler', patterns.filler],
    ]) {
      for (const re of list) {
        const m = re.exec(prose);
        if (m) out.push({ n, kind, text: m[0] });
      }
    }
    for (const ch of prose) {
      const cp = ch.codePointAt(0);
      if (patterns.emoji.some(([lo, hi]) => cp >= lo && cp <= hi)) {
        out.push({ n, kind: 'emoji', text: ch });
        break;
      }
    }
  });
  return out;
}

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw);
  const path = input.tool_input?.file_path;
  if (typeof path !== 'string' || !inScope(path)) return;
  const written =
    input.tool_name === 'Write'
      ? input.tool_input.content
      : input.tool_input.new_string;
  if (typeof written !== 'string' || written === '') return;

  let file;
  try {
    file = readFileSync(path, 'utf8');
  } catch {
    return;
  }
  const range =
    input.tool_name === 'Write'
      ? { first: 1, last: Infinity }
      : locate(file, written);
  if (!range) return;

  const found = findings(file, range, loadPatterns(), /\.html$/i.test(path));
  if (found.length === 0) return;
  const shown = found
    .slice(0, MAX_REPORTED)
    .map((f) => `${path}:${f.n} ${f.kind} "${f.text}"`);
  const more =
    found.length > MAX_REPORTED ? `\n+${found.length - MAX_REPORTED} more` : '';
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        additionalContext:
          'prose-check: the lines you just wrote contain history narration, ' +
          'filler or emojis. State the current fact and cut the padding; history ' +
          'belongs in git. Mark a deliberate use with <!-- prose-ok -->.\n' +
          shown.join('\n') +
          more,
      },
    }),
  );
}

main().catch(() => {
  // Fail open: nothing is reported.
});
