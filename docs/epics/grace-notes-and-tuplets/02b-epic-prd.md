# 02b. Epic PRD — `grace-notes-and-tuplets`

> **Epic:** `grace-notes-and-tuplets` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 4)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(matches sidecar state; no new screens or wireframes; surgical Web UI grace/tuplet shortcuts, Command Palette actions, Micro-HUD badges, and Verovio MEI engraving are fully specified below)* | `state_diagram_needed: false`  
> **Planned Bounded Domains:** `score-core`, `musicxml-playback`, `engraver-mei`, `web-editor-rhythm`  
> **Research Council Roster:** Product Manager, Software Architect, Symbolic Music AST Architect, MusicXML Interop Specialist, Music Engraving Specialist, Web Audio Playback Engineer, Notation UX & Keyboard Ergonomist

---

## In Three Sentences

Today `jiwa` drops every grace note on import and misreads tuplet durations as noisy rounded fractions, which leaves 245 warnings across six classical scores and blocks four of them completely. This epic adds slashed and unslashed grace notes plus exact rational tuplets across the pure-Go core, MusicXML codec, playback engine, Verovio engraving layer, and keyboard-first Web editor. Existing files stay backward-compatible, while repeats, volta endings, expanded instrument families, and nested tuplets remain deferred to later slices.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Slice** | Vertical Slice 4 of `corpus-mxl-ensemble-support` (grace notes and tuplets) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false` (surgical canvas UX), `state_diagram_needed: false` |
| **Canonical AST** | First-class zero-metric `grace` events plus grouped `tuplet` metadata with exact `writtenDuration` |
| **Playback Model** | Exact rational grace time-stealing without beat-grid drift; metric-only gapless playhead |
| **MEI & Editor UX** | Verovio `grace="acc"` / `grace="unacc"` and grouped `<tuplet>`; `/` `P` `Shift+N` `Y` `Shift+Y` |
| **Out of Scope** | Repeats/voltas, expanded instruments, nested tuplets, and protected file edits |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement
Classical chamber, vocal, and concerto scores rely heavily on ornamental grace notes and non-duple subdivisions. Today, four coupled gaps block all grace-note and tuplet workflows across `jiwa`:

1. **All 245 remaining event-level corpus warnings:** Every `<grace/>` note is discarded in `import_measure.go` (89 warnings across 5 scores), and every `<tuplet>` notation triggers an unsupported warning (156 warnings across 6 scores).
2. **Quantized tuplet duration corruption:** All 180 tuplet notes in Weber's Clarinet Concertino use rounded integer divisions (`341`, `342`, `118`, `119`), producing corrupted fractions instead of exact rational ratios like `1/12` and `3/104`.
3. **Four corpus scores blocked solely by this slice:** Mozart K.155 mvt. 1, Handel's *Lascia ch'io pianga*, Schumann's *Dichterliebe* No. 2, and Weber's Clarinet Concertino fail the corpus oracle for no other reason.
4. **Missing engraving, playback, and editor commands:** The MEI serializer emits no `grace=` attributes and wraps non-dyadic notes in isolated invisible tuplets. Neither the Go core nor Web editor exposes typed grace-note or tuplet commands, keeping the editor-commands pillar at 3 of 5 families.

### Concrete Worked Example (Weber Clarinet Concertino m48, m81, m177 & Haydn Op. 74 No. 1 m1)
1. **Import real classical scores:** Arranger "Budi" opens Weber's Clarinet Concertino (34 grace notes including 8 trailing measure-end *Nachschlag* notes, 180 tuplet notes across `3:2`, `9:6`, `11:12`, and `13:12`, plus 3 tuplet rests) and Haydn Op. 74 No. 1 (30 grace notes with 12 grace-anchored slurs).
2. **Exact rational parsing and pinning:** The MusicXML importer decodes every grace note as a zero-metric event (retaining Weber's trailing notes at bar end), derives exact rational tuplet durations (`1/12`, `3/104`, `3/88`, `1/24`), pins tuplet rests through gap normalization, and keeps all 30 grace-anchored slurs intact.
3. **Deterministic playback without beat drift:** The playback compiler steals exact rational slices for acciaccaturas, appoggiaturas, and trailing *Nachschlag* notes without shifting the written beat grid, while compiling tuplets directly through exact rational math with zero drift.
4. **Delegated Verovio MEI engraving:** The engraver emits `grace="acc"` or `grace="unacc"` on grace notes (beaming multi-note grace runs cleanly) and wraps contiguous tuplet members in one grouped `<tuplet>` container with visible numerals and 1:1 hit-map bijection.
5. **Collision-free keyboard editing:** Budi selects a note and presses `/` to insert a slashed acciaccatura, `P` for an unslashed appoggiatura, `Shift+N` to flip the slash, or `Y` and `Shift+Y` to apply or dissolve a `3:2` triplet, undoing every edit in one atomic step.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Slice 4 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Arranger / Clarinetist ("Budi")** | Desktop browser on macOS or Linux | Import real classical repertoire with ornaments and triplets intact and edit them fast | Zero grace/tuplet loss, realistic grace playback, collision-free shortcuts + `Cmd+K` |
| **CLI / Agentic Maintainer ("Nadia")** | Native Go CLI and CI runners | Round-trip grace and tuplet MusicXML deterministically across CLI, WASM, playback, and MEI | Pure-Go exact rational AST, typed commands, 0 corpus grace/tuplet warnings |

### North-Star Measurable Exit Criterion
1. **Pure-Go AST & Typed Undoable Commands (`score-core`):** `note.Event` models first-class zero-metric grace notes and grouped exact-rational tuplets (including tuplet rests) with backward-compatible JSON and rehearsal links. Four typed commands (`InsertGraceNoteCommand`, `ToggleGraceSlashCommand`, `ApplyTupletCommand`, `RemoveTupletCommand`) pass race tests, static purity checks, and ontology checks without touching `docs/ontology.cue`.
2. **16/16 Corpus Round-Trip & Deterministic Playback (`musicxml-playback`):** All 16 corpus scores pass import, validate, compile-playback, export, and re-import with **0 `WarnUnsupportedElement`** for `grace`, `tuplet`, or `time-modification`, flipping 4 scores to PASS (**11/16** scores green). Playback realizes acciaccatura, appoggiatura, trailing *Nachschlag*, and exact-rational tuplets with zero beat-grid drift.
3. **Delegated Verovio 4.5.1 MEI 5.0 Engraving (`engraver-mei`):** `MeiSerializer` emits valid `grace="acc"` and `grace="unacc"` attributes plus grouped `<tuplet>` containers with 0 Verovio log warnings and 100% 1:1 hit-map bijection.
4. **WASM Parity, Web Editor & Live Pages (`web-editor-rhythm`):** Rebuilt `jiwa-core.wasm` stays under 2.5 MB gzip-9 with cache-busting, CLI-WASM parity passes, collision-free shortcuts and `Cmd+K` actions turn `pillar:editor-commands` green (3/8 pillars, `BIZWF_ORACLE_METRIC >= 58.33`), and Playwright E2E plus live GitHub Pages verification pass with zero errors.

---

## 2. Research Council Decisions (Resolving All 7 Destination Challenges)

Every decision below was empirically verified against all 16 scores in `testdata/corpus/`, vendored Verovio 4.5.1 WASM, Go purity tests, TypeScript playback plan validation, and existing Web domain ratchets.

### Decision 1 (Challenge #1): Canonical Grace & Tuplet AST, `NormalizeGaps`, and Zero-Duration Web Hygiene
- **First-class zero-metric grace events (`pkg/core/note/event.go`):**
  - Empirical corpus scan confirmed 89 grace notes (33 slashed, 56 unslashed; types `eighth`, `16th`, `32nd`; runs up to 3 notes), including **8 trailing measure-end *Nachschlag* notes** in Weber (m48, m84, m107, m237) sitting at metric offset equal to measure capacity, plus 30 grace-anchored slurs.
  - Add `Grace *GraceMeta` (`omitempty`) on `note.Event` containing `Kind` (`acciaccatura` or `appoggiatura`) and `DisplayDuration` (strictly positive dyadic written duration `1/4` through `1/64`, optional single dot).
  - Enforce in `Event.Validate()`: when `Grace != nil`, the event must be pitched (note or chord), carry exact zero metric duration (`0/1`), and omit lyrics, fermata, and tuplet fields. Normal non-grace events retain strict positive duration validation.
- **Exact grouped tuplet metadata (`pkg/core/note/event.go`):**
  - Add `Tuplet *TupletMeta` (`omitempty`) allowed on notes, chords, and rests (forbidden on grace notes): `GroupID` (stable contiguous group identifier), `ActualNotes` (`>= 2`), `NormalNotes` (`>= 1`), `WrittenDuration` (positive dyadic/dotted notehead value), optional `Bracket` override, and optional `ShowNumber` (`actual`, `both`, `none`).
  - Enforce exact rational consistency in `Event.Validate()`: event duration must equal `WrittenDuration * NormalNotes / ActualNotes`. Storing `WrittenDuration` and explicit `(ActualNotes, NormalNotes)` preserves stretched ratios (`11:12`) and non-coprime ratios (`9:6`) without lossy reduction.
  - Enforce contiguity in `Measure.Validate`: events sharing a `GroupID` in a voice must be contiguous with matching `(ActualNotes, NormalNotes)`. Nested tuplets (0 corpus occurrences) are explicitly out of scope and rejected cleanly.
- **Critical Go call-site updates:**
  - Switch `Voice.NormalizeGaps` from unstable `sort.Slice` to `sort.SliceStable`, allow pinned grace notes at `offset <= capacity` (preserving trailing *Nachschlag* at bar end), and preserve relative grace ordering before main notes at equal offset.
  - Update `HasNotesPast` so grace notes strictly past `limit` are detected while trailing grace notes at `offset == capacity` remain valid; when shrinking bar capacity, retain only grace notes with `offset <= newCapacity`.
  - Update `measureEqual` (`apply_helpers.go`) to compare grace and tuplet fields so `BatchCommand` diff patches detect edits for byte-exact undo/redo.
  - Skip grace events in `applyVoicingTransform`, `lint.go` voice-leading checks (`leadByRole`), and `dsl/lyric.go` syllable assignment so zero-duration grace notes never collide with main notes or steal lyrics.
  - Extend `jw1` serialization with optional grace/tuplet encoding omitted when absent so existing `#s=1.` rehearsal links stay byte-identical.
