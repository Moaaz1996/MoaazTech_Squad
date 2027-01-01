# Third-party sources

Reviewed on 2026-12-31. To update one, read the changes since the commit below, then update this file in the same PR.

| Source | Commit | Licence | How we use it |
|---|---|---|---|
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `c5bf3c9af7498dd38ffc0cf74b3c244208d42ea6` | MIT | Copied to `.claude/skills/ui-ux-pro-max/`, main skill only. Removed: tests, `validate_data.py`, and two data files used only by it. |
| [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | `abeb209c43eb9fff62ab078d48c16d8d11d6257c` | MIT, © 2025 Addy Osmani | `accessibility-auditor` and `web-performance-auditor` are adapted to our phases. Points from `code-reviewer`, `security-auditor` and `test-engineer` are merged into our own agents. |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | npm `4.13.22` | Apache-2.0 | Not copied. Its checker is run with `npx` at this version. |
| [obra/superpowers](https://github.com/obra/superpowers) | `522986dabe61efd8bee711a6ffe30df679cf6195` | MIT | Ideas only, in our words: root cause first, evidence before "done", failing test first. |
| [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | `c01848810e995f356b91dfcf5d1d24fa8c5dda67` | MIT | Ideas only, in our words: smallest complete change. |
| [mvanhorn/last30days-skill](https://github.com/mvanhorn/last30days-skill) | `9b89f81a79a0669066d2fcb3345424435c377040` | MIT | Not copied. Method idea in `market-analyst`; optional plugin on the owner's computer. |
| [Shubhamsaboo/awesome-llm-apps](https://github.com/Shubhamsaboo/awesome-llm-apps) | `920ea3bbd91ae1ca4536aad2553bad95d513925d` | Apache-2.0 | Not copied. Ideas in our words from its `notary` (sources for numbers) and `scope-creep-detector` skills; example library for AI features. |
| [emilkowalski/skills](https://github.com/emilkowalski/skills) | `3ee2f065beba5b627beba0217d79d17b9c2a8423` | MIT | Ideas only, in our words: motion rules and worst-case data testing. |
| [LeoStehlik/no-slop-ui](https://github.com/LeoStehlik/no-slop-ui) | `50a6a729f009597b3d1b992af475c455bec777ba` | MIT | Ideas only, in our words: dashboards, tables and forms. |
| [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | `033b4aa63209158a6a8dd90c8a20bc2e782efbca` | MIT | Ideas only, in our words: landing pages and copy. Not installed: 122 MB and a check that runs each time Claude finishes. |
| [heydamir/unslop](https://github.com/heydamir/unslop) | `86c7e48a902b3ebab404a79489efdf16ae068773` | CC BY 4.0, © Damir Sokolovsky | Right-to-left rules adapted (shortened and reworded) in `ui-quality.md`, plus the order for improving a screen. Keep the credit there. Not installed. |

## MIT licence notice for the material adapted from addyosmani/agent-skills

MIT License

Copyright (c) 2025 Addy Osmani

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
