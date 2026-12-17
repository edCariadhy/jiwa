# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`single-score-mvp`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: human`), `03a-wireframe.md`, `03b-design.md`, `AGENTS.md`  
> **Owner:** `software-principal`  
> **Bounded Domains:** `domains: [score-core, engraver, playback, editor-ui]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` Option B guardrails (see Section 8).

---

## 1. Architectural Overview & System Goals

`jiwa` Epic 1 (`single-score-mvp`) implements **Option B**: a strictly decoupled, offline-first music score editor separating **notation-agnostic musical semantics** (Pure Go 1.27 stdlib compiled to both browser WASM and native CLI), **delegated Western staff engraving** (local Verovio WASM behind `EngraverPort`), **Web Audio playback** (13 locally-bundled piano samples + deterministic CI synth fallback behind `PlaybackPort`), and a **keyboard-first Vanilla TypeScript UI** (`editor-ui`) communicating strictly through narrow port contracts.

### Non-Negotiable Architectural Invariants
1. **Zero Floating-Point Musical Time:** Every AST duration, measure capacity, pickup override, and playback beat offset is an exact normalized rational `Fraction{Num, Den int64}` (`Den > 0`, `gcd(|Num|, Den) == 1`). Seconds (`startSec`, `durationSec`) are computed once inside `PlaybackCompiler` from reduced rational offsets.
2. **Pure Core & Dual-Target Parity:** `pkg/core` imports Go standard library packages **only** (zero `syscall/js`, zero third-party deps, zero randomness/wall-clock calls). Replaying any command sequence via native `cmd/jiwa-cli` or browser `cmd/jiwa-wasm` MUST yield byte-for-byte identical canonical `.jiwa.json` and `PlaybackPlan` JSON (`AC-13`).
3. **Unidirectional Port Dependency & Zero Direct AST Mutation:** `editor-ui` depends strictly on `ScoreCorePort`, `EngraverPort`, `PlaybackPort`, and read-only DTOs under `web/src/contracts/`. Neither `editor-ui`, `engraver`, nor `playback` ever mutates musical state directly.
4. **Hot-Path 0-WASM Boundary:** JS↔WASM boundary crossings occur strictly on discrete user commands (edit, undo/redo, compile playback, save/load). The `60fps` `requestAnimationFrame` playhead loop and pointer hover hit-testing execute **100% inside JS/SVG** against cached `RenderedScore` hit-maps (`0` WASM calls, `0` DOM layout reflows).
5. **Offline-First Determinism:** Zero external runtime network requests (no CDN WASM, no remote SoundFonts, no Google Fonts). All static assets (`jiwa-core.wasm`, `verovio-wasm`, 13 piano MP3s) are locally bundled and verified under Playwright offline network-abort checks.

---

## 2. C4 Level 1 — System Context

`jiwa` runs wholly on the user's local machine—either inside a desktop web browser as a local static SPA or on the host OS as a native Go CLI binary (`jiwa-cli`). Both execution modes read and write identical versioned `.jiwa.json` (`schemaVersion: "1.0"`) documents.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor / System | Type | Responsibility & Interaction Boundary |
| :--- | :--- | :--- |
| **Laptop Musician ("Raka")** | Primary User | Enters melodies using Sibelius-style laptop keyboard shortcuts (`2–6`, `7`, `A–G`, `R`, `=/-/0`, arrows, `Space`, `Cmd/Ctrl+Z/S/O`) with zero numpad required; selects events via pointer; exports/reloads `.jiwa.json`. |
| **CLI Dev & CI Harness ("Nadia" / `seit-agent`)** | Secondary User / Verifier | Runs `go test -race`, replays golden command scripts through native `jiwa-cli`, verifies CLI ↔ WASM byte-identical outputs, and executes offline Playwright E2E suites. |
| **Desktop Web Browser Runtime** | Host Platform | Provides keyboard/pointer DOM events, SVG rendering, Web Audio API (`AudioContext`), and local file download / `<input type="file">`. |
| **Local Filesystem (`.jiwa.json`)** | Local Storage | Stores portable canonical score documents (`schemaVersion: "1.0"`). Shared byte-for-byte between Browser SPA and native `jiwa-cli`. |
| **Remote Backend / Cloud / CDN** | Explicitly Excluded | **None in Epic 1.** Zero network calls at runtime; enforced by Playwright offline route-abort tests (`AC-15`). |

---

## 3. C4 Level 2 — Containers & Bounded Domains

The system decomposes into **6 deployable/runnable containers** mapped cleanly onto **4 strictly bounded domains** (`domains: [score-core, engraver, playback, editor-ui]`) with **zero overlapping directory ownership** so parallel SWE worktrees never collide.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

### Bounded Domain Ownership Matrix (`domains: [score-core, engraver, playback, editor-ui]`)