- **Critical Web editor zero-duration hygiene:**
  - Update `CursorPosition` (`cursor.ts`) to track optional `eventId` when focused on a grace note (preferring the metric event when `eventId` is unset) and keep `advanceAfterInsert` anchored cleanly after grace insertion.
  - Update `Selection2D` (`selection2d.ts`) so single-event selection and range resolution include zero-duration grace notes cleanly instead of rejecting `evEnd <= startOffset`.
  - Filter out grace events in `ShadowRhythmPolicy` and `OverlayProjector.projectShadowRhythm` so inner choir parts never inherit `0/1` duration from a soprano grace note.

### Decision 2 (Challenge #2): Chronological Ordering for Grace-Anchored Slurs & Tie Ban
- **Empirical corpus scan** found 30 grace notes with slurs across Weber (18) and Haydn (12), spanning all three topological shapes:
  1. Grace-to-main at equal beat offset (e.g., Haydn P1 m1).
  2. Grace-to-grace at equal beat offset (e.g., Weber P1 m69 and m82).
  3. Main-to-trailing-grace (e.g., Weber P1 m26 and m27).
- **Frozen timeline ordering (`score/validate.go`, `score/span.go`, `musicxml/reconcile.go`):**
  - Store `(onsetBeat, measureIdx, eventIdx)` on every timeline slot and define strict total order `slotBefore(a, b)` that compares `onsetBeat` first, then `measureIdx`, then `eventIdx`.
  - Validate and reconcile `SpanSlur` using `slotBefore(startSlot, endSlot)` so all 30 grace slurs validate and round-trip with zero unclosed-span warnings.
  - Reject grace-note endpoints on `SpanTie` across Go core, MusicXML reconciliation, and `SpanIndex` (0 corpus grace notes carry ties, and ties require metric beat contiguity).

