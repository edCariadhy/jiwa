# De-boxed Harmonic Voice-Flow Hero Stage, Pure-CSS Motion & E2E Verification

- **Goal:** `studio-home-harmonic-flow-hero` (`.bizwf/goals/studio-home-harmonic-flow-hero/charter.md`)
- **Rationale:** All five remaining oracle failures belong to a single cohesive 4-file vertical slice transforming Studio Home's static preview hero into the de-boxed Animated Harmonic Voice-Flow Stage (pure inline SVG + GPU CSS + unit tests + dual-viewport/live-audition/reduced-motion Playwright E2E). Delivering the SVG stage, CSS motion/reduced-motion rules, unit tests, and E2E checks together validates actual rendered geometry, computed animationName, spotlight opacity contrast, mobile 390x844 layout, and zero regression against goal-studio-home-oracle.sh in one fast epic while leaving 2 epics of budget headroom.

## Target Paths

- `web/src/editor/adapters/emptyPresetView.ts`
- `web/src/styles/editor.css`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/e2e/studio-home-landing.spec.ts`

## Verification Criteria

- web/src/editor/adapters/emptyPresetView.ts removes triple-nested hero card chrome and ALL-CAPS eyebrow pill, floats display typography and borderless audition controls, and renders [data-testid="hero-voice-flow-svg"] with a central Score AST hub, dotted MCP/Agent feeder arc, 4 cubic Bezier .jiwa-flow-conduit + .jiwa-flow-pulse paths (non-scaling-stroke), 4 .jiwa-flow-staff voice groups with authentic 2-bar Ode to Joy D-Major SATB pitch contour, .jiwa-flow-playhead, .jiwa-flow-ripple note halos, data-playing and data-spotlight attributes, clickable voice lanes invoking toggleVoice(role), and full 1-arg constructor and legacy data-testid/copy compatibility.
- web/src/styles/editor.css de-boxes the Studio Home hero across indigo, lilac, and pop moods, defines pure-CSS @keyframes for .jiwa-flow-pulse (calm idle drift + 120 BPM audition mode under data-playing="true"), .jiwa-flow-playhead, and .jiwa-flow-ripple, implements smooth voice spotlight illumination/dimming via data-spotlight and --spotlight-dim (opacity 1 vs <= 0.35), preserves >= 44px mobile touch targets with zero horizontal overflow, and disables .jiwa-flow-* animations inside @media (prefers-reduced-motion: reduce) while preserving static spotlight contrast.
- web/src/editor/adapters/__tests__/chromeViews.test.ts covers hero-voice-flow-svg conduits/pulses/staves/playhead/ripples, data-playing and data-spotlight state sync, interactive SVG voice lane toggleVoice clicks, and 1-arg EmptyPresetView compatibility; web/src/editor/domain/ports.ts remains at 15 interfaces and go test -race -count=1 ./pkg/core/..., npm --prefix web run typecheck, npm --prefix web run test, and npm --prefix web run build stay green within <= 160 KB raw / <= 60 KB gzipped entry JS (>= 4 chunks).
- web/e2e/studio-home-landing.spec.ts asserts desktop (1280x800/1440x900) and mobile (390x844) positive bounding boxes for hero-voice-flow-svg, 4 .jiwa-flow-conduit paths, and 4 .jiwa-flow-staff groups with zero overflow and lazy chunk isolation; live audition data-playing="true" with non-"none" animationName on .jiwa-flow-pulse; spotlight data-spotlight="soprano" with opacity 1 on Soprano and <= 0.35 on Alto/Tenor/Bass; and reducedMotion="reduce" disabling .jiwa-flow-pulse animationName ("none") while keeping spotlight contrast intact.
- ./scripts/goal-harmonic-flow-hero-oracle.sh passes 6/6 (BIZWF_ORACLE_METRIC=100.00) and ./scripts/goal-studio-home-oracle.sh passes with zero console/page/HTTP >= 400 errors.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/__tests__/**`, `web/src/styles/**`, `web/e2e/studio-home-landing.spec.ts`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/package.json`, `web/package-lock.json`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-harmonic-flow-hero-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

## Acceptance & Verification
