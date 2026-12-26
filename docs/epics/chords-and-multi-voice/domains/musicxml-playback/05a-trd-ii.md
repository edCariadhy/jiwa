# 05a. TRD II — Domain & Essential Complexity Design (`musicxml-playback`)

> **Epic:** `chords-and-multi-voice` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 2)  
> **Bounded Domain:** `musicxml-playback` (Wave 2 — depends on Wave 1 `score-core`)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`musicxml-playback`)  
> **State Diagram:** `state_diagram_needed: false` *(pure stateless codecs and playback compiler; zero persistent mutable lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `musicxml` and `playback` allow `["measure", "note", "score"]`, `pure: true`, `INV-MUSICXML-PURE`, `INV-RATIONAL-BEATS-MUSICXML`, `INV-PLAYBACK-PURE`)  
> **Exclusive Write Scope:** `pkg/core/musicxml/**`, `pkg/core/playback/**`, `cmd/jiwa-cli/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/note/**`, `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `testdata/corpus/**`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `cmd/jiwa-wasm/**`, `web/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Today `pkg/core/musicxml` shoves chord tones into voice slot 1 and hard-rejects MusicXML voices above 4, crashing three chamber scores and dropping over a thousand tones and left-hand voices across the corpus. This design maps MusicXML voices per staff into slots 0 through 3, merges chord tones into true multi-note chord events with per-MIDI partial ties, and compiles simultaneous playback events with independent per-pitch tie coalescing. All transformations remain pure, stdlib-only Go functions with zero floating-point math in MusicXML and zero changes to frozen governance or corpus files.

## At-a-Glance Snapshot

| Dimension | Design Decision |
| :--- | :--- |
| **Pure Go Scope** | `pkg/core/musicxml/**`, `pkg/core/playback/**`, and CLI corpus suite `cmd/jiwa-cli/mxl_corpus_test.go` |
| **Voice Mapping** | Part-level `staffVoiceMap` maps trimmed string voices naturally per staff into dense slots `0..3` |
| **Chord & Ties** | Grace-first `<chord/>` merging, MIDI-keyed `openTies`, two-pass lyrics rule, `sIdx*4 + vIdx + 1` export |
| **Playback Engine** | Per-MIDI `tieGraph` coalescing, ascending-MIDI `TimedEvent`s, 1:1 `PlayheadSpan`, shared chord jitter |
| **Port Surfaces** | Unchanged ISP ports: `XMLCodec` (2 methods) and `Compiler` (1 method) |
| **State Diagram** | `state_diagram_needed: false` — stateless pure functions with zero cross-call mutable state |

---

## Worked Example: 4-Tone Partially-Tied Grand-Staff Score

Trace how `weber-concertino-clarinet.mxl` (four-tone chords, two voices per piano staff, sixteen partial chord ties, staff-2 dynamics) flows through `musicxml-playback`:

1. **Part-level voice scan:** `staffVoiceMap` scans every measure of the piano part before parsing notes, mapping staff 1 voices `["1", "2"] -> [0, 1]` and staff 2 voices `["3", "4"] -> [0, 1]` (or `["5", "6"] -> [0, 1]` on Handel, Verdi, and Joplin) consistently across every barline.
2. **Grace-first chord grouping:** On a four-tone chord `[C4, E4, G4, B4]` where only `C4` and `E4` tie into bar 2, the primary note creates one `pendingNote` and each `<chord/>` tone merges ascending by MIDI onto that same event without moving the beat cursor.
3. **MIDI-keyed ties and two-pass lyrics:** `finalizeImportedMeasure` emits `SpanTie{TiePitch: &C4}` and `SpanTie{TiePitch: &E4}` in ascending MIDI order; `spanReconciler` verifies per-MIDI contiguity and keeps lyrics on partially-tied chords while stripping lyrics only when every chord tone is incoming-tied.
4. **Lossless export:** `exportMusicXML` numbers voices as `sIdx*4 + vIdx + 1` (`1..4` on staff 0, `5..8` on staff 1), writes `<chord/>` before `<pitch>` on tones `i > 0`, attaches `<tie>`/`<tied>` per MIDI pitch, emits `<slur>` and `<lyric>` on tone `0` only, and writes `<staff>2</staff>` inside staff-2 `<direction>` blocks.
5. **Polyphonic playback compilation:** `compilePlan` emits four `TimedEvent`s sorted ascending by MIDI at the bar-1 onset, extends duration and hairpin `EndVelocity` only on tied `C4`/`E4`, emits strictly one `PlayheadSpan` per chord event (`TiedFromID == ""` on partial ties), and applies one shared FNV-64a onset jitter across sibling tones.

---

## 1. First-Principles Domain Invariants

Before naming `encoding/xml` or `cmd/jiwa-cli`, `musicxml-playback` is governed by **eight irreducible domain truths** over three pure mathematical functions:

```text
Import  : RawBytes     -> (Score_valid x SortedWarnings) | DomainError
Export  : Score_valid  -> PartwiseXMLBytes               | DomainError
Compile : Score_valid x Revision x CompileOptions -> Plan_valid | DomainError
```

### 1.1 Irreducible Domain Truths

1. **Exact Rational Musical Time (`INV-RATIONAL-BEATS-MUSICXML`, `INV-PLAYBACK-PURE`):**
   - Every note duration, `<backup>`/`<forward>` delta, measure capacity, and span timeline beat uses exact reduced `measure.Fraction`.
   - Zero `float32` or `float64` identifiers may exist in non-test files under `pkg/core/musicxml/`.
   - In `pkg/core/playback/`, floating-point seconds fields are restricted strictly to the four allowlisted output structs in `purity_test.go` (`Plan`, `TimedEvent`, `PlayheadSpan`, `MeasureSpan`); internal helpers (`tieGraph`, `eventTiming`) use exact `measure.Fraction` only.
2. **Stdlib-Only Determinism & Ontology Isolation (`INV-MUSICXML-PURE`, `INV-PLAYBACK-PURE`):**
   - Both packages import Go 1.27 stdlib plus ontology-permitted `measure`, `note`, and `score` only (never `os`, `net`, `time`, `rand`, or `syscall/js`).
   - Repeated calls with identical inputs produce byte-identical JSON, XML, sorted warnings, and playback plans across native CLI and WASM builds (zero Go map-iteration order leakage).
3. **Part-Level Stable Per-Staff Voice Projection (`0..3`):**
   - MusicXML `<voice>` is a trimmed opaque string defaulting to `"1"` when omitted or empty (handling `bach-bwv10.7` and `bach-bwv101.7`).
   - Distinct non-grace voice IDs per staff are collected across the entire part, sorted naturally (integer ascending, then lexicographic), and projected onto slots `0..3`.
   - Any 5th+ voice on a staff maps to unmapped (`!ok`), emits `WarnExtraVoiceDropped`, and advances the measure cursor **only** when `xn.Chord == nil` (`F-07N1`).
   - Finalized measures emit dense `Voices[0..maxActiveSlot]` (floor `0`, empty intermediate slots filled with canonical whole-bar rests) so `vIdx == vSlot` holds uniformly across barlines (`F-07C`).
4. **Grace-First Chord Grouping & Pitch-Order Invariant:**
   - `<grace/>` is intercepted first in `handleImportedNote`, returning before duration, voice resolution, chord merging, or cursor updates so `<grace/>` + `<chord/>` never mutates state (`F-07N3`, kills `M-15`).
   - `<chord/>` attaches onto the immediately preceding primary pitched `pendingNote` in the same `(staffIdx, voiceSlot)` without advancing the beat cursor, preserving primary duration, deduplicating pitches by MIDI, sorting ascending by MIDI, and merging unique-verse lyrics (`1..4`) and deduplicated slur numbers.
   - Orphan `<chord/>` elements at bar start, after a rest, or after `<backup>`/`<forward>` are safely ignored without panic or cursor drift (`F-07N2`).
5. **MIDI-Keyed Partial Chord Ties & Two-Pass Lyrics Rule:**
   - Ties are keyed by `(staffIdx, voiceSlot, midi)` during import and `(eventID, midi)` during reconciliation, export, and playback.
   - Single-note ties (`KindNote -> KindNote`) keep `TiePitch == nil` for byte-compatible `.jiwa.json` v2.0 output; any tie involving a `KindChord` sets `TiePitch` to a deep-copied canonical `*note.Pitch`.
   - `KindChord -> KindChord` ties with `TiePitch == nil` are rejected; multiple distinct-MIDI ties between two chords coexist cleanly while same-MIDI branching is rejected.
   - Lyrics remain valid on partially-tied chords and are stripped (with `WarnLyricOnTiedNote` on import) **only** when every pitch in `AllPitches()` has an incoming tie, evaluated in pass 2 after all tie spans settle.
6. **Bijective 4-Voice & Multi-Staff Export Invariant:**
   - Export assigns `voiceNum := sIdx*score.MaxVoicesPerStaff + vIdx + 1` (`1..4` on staff 0, `5..8` on staff 1) so 4+4 grand-staff scores round-trip with zero collisions (`F-07A`, kills `M-14`).
   - Chord export iterates `ev.AllPitches()` in ascending MIDI order, placing `<chord/>` before `<pitch>` on tones `i > 0`, per-MIDI `<tie>`/`<tied>`, `<slur>` on `i == 0`, and `<lyric>` on `i == 0` whenever the event is not fully incoming-tied.
   - Multi-staff parts (`len(p.Staves) > 1`) emit `<staff>%d</staff>` inside every `<direction>` block so staff-2 dynamics and hairpins survive round-trip.
7. **Polyphonic Playback & Per-Pitch Tie/Hairpin Coalescing:**
   - Each non-incoming-tied pitch in `ev.AllPitches()` emits one `TimedEvent` ordered strictly by `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)` (`F-08N3`).
   - Tied chord pitches coalesce duration, `TiedEventIDs`, and hairpin `EndVelocity` strictly along their own `(eventID, midi)` chain without affecting untied sibling tones (`F-08A`, `F-08B`).
   - Every AST event emits strictly one `PlayheadSpan`: `TiedFromID` is empty on partially-tied chords and set to the tie-chain head only when every pitch of the event is incoming-tied (`F-08A`, `F-08N1`, kills `M-16`).
8. **Shared Chord Humanization:**
   - FNV-64a timing and velocity jitter is computed once per AST event when `Humanize == true`, so all sibling tones of a block chord share the exact same `TimingOffsetUs` and velocity delta (`0` when `Humanize == false`; `F-08C`, kills `M-17`).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Neither `pkg/core/musicxml` nor `pkg/core/playback` maintains persistent mutable session state or multi-stage approval lifecycles. Both execute pure, deterministic projections over immutable inputs, matching `state_diagram_needed: false` in `01`, `02b`, and `04a`; no Excalidraw state diagram is needed.

---

## 2. Essential Complexity (Pure Domain Core)

All business logic lives strictly inside `pkg/core/musicxml` and `pkg/core/playback`, decomposing into cohesive files honoring `coding-ontology/v1` ceilings (`fn <= 50 LOC`, `nesting <= 3`, `file <= 500 LOC`, flat guard clauses).

### 2.1 File Layout & Responsibilities

| File | Responsibility | Allowed Imports |
| :--- | :--- | :--- |
| `pkg/core/musicxml/voice_map.go` *(new)* | `staffVoiceMap` pre-scanner and natural voice-ID sort (`0..3`), `normalizeVoiceID`, `pendingNote` chord/lyric/slur/tie merge methods | stdlib + `measure`, `note`, `score` |
| `pkg/core/musicxml/import_types.go` *(updated)* | Switch `xmlNote.Voice` to `string`; replace boolean `pendingNote` ties with per-MIDI `tieStarts`/`tieStops` maps | stdlib + `measure`, `note`, `score` |
| `pkg/core/musicxml/import.go` *(updated)* | Build `staffVoiceMap` per part; size `voicesByStaff` and `lastPrimaryIdx` to `score.MaxVoicesPerStaff`; reset `lastPrimaryIdx` on `<backup>`/`<forward>`; key `openTies` by `tieOpenKey` | stdlib + `measure`, `note`, `score` |
| `pkg/core/musicxml/import_measure.go` *(updated)* | Grace-first `handleImportedNote`, `staffVoiceMap` resolution, chord merging, `ev.IsPitched()` pinning, dense `0..maxActiveSlot` voices, ascending-MIDI tie emission, fully-tied lyric stripping | stdlib + `measure`, `note`, `score` |
| `pkg/core/musicxml/reconcile.go` *(updated)* | `tiePitchKey`-indexed tie validation mirroring `score.resolveTieMIDI`, `IsPitched()` slur acceptance, two-pass fully-tied lyric stripping | stdlib + `measure`, `note`, `score` |
| `pkg/core/musicxml/export.go` *(updated)* | `tiePitchKey` tie maps, `sIdx*MaxVoicesPerStaff + vIdx + 1` numbering, `<chord/>` before `<pitch>`, per-MIDI `<tie>`/`<tied>`, `<staff>` on multi-staff `<direction>` | stdlib + `measure`, `note`, `score` |
| `pkg/core/playback/tie_graph.go` *(new)* | `tieNodeKey` & `tieGraph` value object resolving per-MIDI `next`, `head`, `resolveChain`, and `playheadTiedFrom` | stdlib + `measure`, `note`, `score` |
| `pkg/core/playback/playback.go` *(updated)* | Build `evTiming` before `tieGraph`, emit 1:1 `PlayheadSpan`, emit per-pitch `TimedEvent`s with shared event humanization and per-pitch hairpin `EndVelocity` | stdlib + `measure`, `note`, `score` |

*(Unchanged pure files: `pkg/core/musicxml/codec.go`, `mxl.go`, `encoding.go`, and `pkg/core/playback/expression.go` remain untouched unless a small helper is needed.)*

### 2.2 Pure Domain Logic Details

#### A. Part-Level `staffVoiceMap` (`pkg/core/musicxml/voice_map.go`)
1. `buildStaffVoiceMap(xp xmlPart, staffCount int) staffVoiceMap`:
   - Scans every `xm` in `xp.Measures` and every `"note"` item.
   - Skips `xn.Grace != nil` or `xn.Duration <= 0` so grace ornaments and malformed zero-duration entries never claim a voice slot.
   - Computes `sIdx := clampStaffIndex(xn.Staff, staffCount)` and `vStr := normalizeVoiceID(xn.Voice)` (`strings.TrimSpace`; empty defaults to `"1"`).
   - Collects unique `vStr` values per `sIdx`, sorts them with `compareVoiceID(a, b)` (integer ascending via `strconv.Atoi` before non-integers, tie-broken lexicographically), and maps indices `0..score.MaxVoicesPerStaff-1` to slots `0..3`.
2. `slot(staffIdx int, rawVoice string) (int, bool)`:
   - Normalizes `rawVoice` and returns `(slot, true)` if present in `0..3`, or `(-1, false)` if the voice exceeds the 4-voice staff cap.

#### B. Grace-First `<chord/>` Merging & Dense Voices (`import_measure.go`, `voice_map.go`)
1. **Strict ordering inside `handleImportedNote`:**
   - Guard 1: `if xn.Grace != nil` -> append `WarnUnsupportedElement("grace")` and return immediately (zero mutation to `cursor`, `lastNoteOffset`, or `lastPrimaryIdx`).
   - Guard 2: emit `WarnUnsupportedElement` for each entry in `xn.Notations.Other` (never suppress Slice 3–7 warnings).
   - Guard 3: parse positive `dur`; if invalid or non-positive, return.
   - Guard 4: resolve `sIdx` and `vSlot, ok := st.voiceMap.slot(sIdx, xn.Voice)`. If `!ok`, emit `WarnExtraVoiceDropped`, advance `st.cursor` **only if `xn.Chord == nil`**, and return.
   - Branch A (`xn.Chord != nil`): call `mergeImportedChordTone(st, sIdx, vSlot, xn)`:
     - Look up `idx := st.lastPrimaryIdx[sIdx][vSlot]`. If `idx < 0`, return silently (orphan `<chord/>` after bar start, rest, or `<backup>`/`<forward>`).
     - Ignore if `xn.Rest != nil || xn.Pitch == nil`.
     - Resolve & transpose `pVal`, extract `tStart, tStop, sStarts, sStops`, parse `lyrics`, and invoke `pn.mergeChordTone(...)` keeping primary `EventID`/`Duration`, ascending unique MIDI pitches, canonical pitch per MIDI in `tieStarts`/`tieStops`, deduplicated slur numbers, and deduplicated lyric verses `1..4`.
   - Branch B (`xn.Chord == nil`): record `noteOffset := st.cursor`, update `st.lastNoteOffset = st.cursor`, advance `st.cursor`.
     - Build `ev` (preserving parsed lyrics without premature single-tone tie stripping).
     - If `ev.IsRest()`: set `st.lastPrimaryIdx[sIdx][vSlot] = -1` and append rest `pendingNote`.
     - If `ev.IsPitched()`: call `st.spans.attachToPitchedNote(st, sIdx, score.NodeID(evID))`, append pitched `pendingNote` with initial `tieStarts`/`tieStops` maps, and record `st.lastPrimaryIdx[sIdx][vSlot] = len(list) - 1`.
2. **Finalization in `finalizeImportedMeasure`:**
   - Find `maxActiveSlot` in `0..score.MaxVoicesPerStaff-1` for each staff (`0` if all empty).
   - For each `vSlot` in `0..maxActiveSlot`:
     - Before cloning into `pinned`, strip `pn.ev.Lyrics` and emit `WarnLyricOnTiedNote` **only** if `pn.isFullyTiedStop()` (every pitch in `pn.ev.AllPitches()` is present in `pn.tieStops`).
     - Pin every `pn.ev.IsPitched() && pn.offset.Cmp(cap) < 0` into `NormalizeGaps` so empty intermediate slots receive a canonical whole-bar rest voice and `vIdx == vSlot` always holds.
     - Emit ties by iterating `pn.ev.AllPitches()` (strictly ascending MIDI, deterministic `SpanID` order):
       - Stop pass: look up `st.openTies[tieOpenKey{sIdx, vSlot, p.MIDI()}]`; if found, emit `SpanTie` with `TiePitch: &pCopy` whenever `open.isChord || pn.ev.IsChord()` (else `nil` for single-note backward compatibility), and delete from `openTies`.
       - Start pass: record `openTieEntry{eventID: eID, isChord: pn.ev.IsChord(), pitch: p}` in `st.openTies`.
     - Emit slurs using `openSlurs[[3]int{sIdx, vSlot, num}]` as before (now supporting chord endpoints).

#### C. MIDI-Keyed Reconciliation (`reconcile.go`)
1. `resolveImportTieMIDI(sp score.Span, startEv, endEv note.Event) (int, bool)` mirrors `score-core`'s `resolveTieMIDI`:
   - Rejects non-pitched endpoints.
   - If `sp.TiePitch != nil`: valid iff both endpoints satisfy `ContainsMIDI(sp.TiePitch.MIDI())`.
   - If `sp.TiePitch == nil`: valid for `KindNote -> KindNote` (equal MIDI) and `KindNote <-> KindChord` (chord contains note MIDI); rejects `KindChord -> KindChord`.
2. `acceptTie` keys `tieOut` and `tieIn` by `tiePitchKey{eventID, midi}` and records accepted incoming MIDIs in `tieInMIDIs[sp.EndEventID][midi] = true`.
3. `acceptSlur` checks `!start.event.IsPitched() || !end.event.IsPitched()`.
4. `stripTiedContinuationLyrics(s)` runs in pass 2 after all spans are accepted, stripping `ev.Lyrics` only when every pitch in `ev.AllPitches()` appears in `tieInMIDIs[evID]`.

#### D. Lossless Multi-Voice & Chord Export (`export.go`)
1. Precompute `eventByID` to resolve legacy `TiePitch == nil` spans into `tieStartSet[tiePitchKey]` and `tieStopSet[tiePitchKey]`.
2. Number voices via `voiceNum := sIdx*score.MaxVoicesPerStaff + vIdx + 1`.
3. Emit `<staff>%d</staff>` inside every dynamic, wedge-start, and wedge-stop `<direction>` when `len(p.Staves) > 1`.
4. In `writeNoteXML`, loop `i, p := range ev.AllPitches()` (single pass for `KindNote`, multi-tone ascending MIDI for `KindChord`):
   - Emit `<chord/>` immediately before `<pitch>` when `i > 0`.
   - Emit per-MIDI `<tie>` and `<notations><tied/>`.
   - Emit `<slur>` on `i == 0` only; emit `<lyric>` on `i == 0` only when `!allEventPitchesTied(ev, tieStops)`.

#### E. Polyphonic Playback & Per-MIDI `tieGraph` (`pkg/core/playback/tie_graph.go`, `playback.go`)
1. Build `evTiming` first, then construct `tg := newTieGraph(s, evTiming)` indexing `next` and `head` by `tieNodeKey{eventID, midi}` (resolving `TiePitch == nil` via `evTiming` endpoints).
2. For each AST event `ev`:
   - Emit strictly one `PlayheadSpan` with `TiedFromID: tg.playheadTiedFrom(ev)` (`""` for rests, untied notes, and partially-tied chords; head `EventID` for tied single notes and fully-tied chords).
   - If `!ev.IsPitched()`, advance `pos` and continue.
   - Compute `offsetUs, velDelta` once per AST event when `opts.Humanize == true` (shared across all chord tones).
   - For each `pitch` in `ev.AllPitches()`:
     - Skip if `tg.isContinuation(ev.EventID, pitch.MIDI())`.
     - Trace `chainIDs, totalDur := tg.resolveChain(ev.EventID, pitch.MIDI(), ev.Duration, evTiming)`.
     - Compute `startVel` at `pos` and `endVel` at `pos + totalDur` (per-pitch hairpin evaluation), apply shared `velDelta`, and append `TimedEvent` with `VoiceSlot: vIdx`, `MIDIPitch: pitch.MIDI()`, `TimingOffsetUs: offsetUs`.
3. Retain exact deterministic sort key `(StartBeat, partIdx, staffIdx, VoiceSlot, MIDIPitch, EventID)`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

| Adapter / Layer | Owned By | Boundary Behavior |
| :--- | :--- | :--- |
| **`cmd/jiwa-cli`** | `musicxml-playback` | Thin CLI runner (`import-xml`, `validate`, `compile-playback`, `export-xml`). Zero changes needed to `main.go` dispatch; `mxl_corpus_test.go` expands to all 16 corpus scores and updates `countPitchedTones` to sum `len(e.AllPitches())`. |
| **Go `encoding/xml` & `archive/zip`** | Stdlib inside `pkg/core/musicxml` | Encapsulated in `mxl.go`, `encoding.go`, `import.go`, and `export.go`; domain callers depend only on `XMLCodec`. |
| **WASM & Web Audio Consumers** | `web-editor-chords` (Wave 3) | Out of `musicxml-playback` write scope; consume `MusicXMLCodec` and `DefaultPlaybackCompiler` verbatim via `cmd/jiwa-wasm`. |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: Max 4 Methods)

Both existing domain ports remain **100% backward-compatible** with zero added methods:

```go
// pkg/core/musicxml/codec.go (2 methods <= 4)
type XMLCodec interface {
	Import(raw []byte) (ImportResult, error)
	Export(s *score.Score) ([]byte, error)
}

// pkg/core/playback/playback.go (1 method <= 4)
type Compiler interface {
	Compile(s *score.Score, revision int, opts CompileOptions) (Plan, error)
}
```

### 4.2 Upstream Wave 1 (`score-core`) Contract Dependencies

`musicxml-playback` consumes strictly these frozen Wave 1 contracts from `04a-trd-i-c4.md` Section 5.1:

| Package | Consumed Symbols | Usage in `musicxml-playback` |
| :--- | :--- | :--- |
| **`pkg/core/note`** | `KindChord`, `Event.Pitches`, `IsChord`, `IsPitched`, `AllPitches`, `ContainsMIDI`, `AddPitch`, `NormalizeChordPitches`, `Event.Clone` | Chord import merging, reconciler, export loop, playback pitch iteration |
| **`pkg/core/score`** | `MaxVoicesPerStaff` (`4`), `Span.TiePitch`, `Span.Clone`, `Score.Validate` | 4-voice cap mapping, `sIdx*4+vIdx+1` export, partial chord-tie spans |

### 4.3 Output Wire Schemas (Backward Compatible)

- **`ImportResult` JSON:** Unchanged envelope (`ok`, `score`, `warnings`); chord events emit `"kind":"chord","pitches":[...]`; single-note events emit `"kind":"note","pitch":{...}` with `"pitches"` omitted; single-note ties omit `"tiePitch"`; chord ties emit `"tiePitch":{...}`.
- **`playback.Plan` JSON:** Unchanged schema; `TimedEvent.voiceSlot` now spans `0..3`, simultaneous chord pitches share `eventId`/`startBeat`/`startSec`/`timingOffsetUs` with distinct ascending `midiPitch`, and `PlayheadSpans` maintains 1:1 cardinality with AST events.

---

## 5. 12-Factor App / Agent Compliance

| Factor | `musicxml-playback` Enforcement |
| :--- | :--- |
| **I & II. Codebase & Dependencies** | Single monorepo; zero third-party Go dependencies (`go.mod` unchanged); stdlib-only `pkg/core/musicxml` and `pkg/core/playback`. |
| **III. Config** | Explicit `CompileOptions{Humanize}` parameter and `score.MaxVoicesPerStaff` constant; zero environment-variable mutation or globals. |
| **VI. Stateless Processes** | `MusicXMLCodec` and `DefaultPlaybackCompiler` hold zero mutable state across calls; safe under `go test -race -count=1 ./...`. |
| **IX. Disposability** | Pure in-memory transforms with bounded allocations (`mxlBounds` intact); no open file handles or background goroutines in `pkg/core/`. |
| **X. Dev/Prod Parity** | Identical Go packages compile into native `cmd/jiwa-cli` and Wave 3 `GOOS=js GOARCH=wasm` `cmd/jiwa-wasm`. |
| **XI. Structured Logs & Diagnostics** | Zero stdout/stderr inside `pkg/core/**`; all non-fatal import coercions return sorted structured `Warning` values and failures return typed `score.DomainError`. |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new domain type in `pkg/core/musicxml` and `pkg/core/playback` owns explicit behavioral methods (zero anemic `0`-method domain structs; unexported XML wire DTOs remain strictly internal to `encoding/xml`):

- **Value Object (`staffVoiceMap` in `pkg/core/musicxml/voice_map.go`):**
  - *Pull Precondition:* Voice numbering varies wildly across MusicXML exporters (`"5","6"` on staff 2, `"2"` on staff 2, empty `""` in Bach chorales) and must remain stable across measure boundaries. `staffVoiceMap` encapsulates part-level scanning and deterministic natural sorting behind `buildStaffVoiceMap`, `slot(staffIdx, rawVoice)`, and `maxSlot(staffIdx)`.
- **Behavioral Entity / Accumulator (`pendingNote` in `pkg/core/musicxml/voice_map.go` & `staffPendingSpans` in `import_measure.go`):**
  - *Pull Precondition:* Merging `<chord/>` tones requires maintaining ascending unique MIDI order, per-MIDI tie tracking, deduplicated slur numbers, unique-verse lyrics, and fully-tied checks across multiple XML elements. Methods on `pendingNote` (`mergeChordTone`, `isFullyTiedStop`, `addSlurSpans`, `mergeLyrics`) keep `handleImportedNote` flat (`nesting <= 3`, `<= 50 LOC`).
- **Domain Service / Specification Mirror (`spanReconciler` in `pkg/core/musicxml/reconcile.go`):**
  - *Pull Precondition:* Imported spans must satisfy every `score.SpanIntegritySpec` rule (including partial chord ties and the two-pass lyrics invariant) while producing structured `WarnUnclosedSpan` diagnostics. `spanReconciler` isolates per-kind predicates (`acceptTie`, `acceptSlur`, `acceptDynamic`, `acceptHairpin`, `stripTiedContinuationLyrics`) behind a single `reconcile(s)` entry point.
- **Value Object / Graph Policy (`tieGraph` in `pkg/core/playback/tie_graph.go`):**
  - *Pull Precondition:* Partial chord ties split a single event's tones into independent continuation chains, each with its own coalesced duration and hairpin endpoint, while `PlayheadSpan` must decide whether all tones are incoming-tied. `tieGraph` encapsulates `tieNodeKey` indexing behind `isContinuation`, `resolveChain`, and `playheadTiedFrom`, keeping `compilePlan` linear and readable.
- **Facade / Port Implementations (`MusicXMLCodec` & `DefaultPlaybackCompiler`):**
  - *Pull Precondition:* Registered in `docs/ontology.cue`; hide multi-stage XML decoding, voice projection, reconciliation, and polyphonic scheduling behind narrow consumer-owned interfaces (`XMLCodec`, `Compiler`).