### Decision 3 (Challenge #3): Exact Rational Tuplet Derivation & Overflow-Safe MusicXML Codec
- **Empirical verification** proved that computing `writtenTypeDur * dotMult * NormalNotes / ActualNotes` yields exact bar-capacity sums across all 6 tuplet corpus scores (including all 180 quantized Weber notes), with Weber's global reduced-denominator LCM staying at a small integer (`3432`).
- **Import policy (`pkg/core/musicxml/import_types.go`, `import_measure.go`, `voice_map.go`):**
  - Add typed XML structs for `<grace>` (reading `slash`), `<type>`, `<dot>`, `<time-modification>`, and `<notations><tuplet>` ahead of `Other` so **0 `WarnUnsupportedElement`** warnings occur for grace notes or tuplets.
  - Include grace notes in `buildStaffVoiceMap` so voices opening with a grace note are never dropped.
  - Decode `<grace>` notes with `Duration = 0/1`, written `DisplayDuration` from `<type>` plus dots (defaulting to `1/8` if omitted), zero cursor advance, slur retention, and defensive grace-chord merging. Pin grace notes at `offset <= capacity` in `finalizeImportedMeasure`.
  - Decode `<time-modification>` notes using exact `writtenTypeDur * dotMult * NormalNotes / ActualNotes` whenever `<type>` is valid (falling back to raw `<duration>` only if `<type>` is absent). Open a deterministic `GroupID` per `(staffIdx, voiceSlot)` on `<tuplet type="start"/>` (or implicitly on contiguous matching ratios) and close on `<tuplet type="stop"/>`. Ignore nested `number > 1` tags cleanly.
