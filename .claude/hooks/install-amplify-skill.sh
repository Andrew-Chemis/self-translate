#!/usr/bin/env bash
# SessionStart: installs AWS's aws-amplify skill in Claude Code cloud sessions, which start without
# it. Never fails the session: CLAUDE.md names the command to run by hand.
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
[ -f "$HOME/.claude/skills/aws-amplify/SKILL.md" ] && exit 0
command -v aws >/dev/null || exit 0
cd "$HOME" && timeout 40 aws agent-toolkit add-skill --skill-name aws-amplify 2>&1 || true