| Bounded Domain | Owned Repository Paths (Exclusive Write Scope) | Runtime Containers | Explicit Dependencies | Must NEVER Touch |
| :--- | :--- | :--- | :--- | :--- |
| **`score-core`** | `go.mod`, `pkg/core/**`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/**`, `web/src/core-client/**` | `pkg/core` (Go lib), `jiwa-core.wasm` + `WasmScoreCoreClient`, `jiwa-cli` (native binary) | Go 1.27 stdlib only (`pkg/core`); `syscall/js` strictly isolated in `cmd/jiwa-wasm`; read-only `web/src/contracts/**` (`core-client`) | Verovio, MEI, SVG DOM, Web Audio, UI state, external Go modules |
| **`engraver`** | `web/src/engraver/**`, `web/public/vendor/verovio/**` | `VerovioEngraver` (`ScoreDTO -> MEI -> Multi-Page SVG + HitMap`) | Local Verovio WASM (non-Humdrum), read-only `web/src/contracts/**` | `pkg/core`, `ScoreCorePort`, `PlaybackPort`, keyboard/UI state, Web Audio |
| **`playback`** | `web/src/playback/**`, `web/public/audio/**`, `scripts/build-piano-samples.*` | `WebAudioPlayer` (13-sample piano + `SynthFallback` + `ClockSource` + lookahead scheduler) | Browser Web Audio API, read-only `web/src/contracts/**` (`PlaybackPlan`, `PlaybackPort`) | `ScoreDTO` AST walking, `pkg/core`, WASM bridge, Verovio, DOM/SVG rendering |
| **`editor-ui`** | `web/src/editor/**`, `web/src/styles/**`, `web/src/contracts/**` (frozen contract bootstrap), `web/src/main.ts`, `web/index.html`, `web/vite.config.ts`, `web/package.json`, `web/tsconfig.json`, `web/e2e/**` | `EditorShell & Unified-viewBox SVG Overlay` (Vanilla TS + Vite SPA) | `ScoreCorePort`, `EngraverPort`, `PlaybackPort`, read-only DTOs in `web/src/contracts/**` | Direct AST mutation, `globalThis.__jiwaCore` internals, Verovio/MEI internals, Web Audio scheduling internals |

> **Contract Freeze Rule for Parallel Worktrees:** `web/src/contracts/` contains **zero runtime business logic**—only pure TypeScript types and port interfaces frozen verbatim from Section 5 of this TRD. `editor-ui` bootstraps the contract files from Section 5; `score-core` (`web/src/core-client`), `engraver`, and `playback` import exclusively from `web/src/contracts/*`. Any breaking change to `web/src/contracts/` requires a Principal revision to `04a-trd-i-c4.md`.

### Container Budget & Performance Envelope

| Container / Artifact | Hard Budget / SLA | Verification Gate |
| :--- | :--- | :--- |
| `jiwa-core.wasm` (`GOOS=js GOARCH=wasm -ldflags="-s -w"`) | **`< 2.0 MB` gzipped** (target `<= 1.2 MB`); cold streaming boot `< 300ms`; dispatch p95 `< 5ms` | Gate #2, `AC-15` |
| `verovio-wasm` (non-Humdrum static asset) | **`<= 2.0 MB` gzipped** (target `<= 1.8 MB`); warm 8-bar render p95 `< 50ms` (32-bar `< 120ms`) | Gate #1, `AC-9` |
| `EditorShell` JS + CSS (`web/src/`) | **`<= 80 KB` gzipped** (target `<= 50 KB`); keystroke-to-paint 8-bar p95 `< 65ms` | `AC-15` |
| Local Piano MP3 Pack (13 samples `C3`–`C6`, minor 3rds) | **`<= 400 KB` total** (target `~330 KB`); first `Space` gesture-to-sound `< 300ms`; `0` CDN calls | `AC-11` |
| `rAF` Playhead Hot Path | **`< 2ms`/frame**, **`0` JS↔WASM calls**, **`0` DOM reflows** | `AC-11` |

---

## 4. Layer 2 — Cross-Domain State Handoff Architecture

Because `state_diagram_needed: true` and all 4 bounded domains collaborate across three coupled lifecycles (**Editor Session Mode**, **Document Persistence & History**, and **Audio Readiness**), the diagram below freezes **exact domain ownership and inter-container handoff contracts** without duplicating `02b` user-facing prose or `05a` per-domain internal reducer states.

![Layer 2: Cross-Domain State Handoff](./diagrams/04a-state-handoff.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-state-handoff.excalidraw](./diagrams/04a-state-handoff.excalidraw)*

### Cross-Domain Handoff Invariants
1. **Flow A — Atomic Discrete Edit & Re-Engrave:**
   - `editor-ui` builds a typed `Command` and awaits `ScoreCorePort.dispatch(cmd)`.
   - On **`ErrBarOverflow`** (or any `DomainError`), `score-core` guarantees zero AST mutation and zero history push; `editor-ui` triggers the `<= 100ms` warm-amber caret flash (`#b45309`, `aria-live="assertive"`) and skips `EngraverPort.render()`.
   - On **OK**, `score-core` returns `DispatchResult` (with incremental `MeasurePatch[]` or full `ScoreDTO`, updated `revision`/`isDirty`/`canUndo`/`canRedo`). `editor-ui` updates its local read-only `ScoreDTO` snapshot, invalidates any cached `PlaybackPlan`, invokes `EngraverPort.render(score)`, and updates the unified-`viewBox` SVG overlay (`NoteEntry` caret, `lastEnteredEventId` halo, ghost `+` end caret, or `Navigate` pill).
2. **Flow B — Single-Gesture Playback Boot & 60fps Sync:**
   - On `Space` / `Shift+Space`, `editor-ui` **synchronously** calls `PlaybackPort.unlock()` inside the DOM `keydown`/click callstack (satisfying Safari/Chromium user-gesture autoplay policy).
   - If the cached `PlaybackPlan` is absent or stale (`plan.scoreRevision !== currentRevision`), `editor-ui` calls `ScoreCorePort.compilePlayback()` once and passes the immutable `PlaybackPlan` to `PlaybackPort.loadPlan(plan)` + `PlaybackPort.play(startSec)`.
   - `playback` priority-decodes only the distinct piano samples needed by `plan.events` (`< 150ms`), or switches cleanly to `SynthFallback` + `PerformanceClock` if decoding fails/times out, `?audio=synth` is set, or headless Chromium reports a stalled `AudioContext.currentTime`.
   - During `Playing`, `playback` emits `onPlayhead({ timeSec, activeEventId, activeMeasureId, progressInEvent })` on each `rAF` tick. `editor-ui` reads `anchorX`, `staffTop`, `staffBottom`, and `systemIndex` from the cached `Map<EventId, EventHitBox>` (`0` WASM calls) and moves the SVG playhead without sweeping backward across system line wraps.
3. **Flow C — Read-Only Guard & Pause Invalidation:**
   - While `editor-ui` is in **`Playing`**, mutating keys (`A–G`, `R`, `Backspace`, `Delete`, `Cmd/Ctrl+Z`) are rejected at `editor-ui` with **zero** calls to `ScoreCorePort`.
   - `Space` or `document.visibilitychange === 'hidden'` invokes `PlaybackPort.pause()`, freezing `pausedSec` and switching the overlay playhead to dashed amber.
   - Any explicit navigation or edit trigger from **`Paused`** (`N`/`Enter`, arrows, pointer click, Undo/Redo) calls `PlaybackPort.stop()` **first** (clearing the paused playhead so audio state can never desync from an edited score) before entering Flow A.
   - `Esc` or `PlaybackPort.onEnded` invokes `PlaybackPort.stop()` and transitions `editor-ui` cleanly to **`Navigate`**.
4. **Flow D — Lossless `.jiwa.json` Save / Load:**
   - `Cmd/Ctrl+S` calls `ScoreCorePort.exportJson()`, writes the UTF-8 `.jiwa.json` download, and calls `ScoreCorePort.markClean()` (`cleanRevision = revision`, `isDirty = false`).
   - `Cmd/Ctrl+O` prompts if `isDirty`, stops active playback (`PlaybackPort.stop()`), and calls `ScoreCorePort.loadJson(raw)`. If validation fails, `score-core` returns a typed `DomainError` leaving the active score 100% untouched while `editor-ui` displays the dismissible inline red error banner (`03a-wireframe.md`). On success, `editor-ui` re-engraves and opens safely in **`Navigate`** (`Saved`, first event selected).

---

## 5. Frozen Cross-Domain Contracts & Schemas

### 5.1 Go Package Layout & Build Targets (`score-core`)

```text
go.mod                          # module github.com/jiwa/jiwa (go 1.27, ZERO external require)
pkg/core/
  fraction.go                   # Fraction{Num, Den int64}, exact GCD normalization, arithmetic
  id.go                         # Deterministic ID minting (m_, v_, e_, p_, s_) via Score.NextID
  ast.go                        # Score, Metadata, MeasureMeta, TimeSignature, KeySignature, Tempo, Part, Staff, Measure, Voice, Event, Pitch
  errors.go                     # Typed DomainError + ErrBarOverflow structured payload
  invariants.go                 # EffectiveCapacity, MetricOrigin, Generalized Auto-Rest Decomposition (dyadic + non-dyadic), Full Score Validator
  commands.go                   # Command discriminated union, pure Apply(score, cmd) -> (Score, Inverse, AffectedMeasures, error)
  history.go                    # Session / History stack (undo/redo branch truncation, revision/cleanRevision dirty tracking)
  playback.go                   # Pure PlaybackCompiler: Compile(score) -> PlaybackPlan (gapless TimedEvent[])
  codec.go                      # Strict .jiwa.json v1.0 canonical serializer & validator
  *_test.go                     # Unit, property (>= 1,000 randomized command sequences), golden fixture, static AST audit tests
cmd/jiwa-cli/
  main.go                       # Native CLI: validate, replay (command JSON -> canonical .jiwa.json), compile-playback
cmd/jiwa-wasm/
  main.go                       # GOOS=js GOARCH=wasm bridge ONLY; isolates syscall/js, holds Session handle, registers globalThis.__jiwaCore
web/src/core-client/
  wasmClient.ts                 # Thin TS adapter implementing ScoreCorePort over globalThis.__jiwaCore + local ScoreDTO cache
```

**Static Architecture Enforcement Tests (Owned by `score-core`, run in `go test -race ./...`):**
- `pkg/core` MUST contain **0** imports of `syscall/js`, `net/*`, `os/exec`, `math/rand`, `crypto/rand`, or `time.Now`.
- AST and Command structs in `pkg/core` MUST contain **0** `float32` or `float64` fields (floats permitted exclusively in `PlaybackPlan` output fields `StartSec`, `DurationSec`, `TotalDurationSec`).
- `wasm_exec.js` MUST be copied from `$(go env GOROOT)/lib/wasm/wasm_exec.js` (or `misc/wasm/wasm_exec.js`) at build time so it always matches Go `1.27.4`.

---

### 5.2 Canonical `.jiwa.json` v1.0 Schema (Frozen Wire & File Format)

All JSON keys use `camelCase`. All structural arrays (`measureMap`, `parts`, `staves`, `measures`, `voices`, `events`) are slices so Epic 2 SATB and Epic 4 *notasi angka* extend without breaking `schemaVersion: "1.0"`.

```json
{
  "schemaVersion": "1.0",
  "nextId": 31,
  "metadata": {
    "title": "Happy Birthday",
    "composer": "Traditional"
  },
  "measureMap": [
    {
      "measureId": "m_1",
      "index": 0,
      "timeSignature": { "beats": 3, "beatType": 4 },
      "capacityOverride": { "num": 1, "den": 4 },
      "keySignature": { "fifths": 0, "mode": "major" },
      "tempo": { "beatUnit": { "num": 1, "den": 4 }, "bpm": 120 }
    },
    {
      "measureId": "m_2",
      "index": 1
    }
  ],
  "parts": [
    {
      "partId": "p_1",
      "name": "Melody",
      "staves": [
        {
          "staffId": "s_1",
          "clef": "treble",
          "measures": [
            {
              "measureId": "m_1",
              "voices": [
                {
                  "voiceId": "v_1",
                  "events": [
                    {
                      "eventId": "e_1",
                      "kind": "note",
                      "duration": { "num": 1, "den": 8 },
                      "pitch": { "step": "G", "alter": 0, "octave": 4 }
                    },
                    {
                      "eventId": "e_2",
                      "kind": "note",
                      "duration": { "num": 1, "den": 8 },
                      "pitch": { "step": "G", "alter": 0, "octave": 4 }
                    }
                  ]
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

#### Strict `.jiwa.json` v1.0 Validation Rules (Reject Cleanly on Violation)
1. **Schema Version:** `schemaVersion` MUST equal `"1.0"` (missing or major version `!= 1` rejects with `ErrSchemaVersion`).
2. **Fractions:** Every `Fraction{num, den}` MUST satisfy `den > 0`, `num >= 0` (and `num > 0` for durations and `capacityOverride`), and reduced form (`gcd(num, den) == 1`).
3. **Time Signature:** `measureMap[0].timeSignature` is required; `beats >= 1` and `beatType >= 1` (arbitrary positive integers, including non-dyadic meters `5/10`, `8/10`).
4. **Pickup Override:** `capacityOverride` is permitted ONLY on `measureMap[0]` (when present: `0 < capacityOverride < Fraction{beats, beatType}`).
5. **Key Signature & Tempo:** `measureMap[0].keySignature` (`fifths ∈ [-7..+7]`, `mode ∈ {"major","minor"}`; Epic 1 UI exposes `fifths ∈ [-3..+3]` `"major"`) and `measureMap[0].tempo` (`bpm ∈ [40..240]`, `beatUnit == {1, 4}`).
6. **Structural Integrity & Unbounded Measures:** `len(measureMap) >= 1` (**no upper measure-count cap**); every `measureMap[i].measureId` matches `parts[0].staves[0].measures[i].measureId` in identical order; all node IDs across the score are globally unique, match `^[a-z]+_[1-9][0-9]*$`, and have numeric suffix `< nextId`.
7. **Pitch Bounds:** Every `kind == "note"` has `pitch` with `step ∈ {C,D,E,F,G,A,B}`, `alter ∈ [-2..+2]` (Epic 1 UI `-1|0|+1`), MIDI pitch in `[48..96]` (`C3..C7`). Every `kind == "rest"` MUST omit `pitch`.
8. **Universal Bar Capacity Invariant:** For every measure `m` and voice `v`, `sum(e.duration for e in v.events) == EffectiveCapacity(m)` exactly.

---

### 5.3 Typed Domain Error Taxonomy & Command Union

#### Typed `DomainError` Wire Shape
```ts
export type DomainErrorCode =
  | "ErrBarOverflow"
  | "ErrMinMeasures"
  | "ErrInvalidDuration"
  | "ErrInvalidTimeSignature"
  | "ErrInvalidPickup"
  | "ErrInvalidKeySignature"
  | "ErrInvalidTempo"
  | "ErrOutOfRange"
  | "ErrInvalidTarget"
  | "ErrSchemaVersion"
  | "ErrInvalidScore";

export interface BarOverflowDetails {
  measureId: string;
  voiceId: string;
  offset: Fraction;
  attemptedDuration: Fraction;
  remainingCapacity: Fraction;
}

export interface DomainError {
  code: DomainErrorCode;
  message: string;
  overflow?: BarOverflowDetails; // Present iff code === "ErrBarOverflow"
}
```

#### Complete Command Union (`web/src/contracts/commands.ts`)
Every AST mutation flows through one of these 14 pure, invertible commands:

| Command `type` | Payload Fields | Semantics & Invariants |
| :--- | :--- | :--- |
| `PutEvent` | `measureId`, `voiceId`, `offset: Fraction`, `kind: "note"\|"rest"`, `duration: Fraction`, `pitch?: Pitch` | Overwrites `[offset, offset+duration)` within `EffectiveCapacity(m)` and refills displaced gaps via generalized rational auto-rest decomposition. Preserves unchanged `EventID`s. Rejects with `ErrBarOverflow` if `offset + duration > EffectiveCapacity(m)`. |
| `DeleteEvent` | `measureId`, `voiceId`, `eventId` | Replaces target `Note` with canonical beat-aligned `Rest`(s) preserving surrounding `EventID`s; no-op (non-error) if already a `Rest` (does not push duplicate undo entry if unchanged). |
| `SetEventPitch` | `measureId`, `voiceId`, `eventId`, `pitch: Pitch` | Sets exact sounding `Pitch` (clamped/validated within `C3..C7`) on an existing `Note`. |
| `TransposeEvent` | `measureId`, `voiceId`, `eventId`, `diatonicSteps?: number`, `octaves?: number` | Shifts `Note` by `±1` diatonic step in active key signature or `±1` octave, clamping cleanly to `C3..C7` (`MIDI 48..96`). |
| `SetEventAccidental` | `measureId`, `voiceId`, `eventId`, `alter: -1 \| 0 \| 1` | Sets explicit sounding `Pitch.Alter` (`♭`/`♮`/`♯`) on an existing `Note`. |
| `SetEventDuration` | `measureId`, `voiceId`, `eventId`, `duration: Fraction` | Resizes an existing event at its current `offset`, refilling/consuming adjacent slots. Rejects with `ErrBarOverflow` if `offset + duration > EffectiveCapacity(m)`. |
| `AppendMeasure` | `afterMeasureId?: string` | Appends a new empty measure (initialized with canonical empty-bar rest decomposition) at score end (or after `afterMeasureId`). No upper measure limit. |
| `AppendMeasureAndPutEvent` | `kind: "note"\|"rest"`, `duration: Fraction`, `pitch?: Pitch` | **Atomic ghost-caret (`+`) command:** appends a new measure at score end and inserts the event at offset `0/1` in **1 single undo step** (`AC-2`, `AC-8`). |
| `DeleteMeasure` | `measureId` | Removes the specified measure and re-indexes `measureMap`. Rejects with `ErrMinMeasures` when `len(measureMap) == 1`. |
| `SetTimeSignature` | `beats: number`, `beatType: number` | Updates score-wide time signature on `measureMap[0]` (any positive integers `beats >= 1, beatType >= 1`). Re-normalizes empty/trailing rests; rejects with `ErrBarOverflow` if any measure contains pitched notes extending past the new capacity (or if existing `capacityOverride >= newBarDuration`). |
| `SetPickupDuration` | `capacityOverride: Fraction \| null` | Sets (`0 < cap < BarDuration`) or clears (`null`) Bar 0 anacrusis. Re-normalizes Bar 0 rests; rejects with `ErrBarOverflow` if pitched notes in Bar 0 exceed the new pickup capacity. |
| `SetKeySignature` | `fifths: number`, `mode: "major"` | Updates score-wide key signature (`fifths ∈ [-3..+3]` in Epic 1 UI; schema `[-7..+7]`). Existing notes keep their canonical sounding `Pitch` unchanged. |
| `SetTempo` | `bpm: number` | Updates score-wide tempo (`40 <= bpm <= 240` integer). |
| `SetMetadata` | `title?: string`, `composer?: string` | Updates score title/composer metadata cleanly on the undo stack. |

> **Deterministic Nearest-Octave Resolution:** May be resolved cleanly via a pure helper (`ResolveNearestOctave(score, measureId, offset, step, keySig)`) exposed by `score-core` (or passed as `autoOctaveStep` option in `PutEvent` so CLI and browser share 100% identical nearest-octave placement — **recommended:** accept optional `pitchInput: { step: PitchStep }` on `PutEvent` / `AppendMeasureAndPutEvent` alongside explicit `pitch?: Pitch` so `pkg/core` itself computes tie-free nearest-octave placement and key-signature diatonic `alter` identically in CLI and WASM!).

---

### 5.4 Frozen TypeScript Port Interfaces (`web/src/contracts/`)

All four domains compile strictly against these verbatim interfaces (`strict: true`, `noUncheckedIndexedAccess: true`):

```ts
// web/src/contracts/score.ts
export interface Fraction { readonly num: number; readonly den: number; }
export type PitchStep = "C" | "D" | "E" | "F" | "G" | "A" | "B";
export type Alter = -2 | -1 | 0 | 1 | 2;
export interface Pitch { readonly step: PitchStep; readonly alter: Alter; readonly octave: number; }

export interface TimeSignature { readonly beats: number; readonly beatType: number; }
export interface KeySignature { readonly fifths: number; readonly mode: "major" | "minor"; }
export interface Tempo { readonly beatUnit: Fraction; readonly bpm: number; }

export interface MeasureMetaDTO {
  readonly measureId: string;
  readonly index: number;
  readonly timeSignature?: TimeSignature;
  readonly capacityOverride?: Fraction;
  readonly keySignature?: KeySignature;
  readonly tempo?: Tempo;
}

export interface NoteEventDTO {
  readonly eventId: string;
  readonly kind: "note";
  readonly duration: Fraction;
  readonly pitch: Pitch;
}
export interface RestEventDTO {
  readonly eventId: string;
  readonly kind: "rest";
  readonly duration: Fraction;
}
export type EventDTO = NoteEventDTO | RestEventDTO;

export interface VoiceDTO { readonly voiceId: string; readonly events: readonly EventDTO[]; }
export interface MeasureDTO { readonly measureId: string; readonly voices: readonly VoiceDTO[]; }
export interface StaffDTO { readonly staffId: string; readonly clef: "treble"; readonly measures: readonly MeasureDTO[]; }
export interface PartDTO { readonly partId: string; readonly name: string; readonly staves: readonly StaffDTO[]; }

export interface ScoreDTO {
  readonly schemaVersion: "1.0";
  readonly nextId: number;
  readonly metadata: { readonly title: string; readonly composer: string };
  readonly measureMap: readonly MeasureMetaDTO[];
  readonly parts: readonly PartDTO[];
}
```

```ts
// web/src/contracts/ports.ts
export interface MeasurePatch {
  readonly measureId: string;
  readonly meta: MeasureMetaDTO;
  readonly measure: MeasureDTO;
}

export interface ScoreDelta {
  readonly nextId: number;
  readonly metadata?: { readonly title: string; readonly composer: string };
  readonly measureOrderChanged: boolean;
  readonly measureIds?: readonly string[];   // Present when measures added/deleted
  readonly updatedMeasures: readonly MeasurePatch[];
}

export interface HistoryMeta {
  readonly revision: number;
  readonly cleanRevision: number;
  readonly isDirty: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export type DispatchResult =
  | {
      readonly ok: true;
      readonly history: HistoryMeta;
      readonly affectedMeasureIds: readonly string[];
      readonly createdEventId?: string;
      readonly delta?: ScoreDelta;
      readonly fullScore?: ScoreDTO; // Returned on load/structural reset
    }
  | {
      readonly ok: false;
      readonly error: DomainError;
      readonly history: HistoryMeta;
    };

export interface ScoreCorePort {
  init(): Promise<void>;
  getScore(): ScoreDTO;
  getHistoryMeta(): HistoryMeta;
  dispatch(cmd: Command): DispatchResult;
  undo(): DispatchResult;
  redo(): DispatchResult;
  compilePlayback(): PlaybackPlan;
  exportJson(): string;
  loadJson(rawJson: string): DispatchResult;
  markClean(): HistoryMeta;
  dispose(): void;
}
```

```ts
// web/src/contracts/engraver.ts
export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number; }

export interface EventHitBox {
  readonly eventId: string;
  readonly measureId: string;
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;         // Normalized to page SVG viewBox coordinate space
  readonly anchorX: number;    // Notehead/rest visual center X (excluding leading accidental)
  readonly staffTop: number;   // Top line Y of owning staff in page viewBox coordinates
  readonly staffBottom: number;// Bottom line Y of owning staff in page viewBox coordinates
}

export interface MeasureHitBox {
  readonly measureId: string;
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly contentEndX: number; // Right barline X for Ghost '+' End Caret & playhead end snap
  readonly staffTop: number;
  readonly staffBottom: number;
}

export interface PageRender {
  readonly pageIndex: number;
  readonly viewBox: string;
  readonly width: number;
  readonly height: number;
  readonly svgMarkup: string;
}

export interface RenderedScore {
  readonly pages: readonly PageRender[];
  readonly events: ReadonlyMap<string, EventHitBox>;
  readonly measures: ReadonlyMap<string, MeasureHitBox>;
  readonly renderDurationMs: number;
}

export interface EngraverOptions {
  readonly pageWidthPx: number;   // e.g. 920px matching 03b-design.md --jiwa-sheet-max-w
  readonly scale?: number;        // Default 40 (Verovio standard legible staff size)
}

export interface EngraverPort {
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}
```

```ts
// web/src/contracts/playback.ts
export interface TimedEvent {
  readonly eventId: string;
  readonly measureId: string;
  readonly startBeat: Fraction;     // Exact whole-note rational offset from score start
  readonly durationBeat: Fraction;  // Exact whole-note rational duration
  readonly startSec: number;        // Gapless: ev[i].startSec + ev[i].durationSec === ev[i+1].startSec
  readonly durationSec: number;
  readonly isRest: boolean;
  readonly midiPitch: number;       // 48..96 for notes; -1 for rests
  readonly velocity: number;        // 90 for notes; 0 for rests
}

export interface PlaybackPlan {
  readonly scoreRevision: number;
  readonly tempoBpm: number;
  readonly totalDurationBeat: Fraction;
  readonly totalDurationSec: number;
  readonly events: readonly TimedEvent[];
}

export type AudioBackendMode = "idle" | "loading" | "piano" | "synth-fallback";
export type TransportState = "stopped" | "playing" | "paused";

export interface PlayheadFrame {
  readonly timeSec: number;
  readonly activeEventId: string | null;
  readonly activeMeasureId: string | null;
  readonly progressInEvent: number; // [0..1] for smooth linear interpolation to next anchorX
}

export interface PlaybackPort {
  unlock(): void; // MUST be called synchronously inside user gesture handler
  loadPlan(plan: PlaybackPlan): void;
  play(fromSec?: number): Promise<void>;
  pause(): number; // Returns frozen pausedSec
  stop(): void;
  getBackendMode(): AudioBackendMode;
  getTransportState(): TransportState;
  onPlayhead(cb: (frame: PlayheadFrame) => void): () => void;
  onEnded(cb: () => void): () => void;
  onBackendChange(cb: (mode: AudioBackendMode) => void): () => void;
  dispose(): void;
}
```

---

### 5.5 JS ↔ WASM Wire Protocol & Delta Scaling (`cmd/jiwa-wasm` ↔ `web/src/core-client`)

To keep `jiwa-core.wasm` stateless-pure inside `pkg/core` while hitting **`< 5ms` p95** even on unbounded `300+`-measure scores (`AC-16`):

1. **Global Bridge Surface (`globalThis.__jiwaCore`):**
   `cmd/jiwa-wasm/main.go` registers a single lifecycle-managed namespace on `globalThis.__jiwaCore` exposing UTF-8 JSON-string methods:
   - `newSession() -> string` (returns `SessionInitResponse` with initial 4-bar `4/4` `ScoreDTO` + `HistoryMeta`)
   - `dispatch(cmdJson: string) -> string` (returns `DispatchResult` JSON; sends `ScoreDelta` containing only `updatedMeasures` rather than full score JSON whenever `len(measureMap) > 16` or on single-measure edits)
   - `undo() -> string` / `redo() -> string` (returns `DispatchResult` JSON)
   - `compilePlayback() -> string` (returns `PlaybackPlan` JSON)
   - `exportJson() -> string` (returns canonical `.jiwa.json` v1.0 string)
   - `loadJson(rawJson: string) -> string` (returns `DispatchResult` JSON with `fullScore`)
   - `markClean() -> string` (returns `HistoryMeta` JSON)
   - `dispose() -> void` (releases all `js.Func` handles cleanly — zero leaks across 1,000 cycles per Gate #2)
2. **Client-Side Read-Only Snapshot Merge (`web/src/core-client/wasmClient.ts`):**
   `WasmScoreCoreClient` caches the current `ScoreDTO` in JS and applies `ScoreDelta` patches immutably (`O(k)` where `k = len(updatedMeasures)`, typically `k = 1`). This keeps JS↔WASM payload sizes ~`0.5–2 KB` regardless of whether the score has `8` bars or `500` bars.

---

### 5.6 Verovio MEI 5.x Serialization & Coordinate Contract (`engraver`)

The pure TypeScript serializer (`web/src/engraver/meiSerializer.ts`, zero DOM dependencies, unit-tested in Vitest) converts `ScoreDTO -> MEI 5.x XML` under five binding rules:

1. **Pickup Measure & Meter Serialization:**
   - Bar 0 with `capacityOverride` emits `<measure xml:id="{measureId}" n="0" metcon="false">`. Regular bars emit `<measure xml:id="{measureId}" n="{displayBarNum}">` (`displayBarNum = hasPickup ? index : index + 1`).
   - Score-wide `TimeSignature{beats, beatType}` emits `meter.count="{beats}" meter.unit="{beatType}"` on `<staffDef>` (supporting arbitrary positive integers including `5/10`, `8/10`, `7/8`, `6/8`).
   - Key signature emits `keysig="{0 | Ns | Nf}"` (`0` for C, `1s..3s` for G/D/A, `1f..3f` for F/Bb/Eb).
2. **Exact Rational Non-Dyadic Duration Scaling (`5/10`, `8/10`):**
   - Standard dyadic durations (`1/1`, `1/2`, `1/4`, `1/8`, `1/16`) emit native MEI `@dur="1"|"2"|"4"|"8"|"16"`.
   - Non-dyadic durations (e.g., `1/10`, `3/10`, or residual non-dyadic rests) decompose into an exact reduced tuplet ratio against the nearest power-of-2 base duration `1/2^k` (e.g., `1/10 = (4/5) × (1/8)` → `<tuplet num="5" numbase="4" bracket.visible="false" num.visible="false"><note xml:id="{eventId}" dur="8" .../></tuplet>`), preserving `xml:id="{eventId}"` 1:1 on the underlying `<note>` or `<rest>` so `100%` hit-map fidelity holds (`AC-9`, `AC-16`).
3. **Deterministic Metric `<beam>` Pre-Pass:**
   - Groups contiguous runs of `Note` events with `duration < 1/4` (never containing rests, never crossing barlines) within metric beam buckets determined by `(metricOrigin + offset)`:
     - `4/4`: half-bar (`1/2`) buckets (beats 1–2 and 3–4).
     - `3/4`, `2/4`, `5/4`: quarter-note (`1/4`) buckets.
     - Compound `6/8`, `9/8`, `12/8`: `3/8` buckets.
     - Odd / non-dyadic meters (`7/8`, `5/10`, `8/10`, etc.): meter beat unit `1/beatType` buckets (or grouped sub-beats strictly aligned to `k/beatType`), never crossing barlines.
4. **Bar-State Accidental & Cautionary Pre-Pass:**
   - Computes key-signature default `alter` per diatonic step (`C..B`). Tracks active bar accidental state per `(step, octave)`.
   - Emits explicit `@accid="s"|"f"|"n"` whenever `note.pitch.alter` differs from active bar state; suppresses redundant glyphs within the same bar (`@accid.ges` carries sounding pitch).
   - Tracks previous-bar altered `(step, octave)` slots and emits a cautionary `@accid` on the first matching note in the immediately following bar if it reverts to the key signature (`AC-6`).
5. **Strict 1:1 `<mRest>` Bijection, Multi-Page Output & Unified-`viewBox` Normalization:**
   - Emit `<mRest xml:id="{event.eventId}"/>` **if and only if** `!isPickup && len(events) == 1 && events[0].kind == "rest" && events[0].duration == EffectiveCapacity(m)`. Otherwise emit individual `<rest xml:id="{event.eventId}" .../>` for every rest event.
   - Verovio configures `pageWidth` from `EngraverOptions.pageWidthPx` with multi-page vertical pagination (`getPageCount()` -> `renderToSVG(page)`). For unbounded scores (`>= 300` measures), `VerovioEngraver` renders pages sequentially with clean `PageRender` chunks so `editor-ui` can mount/virtualize pages smoothly (`AC-16`).
   - **Hit-Map Coordinate Extraction:** Using SVG geometric bounding boxes in each page's root `viewBox` coordinate space (`0 0 W H`), extract:
     - `bbox` from `<g id="{eventId}">` (asserting `width > 0 && height > 0`).
     - `anchorX` from the child `.notehead` bounding-box center (falling back to element center for `<rest>` / `<mRest>`), ensuring leading accidentals never skew playhead or beat-caret alignment.
     - `staffTop` and `staffBottom` from the enclosing `<g class="staff">` staff-line paths, plus `systemIndex` from enclosing `<g class="system">` and `contentEndX` from the enclosing `<g class="measure">` right edge.

---

### 5.7 Local Piano Sampler, `SynthFallback` & Clock Contract (`playback`)

1. **Zero-CDN Local Piano Asset Pack (`web/public/audio/`):**
   - 13 mono MP3 samples at minor-third intervals (`C3, Eb3, Gb3, A3, C4, Eb4, Gb4, A4, C5, Eb5, Gb5, A5, C6`), 44.1 kHz 96 kbps CBR, `~330 KB` total (`<= 400 KB` ceiling), generated by a deterministic, checked-in build script from a permissively licensed CC0/CC-BY acoustic piano source (documented in `web/public/audio/LICENSE.txt`).
   - **Decode-Time Trimming:** On `decodeAudioData()`, trim leading encoder silence (`< -54 dBFS`, ~20–26ms MP3 priming padding) once into the cached `AudioBuffer` so note attacks align tightly with the moving playhead.
   - **Priority Decode:** On first `Space` gesture, decode ONLY the distinct pitch-zone samples referenced by the current `PlaybackPlan` before starting playback (`< 150ms` cold-start), lazily decoding remaining zones in idle time.
2. **Lookahead Audio Scheduler & `ClockSource`:**
   - Lookahead loop: `25ms` timer interval scheduling notes up to `100ms` ahead onto `AudioContext` timeline using `playbackRate = 2^((midi - rootMidi)/12)` with `15ms` release fade-out (preventing clicks on pause/stop).
   - **Deterministic Headless CI Fallback (`SynthFallback` + `PerformanceClock`):** Automatically engages when `?audio=synth` query param is present, sample fetch/decode fails or exceeds `250ms`, or a 100ms probe detects a stalled `AudioContext.currentTime` (common in Linux Headless Chromium without audio sink). Uses a 2-oscillator (triangle + detuned sine) + low-pass filter ADSR envelope paired with `performance.now() / 1000` so Playwright E2E playhead sync tests run `100%` deterministically (`AC-11`).

---

## 6. Pre-Implementation Falsification Gates (Mandatory Go / No-Go)

Before fanning out SWE implementation across the 4 bounded domains, two time-boxed throwaway verification spikes (`<= 3h` each) MUST pass green in the repository environment:

### Gate #1 — Verovio WASM Latency, Hit-Map, Non-Dyadic Meters & Multi-Page Fidelity
- **Harness:** Headless Chromium (Playwright, all non-localhost URLs aborted) running `VerovioEngraver` against:
  1. 8-bar *Happy Birthday* (`3/4` + `1/4` pickup, beamed eighths, octave leap, accidental + cautionary natural, `<mRest>` bar) — 50 warm render iterations.
  2. 32-bar stress score — 30 warm render iterations.
  3. Non-dyadic `5/10` and `8/10` scores with `1/10` beat-unit notes/rests.
  4. Unbounded `300`-measure pagination score.
- **Pass Criteria (ALL required):**
  - `100%` of AST `eventId`s resolve to finite `bbox.width > 0 && bbox.height > 0`, valid `anchorX`, `staffTop`, and `staffBottom` across all 4 fixtures (including `5/10`, `8/10`, and `<mRest>`).
  - Warm render latency: 8-bar **`p95 < 50ms`**, 32-bar **`p95 < 120ms`**.
  - Strictly monotonic `anchorX` within every measure; pickup bar width `< 0.75×` full bar width; `300`-measure multi-page pagination completes without OOM or broken page indices.
  - Local Verovio `.wasm` asset **`<= 2.0 MB` gzipped**; **`0` external network requests**.
- **Contingency:** If Verovio fails Gate #1, evaluate VexFlow against the exact same 5 criteria and record an architecture revision before SWE fan-out.

### Gate #2 — Go 1.27 WASM Payload, Command Round-Trip & CLI Parity
- **Harness:** Minimal `pkg/core` (`Fraction`, AST, `PutEvent`/`Undo`, `PlaybackCompiler`, `.jiwa.json` codec) compiled via both `go test -race` / `cmd/jiwa-cli` and `GOOS=js GOARCH=wasm go build -ldflags="-s -w"`.
- **Pass Criteria (ALL required):**
  - `gzip -9 jiwa-core.wasm` **`< 2.0 MB`** (target `<= 1.2 MB`).
  - Browser streaming cold boot **`< 300ms`**; 100 `dispatch + compilePlayback` round-trips **`p95 < 5ms`**.
  - Byte-for-byte identical canonical `.jiwa.json` and `PlaybackPlan` JSON between native `cmd/jiwa-cli` and browser `cmd/jiwa-wasm`.
  - 1,000 `dispatch` + `undo` cycles complete with `< 10 MB` heap delta and `0` leaked `js.Func` handles.

---

## 7. 12-Factor App & 12-Factor Agent System Enforcement

| Principle | Architectural Enforcement in `jiwa` (`single-score-mvp`) |
| :--- | :--- |
| **12-Factor I (Codebase)** | Single Git monorepo (`pkg/core`, `cmd/*`, `web/`) with deterministic `go.mod` and committed `web/package-lock.json`. |
| **12-Factor II (Dependencies)** | Pure Go stdlib in `pkg/core` (`0` external Go deps); explicit pinned npm versions in `web/package-lock.json`; `wasm_exec.js` synced from active `GOROOT`. |
| **12-Factor III (Config)** | Runtime toggles (e.g. `?audio=synth`, `EngraverOptions.pageWidthPx`) injected cleanly via configuration/ports; zero hardcoded host URLs or secrets. |
| **12-Factor IV & V (Backing Services & Build/Release/Run)** | Zero external runtime backing services; immutable static build output (`dist/` containing `jiwa-core.wasm`, `verovio.wasm`, 13 piano MP3s, JS/CSS) runs identically in local dev, production static hosting, and offline CI. |
| **12-Factor VI (Stateless Processes)** | `pkg/core` functions (`Apply`, `Compile`, `Validate`) are 100% pure/stateless; transient session history lives strictly in the in-memory `cmd/jiwa-wasm` session handle; durable state lives exclusively in versioned `.jiwa.json` files. |
| **12-Factor X (Dev/Prod Parity)** | Native `jiwa-cli` and browser `jiwa-core.wasm` compile from the exact same `pkg/core` source tree (`AC-13`); offline Playwright CI matches real desktop browser execution. |
| **12-Factor Agent (Explicit State, Deterministic Tools, Unidirectional Boundaries)** | Every mutation is a typed, invertible JSON `Command` over stable node IDs (`m_`, `v_`, `e_`); every error is a typed `DomainError` (`ErrBarOverflow`, etc.); zero hidden side effects—preparing `pkg/core` directly for Epic 3 MCP/agentic command-patch workflows without modifying the core AST. |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Amendment Required)

| `AGENTS.md` Rule | Compliance Status | Evidence in This TRD |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** — canonical AST, exact rational `Fraction` (zero floats), Command/Mutation engine, pure `PlaybackCompiler`, zero DOM/browser/network side effects, dual-target WASM + CLI | **PASS** | Section 5.1–5.3 & static AST enforcement tests (`0` floats in AST, `0` `syscall/js` in `pkg/core`, `0` external Go deps). |
| **1.2 TypeScript Web UI (`web/`)** — score viewport, SVG overlay, Sibelius keyboard input, Web Audio playback, never mutates AST directly | **PASS** | Section 3 & 4 (`editor-ui` depends exclusively on `ScoreCorePort`, `EngraverPort`, `PlaybackPort`; zero direct AST mutation). |
| **1.3 Delegated Staff Engraving (`Engraver` Port)** — `Score -> RenderedSVG + Map<eventId, BBox>` via Verovio WASM; zero custom Western engraving engine; notation-agnostic AST | **PASS** | Section 5.4 & 5.6 (Verovio WASM behind `EngraverPort`; AST stores pure pitch/rational duration ready for Epic 4 *notasi angka*). |
| **2. Clean Repository & Spec Conventions** — plain Markdown under `docs/epics/<slug>/`, zero proprietary YAML frontmatter or workflow state files, stable structural IDs (`measureId`, `voiceId`, `eventId`) | **PASS** | Zero YAML frontmatter in repo docs; sidecar workflow state; deterministic `m_`/`v_`/`e_` IDs frozen in Section 5.2. |
| **3. Deterministic Verification Gates** — `go test -race -count=1 ./...`, 100% `eventId -> BBox` hit-map, TS typecheck + unit + E2E checks | **PASS** | Section 6 & `AC-1`–`AC-16` oracle alignment. |

**Determination:** Zero `AGENTS.md` standards are violated or need amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Briefs for Stage 4 (`tech-lead-domain`)

Upon human approval of this TRD I (`04a-trd-i-c4.md`), Stage 4 fans out independently across the **4 bounded domains** (`domains: [score-core, engraver, playback, editor-ui]`):

1. **`domains/score-core/` (`05a-trd-ii.md` & `05b-tasks.md`):**
   - Detail internal Go data structures, `Fraction` overflow-safe `int64` arithmetic, generalized dyadic + non-dyadic (`5/10`, `8/10`) auto-rest decomposition algorithm, exact inverse-command snapshots for byte-equivalent undo/redo (`AC-8`), `PlaybackCompiler` exact rational-to-seconds formula, `cmd/jiwa-cli` subcommands, `cmd/jiwa-wasm` `js.Func` lifecycle, and `web/src/core-client/wasmClient.ts` delta patching. Must execute **Gate #2**.
2. **`domains/engraver/` (`05a-trd-ii.md` & `05b-tasks.md`):**
   - Detail `meiSerializer.ts` pure passes (metric `<beam>` buckets across dyadic/compound/odd/non-dyadic meters, bar-state `@accid` + cautionary accidentals, exact tuplet scaling for `1/10`, strict 1:1 `<mRest>` bijection), Verovio WASM local packaging & init options, multi-page SVG rendering for `>= 300` measures, and unified-`viewBox` `EventHitBox` (`anchorX`, `staffTop`, `staffBottom`, `systemIndex`) + `MeasureHitBox` (`contentEndX`) extraction. Must execute **Gate #1**.
3. **`domains/playback/` (`05a-trd-ii.md` & `05b-tasks.md`):**
   - Detail 13-sample local CC0/CC-BY piano MP3 asset build script & license attribution (`<= 400 KB`), decode-time silence trimming & priority pitch-zone decoding, `25ms/100ms` Web Audio lookahead scheduler, `SynthFallback` ADSR voice design, `AudioContextClock` vs. `PerformanceClock` stalled-clock detection for headless CI, and `60fps` `rAF` `PlayheadFrame` emitter.
4. **`domains/editor-ui/` (`05a-trd-ii.md` & `05b-tasks.md`):**
   - Bootstrap frozen `web/src/contracts/*` verbatim from Section 5.4, Vite/TS/Playwright workspace config, composition root (`web/src/main.ts`), calm single-sheet layout & tokens (`03a-wireframe.md`, `03b-design.md`), internal session-mode reducer (`NoteEntry` / `Navigate` / `Playing` / `Paused`), Sibelius keyboard controller (`2–7`, `A–G`, `R`, `=/-/0`, arrows, ghost `+` append via `AppendMeasureAndPutEvent`), unified-`viewBox` SVG overlay renderer, `.jiwa.json` file I/O + `beforeunload` dirty guard, and offline Playwright E2E suite mapped 1-to-1 to `03c-test-fixtures.md`.