- **Export policy (`pkg/core/musicxml/export.go`):**
  - For grace notes, emit `<grace/>` or `<grace slash="yes"/>`, **omit `<duration>`** (forbidden by MusicXML schema on grace notes), and write `<type>` plus `<dot/>` from `DisplayDuration`.
  - For tuplet events, emit exact `<duration>`, write `<type>` plus `<dot/>` from `Tuplet.WrittenDuration`, emit `<time-modification>`, and emit `<tuplet type="start">` on the first group member (preserving `bracket` when set) and `<tuplet type="stop">` on the last.
  - Guard `computeExportDivisions` against integer overflow (skipping zero-duration grace notes and capping pathological LCM safely while preserving exact integers like `3432`).

### Decision 4 (Challenge #4): Tuplet Rests & Preservation Across Normalization and Edits
- **Empirical finding:** Weber m81 and m83 contain 3 tuplet eighth rests (`3:2`) carrying `<tuplet type="start"/>`.
- **Frozen pinning & edit policy:**
  - Allow `Tuplet` metadata on `KindRest` in both Go core and TypeScript contracts.
  - Pin `ev.Tuplet != nil` alongside pitched events and fermata rests in both `finalizeImportedMeasure` and `collectSurvivingNotes` (and retain grace notes with `offset <= cap`), preventing `DecomposeRests` from erasing tuplet rests.
  - Deleting a pitched note inside a tuplet via `DeleteEventCommand` replaces it with a tuplet rest keeping the same `Tuplet` metadata and exact duration so the remaining group stays valid; explicit untupleting uses `RemoveTupletCommand`.

### Decision 5 (Challenge #5): Deterministic Grace-Note Playback Stealing & Gapless Plan Validation
- **Plan validation constraints (`web/src/playback/core/planValidation.ts`):**
  - `validateEvents` requires `startSec >= 0`, `durationSec > 0`, `endSec <= totalDurationSec`, and monotonically non-decreasing `startSec`.
  - `validatePlayheadSpans` requires a strict gapless per-staff cover from `0` to `totalDurationSec`; emitting overlapping grace `PlayheadSpan` entries would trigger a `PlayheadSpan gap` exception.
- **Frozen playback model (`pkg/core/playback/`):**
  - **Written beat-grid invariance:** `TotalDurationBeat`, `MeasureSpans`, `TotalDurationSec`, and `PlayheadSpans` stay strictly metric and gapless across `[0, TotalDurationSec]` (do not emit separate `PlayheadSpan` rows for grace notes).
  - **Exact rational grace time-stealing (zero intermediate `float64`):** Group consecutive grace notes in a voice as a run of length `k` at metric offset `pos`:
    - *Leading acciaccatura (slashed) before pitched host `H` of duration `D`:* Steal `S = min(k * 1/32, D / 4)` from the start of `H` (clamping naturally to `StartBeat >= 0` even at bar 0 beat 0). Schedule grace notes consecutively across `[pos, pos + S)` and shift `H` to `[pos + S, pos + D)`.
    - *Leading appoggiatura (unslashed) before pitched host `H` of duration `D`:* Steal `S = D / 3` when `H`'s base duration is dotted, else `S = D / 2`, divided equally across the `k` grace notes, shifting `H` to `[pos + S, pos + D)`.
    - *Trailing end-of-measure Nachschlag (no following pitched event in the same voice and measure):* Steal `S = min(k * 1/32, D_prev / 4)` from the tail of the immediately preceding pitched `TimedEvent` in the same voice, trimming `prev` by `S` and placing the `k` grace notes in `[prevEnd - S, prevEnd)`. If no preceding pitched note exists, steal `min(k * 1/32, nextRest / 4)` forward from `pos`.
  - **Compositional & sort safety:** Apply stealing in exact rational `measure.Fraction` before mapping through `fermataTimeline.beatToSecRat`, compose cleanly with tie chains, articulation gates, and ornaments, and sort `Plan.Events` globally by `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)` so `StartSec` is guaranteed non-decreasing.
  - **Tuplets:** Flow directly through exact rational `pos` and `beatToSecRat` with zero cumulative float drift.

### Decision 6 (Challenge #6): Delegated Verovio 4.5.1 MEI 5.0 Engraving & 1:1 Hit-Map Bijection
Live probes against vendored Verovio 4.5.1 WASM verified **0 log warnings** and **100% strictly increasing `anchorX`** across leading graces, multi-note grace beams, trailing *Nachschlag* beams, grace chords, 64th grace notes, rest plus trailing grace, all three grace slur shapes, and grouped `3:2`, `9:6`, `11:12`, and `13:12` tuplets (including tuplet rests):

- **Grace-note MEI serialization:**
  - Emit `grace="acc"` (acciaccatura) or `grace="unacc"` (appoggiatura) with written `dur` (extending `MeiDur` to include `"64"`) and optional `dots` on `<note>` or `<chord>`.
  - Wrap 2+ consecutive flagged grace notes in their own `<beam>` without mixing into main-note beams; split main-note beams cleanly around any intervening grace note.
  - Keep `xml:id` equal to `ev.eventId` so `SvgDomGeometryExtractor` indexes every grace note 1:1 with zero extractor hacks.
