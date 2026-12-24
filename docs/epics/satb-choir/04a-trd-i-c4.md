# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`satb-choir`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Upstream Gates:** `02b-epic-prd.md` (`approved_by: human`), `03a-wireframe.md`, `03b-design.md`, `03c-test-fixtures.md`, `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal`  
> **Bounded Domains:** `domains: [score-core, engraver, playback, editor-ui]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` Option B guardrails and `docs/ontology.cue` purity rules (see Section 9).

---

## 1. Architectural Overview & System Goals

`jiwa` Epic 2 (`satb-choir`) evolves the Epic 1 Option B foundation into a **local-first, multistaff SATB choir & ensemble studio ("Living Musical IDE for Ensembles & Choirs")** while preserving strict layer isolation across **musical semantics** (Pure Go 1.27 stdlib expanded from 5 to 8 acyclic domains compiled identically to `jiwa-core.wasm` and `jiwa-cli`), **delegated staff engraving** (local Verovio 4.5.1 WASM behind `EngraverPort`), **expressive multi-part Web Audio playback** (`<= 450 KB` local Piano + looped Warm Vocal Formant Pad + beat-boundary hot-swap behind `PlaybackPort`), and a **Chrome-Detox Vanilla TypeScript UI** (`editor-ui`) communicating strictly through frozen read-only DTOs and typed Commands.

### Non-Negotiable Architectural Invariants
1. **Zero Floating-Point Musical Semantics:** Every AST duration (including dotted `3/2, 3/4, 3/8, 3/16, 3/32, 7/8, 7/16`), measure capacity, pickup override, span onset, lint voice-leading overlap, MusicXML `<divisions>` fraction, and playback beat offset is an exact normalized rational `measure.Fraction{Num, Den int64}` (`Den > 0`, `gcd(|Num|, Den) == 1`). IEEE-754 `float64` is forbidden in `measure`, `note`, `score`, `lint`, `dsl`, and `musicxml`, and permitted exclusively in `playback.Plan` / `TimedEvent` / `PlayheadSpan` / `MeasureSpan` second-converted output fields.
2. **Pure Core, 8-Domain Acyclic DAG & Dual-Target Parity:** All 8 Go packages under `pkg/core/` (`measure`, `note`, `score`, `session`, `playback`, `lint`, `dsl`, `musicxml`) import Go standard library packages **only** (`0` external deps, `0` `syscall/js`, `0` `math/rand`, `0` wall-clock or network/filesystem I/O). Executing any command replay, lint, DSL parse, MusicXML codec, `JW1` link codec, or `PlaybackCompiler` run via native `cmd/jiwa-cli` or browser `cmd/jiwa-wasm` MUST yield byte-for-byte identical canonical JSON (`AC-1`, `AC-13`, `AC-19`).
3. **Unidirectional Ports & Zero Direct AST Mutation:** `editor-ui` depends strictly on `ScoreCorePort`, `EngraverPort`, `PlaybackPort`, and frozen DTOs under `web/src/contracts/`. All score edits (including Flow Auto-Tie, Voicing Transforms, 2D Selection batches, and Mini-DSL/Lyric commits) execute via typed Commands / `BatchCommand` returning 1 atomic `Patch`. Rehearsal controls (Spotlight, Hard Solo, Missing-One, Loop Bracket, Tempo Trainer, 2D Choir Stage) are strictly client-side presentation/playback transforms causing **`0` AST mutations** and **`0` `isDirty` changes**.
4. **Hot-Path `0`-WASM & `0`-Engraver Boundaries:**
   - JS↔WASM crossings occur strictly on discrete commands, file/link hydration, or hot-edit recompilation (`Apply + Compile + Lint < 5ms` p95).
   - `60fps` `rAF` playhead interpolation, Tempo Trainer rate scaling, and pointer hover hit-testing execute **100% in JS/SVG** (`0` WASM calls, `< 2ms`/frame).
   - Switching `S/A/T/B` Part Spotlight applies `opacity: 0.28` strictly via CSS attributes (`data-spotlight-staff`) on Verovio's `svgAdditionalAttribute` markup (`< 1ms`, **`0` Verovio WASM re-renders**).
5. **Notation-Agnostic AST & Epic 3/4 Extensibility:** Every structural node (`partId`, `staffId`, `measureId`, `voiceId`, `eventId`, `spanId`) uses deterministic monotonic `NodeID`s. Epic 1 `.jiwa.json` v1.0 files decode losslessly into v2.0 preserving 100% of existing IDs. Zero stubs are added for deferred Epic 3 (`agentic-audition`) or Epic 4 (*notasi angka*), while AST and `EngraverPort` seams stay cleanly notation-agnostic (`AC-20`).
6. **Posture Terminology Reconciliation (`02b` vs. `03a`):** The canonical TypeScript contract freezes `EditorPosture = "arrange" | "rehearse"`. Where `03a-wireframe.md` labels the Arrange workspace button `"Compose"` in visual chrome, `editor-ui` maps internal `"arrange"` to the approved header toggle label (`"Arrange"` per `02b` / `AC-17` `"Fork to Arrange"` button) with a single constant so logic, ARIA labels, and E2E selectors never drift.

---

## 2. C4 Level 1 — System Context

`jiwa` runs wholly client-side inside desktop (`>= 1024px`) or mobile (`390×844`) web browsers and as a native Go CLI binary (`jiwa-cli`) on host OS / CI. Choir directors share rehearsal tracks directly via serverless `< 4096`-char `#s=1.<JW1>` URL fragments or local `.jiwa.json` / `.musicxml` files with zero backend servers or CDN calls.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor / System | Type | Responsibility & Interaction Boundary |
| :--- | :--- | :--- |
| **Choral Arranger / Director ("Budi")** | Primary User | Desktop browser (macOS/Linux laptop keyboard, no numpad). Arranges SATB (+ optional Piano) using `36px` Chrome Detox, 2D Selection Algebra, Shadow Rhythm, Flow Auto-Tie, Voicing Transforms, Backtick Mini-DSL/Lyric Strip, Live Choral Linter, Hot Edit-While-Playing, `.jiwa.json`/`.musicxml` I/O, and shares `#s=...` Rehearsal Links. |
| **Choir Singer ("Sari")** | Primary User | Desktop or Mobile (`390×844`) web browser. Opens serverless `#s=...` Rehearsal Link directly in `Rehearse (Read-Only)` posture; uses `S/A/T/B` Part Spotlight (`28%` dim + `-11 dB` Warm Vocal Formant Pad), Hard Solo, Missing-One mute (`M`), Loop Bracket + Tempo Trainer, and 2D Choir Stage; may click `Fork to Arrange`. |
| **CLI Dev & CI Verifier ("Nadia" / `seit-agent`)** | Secondary User / Harness | Runs `go test -race`, `bizwf ontology check`, native `jiwa-cli` (`validate`, `replay`, `compile-playback`, `lint`, `import-xml`, `export-xml`, `encode-link`, `decode-link`), verifies byte-identical CLI ↔ WASM outputs, and executes offline Playwright E2E suites. |
| **Browser Runtime & Local Audio** | Host Platform | Provides DOM keyboard/pointer events, SVG rendering, Web Audio API (`AudioContext`, `GainNode`, `StereoPannerNode`, `BiquadFilterNode`, `DynamicsCompressorNode`), `window.location.hash`, and local file upload/download. |
| **Local Score Files (`.jiwa.json`, `.musicxml`)** | Local Storage | Portable `.jiwa.json` v2.0 (lossless v1.0 upgrade) and bounded MusicXML v1 `<score-partwise>` files shared identically between Browser SPA and `jiwa-cli`. |
| **Serverless URL Hash (`#s=1.<JW1>`)** | Client-Side Transport | Self-contained `< 4096`-char `flate9` + `base64url` URL fragment carrying compressed score + `?focus`/`loop`/`rate` parameters shared over chat/email with zero server storage. |
| **Remote Cloud / CDN / Backend** | Explicitly Excluded | **None in Epic 2.** Zero runtime network calls, zero remote SoundFonts/WASM, zero user accounts; enforced by Playwright offline route-abort tests (`AC-20`). |

---

## 3. C4 Level 2 — Containers & Bounded Domains

The system decomposes into **8 logical containers** owned exclusively by **4 strictly bounded domains** (`domains: [score-core, engraver, playback, editor-ui]`) with **zero overlapping directory ownership**, enabling conflict-free parallel Stage 4/5 worktrees.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

### Bounded Domain Ownership Matrix (`domains: [score-core, engraver, playback, editor-ui]`)

