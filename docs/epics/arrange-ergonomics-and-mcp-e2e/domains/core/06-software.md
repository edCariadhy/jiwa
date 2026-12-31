# 06. Software Implementation Report — `core` (`arrange-ergonomics-and-mcp-e2e`)

> **Epic:** `arrange-ergonomics-and-mcp-e2e` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 4 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Upstream Contracts:** [05b-tasks.md](./05b-tasks.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Status:** Complete & Ready for Tier 2 Tech Lead Review (`E2E-01`–`E2E-04` green; `goal-arrange-ergonomics-oracle.sh` at `8/8 = 100.0%`)

---

## 1. Summary of Changes

Added the offline Playwright E2E verification suite covering Arrange Studio divisi/parts/palettes, 2-tab Agent Studio BYOK presets & live in-browser WASM MCP onboarding self-test, and `1440×900` 4-zone non-overlap + desktop/mobile Rehearse airgap. Zero defects surfaced during live Chromium execution, so no `web/src/**` polish edits were needed.

### Files Created / Modified

| File | Action | LOC | Purpose |
| :--- | :--- | :---: | :--- |
| `web/e2e/arrange-ergonomics-and-mcp.spec.ts` | Created | 246 | Implements all 3 offline Playwright E2E checks (`check:e2e-divisi-parts-and-grouped-palettes`, `check:e2e-agent-studio-byok-and-mcp-onboarding`, `check:e2e-spacing-rhythm-and-rehearse-airgap`) using `bootSatbEditorOffline`, the real `Abide With Me (Demo)` entry point, auto-waiting assertions (zero `waitForTimeout`), and shared helpers (`openAbideWithMeDemo`, `requireBox`, `boxesOverlap`, `assertRehearseAirgap`). |

---

## 2. Key Architectural & Invariant Verification

- **Real Entry Point & Rendered Content (`AGENTS.md` §3):** All 3 tests boot offline via `bootSatbEditorOffline(page, "?audio=synth")`, click `Abide With Me (Demo)`, assert `[data-testid="score-header-title"]` text `"Abide With Me"` and `.jiwa-page svg g.note` count `> 20`, and finish with `guard.assertZeroErrors()`.
- **Test 1 (`divisi`, parts catalog, notation accordions, inspector tabs):** Proves `Soprano 2` lands at index `1` immediately before `Alto` with rendered `svg g.note >= baselineNotes`; `+ Add Staff` opens all 3 category headings (`Choir`, `Keyboard`, `Strings & Winds`) and appends `Violin`; `Notation` tab displays all 4 accordion groups and toggles `dur-3`, `dotted`, and `chord-mode` (`aria-pressed="true"`); `Right Inspector` switches cleanly between `Rules & Lint` and docked `Sound & Timbre`.
- **Test 2 (Agent Studio BYOK & live WASM MCP):** Verifies `0` legacy copy-paste controls (`agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`, `agent-apply-btn`), all 3 starter chips, all 4 offline BYOK presets (`gemini`, `openai`, `anthropic`, `custom`), all 3 MCP client tabs (`antigravity`, `claude`, `cursor`) with `install-jiwa-cli.sh` flags and expanded manual JSON config paths, `#s=1` starter prompt, and live `7 tools ready.` WASM `tools/list` output covering all 7 canonical MCP tools.
- **Test 3 (`1440×900` 4-zone geometry & desktop/mobile Rehearse airgap):** Verifies `.jiwa-header` height `<= 40px`, `.jiwa-header-control` count `<= 6`, zero pairwise bounding-box overlap across header/left-dock/workspace/right-inspector, monotonic horizontal layout, `.jiwa-workspace` clipping with `.jiwa-sheet` alignment, and `0` visible Arrange/Inspector/Linter/Agent controls in Rehearse posture at both `1440×900` desktop and `390×844` mobile (`scrollWidth - clientWidth <= 1`).
- **Scope & Charter Guardrails:** Only `web/e2e/arrange-ergonomics-and-mcp.spec.ts` was added under source trees; `web/src/**`, `pkg/**`, `cmd/**`, `web/public/jiwa-core.wasm` (restored after oracle Check 1), and all Forbidden/Protected paths remain untouched.

---

## 3. Verification Evidence

| Check | Result |
| :--- | :--- |
| `E2E-01`–`E2E-03` (`wc -l`, zero `waitForTimeout`, `playwright test`) | Pass (`246` LOC, `0` `waitForTimeout`, `3 passed` in `4.4s`) |
| `npm --prefix web run typecheck` | Pass (`0` errors) |
| `npm --prefix web run test` | Pass (`54/54` test files, `429/429` tests) |
| `npm --prefix web run build` | Pass (`649ms`) |
| `bizwf ontology check` | Pass (`203 files checked`) |
| `./scripts/goal-arrange-ergonomics-oracle.sh` | `BIZWF_ORACLE_METRIC=100.0`, `ARRANGE_ERGONOMICS_SUMMARY: checks=8/8 threshold_ok=True` |
| Protected-path diff check (`git diff --name-only main -- ...`) | Pass (`GUARDRAIL_OK=true`, empty diff) |

---

## 4. Non-Blocking Observations

- Pre-existing untracked directory `.bizwf/goals/rule-packs-and-engraved-header/` was present before edits and left untouched.
- `web/public/jiwa-core.wasm` was written by `scripts/goal-arrange-ergonomics-oracle.sh` Check 1 and restored via `git checkout -- web/public/jiwa-core.wasm` so no out-of-scope binary diff enters the PR.
