# 05b. Implementation Task DAG — `wasm-contracts` (`wasm-contracts-playback-timbre`)

> **Epic:** `wasm-contracts-playback-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 3)  
> **Bounded Domain:** `wasm-contracts` (Wave 1 of 2 — must merge to `main` before Wave 2 `web-playback-dsp` starts)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/contracts/score.ts`, `web/src/contracts/commands.ts`, `web/src/contracts/playback.ts`, `web/src/contracts/index.ts`, `web/src/core-client/deltaCache.ts`, `web/src/core-client/__tests__/deltaCache.test.ts`, `cmd/jiwa-wasm/protocol_test.go`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`, `web/src/playback/**`, `web/src/editor/**`, `web/e2e/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`WC-01`** | Go-Parity TypeScript Timbre Contracts, Commands, `PartTimbrePlan`, `auditionChord` & Barrel Exports | `[]` | `AC-1`, `AC-8` (`FIX-AC1-01..03`) |
| **`WC-02`** | `ImmutableDeltaScoreCache` Tri-State `customTimbres` Fix & Unit + Contract Parity Tests | `["WC-01"]` | `AC-1`, `AC-2` (`FIX-AC1-01..03`, `FIX-AC2-01..04`) |
| **`WC-03`** | Go WASM Protocol Bridge Timbre Lifecycle, `CompilePlayback`, Delta & Rejection Tests | `[]` | `AC-3` (`FIX-AC3-01..04`) |
| **`WC-04`** | Wave 1 Verification: WASM `< 2.5 MB` Gzip Gate, Full Web/Go Suites, Ontology Check & Oracle Check 7 | `["WC-02", "WC-03"]` | `AC-1`, `AC-2`, `AC-3`, `AC-10` (`FIX-AC3-05`, `FIX-AC10-01..02`) |

---

## 2. Detailed Task Specifications

### `WC-01` — Go-Parity TypeScript Timbre Contracts, Commands, `PartTimbrePlan`, `auditionChord` & Barrel Exports
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/contracts/score.ts` *(modify)*
  - `web/src/contracts/commands.ts` *(modify)*
  - `web/src/contracts/playback.ts` *(modify)*
  - `web/src/contracts/index.ts` *(modify)*
- **Implementation Requirements:**
  - In `web/src/contracts/score.ts` (zero external imports — `web_contracts.allowed_imports: []`):
    - Export `BuiltinTimbrePresetID` with all 14 exact literal IDs: `"choir-aah" | "choir-ooh" | "choir-eeh" | "choir-hum" | "grand-piano" | "felt-piano" | "electric-piano" | "bowed-strings" | "pizzicato-strings" | "clarinet" | "flute" | "oboe" | "french-horn" | "pipe-organ"`.
    - Export `TimbrePresetID = BuiltinTimbrePresetID | (string & {})`.
    - Export `TimbreShape` (7 optional `readonly` integer fields: `brightnessPct?`, `attackMs?`, `releaseMs?`, `vibratoDepthCents?`, `vibratoRateTenthsHz?`, `warmthPct?`, `vowelMorphPct?`), `PartTimbre` (`presetId: TimbrePresetID`, `shape?: TimbreShape`), and `CustomTimbrePreset` (`id: string`, `name: string`, `basePresetId: TimbrePresetID`, `shape?: TimbreShape`).
    - Add optional `readonly timbre?: PartTimbre;` to `PartDTO` and optional `readonly customTimbres?: readonly CustomTimbrePreset[];` to `ScoreDTO`.
  - In `web/src/contracts/commands.ts`:
    - Import `CustomTimbrePreset` and `PartTimbre` from `./score`.
    - Add optional `readonly timbre?: PartTimbre;` to the `AddPart` variant of `Command`.
    - Append three variants to `Command`:
      - `{ readonly type: "SetPartTimbre"; readonly partId: string; readonly timbre: PartTimbre | null; }` *(required nullable `timbre`, matching Go `json:"timbre"` without `omitempty`)*
      - `{ readonly type: "SaveCustomTimbre"; readonly preset: CustomTimbrePreset; }`
      - `{ readonly type: "DeleteCustomTimbre"; readonly id: string; }`
  - In `web/src/contracts/playback.ts`:
    - Import `TimbrePresetID` from `./score`.
    - Export `PartTimbrePlan` with all 12 required `readonly` keys matching `pkg/core/playback/instrument.go`: `partId`, `presetId`, `basePresetId`, `instrument`, `midiProgram`, `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, `vowelMorphPct`.
    - Add optional `readonly partTimbres?: readonly PartTimbrePlan[];` to `PlaybackPlan`.
    - Extend `PlaybackPort.auditionChord` to `auditionChord(pitches: readonly number[], partRole?: PartRole, timbre?: PartTimbrePlan): void;` without modifying `web/src/playback/**` or `web/src/editor/**`.
  - In `web/src/contracts/index.ts`:
    - Re-export `BuiltinTimbrePresetID`, `CustomTimbrePreset`, `PartTimbre`, `TimbrePresetID`, `TimbreShape` from `./score`, and `PartTimbrePlan` from `./playback`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && bizwf ontology check --json
  ```
- **`done_when`:** `npm --prefix web run typecheck` exits `0` with zero errors across `web/src/contracts`, `web/src/core-client`, untouched `web/src/playback`, and untouched `web/src/editor`; `bizwf ontology check --json` reports `status: "ok"` with `0` diagnostics; every edited file stays `<= 500` LOC.

---

### `WC-02` — `ImmutableDeltaScoreCache` Tri-State `customTimbres` Fix & Unit + Contract Parity Tests
- **`deps`:** `["WC-01"]`
- **`blast_radius`:**
  - `web/src/core-client/deltaCache.ts` *(modify)*
  - `web/src/core-client/__tests__/deltaCache.test.ts` *(modify)*
- **Implementation Requirements:**
  - In `web/src/core-client/deltaCache.ts`, update `ImmutableDeltaScoreCache.applyDelta` so `nextScore` spreads `customTimbres` strictly when defined:
    ```ts
    ...(prev.customTimbres !== undefined ? { customTimbres: prev.customTimbres } : {}),
    ```
    Do **not** use `prev.customTimbres ?? []` and do **not** drop explicit `[]`. Confirm existing `{ ...part, staves: nextStaves }` preserves `part.timbre` on changed parts and referential identity preserves `part.timbre` on unchanged parts.
  - In `web/src/core-client/__tests__/deltaCache.test.ts`, add deterministic unit tests importing solely from `../../contracts` barrel covering:
    1. **`FIX-AC2-01`:** Single-measure `PutEvent` delta on a score with `customTimbres` (`id: "velvet-choir"`, `basePresetId: "choir-aah"`, sparse `shape`) and per-part `timbre` (`"custom:velvet-choir"` on changed part, `"pizzicato-strings"` on untouched part) preserves `nextScore.customTimbres` verbatim and retains `part.timbre` on both modified and untouched parts.
    2. **`FIX-AC2-02`:** Measure delta on a score omitting `customTimbres` (`"customTimbres" in prev === false`) keeps `"customTimbres" in nextScore === false`, `nextScore.customTimbres === undefined`, and `JSON.stringify(nextScore)` free of `"customTimbres"`.
    3. **`FIX-AC2-03`:** Staff / `measureOrderChanged` splice on a score with explicit `customTimbres: []` and `part.timbre: { presetId: "felt-piano" }` preserves `nextScore.customTimbres` as defined `[]` (`Array.isArray(...) && length === 0`) and keeps `part.timbre` intact.
    4. **`FIX-AC2-04`:** Immutability assertion confirming `nextScore !== prev`, untouched parts keep referential equality, and `prev` measures/timbres remain unmutated.
    5. **`FIX-AC1-01..03`:** Barrel-export contract checks asserting all 14 `BuiltinTimbrePresetID` literals, 12-key `PartTimbrePlan`, `PlaybackPlan.partTimbres`, `AddPart.timbre`, `SetPartTimbre` (both `PartTimbre` and explicit `null`), `SaveCustomTimbre`, `DeleteCustomTimbre`, and `TimbrePresetID` accepting `"custom:velvet-choir"` all typecheck cleanly when imported exclusively from `../../contracts`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- core-client/__tests__/deltaCache.test.ts
  ```
- **`done_when`:** All existing and new tests in `deltaCache.test.ts` pass, `typecheck` passes with `0` errors, and `deltaCache.ts` stays `<= 500` LOC.

---

### `WC-03` — Go WASM Protocol Bridge Timbre Lifecycle, `CompilePlayback`, Delta & Rejection Tests
- **`deps`:** `[]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/protocol_test.go` *(modify — zero edits to `cmd/jiwa-wasm/protocol.go`, `cmd/jiwa-wasm/main.go`, or `pkg/core/**`)*
- **Implementation Requirements:**
  - Add `TestWasmProtocolTimbreCommandsAndPlayback` (and focused subtests as needed) in `cmd/jiwa-wasm/protocol_test.go` exercising `NewBridgeHandler()` across all `FIX-AC3-01..04` scenarios using exact Go Core slug grammar (`id: "warm-horn"` / `"velvet-choir"` on `SaveCustomTimbre` & `DeleteCustomTimbre`; `presetId: "custom:warm-horn"` / `"custom:velvet-choir"` on `SetPartTimbre`):
    1. **`FIX-AC3-01` (Full Command Lifecycle + Undo/Redo):**
       - `AddPart` with `"timbre": {"presetId": "grand-piano"}` succeeds (`ok: true`, `fullScore != nil`) and attaches `"grand-piano"` to the added part.
       - `SaveCustomTimbre` with bare slug `"id": "warm-horn"`, `"name": "Warm Horn"`, `"basePresetId": "french-horn"`, `"shape": {"brightnessPct": 40, "warmthPct": 80, "vibratoDepthCents": 0}` succeeds and populates `CustomTimbres`.
       - `SetPartTimbre` assigning `"presetId": "custom:warm-horn"` succeeds; `Undo` reverts part timbre to `"grand-piano"`; `Redo` restores `"custom:warm-horn"` byte-identically.
       - `SetPartTimbre` with explicit `"timbre": null` clears the part timbre (`Timbre == nil`); `Undo` restores `"custom:warm-horn"`; `Redo` clears it again.
       - `DeleteCustomTimbre` with `"id": "warm-horn"` (after assigning a part to `"custom:warm-horn"`) removes `"warm-horn"` from `CustomTimbres` and atomically detaches referencing parts to `"french-horn"` with merged shape; 1-step `Undo` restores both `CustomTimbres` and the `"custom:warm-horn"` part reference byte-identically.
    2. **`FIX-AC3-02` (`CompilePlayback` 12-Key `partTimbres` & Explicit Zeros):**
       - On a 2+ part score (`Soprano` set to `choir-aah` with explicit `vowelMorphPct: 0, vibratoDepthCents: 0`, and `Piano` set to `felt-piano`), call `CompilePlayback({"humanize":false})`.
       - Unmarshal both into `playback.Plan` AND raw `map[string]any` to assert: `len(plan.PartTimbres) == len(snap.Parts)` in exact `Parts` order, every entry contains all 12 exact JSON keys, and explicit zeros (`"vowelMorphPct":0`, `"vibratoDepthCents":0`) appear verbatim in the JSON string (never omitted).
    3. **`FIX-AC3-03` (`SaveCustomTimbre -> PutEvent` Compact Delta Preservation):**
       - Call `SaveCustomTimbre` (`"velvet-choir"`), assign Soprano to `"custom:velvet-choir"`, then dispatch a single-measure `PutEvent`.
       - Assert `PutEvent` returns `ok: true`, `Delta != nil`, `FullScore == nil`, `len(Delta.UpdatedMeasures) == 1`.
       - Assert `h.session.Snapshot().CustomTimbres` still contains `"velvet-choir"` and subsequent `CompilePlayback` still resolves Soprano to `presetId: "custom:velvet-choir"`, `basePresetId: "choir-aah"`.
    4. **`FIX-AC3-04` (Built-In, Custom, `null`, & Rejection Isolation):**
       - Verify valid built-in presets (`"oboe"`, `"pipe-organ"`), valid saved custom preset, and `null` all succeed.
       - Snapshot `beforeJSON := h.ExportJSON()`, then dispatch invalid commands: unknown built-in preset (`"laser-harp"`), dangling custom ref (`"custom:missing-id"`), invalid custom slug (`"custom:bad"` in `SaveCustomTimbre.preset.id`), and out-of-range shape (`"brightnessPct": 150`).
       - Assert every invalid call returns `ok: false`, `error != nil`, and `h.ExportJSON() == beforeJSON` (zero state corruption).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestWasmProtocolTimbre' ./cmd/jiwa-wasm/...
  ```
- **`done_when`:** All timbre protocol bridge tests pass with `-race` and zero edits to `cmd/jiwa-wasm/protocol.go` or `pkg/core/**`.

---

### `WC-04` — Wave 1 Verification: WASM `< 2.5 MB` Gzip Gate, Full Web/Go Suites, Ontology Check & Oracle Check 7
- **`deps`:** `["WC-02", "WC-03"]`
- **`blast_radius`:**
  - Read-only verification only (no tracked source edits; optionally rebuilds gitignored `web/public/jiwa-core.wasm` if stale so `gate2Parity.test.ts` matches `HEAD`)
- **Implementation Requirements:**
  - Build `jiwa-core.wasm` with `GOOS=js GOARCH=wasm go build -ldflags="-s -w"` and assert `gzip -9` byte size is strictly `< 2,621,440` bytes (`FIX-AC3-05`).
  - Run full `go test -race -count=1 ./cmd/jiwa-wasm/...` and `go test -race -count=1 ./pkg/core/...`.
  - Run `npm --prefix web run typecheck && npm --prefix web run test` (confirming `deltaCache.test.ts`, `wasmClient.test.ts`, `gate2Parity.test.ts`, and all untouched `playback`/`editor` suites pass).
  - Run `bizwf ontology check --json` and confirm `status: "ok"` with `0` diagnostics.
  - Verify `git diff --name-only` touches **only** the 7 exclusive Wave 1 paths (zero diff in `pkg/core/**`, `cmd/jiwa-wasm/protocol.go`, `web/src/playback/**`, `web/src/editor/**`, `web/e2e/**`, `docs/ontology.cue`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).
  - Run `./scripts/goal-timbre-oracle.sh` and record that Check 7 (`check:wasm-build-and-contracts`) passes alongside all 6 prior checks (`>= 7/12` after Wave 1, unblocking Wave 2 `web-playback-dsp` to turn Check 9 green for `>= 8/12`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/... && \
  GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-wc.wasm ./cmd/jiwa-wasm && \
  test "$(gzip -9 -c /tmp/jiwa-core-wc.wasm | wc -c)" -lt 2621440 && \
  rm -f /tmp/jiwa-core-wc.wasm && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  bizwf ontology check --json && \
  test -z "$(git diff --name-only -- pkg/core cmd/jiwa-wasm/protocol.go cmd/jiwa-wasm/main.go web/src/playback web/src/editor web/e2e docs/ontology.cue testdata/corpus scripts/goal-timbre-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  ./scripts/goal-timbre-oracle.sh
  ```
- **`done_when`:** All commands exit `0` (with `./scripts/goal-timbre-oracle.sh` passing Check 7 + all 6 prior checks = `7/12`), `gzip -9 jiwa-core.wasm` is `< 2,621,440` bytes, `bizwf ontology check --json` reports `status: "ok"`, and zero forbidden/Wave-2/Epic-4 files are modified.