| Bounded Domain | Owned Repository Paths (Exclusive Write Scope) | Runtime Containers | Explicit Dependencies | Must NEVER Touch |
| :--- | :--- | :--- | :--- | :--- |
| **`score-core`** | `go.mod`, `docs/ontology.cue` (Go domain registrations), `pkg/core/**`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/**`, `web/src/core-client/**` | `pkg/core` (8 pure-Go domains), `jiwa-core.wasm` + `WasmScoreCoreClient`, `jiwa-cli` | Go 1.27 stdlib only (`pkg/core`); `syscall/js` strictly isolated in `cmd/jiwa-wasm`; read-only `web/src/contracts/**` (`core-client`) | Verovio, MEI, SVG DOM, Web Audio, UI state, external Go modules, `float64` outside `playback` output fields |
| **`engraver`** | `web/src/engraver/**`, `web/public/vendor/verovio/**` | `VerovioEngraver` (`ScoreDTO -> MEI 5.0 -> Continuous/Paginated SVG + CTM-Cached HitMap`) | Local vendored `verovio@4.5.1` WASM, read-only `web/src/contracts/**` | `pkg/core`, `ScoreCorePort`, `PlaybackPort`, Web Audio, keyboard/focus state, CSS Spotlight DOM mutation |
| **`playback`** | `web/src/playback/**`, `web/public/audio/**`, `scripts/build-audio-pack.*` | `WebAudioPlayer` + `PlaybackSession` (Hot-Swap reducer, Loop/Tempo-Trainer clock, Spotlight/2D Stage bus graph, 14 Piano MP3 + 4 Vocal WAV + 3-band formant bank, CI `SynthFallback`) | Browser Web Audio API, read-only `web/src/contracts/**` (`PlaybackPlan`, `PlaybackPort`) | `ScoreDTO` AST walking, `pkg/core`, WASM bridge, Verovio, SVG/DOM overlay rendering |
| **`editor-ui`** | `web/src/editor/**`, `web/src/styles/**`, `web/src/contracts/**` (frozen contract bootstrap), `web/src/main.ts`, `web/index.html`, `web/vite.config.ts`, `web/package.json`, `web/tsconfig.json`, `web/e2e/**` | `EditorShell`, `EditorSession` reducer, `jiwa-overlay` unified-`viewBox` SVG layer, Rehearse Dock & `#s=...` Hydrator | `ScoreCorePort`, `EngraverPort`, `PlaybackPort`, frozen DTOs in `web/src/contracts/**` | Direct AST mutation, `globalThis.__jiwaCore` internals, Verovio/MEI internals, Web Audio node internals |

> **Contract Freeze Rule for Parallel Worktrees:** `web/src/contracts/**` holds **zero runtime business logic** — only pure TypeScript types, `Rational` value-object helpers, and port interfaces frozen verbatim from Section 6.4 of this TRD. `editor-ui` updates `web/src/contracts/**` verbatim first (or on integration baseline); `score-core` (`core-client`), `engraver`, and `playback` import exclusively from `web/src/contracts/*`. Any breaking contract change requires a Principal revision to `04a-trd-i-c4.md`.

### Container Budget & Performance Envelope

| Container / Artifact | Target (p50) | Hard Budget / SLA (p95 / Max) | Verification Gate |
| :--- | :---: | :---: | :--- |
| `jiwa-core.wasm` (`-trimpath -ldflags="-s -w"`, gzipped) | `~1.85 MB` | **`< 2.5 MB`** (`< 2,621,440 B`); `Apply + Compile + Lint < 5ms` p95 | Gate #2, `AC-19` |
| `VerovioEngraver` (`verovio@4.5.1` WASM + CTM HitMap) | `~32–36ms` | **`< 80ms`** (8-bar SATB+Piano), **`< 180ms`** (32-bar SATB), `0` warnings | Gate #1, `AC-5` |
| `WebAudioPlayer` Audio Pack (`web/public/audio/*`) | `~414.4 KB` | **`<= 450 KB`** (`<= 460,800 B`; Vocal WAVs `<= 131,072 B`); `0` CDN calls | Gate #3, `AC-13` |
| Hot-Swap Lead & Anti-Click Fade (`PlaybackSession`) | `25ms` lead / `15ms` fade | **`0` stuck/double voices, `0` `InvalidStateError`, `0` transport stops** | Gate #3, `AC-14` |
| Spotlight Visual Dim (`editor-ui` CSS attribute toggle) | `< 1ms` | **`< 5ms`**, **`0` Verovio WASM calls** | `AC-15` |
| `60fps` `rAF` Playhead & Client-Side Tempo Trainer | `< 0.5ms` | **`< 2ms`/frame**, **`0` WASM calls**, `<= 25ms` audio-visual sync | `AC-14`, `AC-16` |
| Cold Playback Start (`Space` / mobile tap → sound) | `< 120ms` | **`< 300ms`** (`< 50ms` warm) | `AC-17` |
| Serverless `#s=1.<JW1>` Rehearsal Link (8-bar SATB+lyrics) | `~1,150 chars` | **`< 4096 chars`** (`256 KB` decode zip-bomb cap) | Gate #2, `AC-17` |

---

## 4. Layer 2 — Cross-Domain State Handoff Architecture

Because `state_diagram_needed: true` and all 4 bounded domains collaborate across coupled stateful lifecycles (**Arrange ↔ Rehearse Posture & 4-Scope Focus**, **Hot Edit-While-Playing + Loop/Tempo Trainer**, **2D Selection / Shadow Rhythm / Choral Linter Overlay**, and **Serverless `#s=...` & File Interop**), the diagram below freezes exact domain ownership and cross-domain handoff boundaries across **Flows A–E** (without duplicating `02b` user-facing prose or `05a` per-domain internal reducers).

![Layer 2: Cross-Domain State Handoff](./diagrams/04a-state-handoff.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-state-handoff.excalidraw](./diagrams/04a-state-handoff.excalidraw)*

### Cross-Domain Handoff Invariants (Flows A–E)

1. **Flow A — Discrete Arrange Edit, Auto-Tie, Voicing, DSL & Choral Lint (`Arrange` · `Stopped` / `Paused`):**
   - If transport is `Paused`, `editor-ui` invokes `PlaybackPort.stop()` **first** so no stale paused playhead survives an AST mutation.
   - `editor-ui` dispatches a typed `Command` / `BatchCommand` via `ScoreCorePort.dispatch(cmd)` or submits raw strip text via `ScoreCorePort.parseDslAndApply(req)`.
   - `score-core` executes the 5-stage pipeline (`Validate -> Guard -> CoW -> reconcileSpans & Validate -> Patch`), runs `lint.Analyze(nextScore)` (`< 1ms`), and returns `DispatchResult{ok, history, delta|fullScore, diagnostics}`. On any `DomainError` or `DslError`, **`0` AST mutation** and **`0` history push** occur; `editor-ui` skips `EngraverPort.render()` and surfaces non-blocking inline feedback.
   - On `ok: true`, `editor-ui` invalidates cached `PlaybackPlan`, coalesces `EngraverPort.render(score, opts)` to at most **`1` render per `rAF`**, and re-projects `jiwa-overlay` (2D Selection, Homophonic Shadow Rhythm, Amber Tessitura Halos, hover-revealed Voice-Leading Hairlines).
2. **Flow B — Hot Edit-While-Playing (`Arrange` · `Playing` → Two-Phase Beat-Boundary Swap):**
   - Mutating commands are **permitted** while `Playing` in `Arrange` posture and **strictly rejected** in `Rehearse` posture at `editor-ui` (`0` `score-core` calls).
   - `editor-ui` dispatches the mutation to `score-core` and immediately calls `ScoreCorePort.compilePlayback()` (`Apply + Compile + Lint < 5ms` total WASM budget).
   - `editor-ui` forwards `nextPlan` to `PlaybackPort.hotSwapPlan(nextPlan)` and schedules a coalesced `EngraverPort.render()`.
   - `playback` queues `HotSwapPending` at the earliest beat boundary `swapBeat` with `swapClockSec >= clockNow + 25ms` (`MIN_SWAP_LEAD_SEC`), coalescing rapid edits in `O(1)`:
     - **Phase 1 (Audio Commit on `LookaheadTick`):** Cancels future-scheduled voices (`>= swapClockSec`), leaves unchanged sustaining voices ringing uninterrupted, micro-fades (`15ms` gain ramp, never double-stopping `AudioBufferSourceNode`) invalidated/shortened voices at `swapClockSec`, and schedules `nextPlan` events at `>= swapBeat`.
     - **Phase 2 (Visual Commit on `PlayheadTick`):** Promotes `activePlan = nextPlan` and re-anchors `PlayheadCursor` at `swapClockSec` (`0` WASM calls in `rAF`, zero playhead jump even on live BPM edits). Deleting the currently playing final bar wraps cleanly to loop start (if looped) or fades out (`15ms`) and emits `onEnded`.
3. **Flow C — Rehearse Posture, Spotlight, Loop Bracket, Tempo Trainer & 2D Stage (`0` AST Mutation, `0` WASM):**
   - Toggling `\` to `Rehearse` immediately hides all Arrange-only overlays (`2D Selection`, `Shadow Rhythm`, `Choral Linter`) in `editor-ui`.
   - Clicking `S/A/T/B` Part Pills updates a single DOM attribute (`data-spotlight-staff`) for **`28%` CSS opacity (`< 1ms`, `0` `EngraverPort` calls)** and invokes `PlaybackPort.setMixState(...)` (`0 dB` Lead Blend vs. `-11 dB` Warm Vocal Formant Pad, Hard Solo `-∞ dB`, Missing-One mute).
   - Dragging the `140×80px` 2D Choir Stage calls `PlaybackPort.setStagePosition(partId, {x, y})`; dragging measure numbers calls `PlaybackPort.setLoopBracket(range | null)`; Tempo Trainer buttons call `PlaybackPort.setTempoTrainer(cfg)`. All execute **100% inside `playback` and `editor-ui`** with **`0` `score-core` calls** and unchanged `isDirty`.
4. **Flow D — Serverless `#s=1.<JW1>` Rehearsal Link Hydration & Fork:**
   - On boot, if `location.hash` begins with `#s=`, `editor-ui` calls `ScoreCorePort.decodeRehearsalLink(hash)` (`256 KB` inflate cap + deterministic ID re-mint + `Score.Validate()`), compiles `PlaybackPlan`, renders once via `EngraverPort.render()`, configures `PlaybackPort` from URL `focus`/`loop`/`rate`, and locks `EditorPosture` into **`Rehearse (Read-Only)`** until the user explicitly clicks `Fork to Arrange`.
   - Clicking `Share Rehearsal Link` calls `ScoreCorePort.encodeRehearsalLink(opts)`. If encoded hash exceeds `4096` chars, `score-core` returns `ErrPayloadTooLarge` and `editor-ui` prompts 1-click `.jiwa.json` download.
5. **Flow E — `.jiwa.json` (v1/v2) & `.musicxml` Interop:**
   - Before replacing the active document, `editor-ui` checks `isDirty` and calls `PlaybackPort.stop()`.
   - `score-core` decodes `.jiwa.json` (transparently upgrading `"1.0"` → `"2.0"` while preserving 100% of v1 `NodeID`s) or imports `.musicxml` (returning `ScoreDTO` + deterministic sorted non-fatal `MusicXMLWarning[]`). Any fatal error leaves the active session completely untouched; on success, `editor-ui` re-engraves and opens safely in `Arrange · Navigate` (`Saved`).

---

## 5. Ontology Delta (`docs/ontology.cue` & `pkg/core/purity_test.go`)

`docs/ontology.cue` currently declares 5 pure-Go domains (`measure`, `note`, `score`, `session`, `playback`) and 5 TypeScript domains (`web_contracts`, `web_core_client`, `web_editor`, `web_engraver`, `web_playback`). Epic 2 introduces **3 new stdlib-only pure-Go domains** (`lint`, `dsl`, `musicxml`), extends `playback` to import `note`, and strengthens static purity invariants across all 8 Go domains.

### Ontology Delta Summary

| Category | Change Type | Details |
| :--- | :---: | :--- |
| **Go Domains** | **Added (3)** | `lint` (`pkg/core/lint`, `pure: true`, imports `["measure", "note", "score"]`); `dsl` (`pkg/core/dsl`, `pure: true`, imports `["measure", "note", "score"]`); `musicxml` (`pkg/core/musicxml`, `pure: true`, imports `["measure", "note", "score"]`). |
| **Go Domains** | **Updated (1)** | `playback` (`pkg/core/playback`): `allowed_imports` expands from `["measure", "score"]` to `["measure", "note", "score"]` for direct pitch/lyric/tie inspection. |
| **TS Domains** | **Unchanged (5)** | `web_contracts`, `web_core_client`, `web_editor`, `web_engraver`, `web_playback` keep exact acyclic `allowed_imports: ["web_contracts"]` isolation. |
| **Entities** | **Added (9)** | `Lyric` (`note`), `Span` (`score`), `PlayheadSpan` & `MeasureSpan` (`playback`), `Diagnostic` & `ChoralLinter` (`lint`), `DslParser` (`dsl`), `MusicXMLCodec` (`musicxml`), `RehearsalLinkCodec` (`score`). |
| **Invariants** | **Added (6)** | Extend `forbid_type: "float64"` to `score`, `lint`, `dsl`, `musicxml` (`INV-RATIONAL-BEATS-SCORE`, `INV-RATIONAL-BEATS-LINT`, `INV-RATIONAL-BEATS-DSL`, `INV-RATIONAL-BEATS-MUSICXML`); extend `forbid_import: "non-stdlib"` to `lint`, `dsl`, `musicxml`, `playback` (`INV-LINT-PURE`, `INV-DSL-PURE`, `INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`). |
| **Actions** | **Added (11)** | `BatchCommand`, `InitEnsemblePresetCommand`, `AddPartCommand`, `RemovePartCommand`, `SetStaffClefCommand`, `AddVoiceCommand`, `RemoveVoiceCommand`, `SetEventLyricsCommand`, `AddSpanCommand`, `RemoveSpanCommand`, `ApplyVoicingTransformCommand`. |

### Canonical `docs/ontology.cue` Delta Block (Applied by `score-core` in Gate #2)

```cue
// Additions / updates inside docs/ontology.cue (package ontology)
domains: {
	playback: {
		path:            "pkg/core/playback"
		allowed_imports: ["measure", "note", "score"]
		pure:            true
	}
	lint: {
		path:            "pkg/core/lint"
		allowed_imports: ["measure", "note", "score"]
		pure:            true
	}
	dsl: {
		path:            "pkg/core/dsl"
		allowed_imports: ["measure", "note", "score"]
		pure:            true
	}
	musicxml: {
		path:            "pkg/core/musicxml"
		allowed_imports: ["measure", "note", "score"]
		pure:            true
	}
}

entities: {
	Lyric:              { owner: "note",     kind: "value_object", canonical_path: "pkg/core/note/event.go" }
	Span:               { owner: "score",    kind: "entity",       canonical_path: "pkg/core/score/span.go" }
	RehearsalLinkCodec: { owner: "score",    kind: "service",      canonical_path: "pkg/core/score/rehearsal_link.go" }
	PlayheadSpan:       { owner: "playback", kind: "value_object", canonical_path: "pkg/core/playback/playback.go" }
	MeasureSpan:        { owner: "playback", kind: "value_object", canonical_path: "pkg/core/playback/playback.go" }
	Diagnostic:         { owner: "lint",     kind: "value_object", canonical_path: "pkg/core/lint/lint.go" }
	ChoralLinter:       { owner: "lint",     kind: "service",      canonical_path: "pkg/core/lint/lint.go" }
	DslParser:          { owner: "dsl",      kind: "service",      canonical_path: "pkg/core/dsl/dsl.go" }
	MusicXMLCodec:      { owner: "musicxml", kind: "service",      canonical_path: "pkg/core/musicxml/codec.go" }
}

invariants: [
	{ id: "INV-RATIONAL-BEATS-SCORE",    scope: "score",    rule: "Exact rational beats only in score; never float64",    check_kind: "forbid_type",   target: "float64" },
	{ id: "INV-RATIONAL-BEATS-LINT",     scope: "lint",     rule: "Exact rational beats only in lint; never float64",     check_kind: "forbid_type",   target: "float64" },
	{ id: "INV-RATIONAL-BEATS-DSL",      scope: "dsl",      rule: "Exact rational beats only in dsl; never float64",      check_kind: "forbid_type",   target: "float64" },
	{ id: "INV-RATIONAL-BEATS-MUSICXML", scope: "musicxml", rule: "Exact rational beats only in musicxml; never float64", check_kind: "forbid_type",   target: "float64" },
	{ id: "INV-LINT-PURE",               scope: "lint",     rule: "Lint domain must remain stdlib-only",                  check_kind: "forbid_import", target: "non-stdlib" },
	{ id: "INV-DSL-PURE",                scope: "dsl",      rule: "DSL domain must remain stdlib-only",                   check_kind: "forbid_import", target: "non-stdlib" },
	{ id: "INV-MUSICXML-PURE",           scope: "musicxml", rule: "MusicXML domain must remain stdlib-only",              check_kind: "forbid_import", target: "non-stdlib" },
	{ id: "INV-PLAYBACK-PURE",           scope: "playback", rule: "Playback domain must remain stdlib-only",              check_kind: "forbid_import", target: "non-stdlib" },
]
```

> **Note on `score.Tempo.BeatToSeconds`:** Currently `BeatToSeconds` in `pkg/core/score/score.go` returns `float64` (used only by `pkg/core/playback`). To satisfy `INV-RATIONAL-BEATS-SCORE` (`forbid_type: "float64"` in `pkg/core/score`), `score-core` moves floating-point seconds conversion (`BeatToSeconds`) into `pkg/core/playback` while keeping `score.Tempo` 100% exact rational (`*big.Rat` / `measure.Fraction`). `pkg/core/purity_test.go` updates `allowedDomainImports`, `floatFieldAllowlist` (adding `PlayheadSpan` and `MeasureSpan` `*Sec` fields), and `requiredMethodTypes` (adding `Span`, `Lyric`, `Diagnostic`, `ChoralLinter`, `DslParser`, `MusicXMLCodec`, `RehearsalLinkCodec`) in lockstep.

---

## 6. Frozen Cross-Domain Contracts & Schemas

### 6.1 Go 8-Domain Package Layout & Dual-Target Surface (`score-core`)

| Package / Binary | Exclusive Responsibility | Allowed Internal Imports |
| :--- | :--- | :--- |
| `pkg/core/measure` | Exact reduced `Fraction{Num, Den int64}`, `DecomposeWestern()` (dotted `3/2..3/32`, `7/8`, `7/16`), compound (`6/8, 9/8, 12/8`) & non-dyadic `TimeSignature`. | *(none — stdlib only)* |
| `pkg/core/note` | Expanded `A0` (`21`) – `C8` (`108`) `Pitch`, clef-aware `NearestOctave(prev, step, key, defaultOctave)`, `Event` + `Lyrics []Lyric`, `Voice`, compound-aware `DecomposeRests`. | `measure` |
| `pkg/core/score` | v2.0 `Score` AST (`Part.ShortName`/`Role`, 5 clefs, 1–2 voices/staff, `Spans []Span`), deterministic IDs (`m_, p_, s_, v_, e_, t_, sl_, dyn_, hp_`), `reconcileSpans`, `Apply` + `BatchCommand` + Flow Auto-Tie + Voicing Transforms, multistaff `Patch`/`Delta`, `.jiwa.json` v1→v2 codec, `JW1` Rehearsal Link codec (`compress/flate` + `base64.RawURLEncoding`, `256 KB` `io.LimitReader`). | `measure`, `note` |
| `pkg/core/session` | Stateful editorial `Session` managing atomic 1-step Undo/Redo stacks, revision/clean tracking, preset init, and JSON/score loading. | `score` |
| `pkg/core/playback` | Multi-part `PlaybackCompiler`: tied-note coalescing per `(part, staff, voiceSlot, midiPitch)`, 1:1 `PlayheadSpan`s, gapless `MeasureSpan`s, dynamics (`pp=38..ff=116`) & exact rational hairpin interpolation (`Velocity -> EndVelocity`), deterministic FNV-64a humanization (`hash/fnv`, `±6ms` `TimingOffsetUs`, `±4` velocity). | `measure`, `note`, `score` |
| `pkg/core/lint` | "Silence = Good" `ChoralLinter`: sounding SATB tessitura (`S: 60..79`, `A: 55..74`, `T: 48..67`, `B: 41..62`, sustained `G5`/`G4 >= 3/4` strain, tied-chain deduplication), exact rational coalesced `PARALLEL_FIFTH`, `PARALLEL_OCTAVE`, adjacent `VOICE_CROSSING` (`U < L`); `< 1ms`. | `measure`, `note`, `score` |
| `pkg/core/dsl` | Pure-Go `DslParser`: Note-DSL (`|`, `@pp..@ff`, `r[:dur]`, `<abs\|deg>[:dur][~]`, sticky duration, Flow Auto-Tie) and `L:` Lyric Strip (hyphenated syllables, `_` melisma, `.` skip, skipping rests & `tieStop` notes) compiling into 1 atomic `BatchCommand`. | `measure`, `note`, `score` |
| `pkg/core/musicxml` | Bounded MusicXML v1 `<score-partwise>` importer/exporter (`encoding/xml` only) with exact `<divisions>` rational conversion, `<backup>`/`<forward>`, `<transpose>`, and deterministic sorted `MusicXMLWarning[]`. | `measure`, `note`, `score` |
| `cmd/jiwa-cli` | Native Go CLI: `validate`, `replay`, `compile-playback`, `lint`, `import-xml`, `export-xml`, `encode-link`, `decode-link`. | `pkg/core/*` |
| `cmd/jiwa-wasm` | `GOOS=js GOARCH=wasm` bridge **only** (`syscall/js` isolated); exposes `globalThis.__jiwaCore` JSON envelope over `session`, `playback`, `lint`, `dsl`, `musicxml`, `JW1`. | `pkg/core/*` |
| `web/src/core-client` | `WasmScoreCoreClient` + multistaff `O(k)` `ImmutableDeltaScoreCache` implementing `ScoreCorePort`. | `web/src/contracts/*` |

---

### 6.2 Canonical `.jiwa.json` v2.0 Schema & v1.0 Backward Compatibility

Epic 2 writes `schemaVersion: "2.0"` so Epic 1 parsers fail fast (`ErrSchemaVersion`) instead of silently discarding multistaff parts or spans. `score.DecodeJSON` accepts **both `"1.0"` and `"2.0"`**:
- When decoding `"1.0"`, `DecodeJSON` upgrades in memory to `"2.0"`, assigns `Part.Role = "melody"` and `Part.ShortName = "Mel"`, sets `Spans = []`, and **preserves 100% of original `NodeID`s, `NextID`, pitches, and durations losslessly** (`AC-2`).

```json
{
  "schemaVersion": "2.0",
  "nextId": 64,
  "metadata": { "title": "Abide With Me", "composer": "W. H. Monk" },
  "measureMap": [
    {
      "measureId": "m_1",
      "index": 0,
      "timeSignature": { "beats": 4, "beatType": 4 },
      "keySignature": { "fifths": -3, "mode": "major" },
      "tempo": { "beatUnit": { "num": 1, "den": 4 }, "bpm": 96 }
    }
  ],
  "parts": [
    {
      "partId": "p_1",
      "name": "Soprano",
      "shortName": "S",
      "role": "soprano",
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
                      "duration": { "num": 1, "den": 2 },
                      "pitch": { "step": "G", "alter": 0, "octave": 4 },
                      "lyrics": [{ "verse": 1, "text": "A", "syllabic": "begin" }]
                    }
                  ]
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  "spans": [
    {
      "spanId": "sl_41",
      "kind": "slur",
      "staffId": "s_1",
      "voiceSlot": 0,
      "startEventId": "e_1",
      "endEventId": "e_6"
    },
    {
      "spanId": "dyn_42",
      "kind": "dynamic",
      "staffId": "s_1",
      "startEventId": "e_1",
      "level": "mf"
    },
    {
      "spanId": "hp_43",
      "kind": "hairpin",
      "staffId": "s_1",
      "startEventId": "e_5",
      "endEventId": "e_7",
      "direction": "cresc"
    },
    {
      "spanId": "t_44",
      "kind": "tie",
      "staffId": "s_3",
      "voiceSlot": 0,
      "startEventId": "e_24",
      "endEventId": "e_25"
    }
  ]
}
```

#### Strict v2.0 Structural & Span Invariants (`Score.Validate()` + Stage-4 `reconcileSpans`)
1. **Multistaff Alignment:** `len(Parts) >= 1`; each `Part` has `Role ∈ {"soprano","alto","tenor","bass","piano","melody"}` and `1..2` staves (`piano` has `2` staves: `treble` + `bass`); every `Staff.Clef ∈ {"treble","treble-8vb","alto","tenor","bass"}` and has `len(Measures) == len(MeasureMap)` with identical `MeasureID` order; every `Measure` has `1..2` `Voices`, each summing strictly to `EffectiveCapacity(i)`.
2. **Pitch & Lyric Bounds:** `Pitch.MIDI() ∈ [21..108]` (`A0..C8`); `Event.Lyrics` (`verse ∈ 1..4`, `syllabic ∈ {"single","begin","middle","end"}`, unique `verse` per event) is **forbidden** on `kind == "rest"` and on any `eventId` referenced as `Tie.EndEventID`.
3. **Span Integrity (`Spans[]`):** All `SpanID`s are globally unique with prefixes `t_` (tie), `sl_` (slur), `dyn_` (dynamic), `hp_` (hairpin) `< NextID`.
   - `tie`: `startEventId` and `endEventId` must be pitched notes on the same `(staffId, voiceSlot)` with identical sounding `Pitch.MIDI()`, temporally contiguous (`end(startEvent) == onset(endEvent)` across exact rational score timeline), and non-branching (each event has `<= 1` incoming and `<= 1` outgoing tie).
   - `slur`: `startEventId` and `endEventId` belong to the same `staffId` with `onset(start) < onset(end)` (pitched notes).
   - `dynamic`: `startEventId` exists on `staffId` with `level ∈ {"pp","p","mp","mf","f","ff"}`; at most 1 dynamic per `(staffId, startEventId)`.
   - `hairpin`: `startEventId` and `endEventId` on `staffId` with `onset(start) < onset(end)`, `direction ∈ {"cresc","dim"}`, and non-overlapping per `staffId`.
4. **Automatic Stage-4 `reconcileSpans` Cleanup (`AC-3`):** Before `Score.Validate()`, `Score.Apply` runs deterministic `reconcileSpans`: any span whose `startEventId` or `endEventId` was deleted, converted to rest, became non-contiguous, lost pitch equality (for `tie`), or inverted temporal order is automatically removed — and any lyric on a newly minted `tieStop` is stripped — while preserving untouched spanning slurs/hairpins and batch-transposed ties.

---

### 6.3 Typed `DomainError` Taxonomy & Complete Epic 2 Command Union

#### Extended `DomainErrorCode`
Epic 2 preserves all 11 Epic 1 error codes and adds 5 explicit codes for Epic 2 codecs and spans:
- Epic 1: `ErrBarOverflow`, `ErrMinMeasures`, `ErrInvalidDuration`, `ErrInvalidTimeSignature`, `ErrInvalidPickup`, `ErrInvalidKeySignature`, `ErrInvalidTempo`, `ErrOutOfRange`, `ErrInvalidTarget`, `ErrSchemaVersion`, `ErrInvalidScore`.
- Epic 2 additions:
  - `ErrInvalidSpan`: Malformed tie/slur/dynamic/hairpin (e.g., non-contiguous tie, mismatched tie pitch, overlapping hairpin, lyric on rest/tied continuation).
  - `ErrInvalidClef`: Unsupported clef outside `treble|treble-8vb|alto|tenor|bass`.
  - `ErrDslSyntax`: Invalid Mini-DSL/Lyric token (includes `dslError: { column, token, message }`).
  - `ErrPayloadTooLarge`: Rehearsal link exceeds `4096` chars or inflate exceeds `256 KB`.
  - `ErrUnsupportedMusicXML`: Unsupported container format (e.g., `<score-timewise>`, `.mxl` ZIP binary, malformed XML).

#### Complete Command Union (25 Commands, All Pure & 1-Step Undoable)

| Command `type` | Key Payload Fields | Epic 2 Semantics & Atomicity |
| :--- | :--- | :--- |
| `PutEvent` *(evolved)* | `partId?`, `staffId?`, `measureId`, `voiceId`, `offset`, `kind`, `duration`, `pitch?`, `pitchInput?`, **`autoTie?: boolean`** | Resolves target voice across any `(part, staff)` (defaults to `parts[0].staves[0]` for v1 compat). When `autoTie: true` and `offset + duration > EffectiveCapacity(m)`, splits across barlines, auto-appends measures if needed, mints contiguous `Tie` spans, and suppresses lyrics on continuations — all in **1 atomic `Patch`** (`AC-3`). When `autoTie` is false/omitted, rejects with `ErrBarOverflow`. |
| `DeleteEvent`, `SetEventPitch`, `TransposeEvent`, `SetEventAccidental`, `SetEventDuration` *(evolved)* | Existing fields (voice/event resolved across all parts/staves) | Automatically trigger `reconcileSpans` in Stage 4 (`AC-3`). `TransposeEvent` clamps cleanly to `A0..C8` (`MIDI 21..108`). |
| `AppendMeasure`, `AppendMeasureAndPutEvent`, `DeleteMeasure` *(evolved)* | Existing fields (+ optional `partId`, `staffId`, `voiceSlot` on `AppendMeasureAndPutEvent`) | Synchronizes measure insertion/deletion across **all parts & staves** (`len(Measures) == len(MeasureMap)` everywhere) and runs `reconcileSpans`. |
| `SetTimeSignature`, `SetPickupDuration`, `SetKeySignature`, `SetTempo`, `SetMetadata` *(evolved)* | Existing fields (`SetKeySignature.mode: "major" \| "minor"`) | Validates/refills empty rests across **all parts, staves, and voices** atomically. |
| **`BatchCommand`** *(new)* | `commands: readonly Command[]`, `label?: string` | Executes `commands[]` sequentially against a single CoW working `Score`, runs `reconcileSpans` once at the end (preserving batch-transposed ties!), validates once, and collapses into **1 atomic `Patch`** for 1-step Undo/Redo (`AC-7`, `AC-9`, `AC-10`). |
| **`InitEnsemblePreset`** *(new)* | `preset: "satb-choir" \| "satb-piano" \| "single-melody"`, `measures?: number`, `timeSignature?`, `keySignature?`, `tempo?`, `metadata?` | Initializes canonical v2.0 score with exact parts, roles, clefs, and synchronized rest-filled measures (`AC-2`). |
| **`AddPart`** / **`RemovePart`** *(new)* | `role`, `name`, `shortName`, `clefs[]` / `partId` | Adds (e.g. toggling Piano onto SATB) or removes a part (rejects removing sole remaining part with `ErrInvalidScore`) synchronized to `MeasureMap`. |
| **`SetStaffClef`** *(new)* | `staffId`, `clef: ClefKind` | Updates staff clef (`treble`, `treble-8vb`, `alto`, `tenor`, `bass`) without altering canonical sounding pitches (`AC-1`). |
| **`AddVoice`** / **`RemoveVoice`** *(new)* | `staffId`, `measureId` / `staffId`, `measureId`, `voiceId` | Adds Voice 2 (rest-filled to `EffectiveCapacity`, max 2 voices/staff) or removes Voice 2 (rejects removing Voice 1). |
| **`SetEventLyrics`** *(new)* | `eventId`, `lyrics: readonly Lyric[]` | Replaces lyrics on a pitched non-`tieStop` note; rejects rest or `tieStop` with `ErrInvalidSpan`. |
| **`AddSpan`** / **`RemoveSpan`** *(new)* | `span` payload (without `spanId`) / `spanId` | Mints deterministic `t_`/`sl_`/`dyn_`/`hp_` span (or removes by `spanId`) enforcing all Section 6.2 invariants. |
| **`ApplyVoicingTransform`** *(new)* | `kind: "invert-up" \| "invert-down" \| "spread-close" \| "spread-open"`, `measureId`, `offset: Fraction`, `endMeasureId?`, `endOffset?`, `pedalLock: boolean` | Pure-Go atomic SATB voicing transform over a `VerticalSlice` or `RegionBlock`: excludes Piano/rests/tied continuations, locks Soprano pitch (`p_S`), enforces `p_B <= p_T <= p_A <= p_S`, respects `pedalLock` (Bass invariant), and commits as **1 atomic `Patch`** (`AC-9`). |

---

### 6.4 Frozen TypeScript Port Interfaces (`web/src/contracts/`)

All four domains compile strictly (`strict: true`, `noUncheckedIndexedAccess: true`) against these verbatim contracts:

```ts
// web/src/contracts/score.ts
export interface Fraction { readonly num: number; readonly den: number; }
export type PitchStep = "C" | "D" | "E" | "F" | "G" | "A" | "B";
export type Alter = -2 | -1 | 0 | 1 | 2;
export interface Pitch { readonly step: PitchStep; readonly alter: Alter; readonly octave: number; }

export type ClefKind = "treble" | "treble-8vb" | "alto" | "tenor" | "bass";
export type PartRole = "soprano" | "alto" | "tenor" | "bass" | "piano" | "melody";
export type EnsemblePreset = "satb-choir" | "satb-piano" | "single-melody";
export type SyllabicKind = "single" | "begin" | "middle" | "end";
export type DynamicLevel = "pp" | "p" | "mp" | "mf" | "f" | "ff";
export type HairpinDirection = "cresc" | "dim";

export interface LyricDTO {
  readonly verse: 1 | 2 | 3 | 4;
  readonly text: string;
  readonly syllabic: SyllabicKind;
}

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
  readonly lyrics?: readonly LyricDTO[];
}
export interface RestEventDTO {
  readonly eventId: string;
  readonly kind: "rest";
  readonly duration: Fraction;
}
export type EventDTO = NoteEventDTO | RestEventDTO;

export interface VoiceDTO { readonly voiceId: string; readonly events: readonly EventDTO[]; }
export interface MeasureDTO { readonly measureId: string; readonly voices: readonly VoiceDTO[]; }
export interface StaffDTO { readonly staffId: string; readonly clef: ClefKind; readonly measures: readonly MeasureDTO[]; }
export interface PartDTO {
  readonly partId: string;
  readonly name: string;
  readonly shortName: string;
  readonly role: PartRole;
  readonly staves: readonly StaffDTO[];
}

export type SpanDTO =
  | { readonly spanId: string; readonly kind: "tie"; readonly staffId: string; readonly voiceSlot: 0 | 1; readonly startEventId: string; readonly endEventId: string }
  | { readonly spanId: string; readonly kind: "slur"; readonly staffId: string; readonly voiceSlot: 0 | 1; readonly startEventId: string; readonly endEventId: string }
  | { readonly spanId: string; readonly kind: "dynamic"; readonly staffId: string; readonly startEventId: string; readonly level: DynamicLevel }
  | { readonly spanId: string; readonly kind: "hairpin"; readonly staffId: string; readonly startEventId: string; readonly endEventId: string; readonly direction: HairpinDirection };

export interface ScoreDTO {
  readonly schemaVersion: "2.0";
  readonly nextId: number;
  readonly metadata: { readonly title: string; readonly composer: string };
  readonly measureMap: readonly MeasureMetaDTO[];
  readonly parts: readonly PartDTO[];
  readonly spans: readonly SpanDTO[];
}
```

```ts
// web/src/contracts/lint.ts
export type LintCode =
  | "TESSITURA_HIGH"
  | "TESSITURA_LOW"
  | "TESSITURA_STRAIN"
  | "PARALLEL_FIFTH"
  | "PARALLEL_OCTAVE"
  | "VOICE_CROSSING";

export type LintSeverity = "info" | "warning";

export interface LintDiagnostic {
  readonly id: string;                 // Deterministic hash/key for stable SVG keying
  readonly code: LintCode;
  readonly severity: LintSeverity;
  readonly message: string;
  readonly eventIds: readonly string[]; // [headEventId] for tessitura; [u1, l1, u2, l2] or [u, l] for voice-leading
  readonly partIds: readonly string[];
  readonly measureId: string;
}
```

```ts
// web/src/contracts/interop.ts
export interface DslStripRequest {
  readonly input: string;
  readonly mode: "auto" | "note" | "lyric";
  readonly staffId: string;
  readonly measureId: string;
  readonly voiceId: string;
  readonly offset: Fraction;
}

export interface DslSyntaxError {
  readonly column: number;
  readonly token: string;
  readonly message: string;
}

export type MusicXMLWarningCode =
  | "WarnUnsupportedElement"
  | "WarnDynamicCoerced"
  | "WarnChordTruncated"
  | "WarnExtraVoiceDropped"
  | "WarnUnclosedSpan"
  | "WarnLyricOnTiedNote"
  | "WarnBarPaddedOrTrimmed"
  | "WarnTranspositionApplied";

export interface MusicXMLWarning {
  readonly code: MusicXMLWarningCode;
  readonly measureNumber?: number;
  readonly partName?: string;
  readonly element?: string;
  readonly message: string;
}

export interface MusicXMLImportResult {
  readonly ok: true;
  readonly score: ScoreDTO;
  readonly warnings: readonly MusicXMLWarning[]; // Deterministically sorted
}

export interface RehearsalLinkParams {
  readonly mode: "rehearse";
  readonly focus: "s" | "a" | "t" | "b" | "pno" | "all";
  readonly loop?: { readonly startBar: number; readonly endBar: number }; // 1-based inclusive
  readonly rate?: number; // [0.5 .. 1.25]
}

export type RehearsalLinkEncodeResult =
  | { readonly ok: true; readonly hash: string; readonly charLength: number }
  | { readonly ok: false; readonly error: DomainError; readonly charLength: number };

export type RehearsalLinkDecodeResult =
  | { readonly ok: true; readonly score: ScoreDTO; readonly params: RehearsalLinkParams }
  | { readonly ok: false; readonly error: DomainError };
```

```ts
// web/src/contracts/ports.ts
export interface StaffMeasurePatch {
  readonly partId: string;
  readonly staffId: string;
  readonly measure: MeasureDTO;
}

export interface MeasurePatch {
  readonly measureId: string;
  readonly meta: MeasureMetaDTO;
  readonly staffMeasures: readonly StaffMeasurePatch[];
}

export interface ScoreDelta {
  readonly nextId: number;
  readonly metadata?: { readonly title: string; readonly composer: string };
  readonly measureOrderChanged: boolean;
  readonly measureIds?: readonly string[];
  readonly updatedMeasures: readonly MeasurePatch[];
  readonly spansChanged: boolean;
  readonly spans?: readonly SpanDTO[];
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
      readonly fullScore?: ScoreDTO;
      readonly diagnostics: readonly LintDiagnostic[];
    }
  | {
      readonly ok: false;
      readonly error: DomainError;
      readonly dslError?: DslSyntaxError;
      readonly history: HistoryMeta;
    };

export interface ScoreCorePort {
  init(): Promise<void>;
  newPreset(preset: EnsemblePreset): DispatchResult;
  getScore(): ScoreDTO;
  getHistoryMeta(): HistoryMeta;
  dispatch(cmd: Command): DispatchResult;
  parseDslAndApply(req: DslStripRequest): DispatchResult;
  undo(): DispatchResult;
  redo(): DispatchResult;
  lint(): readonly LintDiagnostic[];
  compilePlayback(options?: { readonly humanize?: boolean }): PlaybackPlan;
  exportJson(): string;
  loadJson(rawJson: string): DispatchResult;
  importMusicXml(rawXml: string): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] };
  exportMusicXml(): string;
  encodeRehearsalLink(params: RehearsalLinkParams): RehearsalLinkEncodeResult;
  decodeRehearsalLink(hash: string): RehearsalLinkDecodeResult & { readonly history?: HistoryMeta; readonly diagnostics?: readonly LintDiagnostic[] };
  markClean(): HistoryMeta;
  dispose(): void;
}
```

```ts
// web/src/contracts/engraver.ts
export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number; }
export type EngraverLayoutMode = "continuous" | "paginated";

export interface EventHitBox {
  readonly eventId: string;
  readonly partId: string;
  readonly staffId: string;
  readonly voiceId: string;
  readonly measureId: string;
  readonly staffN: number;          // 1-based Verovio staff@n (matches CSS Spotlight selector)
  readonly layerN: 1 | 2;           // 1-based Verovio layer@n
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;              // Normalized to page SVG viewBox coordinate space
  readonly anchorX: number;         // Notehead/rest visual center X (excluding accidental)
  readonly noteheadCenterY: number; // Exact notehead Y for Amber Tessitura Halo & Hairline anchor
  readonly staffTop: number;
  readonly staffBottom: number;
}

export interface MeasureHitBox {
  readonly measureId: string;
  readonly measureNumber: number;   // 1-based display bar number (0 for pickup)
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly contentStartX: number;   // First beat onset X inside measure
  readonly contentEndX: number;     // Right barline X
  readonly mNumBBox: Rect | null;   // Bounding box of g.mNum above bar for Loop Bracket drag
  readonly staffTop: number;        // Top of topmost staff in system
  readonly staffBottom: number;     // Bottom of bottommost staff in system
}

export interface StaffHitBox {
  readonly partId: string;
  readonly staffId: string;
  readonly staffN: number;
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly staffTop: number;
  readonly staffBottom: number;
  readonly leftX: number;
  readonly rightX: number;
}

export interface SystemHitBox {
  readonly pageIndex: number;
  readonly systemIndex: number;
  readonly bbox: Rect;
  readonly firstMeasureId: string;
  readonly lastMeasureId: string;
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
  readonly staves: readonly StaffHitBox[];
  readonly systems: readonly SystemHitBox[];
  readonly staffNByStaffId: ReadonlyMap<string, number>;
  readonly renderDurationMs: number;
}

export interface EngraverOptions {
  readonly pageWidthPx: number;
  readonly scale?: number;                // Default 40 (desktop); auto-fit mobile 390px
  readonly layoutMode?: EngraverLayoutMode; // Default "continuous"
}

export interface EngraverPort {
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}
```

```ts
// web/src/contracts/playback.ts
export type InstrumentKind = "vocal" | "piano";

export interface TimedEvent {
  readonly eventId: string;           // Head eventId (coalesced tie chain)
  readonly tiedEventIds?: readonly string[];
  readonly partId: string;
  readonly staffId: string;
  readonly voiceSlot: 0 | 1;
  readonly measureId: string;
  readonly instrument: InstrumentKind;
  readonly startBeat: Fraction;
  readonly durationBeat: Fraction;
  readonly startSec: number;
  readonly durationSec: number;
  readonly timingOffsetUs: number;    // Deterministic FNV-64a humanization in [-6000..+6000]
  readonly midiPitch: number;         // 21..108
  readonly velocity: number;          // Start velocity (pp=38 .. ff=116, ±4 humanize)
  readonly endVelocity: number;       // Hairpin target velocity (== velocity if flat)
}

export interface PlayheadSpan {
  readonly eventId: string;           // Every AST event (notes, rests, tied continuations)
  readonly tiedFromId?: string;       // Head eventId if this span is a tied continuation
  readonly partId: string;
  readonly staffId: string;
  readonly measureId: string;
  readonly startBeat: Fraction;
  readonly durationBeat: Fraction;
  readonly startSec: number;
  readonly durationSec: number;
}

export interface MeasureSpan {
  readonly measureId: string;
  readonly measureIndex: number;
  readonly measureNumber: number;
  readonly startBeat: Fraction;
  readonly durationBeat: Fraction;
  readonly startSec: number;
  readonly durationSec: number;
  readonly beatDurationSec: number;   // 1/beatType duration in seconds for beat-boundary hot-swap
}

export interface PlaybackPlan {
  readonly scoreRevision: number;
  readonly tempoBpm: number;
  readonly totalDurationBeat: Fraction;
  readonly totalDurationSec: number;
  readonly events: readonly TimedEvent[];           // Coalesced pitched audio notes only
  readonly playheadSpans: readonly PlayheadSpan[];  // 1:1 visual tracking (notes + rests + ties)
  readonly measureSpans: readonly MeasureSpan[];    // Gapless bar & beat-boundary geometry
}

export type AudioBackendMode = "idle" | "loading" | "hybrid-samples" | "synth-fallback";
export type TransportState = "stopped" | "playing" | "paused";
export type MixMode = "full" | "spotlight" | "hard-solo" | "missing-one";

export interface MixState {
  readonly mode: MixMode;
  readonly focusedPartId: string | null;
  readonly mutedPartIds: readonly string[]; // Arrange audition mutes
}

export interface StagePosition {
  readonly x: number; // [0..1] left-to-right -> pan = (2x - 1) * 0.85
  readonly y: number; // [0..1] front-to-back -> depthGainDb = -6 * y, lpfHz = 4200 - 1400 * y
}

export interface LoopBracket {
  readonly startMeasureIndex: number; // 0-based inclusive
  readonly endMeasureIndex: number;   // 0-based inclusive
}

export interface TempoTrainerConfig {
  readonly rateBps: number;      // Integer basis points, e.g. 7500 | 9000 | 10000 (5000..12500)
  readonly rampStepBps: number;  // 0 or 500 (+5% per loop, capped strictly at 10000)
}

export interface PlayheadFrame {
  readonly timeSec: number;               // Canonical 1.0x song-time seconds
  readonly effectiveRateBps: number;      // Current client-side Tempo Trainer rate
  readonly activeMeasureId: string | null;
  readonly activeEventIdsByStaff: Readonly<Record<string, string>>;
  readonly progressInMeasure: number;     // [0..1]
  readonly activeEventId: string | null;  // Primary/focused staff eventId (Epic 1 compat)
  readonly progressInEvent: number;       // [0..1]
}

export interface PlaybackPort {
  unlock(): void; // MUST execute synchronously inside DOM user gesture
  loadPlan(plan: PlaybackPlan): void;
  hotSwapPlan(plan: PlaybackPlan): void; // Two-phase beat-boundary swap while Playing
  play(fromSec?: number): Promise<void>;
  pause(): number;
  stop(): void;
  setMixState(mix: MixState): void;
  setStagePosition(partId: string, pos: StagePosition): void;
  setLoopBracket(loop: LoopBracket | null): void;
  setTempoTrainer(config: TempoTrainerConfig): void;
  auditionChord(pitches: readonly number[], partRole?: PartRole): void; // Cumulative Chord-Stack audition
  getBackendMode(): AudioBackendMode;
  getTransportState(): TransportState;
  onPlayhead(cb: (frame: PlayheadFrame) => void): () => void;
  onRateChange(cb: (rateBps: number) => void): () => void;
  onEnded(cb: () => void): () => void;
  onBackendChange(cb: (mode: AudioBackendMode) => void): () => void;
  dispose(): void;
}
```

---

### 6.5 JS ↔ WASM Wire Protocol & Multistaff `O(k)` `ScoreDelta` Cache (`cmd/jiwa-wasm` ↔ `web/src/core-client`)

1. **Global Bridge Surface (`globalThis.__jiwaCore`):**
   Extends Epic 1's lifecycle-managed JSON bridge cleanly (zero `syscall/js` leaks across 1,000 cycles):
   - Existing methods preserved: `newSession()`, `dispatch(cmdJson)`, `undo()`, `redo()`, `compilePlayback(optsJson?)`, `exportJson()`, `loadJson(rawJson)`, `markClean()`, `dispose()`.
   - Epic 2 methods added: `newPreset(presetJson)`, `parseDslAndApply(reqJson)`, `lint()`, `importMusicXml(rawXml)`, `exportMusicXml()`, `encodeRehearsalLink(paramsJson)`, `decodeRehearsalLink(hash)`.
2. **Multistaff `O(k)` `ScoreDelta` Scaling:**
   Epic 1's `ImmutableDeltaScoreCache` patched only `parts[0].staves[0].measures`. Epic 2 upgrades `ScoreDelta` to carry `MeasurePatch{ measureId, meta, staffMeasures: StaffMeasurePatch[] }` plus `spansChanged` / `spans?`. Structural changes (`AddPart`, `RemovePart`, `SetStaffClef`, `InitEnsemblePreset`, `LoadJSON`, `ImportMusicXML`, `DecodeRehearsalLink`) return `fullScore`; localized bar edits (`PutEvent`, `BatchCommand`, `ApplyVoicingTransform`, `Undo`/`Redo`) return `O(k)` `ScoreDelta` patching only the touched `(partId, staffId, measureId)` slots.

---

### 6.6 Multistaff Verovio 4.5.1 MEI 5.0 Serialization & Hit-Map Contract (`engraver`)

1. **Layout Modes (`RenderConfig`):**
   - **`continuous` (Default — Continuous Vertical-System Flow):** `breaks: "auto"`, `pageHeight: 60000`, `adjustPageHeight: true`, `condense: "none"`, `mnumInterval: 1`, `svgViewBox: true`, `mmOutput: false`, `header: "none"`, `footer: "none"`. Never set `breaks: "none"` (which creates a single infinite horizontal ribbon).
   - **`paginated` (Print/PDF View):** `breaks: "auto"`, `pageHeight: Math.round((1200 * 100) / scale)`, `adjustPageHeight: false`, `condense: "none"`, `mnumInterval: 1`.
   - **Zero-WASM CSS Spotlight Attributes:** Pass `svgAdditionalAttribute: ["staff@n", "layer@n", "measure@n", "tie@staff", "slur@staff", "dynam@staff", "hairpin@staff"]` to Verovio so `editor-ui` dims non-spotlighted staves (including their ties, slurs, dynamics, and hairpins) to `opacity: 0.28` strictly via CSS `[data-spotlight-staff="2"] [data-n]:not([data-n="2"])` in `< 1ms` (`0` WASM calls).
2. **MEI 5.0 Multistaff Rules (`MeiSerializer`):**
   - Choir staves (`role ∈ {soprano, alto, tenor, bass}`) group inside `<staffGrp symbol="bracket" bar.thru="false">`; Piano grand staff (`role == "piano"`) groups inside `<staffGrp symbol="brace" bar.thru="true">`. Each `<staffDef n="{staffN}" lines="5">` sets `label="{part.name}" label.abbr="{part.shortName}"` and clef attributes: `treble` (`G/2`), `treble-8vb` (`G/2 clef.dis="8" clef.dis.place="below"`), `alto` (`C/3`), `tenor` (`C/4`), `bass` (`F/4`).
   - Multi-`<layer>` staves (`len(voices) == 2`) emit `stem.dir="up"` on Layer 1, `stem.dir="down"` on Layer 2, and explicit `<rest>` (never `<mRest>`); per-staff `BarAccidentalState` resolves chronologically across both layers so Layer 2 sees accidentals set earlier in the bar by Layer 1.
   - `DurationSpec.fromRational` resolves single- and double-dotted dyadic fractions (`@dots="1"|"2"`) **before** falling back to `<tuplet>` for non-dyadic meters (`5/10`, `8/10`). Beaming groups dotted-8th + 16th cleanly within metric buckets.
   - **Origin-Measure Span Invariant:** Every `<tie>`, `<slur>`, `<dynam>`, and `<hairpin>` emits as a direct child of the `<measure>` owning `startEventId`, carrying `staff="{staffN}"`, `startid="#{startEventId}"`, and `endid="#{endEventId}"` (`0` Verovio warnings).
   - **Lyrics:** `<verse n="{verse}"><syl con="d" wordpos="i|m|t">` emits on pitched notes and explicitly skips every `eventId` in `tiedContinuationIds` (defensive guard matching `score-core`).
3. **Page-CTM-Cached `SvgDomGeometryExtractor` (`< 80ms` p95):**
   - Computes `rootSvg.getScreenCTM().inverse()` **once per page** (`pageMarginToRoot`) instead of per-element.
   - Caches `{ staffTop, staffBottom }` once per `(systemIndex, staffN)` rather than re-scanning `<path>` children on every measure.
   - Extracts `noteheadCenterY` (for amber tessitura halos & voice-leading hairlines), `mNumBBox` (for Loop Bracket drag), `StaffHitBox[]`, `SystemHitBox[]`, and `staffNByStaffId` in a single DOM pass, asserting `staves.length === systems.length * staffCount` and `100%` `eventId` coverage.

---

### 6.7 Multi-Part `PlaybackCompiler`, Two-Phase Hot-Swap, Spotlight/Stage Graph & `<= 450 KB` Audio Pack (`playback`)

1. **Multi-Part `PlaybackCompiler` (`pkg/core/playback`):**
   - Iterates every `(part, staff, voiceSlot)` across `MeasureMap`, building exact rational measure start beats (`MeasureSpan[]`) and 1:1 `PlayheadSpan[]` for every note, rest, and tied continuation.
   - **Tie Coalescing:** Walks `Score.Spans` of `kind == "tie"` into maximal chains; emits **1** sustained `TimedEvent` at the head note (`DurationBeat = sum(chain)`, `TiedEventIDs = [...]`) with zero re-attack across barlines while preserving each individual `PlayheadSpan` (`TiedFromID = headEventID`).
   - **Dynamics & Hairpins:** Resolves per-staff active dynamic level (`pp=38, p=54, mp=70, mf=86, f=102, ff=116`, default `mf=86`) and linearly interpolates exact rational hairpin ramps (`Velocity` → `EndVelocity` sustained gain ramp during playback).
   - **Deterministic Humanization:** Uses `hash/fnv.New64a()` over `(partID, voiceID, eventID, startBeat.Num, startBeat.Den)` (zero `math/rand`) to produce `TimingOffsetUs ∈ [-6000..+6000]` and velocity delta `∈ [-4..+4]` when `CompileOptions.Humanize == true`.
2. **Two-Phase Beat-Boundary Hot-Swap (`PlaybackSession`):**
   - Calling `hotSwapPlan(nextPlan)` while `Playing` computes the earliest `swapBeat` on `activePlan`'s beat grid such that `swapClockSec >= clockNowSec + 0.025` (`MIN_SWAP_LEAD_SEC = 25ms`). Multiple edits before `swapClockSec` overwrite `pendingPlan` in `O(1)`.
   - On `LookaheadTick`, once `swapClockSec` enters the lookahead window:
     1. Cancel unstarted voices scheduled at `>= swapClockSec`.
     2. Compare active sustaining voices against `nextPlan` at `swapBeat`: unchanged sustaining notes continue undisturbed; removed/pitch-changed/shortened notes schedule a `15ms` `linearRampToValueAtTime(0, swapClockSec + 0.015)` micro-fade (tracked via a per-voice `stopped` flag so `stop()` is never called twice → `0` `InvalidStateError`).
     3. Schedule `nextPlan` events starting at `>= swapBeat`.
   - On `PlayheadTick` crossing `swapClockSec`, promote `activePlan = nextPlan` and re-anchor `PlayheadCursor` seamlessly at `swapBeat`.
3. **Client-Side Loop Bracket & Basis-Point Tempo Trainer (`0` AST Mutation):**
   - `TempoTrainerConfig` uses integer basis points (`rateBps ∈ [5000..12500]`, default `10000` = `100%`; `rampStepBps ∈ {0, 500}`, capped strictly at `10000`).
   - Song time advances purely client-side: `songTime(t) = anchorSongSec + (t - anchorClockSec) * (rateBps / 10000)`. Live rate changes re-anchor `(curSongSec, clockNowSec)` immediately with zero click or playhead discontinuity.
   - Reaching `loopEndSec` schedules the next loop iteration sample-accurately onto `AudioContext` time (`wrapClockSec`) and increments `rateBps = min(10000, rateBps + rampStepBps)`, emitting `onRateChange(rateBps)` (`<= 5ms` audio-playhead sync).
4. **Per-Part Spotlight Bus, 2D Acoustic Stage & `<= 450 KB` Hybrid Vocal Pad:**
   - **Audio Graph per Part:** `[Lead Piano Source] + [Vocal Formant Pad Source] -> PartMixGain (15ms smoothing) -> DepthLPF (BiquadFilter lowpass 4200..2800 Hz) -> DepthGain (0..-6 dB) -> StereoPanner ([-0.85..+0.85]) -> Master DynamicsCompressorNode -> destination`.
   - **Mix Presets (`15ms` ramp):**
     - `full`: all parts `0 dB` (`1.0`).
     - `spotlight(part)`: focused part `0 dB` (Vocal Pad `-2 dB` + Crisp Piano `-5 dB` Lead Blend); non-focused parts **`-11 dB` (`0.282`)** Warm Vocal Formant Pad only.
     - `hard-solo(part)`: focused part `0 dB`; all others `0.0` (`-∞ dB`).
     - `missing-one(part)`: target part `0.0`; all others `0 dB`.
   - **2D Choir Stage Defaults:** `S(0.22, 0.20)`, `A(0.78, 0.20)`, `T(0.35, 0.65)`, `B(0.65, 0.65)`, `Piano(0.50, 0.85)`.
   - **Local Asset Pack (`~414.4 KB <= 460,800 B` ceiling):**
     - 14 Piano MP3s (`Gb2` `21.9 KB` + 13 Epic 1 MP3s `C3..C6` `285.3 KB` = `307.2 KB`).
     - 4 zero-crossing looped 16-bit 22.05 kHz mono PCM WAV vocal excitation zones (`E2`, `C3`, `C4`, `C5`, `~107.2 KB <= 131,072 B`, verified `|s[loopStart] - s[loopEnd]| < 0.005`) routed through a shared 3-band parallel `BiquadFilterNode` formant bank (`F1/F2/F3` tuned per `S/A/T/B` role) — eliminating chipmunk pitch-shift distortion and MP3 encoder loop clicks.
     - Headless CI `SynthFallback` + `PerformanceClock` preserves exact same bus/Spotlight/Stage/Loop/Tempo-Trainer contract when `?audio=synth` or stalled `AudioContext` is detected.

---

### 6.8 Serverless `#s=...` Wire Format (`JW1`) & Bounded MusicXML v1 Matrix

1. **Serverless Rehearsal Hash (`JW1`, `pkg/core/score/rehearsal_link.go`):**
   - Hash grammar: `#s=1.<base64url(flate9(jw1Text))>&mode=rehearse&focus=<s|a|t|b|pno|all>[&loop=<M>-<N>][&rate=<R>]`.
   - `jw1Text` canonical header (`T|C|TS|KS|BPM|PARTS`) + per-voice bar token streams (`G4/2|b:A G4/4|e:bide F4/4|s:with`) + integer-indexed spans (`sl|p|s|v|m1|i1|m2|i2`). Redundant `NodeID`s are stripped on encode and deterministically re-minted on decode, followed by full `Score.Validate()`.
   - Hard limits: **`MAX_REHEARSAL_HASH_CHARS = 4096`** on encode (`ErrPayloadTooLarge` triggers `.jiwa.json` download fallback); **`MAX_DECOMPRESS_BYTES = 262144`** (`256 KB` via `io.LimitReader`) on decode.
2. **Bounded MusicXML v1 Matrix (`pkg/core/musicxml`, stdlib `encoding/xml`):**
   - **Supported (lossless round-trip on 8-bar *Abide With Me*, `0` warnings):** `<score-partwise>`, `<work-title>`/`<creator>`, `<part-list>`/`<score-part>`, `<divisions>` (`Fraction(d, 4*divisions)`), `<time>`, `<key>`, `<clef>` + `<clef-octave-change>`, `<sound tempo>`, `<transpose>` (applied to sounding pitch + `WarnTranspositionApplied`), `<note>`/`<rest>`/`<dot>`/`<chord>` (2nd pitch → Voice 2), `<voice>`/`<staff>`/`<backup>`/`<forward>` (max 2 voices/staff), `<tie>`/`<tied>`, `<slur>`, `<direction>/<dynamics>/<wedge>`, `<lyric>/<syllabic>/<text>` (stripped on `tieStop` with `WarnLyricOnTiedNote`).
   - **Rejected Cleanly (`ErrUnsupportedMusicXML`):** `<score-timewise>`, binary `.mxl` ZIP magic bytes (`PK\x03\x04`), malformed XML.
   - **Non-Fatal Degraded Tags (never corrupt bar capacities):** `<grace>`, `<tuplet>`, `<articulations>`, `<ornaments>`, `<fermata>`, `<pedal>`, `<barline repeat>`, unsupported dynamics (`sfz`, `fp` → coerced to nearest `pp..ff`), >2 chord tones or >2 voices → emit deterministic lexicographically sorted `MusicXMLWarning[]`.

---

## 7. Pre-Implementation Falsification Gates (Go / No-Go Before SWE Fan-Out)

All three gates from `02b-epic-prd.md` and `03c-test-fixtures.md` MUST pass green before parallel SWE implementation across the 4 domains:

1. **Gate #1 — Verovio 4.5.1 Multistaff Continuous-Flow & Hit-Map (`engraver`):**
   - Run offline Headless Chromium (`gate1-multistaff-verovio.spec.ts`): 50 warm renders on 8-bar SATB + Piano (6 staves, multi-layer RH, ties/slurs/dynamics/hairpins/lyrics), 30 warm renders on 32-bar SATB, all-5-clefs + non-dyadic `5/10` regression, and `continuous` ↔ `paginated` toggle.
   - **Pass Criteria:** `p95 < 80ms` (8-bar SATB+Piano), `p95 < 180ms` (32-bar SATB); `100%` `eventId`/`measureId`/`staffId`/`systemIndex` coverage (`staves.length === systems.length * staffCount`, finite `noteheadCenterY`, non-null `mNumBBox`); `0` Verovio console warnings; `0` external network calls; `0` leaked DOM hosts after 10 dispose cycles.
2. **Gate #2 — Pure-Go 8-Domain Ontology, WASM Budget, Latency & Interop (`score-core`):**
   - Apply Section 5 `docs/ontology.cue` & `pkg/core/purity_test.go` delta; build `GOOS=js GOARCH=wasm go build -trimpath -ldflags="-s -w"`; run `BenchmarkHotEditSATBPiano` and golden round-trips.
   - **Pass Criteria:** `bizwf ontology check` + `go test -race -count=1 ./pkg/core/...` pass (`0` violations); gzipped `jiwa-core.wasm < 2.5 MB`; `Apply + Compile + Lint < 5ms` p95 in WASM; Epic 1 v1.0 fixtures load losslessly; 8-bar *Abide With Me* `#s=...` `< 4096` chars; MusicXML export/import round-trips with `0` warnings; Flow Auto-Tie + DeleteMeasure leave `0` dangling spans with exact 1-step Undo.
3. **Gate #3 — `<= 450 KB` Vocal Formant Pad Continuity & Hot-Swap Determinism (`playback`):**
   - Verify `web/public/audio/* <= 460,800 B` (Vocal WAVs `<= 131,072 B`), `manifest.json` SHA-256 integrity, and loop-point amplitude continuity (`|s[loopStart] - s[loopEnd]| < 0.005`, zero click across 10s loop).
   - Run deterministic `PlaybackSession` + `FakeClock` + `RecordingVoiceSpy` suite covering hot-edit behind/at playhead, deleted mid/final bar, rapid burst coalescing, Loop Wrap + `+5%/loop` ramp capped at `100%`, and live rate change: **`0` stuck/double voices, `0` `InvalidStateError`, `<= 5ms` sync, `0` WASM calls in `rAF`, `0` AST mutations**, plus headless CI `SynthFallback`.

---

## 8. 12-Factor App & 12-Factor Agent System Enforcement

| Principle | System-Level Enforcement in `jiwa` (`satb-choir`) |
| :--- | :--- |
| **12-Factor I & II (Codebase & Dependencies)** | Single Git monorepo; `pkg/core` has **0** external Go dependencies (enforced by `bizwf ontology check` & `TestStaticCorePurity`); `web/package-lock.json` pins every build/test dep; `verovio@4.5.1` and `wasm_exec.js` are locally version-locked. |
| **12-Factor III & IV (Config & Backing Services)** | Zero external runtime backing services, secrets, or databases; runtime toggles (`?audio=synth`, `#s=...` params, `layoutMode`) inject cleanly through frozen ports. |
| **12-Factor V & VI (Build/Release/Run & Stateless Processes)** | Deterministic `GOOS=js GOARCH=wasm` + `vite build` produces an immutable static bundle (`dist/`). All 8 `pkg/core` domains (`Apply`, `Compile`, `Analyze`, `Parse`, `ImportXML`, `EncodeLink`) are 100% pure/stateless functions; transient state lives strictly in `session.Session` and `EditorSession`; durable state lives exclusively in `.jiwa.json`, `.musicxml`, or `#s=...`. |
| **12-Factor X (Dev/Prod Parity)** | Native `cmd/jiwa-cli` and browser `cmd/jiwa-wasm` compile from the exact same `pkg/core` tree (`AC-19`); offline Playwright CI matches production static hosting byte-for-byte (`AC-20`). |
| **12-Factor XI (Logs)** | Pure `pkg/core` writes zero stdout/stderr; structured typed `DomainError`, `DslSyntaxError`, `MusicXMLWarning[]`, and `LintDiagnostic[]` carry complete machine-readable diagnostics across WASM/CLI boundaries. |
| **12-Factor Agent (Explicit State, Typed Tools, Unidirectional Boundaries)** | Every score mutation is a deterministic, invertible JSON `Command` or atomic `BatchCommand` over stable `NodeID`s (`m_`, `p_`, `s_`, `v_`, `e_`, `t_`, `sl_`, `dyn_`, `hp_`); pure-Go `lint`, `dsl`, `musicxml`, and `playback` expose clean deterministic tool boundaries ready for Epic 3 MCP/agentic orchestration without touching `pkg/core` AST. |

---

## 9. `AGENTS.md` Architecture Standards Audit (No `04b` Amendment Required)

| `AGENTS.md` Guardrail | Status | Evidence in This TRD |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** — canonical semantic AST, exact rational `Fraction` (zero floats), validated Command/Mutation engine, pure timed-event playback compilation, zero DOM/browser/network side effects, dual-target WASM + CLI | **PASS** | Section 5 & 6.1–6.3: all 8 Go domains stdlib-only, `forbid_type: "float64"` extended to `score`, `lint`, `dsl`, `musicxml` (`BeatToSeconds` moved to `playback`), dual-target CLI ↔ WASM parity verified in Gate #2 & `AC-19`. |
| **1.2 TypeScript Web UI (`web/`)** — score viewport, SVG overlay, Sibelius keyboard input, Web Audio playback, never mutates AST directly | **PASS** | Section 3, 4 & 6.4: `editor-ui` dispatches typed Commands / `BatchCommand` only; Spotlight, Loop, Tempo Trainer, and 2D Stage perform zero AST mutation (`AC-15`, `AC-16`). |
| **1.3 Delegated Staff Engraving (`Engraver` Port)** — `Score -> RenderedSVG + Map<eventId, BBox>` via Verovio WASM; zero custom Western staff engraver; notation-agnostic AST ready for *notasi angka* | **PASS** | Section 6.4 & 6.6: Western engraving stays strictly inside `VerovioEngraver` behind `EngraverPort`; AST holds pure sounding pitches, rational durations, spans, and lyrics with zero Western layout coordinates. |
| **2. Clean Repository & Spec Conventions** — plain Markdown under `docs/epics/<slug>/`, zero YAML frontmatter or workflow state files, stable structural IDs | **PASS** | Plain Markdown with paired Excalidraw v2 JSON + SVG diagrams; zero YAML frontmatter; deterministic `p_`/`s_`/`m_`/`v_`/`e_`/`t_`/`sl_`/`dyn_`/`hp_` IDs. |
| **3. Deterministic Verification Gates** — `go test -race -count=1 ./...`, 100% `eventId -> BBox` hit-map, TS typecheck + unit + E2E checks | **PASS** | Section 7 (Gates #1–#3) & 1-to-1 mapping to `03c-test-fixtures.md` (`AC-1`–`AC-20`). |

**Determination:** Zero `AGENTS.md` standards are violated or require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 10. Bounded Domain Handoff Briefs for Stage 4 (`tech-lead-domain`)

Upon human approval of `04a-trd-i-c4.md`, Stage 4 fans out independently across the **4 bounded domains** (`domains: [score-core, engraver, playback, editor-ui]`):

1. **`domains/score-core/` (`05a-trd-ii.md` & `05b-tasks.md`):**
   - Apply the `docs/ontology.cue` + `pkg/core/purity_test.go` delta (Section 5; move `BeatToSeconds` to `playback`).
   - Evolve `measure` (`DecomposeWestern`, compound meters), `note` (`A0..C8`, clef-aware `NearestOctave`, `Lyrics`), `score` (v2.0 AST, `Spans`, `reconcileSpans`, `BatchCommand`, Flow Auto-Tie, Voicing Transforms, multistaff `Patch`/`Delta`, v1→v2 `.jiwa.json` codec, `JW1` Rehearsal Link codec), and `playback` (tie coalescing, dynamics/hairpins, FNV-64a humanization).
   - Build new stdlib-only domains `pkg/core/lint`, `pkg/core/dsl`, and `pkg/core/musicxml`; extend `cmd/jiwa-cli`, `cmd/jiwa-wasm`, and `web/src/core-client` (`ImmutableDeltaScoreCache` multistaff support).
   - Execute **Gate #2** and pass black-box fixtures #1–#6 (`AC-1..4`, `AC-7`, `AC-9..11`, `AC-13`, `AC-17..19`).
2. **`domains/engraver/` (`05a-trd-ii.md` & `05b-tasks.md`):**
   - Upgrade `MeiSerializer` to multistaff MEI 5.0 (`<staffGrp>` choir bracket + piano brace, 5 clefs, 2 `<layer>`s with cross-layer bar accidentals, `@dots` before tuplet fallback, origin-measure `<tie>`/`<slur>`/`<dynam>`/`<hairpin>`, `<verse>/<syl>` skipping tied continuations).
   - Upgrade `RenderConfig` (`continuous` vs. `paginated`, `condense: "none"`, `mnumInterval: 1`, `svgAdditionalAttribute`) and optimize `SvgDomGeometryExtractor` (page-level CTM cache + per-`(systemIndex, staffN)` staff-line cache + `noteheadCenterY`, `mNumBBox`, `StaffHitBox[]`, `SystemHitBox[]`).
   - Execute **Gate #1** (`p95 < 80ms` 8-bar SATB+Piano, `< 180ms` 32-bar, `100%` hit-map, `0` warnings; `AC-4`, `AC-5`).
3. **`domains/playback/` (`05a-trd-ii.md` & `05b-tasks.md`):**
   - Author deterministic audio build script generating `piano-42-gb2.mp3` + 4 zero-crossing looped Vocal WAV excitation zones (`E2, C3, C4, C5`, total pack `<= 450 KB`, SHA-256 `manifest.json`).
   - Implement per-part Spotlight/Hard-Solo/Missing-One/2D-Stage Web Audio graph (with 3-band `BiquadFilterNode` vocal formant bank & `DynamicsCompressorNode`), two-phase beat-boundary `HotSwapPending` reducer inside `PlaybackSession`, client-side Loop Bracket + basis-point Tempo Trainer (`75%|90%|100%|+5%/loop`), cumulative `auditionChord`, and headless CI `SynthFallback` parity.
   - Execute **Gate #3** (`AC-13`–`AC-16`).
4. **`domains/editor-ui/` (`05a-trd-ii.md` & `05b-tasks.md`):**
   - Update frozen `web/src/contracts/**` verbatim from Section 6.4.
   - Implement `36px` Chrome Detox header (`<= 6` controls), on-canvas clickable tokens, Contextual Cursor Micro-HUD, `Cmd+K` palette, `?` Legend, strict 4-scope focus isolation & collision-free keymap (`A–G` sacred, `X`, `I`/`Shift+I`, `[`/`]`, `Shift+P`, `K`/`J`, `\`, zero `Alt+*`).
   - Implement `EditorSession` reducer (`Arrange` ↔ `Rehearse`, 2D Selection Algebra, Homophonic Shadow Rhythm, Backtick Mini-DSL/Lyric Strip, non-blocking Choral Linter overlay hidden in Rehearse, `0ms` CSS Spotlight dimming, Drag-Measure Loop Bracket, `140×80px` 2D Choir Stage, Desktop & Mobile `390×844` `#s=...` Read-Only Rehearsal Dock with `>= 44×44px` tap targets & `Fork to Arrange`).
   - Author offline Playwright E2E suite mapped 1-to-1 to `03c-test-fixtures.md` (`AC-1`–`AC-20`).
