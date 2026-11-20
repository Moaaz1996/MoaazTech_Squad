#!/usr/bin/env bash
# Verifies that every phase before <phase> has an approved gate file on the given ref.
#
# Usage:
#   scripts/gate-check.sh <phase-number>        # checks origin/main (falls back to main / working tree)
#   scripts/gate-check.sh <phase-number> <ref>  # checks a specific git ref
#   scripts/gate-check.sh status [ref]          # prints the status of all 9 gates
#
# Exit code 0 = allowed to start the phase, 1 = blocked, 2 = usage error.
set -euo pipefail

PHASES=(01-idea 02-research 03-analysis 04-design 05-development 06-code-review 07-security 08-qa-uat 09-release)

resolve_ref() {
  local ref="${1:-}"
  if [[ -n "$ref" ]]; then echo "$ref"; return; fi
  git fetch --quiet origin main 2>/dev/null || true
  if git rev-parse --verify --quiet origin/main >/dev/null; then echo "origin/main"
  elif git rev-parse --verify --quiet main >/dev/null; then echo "main"
  else echo "WORKTREE"; fi
}

gate_exists() {
  local ref="$1" phase="$2" path="gates/$2.approved"
  if [[ "$ref" == "WORKTREE" ]]; then [[ -f "$path" ]]
  else git cat-file -e "$ref:$path" 2>/dev/null; fi
}

usage() { sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

[[ $# -ge 1 ]] || usage

if [[ "$1" == "status" ]]; then
  ref="$(resolve_ref "${2:-}")"
  echo "Gate status on: $ref"
  next=""
  for p in "${PHASES[@]}"; do
    if gate_exists "$ref" "$p"; then echo "  [x] $p"
    else echo "  [ ] $p"; [[ -z "$next" ]] && next="$p"; fi
  done
  if [[ -n "$next" ]]; then echo "Next phase: $next"; else echo "All phases approved."; fi
  exit 0
fi

[[ "$1" =~ ^0?[1-9]$ ]] || { echo "Phase must be 1..9 (or 01..09), got '$1'" >&2; exit 2; }
n="$((10#$1))"
ref="$(resolve_ref "${2:-}")"

missing=()
for (( i = 0; i < n - 1; i++ )); do
  gate_exists "$ref" "${PHASES[$i]}" || missing+=("${PHASES[$i]}")
done

if (( ${#missing[@]} > 0 )); then
  echo "BLOCKED: phase ${PHASES[$((n-1))]} cannot start. Missing approved gate(s) on $ref:" >&2
  for m in "${missing[@]}"; do echo "  - gates/$m.approved" >&2; done
  echo "Merge the pending phase PR(s) to approve them first." >&2
  exit 1
fi

echo "OK: all gates before ${PHASES[$((n-1))]} are approved on $ref."