- **Grouped `<tuplet>` serialization:**
  - Group contiguous events sharing `tuplet.groupId` into one `<tuplet num="..." numbase="..." bracket.visible="..." num.visible="...">` container.
  - Default `bracket.visible="false"` when all members form one continuous beam of notes/chords, and `"true"` when unbeamed or containing a rest (unless overridden by `tuplet.bracket`).
  - Serialize each member using its written `dur` and `dots` from `tuplet.writtenDuration`, beaming inner flagged notes/chords by **written** duration (preventing quarter-note triplets from beaming) and breaking inner beams at tuplet rests without closing `<tuplet>`.
  - Retain `DurationSpec.wrapXml` strictly as a legacy fallback for non-dyadic events lacking `tuplet` metadata.
- **Whole-bar rest, multi-voice accidentals & LOC boundaries:**
  - Return `false` from `isWholeBarMRest` if the rest carries `tuplet` metadata.
  - Fix `BarAccidentalState.resolveMeasureVoices` sorting to `(onset, isGrace ? -1 : 1, layerIdx, seqIdx)` so cross-voice grace notes precede main notes on the same beat.
  - Place new grace/tuplet validation and grouping helpers in dedicated `web/src/engraver/core/tupletGrace.ts` so `validate.ts` stays strictly `< 420` LOC (44 LOC headroom today) and `meiSerializer.ts` stays `<= 500` LOC.

### Decision 7 (Challenge #7): Typed Commands, `pillar:editor-commands` Green & Collision-Free Keymap
- **Typed Go commands (`pkg/core/score/command_grace_tuplet.go` & `apply_grace_tuplet.go`):**
  - `InsertGraceNoteCommand` (`"InsertGraceNote"`): inserts a slashed or unslashed grace note (before a target event or trailing at measure end) with atomic 1-step undo/redo.
  - `ToggleGraceSlashCommand` (`"ToggleGraceSlash"`): flips an existing grace note between `acciaccatura` and `appoggiatura` (rejects non-grace targets with `ErrInvalidTarget`).
  - `ApplyTupletCommand` (`"ApplyTuplet"`): converts a metric event slot into a complete exact-rational tuplet group (default `3:2` triplet, placing the original pitch on slot 0 and tuplet rests on remaining slots, or grouping selected events) with a stable `GroupID` and 1-step undo/redo.
  - `RemoveTupletCommand` (`"RemoveTuplet"`): dissolves a tuplet group (`GroupID`) back to standard metric notation across the exact same beat span with 1-step undo/redo.
  - Register all four structs in `UnmarshalCommand` and `applyWithoutReconcile`; `*Grace*Command` moves Go from 3/5 to **4/5 families** in `pillar:editor-commands`.
- **Collision-free Arrange keymap (`web/src/editor/domain/keyIntentPolicy.ts`):**
  Audit confirmed zero conflicts with sacred `A–G`, `Shift+A..G` ban, `Alt+*` ban, UK `Shift+2` (`"`), or existing keymap tests:

| Shortcut | Action | Dispatched Command | Target Scope |
| :--- | :--- | :--- | :--- |
| **`/`** | Insert Acciaccatura (Slashed Grace) | `InsertGraceNote("acciaccatura")` | Active note, chord, or rest |
| **`P`** | Insert Appoggiatura (Unslashed Grace) | `InsertGraceNote("appoggiatura")` | Active note, chord, or rest |
| **`Shift+N`** | Toggle Grace Slash | `ToggleGraceSlash` | Focused or selected grace note |
| **`Y`** | Apply Triplet (`3:2`) | `ApplyTuplet(3, 2)` | Active metric event or rest |
| **`Shift+Y`** | Remove Tuplet | `RemoveTuplet` | Focused or selected tuplet group |

- **UI surfaces & strict 500-LOC / ISP ratchets:**
  - `editorSession.ts` sits at **500/500 LOC (zero headroom)**. Extract pure `web/src/editor/domain/graceTupletPolicy.ts` and delegate grace/tuplet plus compact expression dispatch so `editorSession.ts` stays `<= 495` LOC and `domainPurity.test.ts` stays green.
  - Keep `ports.ts` untouched (exact 15 interfaces, `<= 4` methods each) and `ChromeHeaderView` untouched (`<= 6` controls).
  - Add all 5 actions to `CommandPaletteView` (`Cmd+K`), document them in `ShortcutModalView` (`?`), and show active badges (`grace:acc`, `grace:unacc`, `tuplet 3:2`) in `CursorMicroHudView`. Wiring `InsertGraceNote` and `ToggleGraceSlash` advances Web editor families to 4/5, flipping **`pillar:editor-commands` green**.

