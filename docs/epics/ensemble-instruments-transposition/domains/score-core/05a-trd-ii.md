# 05a. TRD II — Domain & Essential Complexity Design (`score-core`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `02b-epic-prd.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:corpus-mxl-ensemble-support`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`score-core`)  
> **State Diagram:** `state_diagram_needed: false` *(pure single-step reducer `(Score, Command) -> (Score, Patch) | DomainError` adding declarative part role/transposition metadata, two chamber presets, and two atomic undoable commands; zero new multi-stage lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `score` [`pkg/core/score`, `allowed_imports: ["measure", "note"]`, `pure: true`], `lint` [`pkg/core/lint`, `allowed_imports: ["measure", "note", "score"]`, `pure: true`], and `dsl` [`pkg/core/dsl`, `allowed_imports: ["measure", "note", "score"]`, `pure: true`], enforcing `INV-CORE-PURE`, `INV-LINT-PURE`, `INV-DSL-PURE`, and `INV-RATIONAL-BEATS-{SCORE,LINT,DSL}`)  
> **Exclusive Write Scope:** `pkg/core/score/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/musicxml/**`, `pkg/core/playback/**`, `pkg/core/session/**`, `pkg/core/purity_test.go`, `cmd/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. First-Principles Domain Invariants

Before naming any MusicXML parser, playback scheduler, Verovio MEI serializer, or browser dropdown, `score-core` is governed by **eight irreducible domain truths** enforced by a pure, copy-on-write state reducer:

```text
Apply:     Score_t x Command -> (Score_{t+1}, Patch, AffectedMeasureIDs, CreatedID) | DomainError
Undo/Redo: Patch.ApplyReverse(Score_{t+1}) == Score_t  AND  Patch.ApplyForward(Score_t) == Score_{t+1}
```

### 1.1 Irreducible Domain Truths

1. **Notation-Agnostic Written Pitches + Concert Timeline + Per-Part Transposition:**
   - Every `Event` stores its **written** spelled pitch (`Pitch` / `Pitches`).
   - `Score.MeasureMap` stores **concert** key signatures (`KeySignature`).
   - Each `Part` carries an optional `Transpose *PartTransposition` (`nil` = Concert C, `omitempty` JSON). Sounding pitch and per-part written key signature are pure deterministic projections of `(Event, MeasureMap, Part.Transpose)`, never destructively baked into stored events.
2. **Closed 12-Role Taxonomy & Vocal Isolation (`PartRole`):**
   - `pkg/core/score/score.go` declares exactly 12 canonical `PartRole` constants using explicit `Role<Name> PartRole = "<slug>"` declarations (`soprano`, `alto`, `tenor`, `bass`, `piano`, `melody`, `violin`, `viola`, `cello`, `clarinet`, `horn`, `organ`), exceeding the corpus oracle's `>= 9` gate.
   - `PartRole.IsVocal()` returns `true` **strictly** for `{soprano, alto, tenor, bass}` and `false` for all 8 other roles (`FIX-AC1-01`). `ChoralLinter` skips every non-vocal part completely and adds `p.Transpose.Semitones()` (0 when `nil`) when evaluating vocal MIDI tessitura, voice crossing, and parallel fifths/octaves, while keeping tie coalescing keyed on written MIDI (`FIX-AC1-03`).
3. **Role-Specific Staff Cardinality (`Part.Validate`):**
   - Every `Part` MUST contain `1..2` valid staves.
   - `RolePiano` strictly requires `len(Staves) == 2` (rejects 1 or 3 staves).
   - `RoleOrgan` accepts both `1` staff (e.g., Corelli *Violone e Organo*) and `2` staves (grand organ), rejecting `3+` (`FIX-AC1-02`).
4. **Exact Integer Transposition Lattice (`PartTransposition`, Zero Floats):**
   - `PartTransposition` holds `{Diatonic int, Chromatic int, OctaveChange int}` with `omitempty` JSON tags.
   - A Concert C part MUST be represented as `nil`; `PartTransposition.Validate()` rejects any non-nil zero struct `(0, 0, 0)` (`FIX-AC2-02`), while write commands normalize `(0, 0, 0)` to `nil` on ingress.
   - Valid bounds: `Diatonic in [-14..14]`, `Chromatic in [-24..24]`, `OctaveChange in [-2..2]`, `Semitones() = Chromatic + 12*OctaveChange in [-36..36]`, and when `Diatonic != 0`, `abs(7*Chromatic - 12*Diatonic) <= 7` (`FIX-AC2-02`).
   - Exact circle-of-fifths math (zero floating-point operations):
     - `DiatonicSteps() = Diatonic + 7*OctaveChange`
     - `FifthsDelta() = 7*Chromatic - 12*Diatonic` when `Diatonic != 0`; `0` when `Diatonic == 0 && Chromatic == 0`; canonical least-accidentals fifths for `((Chromatic % 12) + 12) % 12` when `Diatonic == 0 && Chromatic != 0`.
     - `WrittenKeySignature(concert)` shifts `concert.Fifths - FifthsDelta()` wrapped into `[-7..+7]` via `wrapFifths` (`while f > 7 { f -= 12 }; while f < -7 { f += 12 }`), preserving `Mode`.
     - `ConcertKeySignature(written)` shifts `written.Fifths + FifthsDelta()` wrapped into `[-7..+7]`, preserving `Mode` (`FIX-AC2-01`).
5. **Copy-on-Write Clone Preservation & Structural Diff Sensitivity:**
   - Both `Part.Clone()` and `cloneScoreShallow()` MUST deep-copy `Transpose: p.Transpose.Clone()` so non-structural edits (e.g., pitch or duration edits) never wipe transposition to `nil` (`FIX-AC2-03`).
   - `partsStructureEqual()` MUST compare `!a[i].Transpose.Equal(b[i].Transpose)` so `BatchCommand` diff patches detect transposition changes and emit `StructureChanged: true` (`FIX-AC2-03`).
6. **Written-Key Resolution Across Entry, Diatonic Transposition & DSL:**
   - `Score.ActivePartKeySignature(partIdx, measureIdx)` returns `s.Parts[partIdx].Transpose.WrittenKeySignature(s.ActiveKeySignature(measureIdx))` (falling back to concert key if `partIdx` is out of bounds).
   - `ResolveNearestOctaveForVoice`, `applyTransposeEvent`, and `pkg/core/dsl` (`resolveDslPitch`) MUST query `ActivePartKeySignature(pIdx, mIdx)` rather than `ActiveKeySignature(mIdx)` (`FIX-AC3-04`).
7. **Structural Command Atomicity & Byte-Identical Backward Compatibility (JSON & `JW1`):**
   - `SetPartInstrumentCommand` and `SetPartTranspositionCommand` MUST return `buildStructuralPatch` (`StructureChanged: true`) so `cmd/jiwa-wasm/protocol.go` transmits `FullScore` and 1-step Undo/Redo restores the exact prior score (including 2nd-staff creation on `1-staff -> RolePiano`, and non-destructive 2-staff retention on `2-staff -> other role`; `FIX-AC3-03`).
   - Legacy `.jiwa.json` scores without `"transpose"` decode with `Transpose == nil` and re-encode without `"transpose"` (`FIX-AC2-04`).
   - `JW1` emits legacy **5-column** `P\t` lines when `Transpose == nil`, appends optional 6th column `tr=<d>:<c>:<o>` only when transposed, and decodes both 5- and 6-column formats; `RehearsalLinkParams.Validate` accepts all 12 `PartRole` values (`FIX-AC2-05`).
8. **Stdlib-Only Purity, Zero Floats & Protected-Path Law:**
   - `pkg/core/{score,lint,dsl}` remain 100% Go 1.27 stdlib + declared `ontology.cue` DAG imports only, zero `float32`/`float64` identifiers, `ISP <= 4` methods per interface, `>= 1` receiver method on every core type, and zero edits to `docs/ontology.cue` or any frozen path (`FIX-AC4-01`).

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Part roles and transpositions are declarative metadata mutated through the existing single-step atomic copy-on-write reducer (`Validate -> Guard -> CoW -> reconcileSpans + Validate -> Patch`) with zero new multi-stage lifecycles.

---

## 2. Essential Complexity (Pure Domain Core — `pkg/core/{score,lint,dsl}`)

### 2.1 File Layout & LOC Discipline (`coding-ontology/v1` `<= 500` LOC)

#### AST, Transposition Lattice, Presets & Commands (`pkg/core/score`)

| File | Action | Responsibility | Est. LOC |
| :--- | :---: | :--- | :---: |
| `pkg/core/score/score.go` | Modify | Add 6 `PartRole`s (12 total), 2 chamber presets, `ActivePartKeySignature`; update `ResolveNearestOctaveForVoice` | ~335 |
| `pkg/core/score/transposition.go` | **New** | `PartTransposition` value object, bounds, `FifthsDelta`, `WrittenKeySignature`, `ConcertKeySignature`, `NewPartTranspositionFromChromatic` | ~155 |
| `pkg/core/score/part.go` | Modify | Add `Transpose *PartTransposition` (`omitempty`) on `Part`; clone in `Part.Clone()`; validate in `Part.Validate()` | ~320 |
| `pkg/core/score/delta.go` | Modify | Copy `Transpose: p.Transpose.Clone()` in `cloneScoreShallow` | ~353 |
| `pkg/core/score/apply_helpers.go` | Modify | Compare `!a[i].Transpose.Equal(b[i].Transpose)` in `partsStructureEqual` | ~255 |
| `pkg/core/score/factory.go` | Modify | Add `transpose` on `partTemplate`, `PresetStringQuartet`, and `PresetClarinetPiano` | ~200 |
| `pkg/core/score/command_ensemble.go` | **New** | `CmdSetPartInstrument`, `CmdSetPartTransposition`, `SetPartInstrumentCommand`, `SetPartTranspositionCommand` | ~80 |
| `pkg/core/score/apply_ensemble.go` | **New** | `applySetPartInstrument` (2nd-staff synthesis for Piano) and `applySetPartTransposition` | ~100 |
| `pkg/core/score/command.go` | Modify | Register `CmdSetPartInstrument` and `CmdSetPartTransposition` in `commandDecoders` | ~448 |
| `pkg/core/score/command_v2.go` | Modify | Add `Transpose` to `AddPartCommand` + validation; dispatch 2 ensemble commands in `applyWithoutReconcile` | ~491 |
| `pkg/core/score/apply_structure.go` | Modify | Copy `Transpose: c.Transpose.Normalize()` in `applyAddPart` | ~245 |

#### Written-Key Propagation, `JW1` Rehearsal Links, Linter & DSL

| File | Action | Responsibility | Est. LOC |
| :--- | :---: | :--- | :---: |
| `pkg/core/score/apply_event.go` | Modify | Switch `applyTransposeEvent` from `ActiveKeySignature` to `ActivePartKeySignature(pIdx, mIdx)` | ~476 |
| `pkg/core/score/jw1_ensemble.go` | **New** | Pure `formatJW1PartTranspose` and `parseJW1PartTranspose` (keeps `jw1.go <= 500` LOC) | ~50 |
| `pkg/core/score/jw1.go` | Modify | Wire optional 6th `P\t` column `tr=<d>:<c>:<o>` in `serializeJW1` and `parseJW1` | ~493 |
| `pkg/core/score/rehearsal_link.go` | Modify | Accept all 12 `PartRole`s in `RehearsalLinkParams.Validate` via `PartRole(p.Focus).IsValid()` | ~345 |
| `pkg/core/lint/lint.go` | Modify | Apply `partShift := p.Transpose.Semitones()` to vocal MIDI while keeping tie lookup on written MIDI | ~406 |
| `pkg/core/dsl/lyric.go` | Modify | Switch `resolveDslPitch` from `ActiveKeySignature` to `ActivePartKeySignature(pIdx, mIdx)` | ~218 |

Every new and modified file stays strictly `<= 500` LOC (`coding-ontology/v1` ceiling), and every function stays `<= 50` LOC using flat early-return guard clauses (`nesting <= 3`, `params <= 4`).

### 2.2 Detailed Core Algorithms & Edge Cases

#### A. 12 Canonical `PartRole`s & Written Key Resolution (`score.go`, `part.go`)
- **Oracle-Aligned Declarations (`score.go`):** Declare every role explicitly as `Role<Name> PartRole = "<slug>"` inside `pkg/core/score/score.go` (`RoleSoprano`, `RoleAlto`, `RoleTenor`, `RoleBass`, `RolePiano`, `RoleMelody`, `RoleViolin`, `RoleViola`, `RoleCello`, `RoleClarinet`, `RoleHorn`, `RoleOrgan`) so `scripts/goal-corpus-oracle.sh`'s regex `\bRole[A-Z]\w*\s+PartRole\s*=` resolves all 12 constants.
- **Role Predicates (`score.go`):**
  - `IsValid()` returns `true` for all 12 constants and `false` otherwise.
  - `IsVocal()` returns `true` strictly for `RoleSoprano`, `RoleAlto`, `RoleTenor`, `RoleBass` (`FIX-AC1-01`).
- **Staff-Count Validation (`part.go`):**
  - Existing guard `len(p.Staves) < 1 || len(p.Staves) > 2` permits `RoleOrgan` with 1 or 2 staves and rejects 0 or 3+.
  - Existing guard `p.Role == RolePiano && len(p.Staves) != 2` enforces strictly 2 staves on Piano (`FIX-AC1-02`).
  - Add `if p.Transpose != nil { if err := p.Transpose.Validate(); err != nil { return err } }` inside `Part.Validate()`.
- **Written Key Lookup (`score.go`):**
  - `func (s *Score) ActivePartKeySignature(partIdx, measureIdx int) note.KeySignature`:
    - Resolves `concert := s.ActiveKeySignature(measureIdx)`.
    - Returns `concert` if `partIdx < 0 || partIdx >= len(s.Parts)`.
    - Returns `s.Parts[partIdx].Transpose.WrittenKeySignature(concert)`.
  - `ResolveNearestOctaveForVoice` passes `s.ActivePartKeySignature(partIdx, measureIdx)` to `note.NearestOctave` (`FIX-AC3-04`).

#### B. Exact Integer Transposition Lattice (`pkg/core/score/transposition.go`)
- **Canonical Pitch-Class Fifths Table (`canonicalFifthsByPC`):**
  `[12]int{0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5}` (for `pc = ((c % 12) + 12) % 12`, always satisfying `(7*f) mod 12 == pc` with minimal accidentals).
- **Exact Methods on `*PartTransposition` (all nil-safe):**
  - `IsZero() bool`: `t == nil || (t.Diatonic == 0 && t.Chromatic == 0 && t.OctaveChange == 0)`.
  - `Normalize() *PartTransposition`: returns `nil` if `t.IsZero()`; otherwise returns a defensive copy `&PartTransposition{Diatonic: t.Diatonic, Chromatic: t.Chromatic, OctaveChange: t.OctaveChange}`.
  - `Clone() *PartTransposition`: returns `nil` if `t == nil`; otherwise defensive copy.
  - `Equal(other *PartTransposition) bool`: nil-safe field-wise comparison.
  - `Semitones() int`: `0` when `nil`, else `t.Chromatic + 12*t.OctaveChange`.
  - `DiatonicSteps() int`: `0` when `nil`, else `t.Diatonic + 7*t.OctaveChange`.
  - `FifthsDelta() int`:
    - If `t == nil || (t.Diatonic == 0 && t.Chromatic == 0)`: return `0`.
    - If `t.Diatonic != 0`: return `7*t.Chromatic - 12*t.Diatonic`.
    - Else (`Diatonic == 0 && Chromatic != 0`): return `canonicalFifthsForChromatic(t.Chromatic)`.
  - `Validate() error`:
    - If `t == nil`: return `nil`.
    - If `t.Diatonic == 0 && t.Chromatic == 0 && t.OctaveChange == 0`: return `NewDomainError(ErrInvalidScore, "non-nil zero transposition must be normalized to nil")` (`FIX-AC2-02`).
    - Reject `t.Diatonic < -14 || t.Diatonic > 14`, `t.Chromatic < -24 || t.Chromatic > 24`, `t.OctaveChange < -2 || t.OctaveChange > 2`, or `s := t.Semitones(); s < -36 || s > 36` with `ErrOutOfRange` (`FIX-AC2-02`).
    - If `t.Diatonic != 0 && absInt(7*t.Chromatic-12*t.Diatonic) > 7`: return `NewDomainError(ErrInvalidScore, ...)` (`FIX-AC2-02`).
  - `WrittenKeySignature(concert note.KeySignature) note.KeySignature`:
    - If `t == nil`: return `concert`.
    - Return `note.KeySignature{Fifths: wrapFifths(concert.Fifths - t.FifthsDelta()), Mode: concert.Mode}`.
  - `ConcertKeySignature(written note.KeySignature) note.KeySignature`:
    - If `t == nil`: return `written`.
    - Return `note.KeySignature{Fifths: wrapFifths(written.Fifths + t.FifthsDelta()), Mode: written.Mode}`.
- **Shared Wave-2 Constructor (`NewPartTranspositionFromChromatic(chromatic int) *PartTransposition`):**
  - If `chromatic == 0`: return `nil`.
  - Fold octave overflow (`oct := chromatic / 12`, `rem := chromatic % 12`; keeping `rem` in `[-11..+11]`).
  - If `rem == 0`: return `&PartTransposition{OctaveChange: oct}`.
  - Compute `f := canonicalFifthsForChromatic(rem)` and exact integer `d := (7*rem - f) / 12`.
  - Return `&PartTransposition{Diatonic: d, Chromatic: rem, OctaveChange: oct}`.
  - Example checks: `-2 -> (-1, -2, 0)`, `-7 -> (-4, -7, 0)`, `-9 -> (-5, -9, 0)`, `-3 -> (-2, -3, 0)`, `-12 -> (0, 0, -1)`, `-14 -> (-1, -2, -1)`.

#### C. Presets & Typed Ensemble Commands (`factory.go`, `command_ensemble.go`, `apply_ensemble.go`, `command.go`, `command_v2.go`, `apply_structure.go`)
- **Two New Chamber Presets (`factory.go`):**
  - `PresetStringQuartet` (`"string-quartet"`):
    1. Violin I (`shortName: "Vln I"`, `RoleViolin`, `["treble"]`, `transpose: nil`)
    2. Violin II (`shortName: "Vln II"`, `RoleViolin`, `["treble"]`, `transpose: nil`)
    3. Viola (`shortName: "Vla"`, `RoleViola`, `["alto"]`, `transpose: nil`)
    4. Cello (`shortName: "Vc"`, `RoleCello`, `["bass"]`, `transpose: nil`)
  - `PresetClarinetPiano` (`"clarinet-piano"`):
    1. Bb Clarinet (`shortName: "Cl"`, `RoleClarinet`, `["treble"]`, `transpose: &PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}`)
    2. Piano (`shortName: "Pno"`, `RolePiano`, `["treble", "bass"]`, `transpose: nil`)
  - `NewPreset` clones `tmpl.transpose.Clone()` onto every constructed `Part`, so both presets pass `Score.Validate()` (`FIX-AC3-01`, `FIX-AC3-02`).
- **`SetPartInstrumentCommand` (`"SetPartInstrument"`):**
  - `Validate()`: checks `PartID.Validate() == nil` (`ErrInvalidTarget`) and `Role.IsValid()` (`ErrInvalidScore`).
  - `applySetPartInstrument`: locates `pIdx` (else `ErrInvalidTarget`), resolves effective `(Role, Name, ShortName)` preserving existing names when pointer fields are `nil`, checks `needsSecondStaff := c.Role == RolePiano && len(orig.Staves) == 1`. Returns idempotent no-op when nothing changes. Otherwise clones shallow, updates role/names, and when `needsSecondStaff` synthesizes a synchronized rest-filled `ClefBass` 2nd staff across `next.MeasureMap` using `MintID(PrefixStaff)` / `MintID(PrefixVoice)` / `buildEmptyRests`. When switching a 2-staff part to a non-piano role (e.g., `RoleOrgan`), preserves both staves non-destructively. Commits via `buildStructuralPatch(s, next)` (`StructureChanged: true`; `FIX-AC3-03`).
- **`SetPartTranspositionCommand` (`"SetPartTransposition"`):**
  - `Validate()`: checks `PartID.Validate() == nil` (`ErrInvalidTarget`) and validates `c.Transpose.Normalize().Validate()`.
  - `applySetPartTransposition`: locates `pIdx` (else `ErrInvalidTarget`), computes `norm := c.Transpose.Normalize()`, returns idempotent no-op if `s.Parts[pIdx].Transpose.Equal(norm)`. Otherwise clones shallow, sets `next.Parts[pIdx].Transpose = norm` without modifying any event pitch, and commits via `buildStructuralPatch(s, next)` (`StructureChanged: true`; `FIX-AC3-03`).
- **Extended `AddPartCommand` (`command_v2.go`, `apply_structure.go`):**
  - Adds optional `Transpose *PartTransposition` (`json:"transpose,omitempty"`), validates `c.Transpose.Normalize().Validate()`, and stores `c.Transpose.Normalize()` on the created `Part` (`FIX-AC3-03`).

#### D. Written-Key Propagation, `ChoralLinter`, `JW1` & `RehearsalLinkParams`
- **`applyTransposeEvent` (`apply_event.go`) & `resolveDslPitch` (`dsl/lyric.go`):**
  - Replace `s.ActiveKeySignature(mIdx)` with `s.ActivePartKeySignature(pIdx, mIdx)` so diatonic step transpositions and Note-DSL scale degrees/letters spell accidentals in the part's written key (`FIX-AC3-04`).
- **`ChoralLinter.Analyze` (`lint/lint.go`):**
  - Existing `!p.IsVocal()` guards skip all 8 non-vocal roles (including `violin`, `viola`, `cello`, `clarinet`, `horn`, `organ`) cleanly (`FIX-AC1-03`).
  - For each vocal part, compute `partShift := p.Transpose.Semitones()` (0 when `nil`).
  - Keep `tiePrev` / `tieNext` lookups strictly on `writtenMIDI := pt.MIDI()` (matching `sp.ResolveTieMIDI`), and record sounding pitches `writtenMIDI + partShift` on `vocalSpan.midi` and `top.MIDI() + partShift`, `bot.MIDI() + partShift` on `voiceLeadSpan` (`FIX-AC1-03`).
- **5/6-Column `JW1` Part Codec (`jw1.go`, `jw1_ensemble.go`) & 12-Role Focus (`rehearsal_link.go`):**
  - `formatJW1PartTranspose(tr)`: returns `""` when `tr == nil` (preserving 100% byte-identical 5-column `P\t` output for legacy scores), else `fmt.Sprintf("\ttr=%d:%d:%d", tr.Diatonic, tr.Chromatic, tr.OctaveChange)`.
  - `parseJW1PartTranspose(col)`: requires `"tr="` prefix and exactly 3 colon-separated integers `<d>:<c>:<o>`, constructs `&PartTransposition{...}`, and calls `Validate()` (rejecting malformed tokens, `tr=0:0:0`, or out-of-range values with `ErrInvalidScore` / `ErrOutOfRange`).
  - `parseJW1` accepts `len(cols) == 5 || len(cols) == 6` on `P` lines (`FIX-AC2-05`).
  - `RehearsalLinkParams.Validate` accepts `""`, `"all"`, legacy aliases `"s"`, `"a"`, `"t"`, `"b"`, `"pno"`, and any `PartRole(p.Focus).IsValid()` (`FIX-AC2-05`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

`score-core` contains **zero** I/O, filesystem, CLI, WASM, DOM, network, or Web Audio code. All accidental complexity remains outside `score-core`'s write boundary:

- **Downstream Core Consumers (Wave 2 — `musicxml-playback`):** `pkg/core/musicxml` consumes the 12 `PartRole` constants, `Part.Transpose`, `NewPartTranspositionFromChromatic`, `WrittenKeySignature`, and `ConcertKeySignature` for 4-tier role inference and lossless `<transpose>`/`<key>` round-trips; `pkg/core/playback` reads `Part.Role`, `Part.Transpose.Semitones()`, and `Score.ActivePartKeySignature` for 6-family sounding MIDI compilation and written-key ornaments.
- **Native CLI & Browser WASM Bridges (Wave 2 / Wave 3):** `cmd/jiwa-cli` and `cmd/jiwa-wasm` dispatch JSON commands generically via `score.UnmarshalCommand`, `Score.Apply`, and `Session.Apply`; registering `SetPartInstrumentCommand` and `SetPartTranspositionCommand` in `commandDecoders` exposes both commands across CLI and WASM without `score-core` touching `cmd/**`.
- **Web Contracts, Engraver & Editor (Wave 1 / Wave 3):** Mirror the frozen JSON wire contracts in `web/src/contracts/{score,commands,interop}.ts`.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: All `<= 2` Methods `<= 4`)

No interface gains new methods; every interface remains strictly within `ISP <= 4` and owned by pure domain packages (`DIP`):

| Package | Interface | Methods | ISP Budget |
| :--- | :--- | :--- | :---: |
| `pkg/core/score` | `Command` | `CommandType`, `Validate` | `2 / 4` |
| `pkg/core/score` | `Specification[T]` | `IsSatisfiedBy` | `1 / 4` |
| `pkg/core/score` | `ScoreCodec` | `EncodeScore`, `DecodeScore` | `2 / 4` |
| `pkg/core/score` | `LinkCodec` | `Encode`, `Decode` | `2 / 4` |
| `pkg/core/score` | `VoicingTransformStrategy` | `Kind`, `Transform` | `2 / 4` |
| `pkg/core/lint` | `Linter` | `Analyze` | `1 / 4` |
| `pkg/core/dsl` | `Parser` | `Parse` | `1 / 4` |

### 4.2 Frozen Go & JSON Wire Schemas

```go
// pkg/core/score/score.go
const (
	RoleSoprano  PartRole = "soprano"
	RoleAlto     PartRole = "alto"
	RoleTenor    PartRole = "tenor"
	RoleBass     PartRole = "bass"
	RolePiano    PartRole = "piano"
	RoleMelody   PartRole = "melody"
	RoleViolin   PartRole = "violin"
	RoleViola    PartRole = "viola"
	RoleCello    PartRole = "cello"
	RoleClarinet PartRole = "clarinet"
	RoleHorn     PartRole = "horn"
	RoleOrgan    PartRole = "organ"
)

const (
	PresetSATBChoir     EnsemblePreset = "satb-choir"
	PresetSATBPiano     EnsemblePreset = "satb-piano"
	PresetSingleMelody  EnsemblePreset = "single-melody"
	PresetStringQuartet EnsemblePreset = "string-quartet"
	PresetClarinetPiano EnsemblePreset = "clarinet-piano"
)

// pkg/core/score/transposition.go
const (
	MinTranspositionDiatonic     = -14
	MaxTranspositionDiatonic     = 14
	MinTranspositionChromatic    = -24
	MaxTranspositionChromatic    = 24
	MinTranspositionOctaveChange = -2
	MaxTranspositionOctaveChange = 2
	MinTranspositionSemitones    = -36
	MaxTranspositionSemitones    = 36
)

type PartTransposition struct {
	Diatonic     int `json:"diatonic,omitempty"`
	Chromatic    int `json:"chromatic,omitempty"`
	OctaveChange int `json:"octaveChange,omitempty"`
}

// pkg/core/score/part.go
type Part struct {
	PartID    NodeID             `json:"partId"`
	Name      string             `json:"name"`
	ShortName string             `json:"shortName"`
	Role      PartRole           `json:"role"`
	Transpose *PartTransposition `json:"transpose,omitempty"`
	Staves    []Staff            `json:"staves"`
}

// pkg/core/score/command_ensemble.go
const (
	CmdSetPartInstrument    CommandKind = "SetPartInstrument"
	CmdSetPartTransposition CommandKind = "SetPartTransposition"
)

type SetPartInstrumentCommand struct {
	PartID    NodeID   `json:"partId"`
	Role      PartRole `json:"role"`
	Name      *string  `json:"name,omitempty"`
	ShortName *string  `json:"shortName,omitempty"`
}

type SetPartTranspositionCommand struct {
	PartID    NodeID             `json:"partId"`
	Transpose *PartTransposition `json:"transpose"`
}

// pkg/core/score/command_v2.go (extended)
type AddPartCommand struct {
	Role      PartRole           `json:"role"`
	Name      string             `json:"name"`
	ShortName string             `json:"shortName"`
	Clefs     []string           `json:"clefs"`
	Transpose *PartTransposition `json:"transpose,omitempty"`
}
```

### 4.3 Frozen Error Mapping Table

| Failure Condition | Returned `DomainErrorCode` |
| :--- | :--- |
| Unknown `PartRole`, 1-staff or 3-staff `RolePiano`, 0 or 3+ staves on `RoleOrgan` or any part (`FIX-AC1-02`) | `ErrInvalidScore` |
| Non-nil zero `PartTransposition{0, 0, 0}` in AST (`Part.Validate`) or inconsistent interval `abs(7*Chromatic - 12*Diatonic) > 7` when `Diatonic != 0` (`FIX-AC2-02`) | `ErrInvalidScore` |
| `Diatonic` outside `[-14..14]`, `Chromatic` outside `[-24..24]`, `OctaveChange` outside `[-2..2]`, or `Semitones()` outside `[-36..36]` (`FIX-AC2-02`) | `ErrOutOfRange` |
| Malformed 6th `P\t` column (`tr=...`) in `parseJW1` (`FIX-AC2-05`) | `ErrInvalidScore` (or `ErrOutOfRange` via `Validate`) |
| Missing/invalid `partId` in `SetPartInstrumentCommand` / `SetPartTranspositionCommand`, unknown `EnsemblePreset`, or unsupported `RehearsalLinkParams.Focus` | `ErrInvalidTarget` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `score-core` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; 100% Go 1.27 stdlib + `measure`/`note`/`score` DAG only (`INV-*-PURE`); frozen `go.mod` |
| **III. Config & IV. Backing Services** | Zero env vars, flags, filesystems, databases, or sockets; every input passed explicitly as Go values |
| **VI. Stateless Processes** | Every reducer transition (`Score.Apply`), transposition projection, `ChoralLinter.Analyze`, `DslParser.Parse`, and codec (`EncodeJSON`/`DecodeJSON`/`RehearsalLinkCodec`) is pure and referentially transparent |
| **X. Dev/Prod Parity** | Identical Go source compiles to native `jiwa-cli` and browser `jiwa-core.wasm` (`GOOS=js GOARCH=wasm`) with byte-identical JSON, `JW1` hashes, and deterministic `NodeID`s |
| **XI. Logs & 12-Factor Agent** | Zero stdout/stderr writes; structured typed `*DomainError` values anchored to deterministic `partId`/`eventId`s cross explicit command/query ports |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type carries rich behavioral methods (verified automatically by `TestStaticCorePurity` requiring `>= 1` receiver method per core type; zero anemic `0`-method structs):

- **Aggregate Root (`score.Score`):** Owns all cross-part and cross-staff transactional invariants (`HeaderSpec`, `Part.Validate`, `ActivePartKeySignature`, `SetPartInstrument` 2nd-staff synthesis, `SetPartTransposition`, and invertible structural `Patch` generation) through the single `Score.Apply(cmd Command)` boundary; external callers never mutate `Part` fields directly.
- **Rich Value Objects (`score.PartTransposition`, `score.PartRole`):** Self-validating value objects with exact integer domain methods (`IsZero`, `Normalize`, `Clone`, `Equal`, `Validate`, `Semitones`, `DiatonicSteps`, `FifthsDelta`, `WrittenKeySignature`, `ConcertKeySignature`, `IsValid`, `IsVocal`) enforce "parse, don't validate" so illegal transpositions, non-nil zero structs, or aliased pointers cannot persist in valid state.
- **Factory Pattern (`score.ScoreFactory` / `NewPreset`):** Encapsulates invariant-valid construction of all five canonical ensembles (`PresetSingleMelody`, `PresetSATBChoir`, `PresetSATBPiano`, `PresetStringQuartet`, `PresetClarinetPiano`), guaranteeing synced bar rest fills, deterministic `NodeID` minting, and cloned transpositions.
- **Command Pattern (`score.Command` + Ensemble Command Family):** `SetPartInstrumentCommand`, `SetPartTranspositionCommand`, and extended `AddPartCommand` encapsulate validated mutation intent (`CommandType()`, `Validate()`) and emit invertible `StructureChanged: true` patches guaranteeing 1-step byte-identical Undo/Redo standalone and inside `BatchCommand`.
- **Specification Pattern (`score.Specification[*Score]`):** `HeaderSpec` inside `CompositeSpec` validates every `Part` (`Role`, staff cardinality, and `PartTransposition` lattice invariants) uniformly across JSON decode, `JW1` decode, MusicXML import, and command commits.
- **`coding-ontology/v1` Craft Budgets:** Transposition math, ensemble commands, command application, and `JW1` part encoding live in cohesive pure modules (`transposition.go`, `command_ensemble.go`, `apply_ensemble.go`, `jw1_ensemble.go`) so every non-test Go file stays strictly `<= 500` LOC (including `command_v2.go` at ~491 and `jw1.go` at ~493), every function stays `<= 50` LOC with flat early returns (`nesting <= 3`), and every Go interface obeys `ISP <= 4` methods.
