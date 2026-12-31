---
goal_id: arrange-studio-ergonomics-and-mcp-onboarding
repo_slug: edCariadhy/jiwa
max_epics: 4
metric_direction: higher
---

# Arrange Studio Ergonomics, Spacing System, Divisi Staff UI & Seamless MCP Onboarding

Transform `jiwa`'s Arrange posture from scattered controls and memorized shortcuts into a cohesive, MuseScore-grade studio powered by a formal spacing/layout token system, intuitive 1-click divisi & staff management, grouped notation palettes, a unified tabbed inspector, and a seamless zero-copy-paste Agent & MCP onboarding studio — while preserving Rehearse mode (`1440×900` and `390×844` mobile) as a calm, uncluttered singer sanctuary.

1. **Formal Spacing & Layout Token System (`web/src/styles/tokens.css`, `web/src/styles/editor.css`):**
   - Establish a strict **4px spacing scale** (`--space-0` through `--space-8`), border-radius tokens (`--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-pill`), z-index layer tokens (`--z-sheet`, `--z-dock`, `--z-dropdown`, `--z-modal`), type scale tokens (`--text-xs`..`--text-lg`), and semantic workspace layout constants (`--dock-left-width: 248px`, `--inspector-right-width: 280px`, `--sheet-gutter: var(--space-6)`, `--control-height-sm`, `--control-height-md`, `--touch-target-min: 44px`).
   - Refactor `editor.css` and redesigned views to consume `var(--space-*)` and layout tokens consistently across the top chrome, docks, inspector, modals, and score viewport (`>= 20` `var(--space-*)` usages, zero external CDN URLs, zero layout overlap).
2. **Adjacent Divisi Insertion in Pure Go Core (`pkg/core/score/command_v2.go`, `web/src/contracts/`):**
   - Add backward-compatible optional `InsertAfterPartID string` (`json:"insertAfterPartId,omitempty"`) to `AddPartCommand` (defaults to appending when omitted; fails closed with `ErrInvalidTarget` if a non-empty part ID does not exist).
   - Enables splitting any SATB voice into divisi (`Soprano` -> `Soprano` + `Soprano 2`) directly adjacent to its sibling voice without losing a single existing note or wiping the score.
3. **4-Zone Holistic Ergonomic Grouping (Arrange Posture Only; `0` Nodes in Rehearse):**
   - **Left Arrange Studio Dock (`[data-testid="arrange-left-dock"]`, collapsible):**
     - **Tab 1 — `Parts & Staves` (`[data-testid="dock-tab-parts"]`):** Live ordered staff list showing active part, inline per-part clef/instrument/transposition controls, 1-click **`Split Divisi`** (`[data-testid="part-split-divisi-btn"]`) on every vocal part (auto-inserts `Soprano 2` / `Alto 2` / `Tenor 2` / `Bass 2` immediately beneath its parent via `InsertAfterPartID`), 1-click **`+ Add Staff`** picker (`[data-testid="add-part-picker"]`) grouped into *Choir*, *Keyboard*, and *Strings & Winds*, plus undoable `Remove`.
     - **Tab 2 — `Notation` (`[data-testid="dock-tab-notation"]`):** Collapsible accordion palettes with inline shortcut badges covering every core editing feature: *Notes & Rhythm* (durations `1/1..1/32`, dot, rest, triplet, grace notes), *Voices & Chords* (`V1..V4`, add voice, chord mode `Q`, SATB stack `X`, voicing invert/spread), *Expression & Lyrics* (articulations, fermata, ornaments, lyrics `L`), and *Bars & Repeats* (append measure, repeats, voltas, barlines).
   - **Right Tabbed Studio Inspector (`[data-testid="arrange-right-inspector"]`):**
     - Unifies **`Rules & Lint`** (`[data-testid="inspector-tab-rules"]`, rule-pack selector + click-to-jump diagnostics) and **`Sound & Timbre`** (`[data-testid="inspector-tab-sound"]`, active part timbre presets & DSP sliders) into one clean tabbed rail (zero colliding drawers).
   - **Grouped Top Chrome & Navigation:**
     - Preserves `.jiwa-header` height `<= 40px` and `.jiwa-header-control` count `<= 6`.
     - Visually groups `jiwa ▾` File Menu (*New Score*, *Open & Import*, *Export*, *View & History*), `Cmd+K` Command Palette (categorized headings), and `?` Keyboard Shortcuts modal (grouped by task).
     - Keeps `.jiwa-token-bar` clean and non-redundant with the MuseScore-style engraved header (while updating any legacy chip-index tests intentionally if chip layout changes).