---

## 3. Prioritized User Stories (`US-1` – `US-7`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `score-core` | Store zero-metric grace notes and grouped exact-rational tuplets (including rests) on `note.Event` |
| **US-2** | **P0** | `score-core` | Edit grace notes and tuplets atomically via 4 typed commands with 1-step Undo/Redo |
| **US-3** | **P0** | `musicxml-playback` | Import and export grace notes, exact tuplets, tuplet rests, and grace slurs across 16 scores |
| **US-4** | **P0** | `musicxml-playback` | Realize acciaccatura, appoggiatura, trailing *Nachschlag*, and exact tuplets in playback |
| **US-5** | **P0** | `engraver-mei` | Engrave Verovio MEI `grace="acc|unacc"` and grouped `<tuplet>` containers with 1:1 hit-map |
| **US-6** | **P0** | `web-editor-rhythm` | Insert/toggle grace notes and triplets via `/` `P` `Shift+N` `Y` `Shift+Y`, `Cmd+K`, and Micro-HUD |
| **US-7** | **P0** | `web-editor-rhythm` | Verify CLI-WASM parity, `< 2.5 MB` WASM, Playwright E2E, corpus oracle, and live GitHub Pages |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-14`)

Every criterion below is strictly pass/fail and forms the black-box verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

### Pure-Go Core & Commands (`score-core`)
- **AC-1 (US-1 — Canonical Grace & Tuplet AST + Backward Compatibility):** `note.Event` validates first-class zero-metric `Grace` (`acciaccatura`/`appoggiatura`, positive dyadic `DisplayDuration`, pitched only, zero lyrics/fermata/tuplet) and grouped `Tuplet` (`GroupID`, `ActualNotes >= 2`, `NormalNotes >= 1`, exact `Duration == WrittenDuration * NormalNotes / ActualNotes`, allowed on notes/chords/rests). `Measure.Validate` enforces contiguous same-ratio `GroupID` runs. Existing `.jiwa.json` fixtures and `#s=1.` links decode byte-compatibly, and grace/tuplet scores round-trip losslessly through JSON and `jw1`.
- **AC-2 (US-1 — Stable Normalization, Trailing Grace Notes, Grace Slurs & Tuplet-Rest Pinning):** `Voice.NormalizeGaps` uses stable ordering and preserves multi-note grace runs, trailing end-of-measure grace notes (`offset == capacity`), and tuplet rests without error or reordering. `SpanIntegritySpec` and `reconcileSpans` accept grace-to-main, grace-to-grace, and main-to-trailing-grace slurs via `(onsetBeat, measureIdx, eventIdx)` ordering while rejecting ties on grace notes. `applyVoicingTransform`, `lint.go`, and `dsl/lyric.go` skip grace notes cleanly.
- **AC-3 (US-2 — Typed Grace & Tuplet Commands + Atomic Undo/Redo):** `pkg/core/score/command_grace_tuplet.go` exports `InsertGraceNoteCommand`, `ToggleGraceSlashCommand`, `ApplyTupletCommand`, and `RemoveTupletCommand` registered in `UnmarshalCommand` (clearing Go's `grace` family in `pillar:editor-commands`). `DeleteEventCommand` on a tuplet note substitutes a matching tuplet rest; `measureEqual` detects grace/tuplet changes; every command unwinds byte-identically in 1 Undo/Redo step.
- **AC-4 (US-1..US-2 — Core Purity & Protected-Path Guardrails):** `go test -race -count=1 ./...`, `TestStaticCorePurity`, and `bizwf ontology check` pass with 0 external deps, 0 `float64` outside allowlisted `playback` output fields, `<= 4` interface methods, and zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, or `Makefile`.

### MusicXML Interop & Deterministic Playback (`musicxml-playback`)
- **AC-5 (US-3 — Zero Grace/Tuplet Warnings & 4 Newly Unblocked Corpus Scores):** Running `jiwa-cli import-xml -> validate -> compile-playback -> export-xml -> re-import` across all 16 corpus scores produces **0 `WarnUnsupportedElement`** for `grace`, `tuplet`, or `time-modification`. `mozart-k155-mvt1`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`, and `weber-concertino-clarinet` all pass Part A, raising passing corpus scores to **`>= 11/16`**.
- **AC-6 (US-3 — Exact Tuplet Math, Trailing Graces, Grace Slurs & Lossless Export):** Importing `weber-concertino-clarinet` recovers all 34 grace notes (including all 8 trailing *Nachschlag* notes in m48, m84, m107, m237), all 18 grace slurs (including m69/m82 grace-to-grace and m26/m27 main-to-grace), all 3 tuplet rests (m81, m83), and exact rational durations for `3:2`, `9:6`, `11:12`, and `13:12` tuplets. Exported MusicXML omits `<duration>` on `<grace/>` notes, emits exact `<time-modification>` and `<tuplet type="start|stop"/>` with overflow-safe `divisions`, and re-imports losslessly with `>= 98%` tone retention and 0 unclosed grace slurs across Weber and Haydn.
- **AC-7 (US-4 — Deterministic Grace-Note Playback Without Beat-Grid Drift):** `playback.Compile` realizes leading acciaccaturas, leading appoggiaturas (dotted `1/3`, undotted `1/2`), multi-note grace runs, and trailing *Nachschlag* notes (including bar 0 beat 0 clamping) in exact rational arithmetic with `StartSec >= 0`, `DurationSec > 0`, `EndSec <= TotalDurationSec`, and globally non-decreasing `StartSec`. `TotalDurationBeat`, `MeasureSpans`, `TotalDurationSec`, and metric-only `PlayheadSpans` stay strictly gapless and invariant.
- **AC-8 (US-4 — Exact-Rational Tuplet Playback):** `playback.Compile` compiles `3:2`, `9:6`, `11:12`, and `13:12` tuplets (including tuplet rests and tied/articulated tuplet notes) via exact `measure.Fraction` and `big.Rat` `beatToSecRat` with zero cumulative drift (`<= 1e-6` vs `TotalDurationSec`) and deterministic tie/ornament composition.

### Delegated Verovio MEI 5.0 Engraving (`engraver-mei`)
- **AC-9 (US-5 — Verovio 4.5.1 MEI `grace=` & Grouped `<tuplet>` Serialization):** `web/src/contracts/score.ts` and `web/src/engraver/core/tupletGrace.ts` mirror Go grace/tuplet invariants while keeping `validate.ts < 420` LOC and `meiSerializer.ts <= 500` LOC. `MeiSerializer` emits `grace="acc"`/`grace="unacc"` (clearing `pillar:grace-notes`'s MEI check), beams consecutive flagged grace runs separately from main beams, emits grouped `<tuplet num="..." numbase="...">` containers with written noteheads and written-duration inner beaming, preserves non-`<mRest>` rendering on tuplet/grace bars, and orders cross-voice grace accidentals before main notes with **0 Verovio 4.5.1 log warnings**.
- **AC-10 (US-5 — Golden Verovio Render & 100% 1:1 Hit-Map Bijection):** Rendering a golden fixture covering leading acciaccatura/appoggiatura, 2-note grace beam, trailing *Nachschlag*, grace slurs, `3:2` triplet with rest, `9:6`, `11:12`, and `13:12` tuplets in vendored Verovio 4.5.1 WASM produces visible grace notes, `g.tuplet`, and `g.tupletNum` groups, passes `HitMapCoverageSpec` with 100% 1:1 AST `eventId` bijection and strictly monotonic `anchorX`, and passes `architectureBoundary.test.ts`.

### WASM Bridge, Web Editor & Live Verification (`web-editor-rhythm`)
- **AC-11 (US-7 — WASM Parity, Plan Validation & Payload Budget):** Rebuilt `web/public/jiwa-core.wasm` stays **`< 2,621,440 B` (2.5 MB) gzip-9** with updated `?v=<sha256>` cache-busting. `planValidation.ts` validates compiled plans for `weber-concertino-clarinet`, `mozart-k155-mvt1`, `handel-lascia-chio-pianga`, `schumann-dichterliebe-no2`, and `haydn-op74no1-mvt3` with 0 errors, and `gate2Parity.test.ts` proves byte-identical CLI-WASM parity on grace/tuplet command replays and corpus `.mxl` files.
- **AC-12 (US-6 — Collision-Free Shortcuts, Zero-Duration Editor Hygiene & Domain Ratchets):** `web/src/editor/` wires `InsertGraceNote`, `ToggleGraceSlash`, `ApplyTuplet`, and `RemoveTuplet` outside `__tests__` (turning `pillar:editor-commands` green at 4/5 Go and 4/5 Web). `/`, `P`, `Shift+N`, `Y`, and `Shift+Y` work with zero collisions; `Cmd+K` exposes all 5 actions; `ShortcutModalView` documents them; `CursorMicroHudView` displays grace/tuplet badges; `CursorPosition`, `Selection2D`, and `ShadowRhythmPolicy` handle zero-duration grace notes cleanly; and `ports.ts` (15 interfaces, `<= 4` methods), `editorSession.ts <= 500` LOC (via `graceTupletPolicy.ts`), and 36px header (`<= 6` controls) remain intact.
- **AC-13 (US-6, US-7 — Playwright Offline E2E `ac24-grace-notes-and-tuplets.spec.ts`):** End-to-end Chromium tests verify: (a) entering a note and pressing `/` inserts a slashed grace note with positive SVG bbox, `Shift+N` toggles slash, `P` inserts an appoggiatura, Micro-HUD shows grace badge, and Undo removes them cleanly; (b) pressing `Y` converts a note into a rendered `g.tuplet` triplet with `g.tupletNum`, `Shift+Y` dissolves it, and Undo restores it; (c) `Cmd+K` executes grace/tuplet actions; (d) uploading `weber-concertino-clarinet.mxl` and `mozart-k155-mvt1.mxl` renders engraved SVG notes and `g.tuplet` groups with hidden `import-error-banner`, zero grace/tuplet warnings, and zero console/page errors.
- **AC-14 (All — Full Build, Corpus Oracle & Live GitHub Pages Gate):** `go test -race -count=1 ./...`, `npm run typecheck && npm test && npm run build`, local Playwright E2E, `./scripts/goal-corpus-oracle.sh` (`scores >= 11/16`, `pillars >= 3/8` with `mxl-web`, `articulations-fermata-ornaments`, and `editor-commands` green, `BIZWF_ORACLE_METRIC >= 58.33`), and post-deploy `./scripts/goal-verify.sh` on live `https://edcariadhy.github.io/jiwa/` pass with zero console, page, or HTTP `>= 400` errors and zero forbidden-path edits.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`score-core`** | `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**` | Grace & tuplet AST/validation, stable `NormalizeGaps`, grace-slur ordering, 4 typed commands, `jw1`, purity tests |
| **`musicxml-playback`** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**` | Lossless `<grace>`/`<time-modification>`/`<tuplet>` codec, exact rational math, grace stealing & tuplet playback |
| **`engraver-mei`** | `web/src/contracts/**`, `web/src/engraver/**` | Grace/tuplet DTOs & commands, `tupletGrace.ts`, Verovio `grace=` + grouped `<tuplet>`, accidental fix, hit-map tests |
| **`web-editor-rhythm`** | `cmd/jiwa-wasm/**`, `web/public/jiwa-core.wasm`, `web/src/core-client/**`, `web/src/editor/**`, `web/e2e/**` | WASM rebuild & parity, `graceTupletPolicy.ts`, cursor/selection/shadow fixes, keymap + `Cmd+K` + HUD, E2E |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Corpus Fidelity** | Grace/tuplet warnings across 16 scores | `0` warnings; `11/16` scores passing | `0` `grace`/`tuplet`/`time-modification` warnings |
| **WASM Payload** | `gzip -9 web/public/jiwa-core.wasm` | `~1.88–1.98 MiB` (`1.83 MiB` base) | `< 2.5 MB` (`2,621,440 B`) |
| **Engraving** | Verovio 4.5.1 grace/tuplet log warnings | `0` warnings, 100% 1:1 hit-map | `0` warnings, `< 4,000 ms` `.mxl` load |
| **Determinism** | Native CLI vs. WASM JSON/XML/playback | Byte-identical output | `0` diffs across CLI and WASM |
| **Purity & LOC** | Go stdlib-only / TS core LOC / ISP | `0` ext deps, `< 495` LOC, `<= 4` | `TestStaticCorePurity` + `domainPurity` + `architectureBoundary` |

### Build-vs-Buy & 12-Factor App Constraints
- **Build vs. Buy:** Delegate all Western grace-note slash, cue-scaling, beam, and tuplet bracket/numeral layout strictly to vendored Verovio 4.5.1 WASM behind `EngraverPort` (zero custom engraving geometry). Keep `pkg/core/**` 100% Go stdlib-only so CLI and WASM share one deterministic AST, MusicXML codec, and exact-rational playback compiler.
- **Stateless & Local-First (12-Factor):** Zero backend dependencies or external CDN requests; reproducible builds from pinned `go.mod` and `web/package-lock.json`; rebuilt `jiwa-core.wasm` retains Vite's build-time `?v=<sha256>` cache-buster to prevent JS-WASM version skew on GitHub Pages.

### Explicit Out-of-Scope Guardrails (Deferred to Remaining Slices)
- Repeats, volta endings, and unrolled repeat playback (`pillar:repeats-voltas`, which will also flip `pillar:grace-notes`, `pillar:chords`, and `pillar:multi-voice` green once `schumann-op41no1-mvt2`, `joplin-maple-leaf-rag`, and `verdi-la-donna-e-mobile` pass).
- Expanded `PartRole` (`>= 9`), `InstrumentKind` (`>= 4`), and transposition UI (`pillar:ensemble-instruments-transposition`).
- Nested tuplets (0 occurrences across all 16 corpus scores).
- Pedal, ottava, chord symbols, metronome marks, and *notasi angka* lens UI.
- Any edits to frozen/protected paths: `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.
