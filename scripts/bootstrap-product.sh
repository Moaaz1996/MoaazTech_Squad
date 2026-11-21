#!/usr/bin/env bash
# Copies the factory (rules, agents, skills, templates, PR templates, workflows, scripts)
# into a new product repository so it can start at phase 01.
#
# Usage: scripts/bootstrap-product.sh <path-to-product-repo>
set -euo pipefail

[[ $# -eq 1 ]] || { echo "Usage: $0 <path-to-product-repo>" >&2; exit 2; }
src="$(cd "$(dirname "$0")/.." && pwd)"
dst="$1"
[[ -d "$dst/.git" ]] || { echo "$dst is not a git repository" >&2; exit 1; }

for item in CLAUDE.md .claude templates scripts .github .gitignore; do
  if [[ -e "$dst/$item" && "$item" != ".gitignore" ]]; then
    echo "skip: $item already exists in $dst"
    continue
  fi
  cp -R "$src/$item" "$dst/"
  echo "copied: $item"
done

mkdir -p "$dst/gates" "$dst/docs"/{01-idea,02-research,03-analysis,04-design,05-development,06-code-review,07-security,08-qa-uat,09-release}
touch "$dst/gates/.gitkeep"
for d in "$dst"/docs/*/; do touch "$d/.gitkeep"; done
[[ -f "$dst/docs/traceability-matrix.md" ]] || cp "$src/templates/traceability-matrix.md" "$dst/docs/traceability-matrix.md"

cat <<EOF

Done. Next steps in $dst:
  1. Commit and push to main.
  2. Public repo / paid plan: add a ruleset on 'main' (PR + checks: gate, repo-hygiene, Secret scan).
     Free private repo: skip; never merge a PR whose Gate check is red.
  3. Production deploys are manual: Actions -> Deploy -> Run workflow (see README).
  4. Start phase 01:  /phase next
EOF