4. **Redesigned Agent Studio Modal — Zero Copy-Paste Prompt + Seamless MCP Onboarding (`web/src/editor/adapters/agentBridgeModalView.ts`):**
   - **Remove completely:** `agent-copy-prompt-btn`, `agent-prompt-preview`, and `agent-reply-input` raw copy-paste prompt UI.
   - **Tab 1 — `AI Compose (BYOK)` (`[data-testid="agent-tab-byok"]`, default):** Clean natural-language instruction input + 1-click musical starter chips (*"Split Soprano into S1/S2 divisi"*, *"Fix choral lint warnings"*, *"Transpose down a major second"*) + smart provider preset selector (`Gemini`, `OpenAI`, `Anthropic`, `Custom`) that auto-populates default endpoint URL and recommended model so users only supply their browser-local key → **`Compose & Preview Diff`** feeds straight into the Ghost-Note A/B audition bar.
   - **Tab 2 — `Connect Agent (MCP)` (`[data-testid="agent-tab-mcp"]`):** Seamless guided onboarding tutorial right inside the UI with client tabs (`[data-testid="agent-mcp-client-antigravity"]`, `[data-testid="agent-mcp-client-claude"]`, `[data-testid="agent-mcp-client-cursor"]`):
     1. **One-line install + config command** referencing `scripts/install-jiwa-cli.sh` (`curl -fsSL https://raw.githubusercontent.com/edCariadhy/jiwa/main/scripts/install-jiwa-cli.sh | sh -s -- --configure-mcp <client>`) with 1-click Copy, plus a collapsible manual JSON snippet showing the exact config file path (`~/.gemini/config/mcp_config.json`, `claude_desktop_config.json`, `~/.cursor/mcp.json`).
     2. **Live In-Browser MCP Self-Test (`[data-testid="agent-mcp-selftest-btn"]`):** Invokes `globalThis.__jiwaMcp.handleMcpRequest` (`tools/list`) live in the browser to display all 7 ready tools green right inside the tutorial.
     3. **First-prompt walkthrough:** Copyable starter prompt showing how an external agent composes/arranges a score and returns a clickable `#s=1...` rehearsal link.

## Scope & Paths

- **Allowed:** `pkg/core/score/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden:** `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Oracle:** `./scripts/goal-arrange-ergonomics-oracle.sh` (`metric_direction: higher`, 8/8 checks = 100.0%)
- **Verify:** `./scripts/goal-verify.sh`
- **Budget:** `max_epics: 4`

## Pass Bar (8/8 Deterministic Checks)

1. `check:go-core-adjacent-add-part-and-zero-regression` — `AddPartCommand` exports `InsertAfterPartID` (`insertAfterPartId`), zero `float64` in pure core, `go test -race -count=1 ./pkg/... ./cmd/...` passes, and `jiwa-core.wasm` stays `< 2.5 MB` gzipped.
2. `check:spacing-and-layout-token-system` — `web/src/styles/tokens.css` defines `--space-1..8`, `--radius-*`, `--z-*`, `--dock-left-width`, `--inspector-right-width`, `--sheet-gutter`, `--touch-target-min`; `editor.css` uses `var(--space-*)` at least 20 times with zero external CDN URLs.
3. `check:agent-studio-no-copy-prompt-and-mcp-tutorial` — Clumsy copy-paste prompt UI (`agent-copy-prompt-btn`, `agent-prompt-preview`, `agent-reply-input`) is removed from `agentBridgeModalView.ts`; 2-tab Studio (`agent-tab-byok`, `agent-tab-mcp`, client tabs `antigravity`/`claude`/`cursor`, `install-jiwa-cli.sh`, `agent-mcp-selftest-btn`) is present.
4. `check:parts-divisi-and-grouped-palettes-contracts` — Arrange Left Dock (`arrange-left-dock`, `dock-tab-parts`, `dock-tab-notation`, `part-split-divisi-btn`, `add-part-picker`) and Right Tabbed Inspector (`arrange-right-inspector`, `inspector-tab-rules`, `inspector-tab-sound`) exist under `web/src/editor/adapters/`.
5. `check:web-typecheck-and-unit-tests` — `npm --prefix web run typecheck` and `npm --prefix web run test` pass cleanly (preserving `ports.ts` 15-interface ISP invariant and Gate #2 `< 300ms` cold boot).
6. `check:e2e-divisi-parts-and-grouped-palettes` — Playwright `web/e2e/arrange-ergonomics-and-mcp.spec.ts` opens `Abide With Me` SATB, clicks `Split Divisi` on `Soprano`, confirms `Soprano 2` lands directly at part index 1 (before Alto) with existing notes intact, exercises `+ Add Staff`, Notation palette actions, and Right Inspector tab switching.
7. `check:e2e-agent-studio-byok-and-mcp-onboarding` — Same Playwright E2E verifies 0 copy-prompt/raw-reply controls, verifies BYOK provider presets auto-fill endpoint & model, cycles Antigravity/Claude/Cursor onboarding tabs, and runs the live WASM MCP self-test confirming 7 tools.
8. `check:e2e-spacing-rhythm-and-rehearse-airgap` — Same Playwright E2E asserts zero bounding-box overlap across Header (`<= 40px`, `<= 6` groups), Left Dock, Sheet, and Right Inspector at `1440×900`, and verifies Rehearse mode (`1440×900` and `390×844` mobile) renders 0 visible Arrange dock/inspector/agent nodes with zero console/page errors.

## Locked Contracts

- **ISP Gate (`web/src/editor/domain/ports.ts`):** Keep exactly `15` `export interface` blocks (`<= 4` methods each); use `export type` aliases for any additional editor port.
- **Pure Go Core:** Zero `float64` in `pkg/core/**`; `AddPartCommand.InsertAfterPartID` stays strictly optional (`omitempty`) for full backward compatibility.
- **Offline-First & Zero Hosted Backend:** Browser-local provider settings only; zero external CDN fonts or scripts.
