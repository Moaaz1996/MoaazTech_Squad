---
name: phase
description: Show gate status or start a phase of the 9-phase gated delivery process. Use when the user types /phase, asks "what's next", "start phase N", "where are we", or wants to begin/continue work on the product.
---

# /phase — gated phase runner

Arguments: `status` | `next` | `<NN>` (01–09). No argument = `status`.

## Steps

1. Run `scripts/gate-check.sh status` and show the result as a checklist.
2. If the argument is `status`, also list open phase PRs (`phase/*`, `cr/*` branches) and stop.
3. Determine the target phase: `next` = first unapproved phase; otherwise the given number.
4. Run `scripts/gate-check.sh <N>`.
   - **Fails** → tell the user exactly which gate(s) are missing and which PR they need to review
     and merge. STOP. Do not start any work.
   - **Passes** → continue.
5. Create or switch to branch `phase/<NN>-<name>` from the latest `main`.
6. Launch the matching agent with the Agent tool:

| Phase | Agent |
|-------|-------|
| 01-idea | `product-owner` |
| 02-research | `market-analyst` |
| 03-analysis | `business-analyst` |
| 04-design | `solution-architect` |
| 05-development | `developer` |
| 06-code-review | `code-reviewer` |
| 07-security | `security-reviewer` |
| 08-qa-uat | `qa-engineer` |
| 09-release | `devops-engineer` |

   Pass it: the phase, the branch, the paths of all approved earlier deliverables, and any
   instructions the user gave.
   **Phase 08, products with a web UI:** first launch `accessibility-auditor`, then `web-performance-auditor`, one at a
   time, on the same branch. Then launch `qa-engineer` and give it both reports.
7. When the agent finishes, relay to the user: deliverables produced, open questions,
   decisions they must take, and the PR link. Remind them: **merging the PR = approving the phase**.
   Ask whether to watch the PR for review comments.
