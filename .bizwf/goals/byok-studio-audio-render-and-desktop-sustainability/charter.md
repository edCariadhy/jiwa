---
goal_id: byok-studio-audio-render-and-desktop-sustainability
repo_slug: edCariadhy/jiwa
max_epics: 3
metric_direction: higher
---

# BYOK Studio Audio-to-Audio Render & Desktop-Only Sustainability

Unlock Bring-Your-Own-Key (BYOK) cinematic audio-to-audio rendering anchored to `jiwa`'s exact symbolic scores, alongside non-intrusive open-source support and a strictly desktop-only Arrange sustainability rail.

1. **BYOK Studio Audio-to-Audio Render (`web/src/contracts/`, `web/src/editor/`):**
   - Define a narrow, pluggable `StudioRenderPort` (`wavBytes + stylePrompt + providerConfig -> renderedAudioBlob`) with browser-local BYOK credentials (user provides their own API key for Replicate / Fal.ai / compatible audio-conditioned endpoint; zero hardcoded keys, zero server cost).
   - Pipe `jiwa`'s existing offline PCM16 `.wav` stem export (rendered with Goal 2's natural sampled orchestra/choir) + user style prompt (`[data-testid="studio-render-prompt"]`, `[data-testid="studio-render-btn"]`) into the adapter, letting users A/B audition `Score Samples` vs. `Studio Render` and download the output.
   - Fail closed cleanly on missing key, provider error, or oversized score with actionable inline feedback.
2. **Open-Source Support Hygiene (`.github/FUNDING.yml`, `README.md`):**
   - Add `.github/FUNDING.yml` and a quiet "Support jiwa" section in `README.md` (compatible with QRIS/GoPay tip-jar platforms like Saweria/Trakteer and GitHub Sponsors) without cluttering the editor canvas.
3. **Desktop-Only Non-Intrusive Sustainability Rail (`web/src/editor/`, `web/src/styles/`):**
   - Add a runtime-gated, **desktop-only (`>= 1280px`) Arrange-posture-only** support/sponsor/ad slot cleanly separated from `.jiwa-sheet`.
   - **Hard Airgap Rules:**
     - **0** DOM nodes rendered on mobile viewports (`390×844`) or `< 1280px`.
     - **0** DOM nodes rendered in **Rehearse posture** or shared rehearsal links.
     - **0** static third-party ad network `<script>` tags inside `web/index.html` (all external network loaders strictly opt-in via runtime configuration so local/offline builds and E2E tests stay 100% offline-clean).

## Scope & Paths

- **Allowed:** `web/src/**`, `web/e2e/**`, `.github/FUNDING.yml`, `README.md`, `docs/epics/**`
- **Forbidden:** `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Oracle:** `./scripts/goal-byok-studio-and-sustainability-oracle.sh` (`metric_direction: higher`, 6/6 checks = 100.0%)
- **Verify:** `./scripts/goal-verify.sh`
- **Budget:** `max_epics: 3`

## Pass Bar (6/6 Deterministic Checks)

1. `check:go-core-zero-regression` — `go test -race -count=1 ./pkg/core/...` passes and `jiwa-core.wasm` stays `< 2.5 MB` gzipped.
2. `check:byok-audio-render-port-and-adapters` — `StudioRenderPort`, `[data-testid="studio-render-prompt"]`, and `[data-testid="studio-render-btn"]` exist in `web/src` with fail-closed validation and zero hardcoded keys.
3. `check:funding-and-oss-airgap` — `.github/FUNDING.yml` exists and `web/index.html` contains zero static ad network script tags (`googlesyndication`, `doubleclick`, `pagead2`).
4. `check:web-typecheck-and-unit-tests` — `npm --prefix web run typecheck` and `npm --prefix web run test` pass cleanly (preserving `ports.ts` 15-interface ISP invariant).
5. `check:e2e-byok-studio-render-ab-audition` — Playwright `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` passes mocked score → `.wav` → BYOK studio render → A/B audition switch with zero console/page errors.
6. `check:e2e-desktop-only-rail-and-mobile-rehearse-airgap` — Same Playwright E2E asserts `0` rail nodes on `390×844` mobile and in Rehearse posture, and clean non-overlapping placement outside `.jiwa-sheet` on `1440×900` Arrange with `.jiwa-header` height `<= 40px`.

## Locked Contracts

- **ISP Gate (`web/src/editor/domain/ports.ts`):** Declare `StudioRenderPort` as `export type` (preserving `15` `export interface` blocks).
- **Lazy-Loaded Chunks:** Dynamic-`import()` BYOK Studio Render and desktop rail adapters so initial boot entry JS stays within budget.
- **Mobile & Rehearse Sanctuary (Dual-Viewport Verified):** Verify both Desktop (`1440×900`) and Mobile (`390×844`, `scrollWidth <= innerWidth`); shared rehearsal links and mobile docks must never display ads, banners, or tracking scripts.
