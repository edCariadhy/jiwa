# 07. Working Tool Certification — `single-score-mvp`

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Certified By:** SEiT Agent (Black-Box Verification)  
> **Verification Date:** 2026-12-17  
> **Status:** CERTIFIED (`PASS`)

---

## 1. Pre-Flight & Tech Lead Gate Verification

All four domain `06-software.md` artifacts passed Tech Lead review prior to SEiT certification:

| Domain | Status | Review Status | Approved By | HITL Required |
| :--- | :--- | :--- | :--- | :--- |
| `score-core` | `approved` | `approved_by_tech_lead` | `tech-lead` | `false` |
| `engraver` | `approved` | `approved_by_tech_lead` | `tech-lead` | `false` |
| `playback` | `approved` | `approved_by_tech_lead` | `tech-lead` | `false` |
| `editor-ui` | `approved` | `approved_by_tech_lead` | `tech-lead` | `false` |

---

## 2. Production Verification Metrics

| Verification Oracle | Command | Result | Observed Metrics |
| :--- | :--- | :--- | :--- |
| **Workflow Integrity** | `bizwf check --epic single-score-mvp --repo .` | `PASS` | `OK single-score-mvp (column=7_SEiT_Verify, domains=4)` |
| **Mutation Testing** | `bizwf mutate --repo . --json` | `PASS` | `32 / 32` mutants killed (`0` survived, `mutation_score: 1`) |
| **Go Core & CLI Suite** | `go test -race -count=1 ./...` | `PASS` | `cmd/jiwa-cli` (1.013s), `cmd/jiwa-wasm` (1.154s), `pkg/core` (1.310s); `0` races |
| **Core Purity (`AC-14`)** | `go list -f '{{.Imports}}' ./pkg/core/...` | `PASS` | Stdlib-only (`bytes`, `encoding/json`, `fmt`, `math`, `math/big`, `math/bits`, `sort`, `strconv`, `strings`); `0` `syscall/js` or DOM imports |
| **WASM Payload (`AC-15`)** | `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` | `PASS` | `1,430,141` bytes gzipped (`1,419,578` bytes `gzip -9`), `< 2.0 MB` budget; cold boot `21.55ms`, 100x dispatch+compile p95 `0.593ms`, 1,000x dispatch+undo heapDelta `4.33 MB` |
| **TypeScript Typecheck** | `cd web && npx tsc --noEmit` | `PASS` | `0` errors |
| **Vitest Unit & Contract Suite** | `cd web && npx vitest run` | `PASS` | `25` test files passed, `96 / 96` tests passed (`1.32s`) |
| **Playwright E2E Suite** | `cd web && npx playwright test` | `PASS` | `8 / 8` specs passed (`6.3s`), `0` timeouts |

---

## 3. Acceptance Criteria Verification Summary (`AC-1` – `AC-16`)

All golden and negative fixtures in [03c-test-fixtures.md](./03c-test-fixtures.md) (kept immutable) are verified green via black-box test oracles:

- **`AC-1`, `AC-3`, `AC-4`, `AC-5`, `AC-6`, `AC-7`, `AC-8`, `AC-10`, `AC-12`, `AC-16` (Go Core):** Verified via `go test -race -count=1 ./pkg/core/...` covering `TestGoldenCMajorScale`, `TestGoldenHappyBirthdayCore`, `TestGoldenBarAutoRestFill`, `TestPropertyBarCapacityInvariant`, `TestGoldenBeatOverflowBoundary`, `TestFractionInvariants`, `TestDeterministicIDs`, `TestStaticCorePurity`, `TestKeySigAccidentals`, `TestNearestOctavePlacement`, `TestPitchClamping`, `TestUndoRedoByteEquivalence`, `TestPlaybackCompiler`, `TestJiwaJsonRoundTripAndValidation` (11 negative vectors), `TestFlexibleMeters` (`5/10`, `8/10`), and `TestUnbounded300Measures`.
- **`AC-6`, `AC-9`, `AC-13`, `AC-15` (Web Unit & Contracts):** Verified via `npx vitest run` (`25` files, `96` tests) covering `engraver` (MEI serializer, accidentals, beaming, Verovio engraver, SVG geometry extractor, architecture boundary), `playback` (session, value objects, purity, Web Audio player contract, voices/loader, clocks), `editor` (session, key intent policy, overlay projector, chrome/viewport adapters, domain purity), and `core-client` (Gate #2 WASM payload, latency, heap delta, CLI parity).
- **`AC-2`, `AC-4`, `AC-8`, `AC-9`, `AC-11`, `AC-12`, `AC-13`, `AC-16` (Browser E2E):** Verified via `npx playwright test` (`8 / 8` passed in `6.3s`):
  1. `ac02-happy-birthday.spec.ts` (`787ms`)
  2. `ac04-overflow.spec.ts` (`428ms`)
  3. `ac08-undo-redo.spec.ts` (`859ms`)
  4. `ac09-hitmap-latency.spec.ts` (`398ms`)
  5. `ac11-playback-sync.spec.ts` (`1.0s`)
  6. `ac12-save-load.spec.ts` (`891ms`)
  7. `ac13-cli-wasm-parity.spec.ts` (`457ms`)
  8. `ac16-flexible-meter-300bars.spec.ts` (`1.1s`)

---

## 4. Closed-Loop Feedback Summary (For Next `idea-intake` Cycle)

1. **Defect Caught & Resolved During SEiT Verification (`fail-1797467668`):**
   - Initial SEiT E2E run caught a CSS/DOM pointer-interception regression where `<div hidden="" class="jiwa-modal-backdrop">` intercepted clicks across all 8 Playwright specs.
   - Rejecting `editor-ui/software` back to `swe-agent` via `bizwf revise` and recording the invariant via `bizwf learn` resolved the defect cleanly; subsequent full E2E verification passed in `6.3s`.
   - **Process Takeaway:** Ensure `swe-agent` and `tech-lead-domain` gates always run `npx playwright test` against the built `web/dist` bundle before marking `editor-ui/software` ready for SEiT.
2. **Option B Architectural Readiness for Epic 2+:**
   - `pkg/core` remains 100% stdlib-only and compiles cleanly to both native CLI and `1.43 MB` gzipped WASM, ready for Epic 2+ notation features (dotted notes, ties, slurs, lyrics, dynamics) and alternative renderers (*notasi angka*) without AST rewrites.
