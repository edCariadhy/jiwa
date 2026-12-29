# 05a. TRD II — Domain & Essential Complexity Design (`lint-rule-pack-core`)

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `lint-rule-pack-core` (Sequential Wave 1 — merges onto `main` before Wave 2 `cli-wasm-rule-pack-bridge` and Wave 3 `web-rule-pack-editor-ui`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:rule-packs-and-engraved-header`), `02b-epic-prd.md` (`approved_by: goal-charter:rule-packs-and-engraved-header`), `04a-trd-i-c4.md` (`approved_by: goal-charter:rule-packs-and-engraved-header`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`lint-rule-pack-core`)  
> **State Diagram:** `state_diagram_needed: false` *(Pure deterministic evaluation `Score x RulePack -> []Diagnostic`, immutable built-in registry, and stateless fail-closed JSON parser — zero multi-stage lifecycle or mutable state machine)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `lint` domain at `pkg/core/lint` with `allowed_imports: ["measure", "note", "score"]`, `pure: true`, `Diagnostic` and `ChoralLinter` canonically in `pkg/core/lint/lint.go`, `INV-RATIONAL-BEATS-LINT`, `INV-LINT-PURE`)  
> **Exclusive Write Scope (3 files):** `pkg/core/lint/rulepack.go`, `pkg/core/lint/lint.go`, `pkg/core/lint/lint_test.go`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/score/**`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/session/**`, `pkg/core/playback/**`, `pkg/core/dsl/**`, `pkg/core/musicxml/**`, `pkg/core/purity_test.go`, `pkg/core/abide_golden_test.go`, `cmd/**`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Jiwa's pure-Go linter is currently hardcoded to four-part SATB vocal rules, skipping multi-staff keyboard parts and collapsing duplicate roles like Violin I and Violin II into unsorted timelines. This Wave 1 domain design introduces a zero-float, stdlib-only `RulePack` model, an immutable built-in catalog (`choral`, `strings`, `keyboard`, `none`), a fail-closed `ParseRulePackJSON` boundary parser, and multi-staff/per-part score analysis in `pkg/core/lint`. Every diagnostic stays anchored to stable AST `eventId`s with deterministic `RulePackID` stamping, zero regressions on *Abide With Me*, and sub-millisecond hot-edit performance.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Core Files** | New `pkg/core/lint/rulepack.go` (~320 LOC) + refactored `pkg/core/lint/lint.go` (~390 LOC); both `<= 500` LOC |
| **Built-In Packs** | Immutable `choral`, `strings`, `keyboard`, `none` in canonical order via `DefaultRulePackRegistry()` |
| **Zero-Float Purity** | Exact `measure.Fraction` for `StrainDuration`; zero `float32`/`float64`, zero `regexp`, stdlib-only |
| **Multi-Staff & Tracks** | Scan all `p.Staves` and `m.Voices` for range; per-`(partIdx, staffIdx)` ordered tracks fix duplicate roles |
| **Fail-Closed Parser** | `<= 64 KiB`, duplicate-key token scan, `DisallowUnknownFields`, strict ID/MIDI/strain/rational checks |
| **Goal Oracle Exit** | Wave 1 turns `check:go-core-zero-regression` and `check:rule-pack-engine-and-json-validation` green (`2/7`) |

---

## Worked Example (Pure Multi-Ensemble Analysis & Custom Pack Validation)

Follow how `pkg/core/lint` processes three concrete scenarios with zero I/O, zero floats, and zero shared mutable state:

1. **String Quartet with Duplicate `violin` Roles:** A score contains Violin I (`p_1`, `role: "violin"`), Violin II (`p_2`, `role: "violin"`), Viola (`p_3`), and Cello (`p_4`). `AnalyzeWithPack(s, stringsPack)` constructs four separate sorted `(partIdx, staffIdx)` voice-leading tracks ordered by `(roleRank, partIdx, staffIdx)` — `(0,0,0)`, `(0,1,0)`, `(1,2,0)`, `(2,3,0)` — detecting parallel fifths between Violin I and Violin II and a low Cello note (MIDI `35 < 36`), stamping `"rulePackId": "strings"` on every finding while `ChoralLinter{}.Analyze(s)` emits `[]`.
2. **Two-Staff Piano Score under `keyboard`:** Piano (`p_1`, `role: "piano"`) has two staves: Staff 0 (treble) plays parallel fifths/octaves; Staff 1 (bass) plays MIDI `20` (below `21`). `AnalyzeWithPack(s, keyboardPack)` inspects both `Staves[0]` and `Staves[1]`, flags only MIDI `20` as `TESSITURA_LOW` (`rulePackId: "keyboard"`), and emits `0` voice-leading warnings because `keyboardPack.VoiceLeading.HasChecks() == false`.
3. **Fail-Closed Custom JSON Pack:** A caller submits a custom JSON pack capping `soprano` at `60..76` with `strainMidi: 74` and `strainDuration: {num: 2, den: 4}`. `ParseRulePackJSON` checks the `64 KiB` cap, scans for duplicate object keys, decodes with `DisallowUnknownFields()`, validates all bounds, reduces `2/4 -> 1/2` via `measure.NewFraction`, forces `BuiltIn = false`, and returns an immutable `RulePack`. Submitting malformed JSON, `"id": ""`, `"minMidi": 72, "maxMidi": 60`, duplicate keys, or `"den": 0` returns a typed `*score.DomainError` with zero partial state.

---

## 1. First-Principles Domain Invariants

Before naming any CLI flag, WASM export, or UI control, `lint-rule-pack-core` is defined by pure algebraic mappings and deterministic invariants:

```text
Catalog Lookup:       Registry x PackID -> RulePack | NotFound
Boundary Parsing:     RawJSONBytes -> RulePack | *score.DomainError
Pack Validation:      RulePack -> nil | *score.DomainError
Pitch Evaluation:     PartRangeRule x SoundingMIDI x ExactDuration -> (LintCode, LintSeverity, Violated)
Score Analysis:       Score x RulePack -> SortedUnique[]Diagnostic   (never nil)
Backward Compat:      ChoralLinter.Analyze(s) === AnalyzeWithPack(s, builtinChoralPack)
```

### 1.1 Irreducible Domain Truths

1. **Exact Rational Arithmetic & Pure-Core Isolation (`AC-1`, `INV-RATIONAL-BEATS-LINT`, `INV-LINT-PURE`):**
   - Zero `float32` or `float64` identifiers anywhere in non-test `pkg/core/lint/*.go` (enforced by `pkg/core/purity_test.go`, `bizwf ontology check`, and `scripts/goal-rule-packs-oracle.sh`).
   - All beat offsets, tie-coalesced durations, and `PartRangeRule.StrainDuration` values use exact canonical `measure.Fraction` (`Den > 0`, `gcd(|Num|, Den) == 1`).
   - Imports are restricted exclusively to Go stdlib (excluding `os`, `os/exec`, `syscall/js`, `net*`, `math/rand*`, `crypto/rand`, `time`, and `regexp`) plus internal `pkg/core/measure`, `pkg/core/note`, and `pkg/core/score`.
2. **Canonical Built-In Registry & Defensive Immutability (`AC-1`):**
   - `DefaultRulePackRegistry()` returns an immutable catalog of exactly four built-in packs in deterministic order: `["choral", "strings", "keyboard", "none"]`, all with `BuiltIn == true`.
   - `Registry.Get(id)` returns a deep `Clone()` of the matched `RulePack` so external callers (CLI, WASM, tests) cannot mutate internal registry maps or slices.
   - `ChoralLinter{}.Analyze(s)` delegates directly to `AnalyzeWithPack(s, builtinChoralPack)` using the package-private immutable `choral` pack with zero per-call map/pack cloning, preserving the `< 1.0 ms` hot-edit SLA on *Abide With Me*.
3. **Multi-Staff, Multi-Voice & Sounding-Pitch Range Accuracy (`AC-2`):**
   - Every part whose `p.Role` exists in `pack.Ranges` is evaluated across **all staves** (`p.Staves`) and **all voices** (`m.Voices`) using concert sounding MIDI (`writtenMIDI + p.Transpose.Semitones()`), ignoring grace notes (`ev.IsGrace()`).
   - Range boundaries `MinMIDI` and `MaxMIDI` are **inclusive**: `soundingMIDI > MaxMIDI` emits `CodeTessituraHigh` (`SeverityWarning`), `soundingMIDI < MinMIDI` emits `CodeTessituraLow` (`SeverityWarning`), and when `StrainMIDI != nil && *StrainMIDI >= 0 && soundingMIDI >= *StrainMIDI && totalDur.Cmp(effectiveStrainDur) >= 0` emits `CodeTessituraStrain` (`SeverityInfo`).
   - Tie chains coalesce per `(eventID, writtenMIDI)` across staves/measures/voices onto the head event; cycle-safe traversal guarantees termination even on malformed span graphs.
4. **Chord Diagnostic ID Uniqueness (`AC-2`):**
   - Because `makeDiag` hashes `code + "|" + eventIDs`, range diagnostics emitted for a multi-pitch chord share `headEventID`.
   - Deduplicate range findings per `(code, headEventID)` keeping the most extreme offending pitch (highest `soundingMIDI` for `CodeTessituraHigh`/`CodeTessituraStrain`, lowest `soundingMIDI` for `CodeTessituraLow`; tie-break on longest duration). Every `Diagnostic.ID` in the returned slice is strictly unique.
5. **Per-Part Ordered Voice-Leading Tracks (`AC-2`):**
   - When `pack.VoiceLeading.HasChecks()` and `len(pack.VoiceLeading.RoleOrder) > 0`, build one independent `voiceLeadTrack` per `(partIdx, staffIdx)` whose `p.Role` appears in `RoleOrder`, collecting primary-voice (`m.Voices[0]`) pitched non-grace events in monotonic beat order.
   - Sort tracks stably by `(roleRank, partIdx, staffIdx)`. Each track preserves its own strictly sorted `startBeat` timeline so binary search (`leadSpanAt`) never corrupts on duplicate roles (`Violin I` + `Violin II`, `SSAATTBB` divisi).
   - Adjacent track pairs `(i, i+1)` evaluate `CodeVoiceCrossing` iff `pack.VoiceLeading.VoiceCrossing`; all upper-lower track pairs `(i, j)` with `i < j` evaluate `CodeParallelFifth` iff `pack.VoiceLeading.ParallelFifths` and `CodeParallelOctave` iff `pack.VoiceLeading.ParallelOctaves`.
6. **Fail-Closed Parse-Don't-Validate JSON Boundary (`AC-3`):**
   - `ParseRulePackJSON(raw)` enforces `len(raw) <= 64 KiB` (`ErrPayloadTooLarge`), non-empty input (`ErrInvalidScore`), zero duplicate JSON object keys at any nesting depth (`ErrInvalidScore`), `DisallowUnknownFields()` (`ErrInvalidScore`), zero trailing tokens (`ErrInvalidScore`), strict ASCII ID format `[a-zA-Z0-9._-]` length `1..64` (`ErrInvalidTarget`), rune bounds on `Name` (`<= 128`) and `Description` (`<= 512`), `len(Ranges) <= 32`, valid `PartRole` keys (`ErrInvalidTarget`), MIDI bounds `0..127` with `MinMIDI <= MaxMIDI` (`ErrOutOfRange`), `StrainMIDI` nil or `-1` (normalized to `nil`) or within `[MinMIDI, MaxMIDI]` (`ErrOutOfRange`), positive canonical `StrainDuration` (`ErrInvalidDuration`), and valid unique `VoiceLeading.RoleOrder` roles (`ErrInvalidTarget`).
   - Parsed custom packs always force `BuiltIn = false` and default blank `Name` to `ID`.
7. **Deterministic Ordering, Non-Nil Output & `RulePackID` Stamping (`AC-1`, `AC-2`):**
   - Every emitted `Diagnostic` carries `RulePackID: pack.ID` (`json:"rulePackId,omitempty"`).
   - `AnalyzeWithPack` always returns a non-nil slice (`[]Diagnostic{}` on empty/disabled/clean scores) sorted canonically by `(mIdx, startBeat, Code, ID)`.
   - *Abide With Me* emits strictly `0` diagnostics under both `ChoralLinter{}.Analyze` and `AnalyzeWithPack(s, choral)`.

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. `pkg/core/lint` is strictly stateless: `ParseRulePackJSON` is a pure parser, `RulePackRegistry` is an immutable read-only catalog, and `AnalyzeWithPack` is a pure function `Score x RulePack -> []Diagnostic` with no lifecycle state machine.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core File Layout & LOC Budget (`<= 500` LOC Hard Ceiling)

| File | Current -> Est. LOC | Pure Core Responsibility |
| :--- | :---: | :--- |
| `pkg/core/lint/rulepack.go` | new (~320) | `PartRangeRule`, `VoiceLeadingConfig`, `RulePack`, `RulePackSummary`, `RulePackRegistry`, `RulePackCatalog`, `DefaultRulePackRegistry()`, `ParseRulePackJSON()`, built-in packs (`choral`, `strings`, `keyboard`, `none`), duplicate-key JSON token scanner |
| `pkg/core/lint/lint.go` | 400 -> ~390 | `Diagnostic` (+ `RulePackID`), `Linter`, `ChoralLinter`, `AnalyzeWithPack()`, multi-staff/multi-voice tie + range evaluation with chord deduplication, per-part `(partIdx, staffIdx)` ordered voice-leading analysis |
| `pkg/core/lint/lint_test.go` | 398 -> ~760 | Existing `ChoralLinter` vectors (untouched parity) + comprehensive tests for `AC-1`, `AC-2`, `AC-3`, and all `03c` mutant killers |

Every non-test function stays `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, and `<= 4` parameters (using compact internal context/options structs where helpers need multiple read-only inputs).

### 2.2 Built-In Rule Packs (`pkg/core/lint/rulepack.go`)

| Pack Constant & Literal | Display Name | `Ranges` (Sounding MIDI) | `VoiceLeading` |
| :--- | :--- | :--- | :--- |
| `PackIDChoral = "choral"` | `Choral (SATB)` | `soprano`: `60..79` (`strainMidi: 79`, `strainDuration: 3/4`)<br>`alto`: `55..74`<br>`tenor`: `48..67` (`strainMidi: 67`, `strainDuration: 3/4`)<br>`bass`: `41..62` | `ParallelFifths: true`, `ParallelOctaves: true`, `VoiceCrossing: true`, `RoleOrder: [soprano, alto, tenor, bass]` |
| `PackIDStrings = "strings"` | `Strings` | `violin`: `55..100`<br>`viola`: `48..84`<br>`cello`: `36..76` | `ParallelFifths: true`, `ParallelOctaves: true`, `VoiceCrossing: true`, `RoleOrder: [violin, viola, cello]` |
| `PackIDKeyboard = "keyboard"` | `Keyboard` | `piano`: `21..108`<br>`organ`: `36..96` | `ParallelFifths: false`, `ParallelOctaves: false`, `VoiceCrossing: false`, `RoleOrder: nil` |
| `PackIDNone = "none"` | `None (Off)` | `{}` (empty non-nil map) | `ParallelFifths: false`, `ParallelOctaves: false`, `VoiceCrossing: false`, `RoleOrder: nil` |

> **Oracle Literal Check:** `scripts/goal-rule-packs-oracle.sh` statically scans non-test `pkg/core/lint/*.go` for `"type RulePack"`, `"DefaultRulePackRegistry"`, `"ParseRulePackJSON"`, `'"choral"'`, `'"strings"'`, `'"keyboard"'`, and `'"none"'`. Keep these exact identifiers and string literals in `pkg/core/lint/rulepack.go`.

### 2.3 Fail-Closed `ParseRulePackJSON` Pipeline

Execute strict flat early-return stages in `ParseRulePackJSON(raw []byte) (RulePack, error)`:

1. **Size & Non-Empty Guards:**
   - `if len(raw) > MaxRulePackJSONBytes` (`65536` B) -> return `score.NewDomainError(score.ErrPayloadTooLarge, ...)`.
   - `if len(bytes.TrimSpace(raw)) == 0` -> return `score.NewDomainError(score.ErrInvalidScore, "empty rule pack JSON")`.
2. **Duplicate-Key & Nesting-Depth Token Scan (`rejectDuplicateJSONKeys`):**
   - Walk `json.NewDecoder(bytes.NewReader(raw))` with `dec.Token()`.
   - Maintain a small explicit frame stack (`[]jsonFrame`, capped at depth `16` to prevent adversarial nesting) tracking whether the current container is an object (`expectKey bool`, `keys map[string]struct{}`) or array.
   - Inside an object, when `expectKey` is true and token is a `string`, fail immediately with `score.NewDomainError(score.ErrInvalidScore, fmt.Sprintf("duplicate JSON key %q", key))` if already in `keys`, then toggle `expectKey = false`; after consuming the associated value (primitive or matching `}`/`]`), restore `expectKey = true`.
   - Require the root token to be `json.Delim('{')` and confirm zero trailing tokens after the closing `}` (rejecting `"{}{}"` and non-object roots like `"[]"` or `"null"`).
3. **Strict Struct Decode:**
   - `dec := json.NewDecoder(bytes.NewReader(raw)); dec.DisallowUnknownFields()`.
   - Decode into `var pack RulePack`; map any decode error to `score.NewDomainError(score.ErrInvalidScore, ...)`.
   - Call `var extra any; if err := dec.Decode(&extra); err != io.EOF` -> return `score.NewDomainError(score.ErrInvalidScore, "unexpected trailing JSON data")`.
4. **Canonical Normalization & Domain Validation (`normalizeAndValidateCustomPack`):**
   - Force `pack.BuiltIn = false` unconditionally (defeating `F-AC3-BUILTIN-SPOOF`).
   - Normalize nil `pack.Ranges` to empty `map[score.PartRole]PartRangeRule{}`.
   - If `strings.TrimSpace(pack.Name) == ""` and `len(pack.Name) <= MaxRulePackNameRunes`, set `pack.Name = pack.ID` after validating `pack.ID`.
   - Validate `pack.Ranges` entries in **sorted role-name order** (for 100% deterministic error messages):
     - Normalize `StrainMIDI`: if `rule.StrainMIDI != nil && *rule.StrainMIDI == -1`, set `rule.StrainMIDI = nil`.
     - Validate & reduce `StrainDuration`: if `rule.StrainDuration != nil`, reject `Num <= 0 || Den <= 0` with `score.NewDomainError(score.ErrInvalidDuration, ...)`, reduce via `measure.NewFraction(sd.Num, sd.Den)` (`score.ToDomainError(err)`), and store the canonical reduced fraction back onto `pack.Ranges[role]`.
   - Run `pack.Validate()` (reusing the exact domain validation rules shared with programmatic Go callers).

#### Error Code Mapping Matrix (`score.DomainErrorCode`)

| Failure Condition | Frozen `score.DomainErrorCode` |
| :--- | :--- |
| `len(raw) > 65536` | `score.ErrPayloadTooLarge` |
| Empty, malformed, non-object, trailing tokens, unknown field, duplicate key | `score.ErrInvalidScore` |
| Empty/padded/>64-char/non-`[a-zA-Z0-9._-]` `id`; unknown `PartRole` in `ranges` or `roleOrder`; duplicate role in `roleOrder` | `score.ErrInvalidTarget` |
| `Name` > 128 runes, `Description` > 512 runes, `len(Ranges) > 32`, MIDI `< 0` or `> 127`, `MinMIDI > MaxMIDI`, `StrainMIDI < -1` or `> 127` or outside `[MinMIDI, MaxMIDI]` | `score.ErrOutOfRange` |
| `StrainDuration` with `Num <= 0`, `Den <= 0`, or invalid/overflowing fraction | `score.ErrInvalidDuration` |

### 2.4 Multi-Staff & Per-Part Analysis Pipeline (`pkg/core/lint/lint.go`)

Decompose `AnalyzeWithPack(s *score.Score, pack RulePack) []Diagnostic` into small, cohesive pure helpers (`<= 50` LOC each, nesting `<= 3`):

1. **Fast-Path Guard:** If `s == nil || len(s.MeasureMap) == 0 || pack.IsDisabled()`, return `[]Diagnostic{}`.
2. **Timeline & Tie Index (`buildBarStarts`, `buildTieIndex`):**
   - Compute `barStarts` via exact `measure.Fraction` prefix sum of `s.EffectiveCapacity(i)`.
   - Determine part relevance: `hasRange := _, ok := pack.Ranges[p.Role]`; `hasVL := pack.VoiceLeading.HasChecks() && _, ok := pack.VoiceLeading.RoleRank(p.Role)`.
   - For every relevant part, iterate `for _, st := range p.Staves`, `for _, m := range st.Measures`, `for _, v := range m.Voices`, `for _, ev := range v.Events` to populate `evByID` and `durByID`, then build `tieNext`/`tiePrev` from `s.Spans` (`Kind == score.SpanTie`).
   - Note: `choral` on `PresetSATBPiano` or `PresetStringQuartet` marks non-vocal parts irrelevant, preserving exact hot-loop performance and zero false positives.
3. **Range & Strain Collection with Chord Deduplication (`collectRangeDiagnostics`):**
   - For each part with `rule, ok := pack.RangeFor(p.Role)`:
     - `partShift := p.Transpose.Semitones()`.
     - Scan all `p.Staves`, all `st.Measures`, and all `m.Voices` (`pos := barStarts[mIdx]`).
     - Skip rests and grace notes (`!ev.IsPitched() || ev.IsGrace()`).
     - For each pitch `pt` in `ev.AllPitches()`:
       - Skip tied continuations (`tiePrev[{ev.EventID, writtenMIDI}] != ""`).
       - Coalesce tie chain duration `totalDur` via `tieNext` with a `visited` guard (preventing infinite loops on cyclic ties).
       - Compute `soundingMIDI := writtenMIDI + partShift` and call `code, sev, violated := rule.EvaluatePitch(soundingMIDI, totalDur)`.
       - If violated, merge into `bestByKey[rangeDedupKey{code, ev.EventID}]`: keep higher `soundingMIDI` for `CodeTessituraHigh`/`CodeTessituraStrain`, lower `soundingMIDI` for `CodeTessituraLow` (tie-break: longer `totalDur`).
   - Materialize winning entries via `makeDiag(..., pack.ID, ...)`.
   - Message formats preserve exact existing phrasing (and `>=` parity):
     - `CodeTessituraHigh`: `"%s pitch MIDI %d exceeds tessitura ceiling %d"`
     - `CodeTessituraLow`: `"%s pitch MIDI %d below tessitura floor %d"`
     - `CodeTessituraStrain`: `"%s sustained top-of-range MIDI %d >= %s"` (using `rule.EffectiveStrainDuration().String()`, producing `"3/4"` for `choral` — byte-identical to existing `ChoralLinter`!).
4. **Per-Part Ordered Voice-Leading Analysis (`collectVoiceLeadingTracks`, `checkVoiceCrossings`, `checkParallelIntervals`):**
   - Skipped entirely when `!pack.VoiceLeading.HasChecks()` or `len(pack.VoiceLeading.RoleOrder) == 0`.
   - For each part whose `roleRank, ok := pack.VoiceLeading.RoleRank(p.Role)` succeeds, and each staff `sIdx, st := range p.Staves`:
     - Walk `st.Measures` primary voice (`m.Voices[0]`) in monotonic `pos` order, appending pitched non-grace events (`topMIDI = top.MIDI() + partShift`, `bottomMIDI = bot.MIDI() + partShift`) to a `voiceLeadTrack{partID, role, roleRank, partIdx, staffIdx, spans}`.
   - Stably sort tracks by `(roleRank, partIdx, staffIdx)` and collect the rational time grid `collectRationalGrid(tracks)`.
   - If `pack.VoiceLeading.VoiceCrossing`: iterate adjacent track pairs `(tracks[k], tracks[k+1])` across `grid[0..len-2]`, checking `u.bottomMIDI < l.topMIDI` with `seenCross[[2]string{u.headEventID, l.headEventID}]`.
   - If `pack.VoiceLeading.ParallelFifths || pack.VoiceLeading.ParallelOctaves`: iterate all track pairs `(tracks[a], tracks[b])` (`a < b`) across `grid[0..len-3]`, checking similar motion (`du > 0 && dl > 0` or `du < 0 && dl < 0`), emitting `CodeParallelFifth` only when `pack.VoiceLeading.ParallelFifths` and `CodeParallelOctave` only when `pack.VoiceLeading.ParallelOctaves`, deduplicated by `code|u1|l1|u2|l2`.
5. **Canonical Sort & Non-Nil Guarantee:** Sort by `(mIdx, startBeat, Code, ID)` and return `[]Diagnostic{}` if empty.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

`lint-rule-pack-core` contains **zero** adapters, I/O, filesystem, CLI, WASM, or browser code:

| Accidental Concern | Owned By (Out of Scope for Wave 1) | Wave 1 Boundary Contract |
| :--- | :--- | :--- |
| CLI `--pack` / `--rules` flags, file/stdin reads, `SetEscapeHTML(false)` output | Wave 2 (`cmd/jiwa-cli`) | Consumes `DefaultRulePackRegistry()`, `ParseRulePackJSON(raw)`, `AnalyzeWithPack(s, pack)` |
| Stateful `activePack` session field, `1 MiB` JS guard, `js.TypeUndefined` guard | Wave 2 (`cmd/jiwa-wasm`) | Consumes `RulePackRegistry`, `RulePackSummary`, `ParseRulePackJSON`, `AnalyzeWithPack` |
| TypeScript DTOs, `RulePackPort`, Arrange linter rail, Playwright E2E | Wave 3 (`web/**`) | Consumes frozen camelCase JSON tags (`builtIn`, `minMidi`, `maxMidi`, `strainMidi`, `strainDuration`, `parallelFifths`, `parallelOctaves`, `voiceCrossing`, `roleOrder`, `rulePackId`) |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interfaces (ISP `<= 4` Methods, DIP)

```go
// pkg/core/lint/lint.go — 1 method (<= 4), implemented by ChoralLinter and RulePack
type Linter interface {
	Analyze(s *score.Score) []Diagnostic
}

// pkg/core/lint/rulepack.go — 2 methods (<= 4), implemented by *RulePackRegistry
type RulePackCatalog interface {
	List() []RulePackSummary
	Get(id string) (RulePack, bool)
}
```

- **SRP:** `rulepack.go` owns rule-pack schema, registry catalog, and boundary JSON parsing/validation; `lint.go` owns score analysis, tie coalescing, and diagnostic construction.
- **OCP:** Adding a new ensemble pack (built-in or custom JSON) requires zero edits to the analysis engine (`AnalyzeWithPack`).
- **LSP:** Both `ChoralLinter` and any validated `RulePack` satisfy `Linter.Analyze(s *score.Score) []Diagnostic` with identical postconditions (non-nil slice, sorted deterministically, unique valid `Diagnostic`s).
- **ISP & DIP:** Both `Linter` (`1` method) and `RulePackCatalog` (`2` methods) stay well below the `<= 4` method ceiling enforced by `pkg/core/purity_test.go`, and the pure domain owns both contracts.

### 4.2 Frozen Go API & JSON Wire Schema

```go
// pkg/core/lint/rulepack.go
const (
	PackIDChoral   = "choral"
	PackIDStrings  = "strings"
	PackIDKeyboard = "keyboard"
	PackIDNone     = "none"

	MaxRulePackJSONBytes = 64 << 10 // 65536 bytes (64 KiB)
	MaxRulePackRanges    = 32
	MaxRulePackIDLen     = 64
	MaxRulePackNameRunes = 128
	MaxRulePackDescRunes = 512
)

type PartRangeRule struct {
	MinMIDI        int               `json:"minMidi"`
	MaxMIDI        int               `json:"maxMidi"`
	StrainMIDI     *int              `json:"strainMidi,omitempty"`
	StrainDuration *measure.Fraction `json:"strainDuration,omitempty"`
}

type VoiceLeadingConfig struct {
	ParallelFifths  bool             `json:"parallelFifths"`
	ParallelOctaves bool             `json:"parallelOctaves"`
	VoiceCrossing   bool             `json:"voiceCrossing"`
	RoleOrder       []score.PartRole `json:"roleOrder,omitempty"`
}

type RulePack struct {
	ID           string                           `json:"id"`
	Name         string                           `json:"name"`
	Description  string                           `json:"description,omitempty"`
	BuiltIn      bool                             `json:"builtIn"`
	Ranges       map[score.PartRole]PartRangeRule `json:"ranges"`
	VoiceLeading VoiceLeadingConfig               `json:"voiceLeading"`
}

type RulePackSummary struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	BuiltIn     bool   `json:"builtIn"`
}

type RulePackRegistry struct {
	order []string
	packs map[string]RulePack
}

func DefaultRulePackRegistry() *RulePackRegistry
func ParseRulePackJSON(raw []byte) (RulePack, error)
func AnalyzeWithPack(s *score.Score, pack RulePack) []Diagnostic
```

```go
// pkg/core/lint/lint.go (canonical owner of Diagnostic & ChoralLinter per docs/ontology.cue)
type Diagnostic struct {
	ID         string       `json:"id"`
	Code       LintCode     `json:"code"`
	Severity   LintSeverity `json:"severity"`
	Message    string       `json:"message"`
	EventIDs   []string     `json:"eventIds"`
	PartIDs    []string     `json:"partIds"`
	MeasureID  string       `json:"measureId"`
	RulePackID string       `json:"rulePackId,omitempty"`
	mIdx       int
	startBeat  measure.Fraction
}
```

> **Canonical Wire Reconciliation (`04a` vs. `03c`):** `04a-trd-i-c4.md` Section 5.1 freezes `VoiceLeadingConfig` JSON tags as `parallelFifths`, `parallelOctaves`, `voiceCrossing`, and `roleOrder`. Because `03c-test-fixtures.md` Section 2 was drafted concurrently before `04a` froze struct tags (using `checkParallelFifths`/`checkParallelOctaves`/`checkVoiceCrossing` in prose snippets), `ParseRulePackJSON` enforces `DisallowUnknownFields()` strictly against the frozen `04a` keys (`parallelFifths`, `parallelOctaves`, `voiceCrossing`, `roleOrder`), and all Wave 1–3 tests and Stage 7 SEiT fixtures must use those canonical `04a` keys.

---

## 5. 12-Factor App / Agent Compliance

| Factor | Domain-Level Enforcement in `lint-rule-pack-core` |
| :--- | :--- |
| **Dependencies (II)** | Zero third-party dependencies; stdlib-only (`bytes`, `encoding/json`, `fmt`, `hash/fnv`, `io`, `sort`, `strings`, `unicode/utf8`) — zero `regexp` to protect the `< 2.5 MB` WASM gzip budget |
| **Config (III)** | Zero environment variables, global mutable state, or file reads; built-in packs are immutable compiled constants and custom rules arrive as explicit byte slices |
| **Stateless Processes (VI)** | `AnalyzeWithPack` and `ParseRulePackJSON` are 100% pure, deterministic, concurrency-safe (`go test -race`) functions with zero side effects |
| **Disposability (IX)** | Bounded memory (`64 KiB` JSON ceiling, `<= 32` ranges, max JSON nesting depth `16`, cycle-safe tie chains) guarantees fast fail-closed returns with zero leaks |
| **Dev/Prod Parity (X)** | Identical pure-Go code compiles natively (CLI/tests) and under `GOOS=js GOARCH=wasm`, producing byte-identical diagnostics |
| **Structured Diagnostics (XI)** | Every parse/validation error returns typed `*score.DomainError` with deterministic code/message; every finding carries stable `ID`, `Code`, `EventIDs`, `PartIDs`, `MeasureID`, and `RulePackID` |

---

## 6. Domain Design Patterns & Behavioral Richness

No exported domain type in `pkg/core/lint` is an anemic `0`-method data struct; every type owns its invariants and domain behavior:

- **Strategy (`Linter`, `ChoralLinter`, `RulePack`):** Both `ChoralLinter` and `RulePack` implement `Linter.Analyze(s *score.Score) []Diagnostic`. `RulePack` encapsulates ensemble-specific range and voice-leading rules as an interchangeable, zero-side-effect linting strategy with `Validate()`, `Summary()`, `RangeFor(role)`, `IsDisabled()`, `Analyze(s)`, and `Clone()`.
- **Value Object (`PartRangeRule`, `VoiceLeadingConfig`, `RulePackSummary`, `Diagnostic`):**
  - `PartRangeRule` encapsulates inclusive MIDI range and sustained rational strain evaluation via `Validate()`, `EffectiveStrainDuration()`, `EvaluatePitch(soundingMIDI, dur)`, and `Clone()`.
  - `VoiceLeadingConfig` encapsulates role-order lookup and check gating via `Validate()`, `HasChecks()`, `RoleRank(role)`, and `Clone()`.
  - `RulePackSummary` exposes `Validate()` and `IsBuiltIn()`.
  - `Diagnostic` retains `Key()` and `Validate()` canonically in `pkg/core/lint/lint.go`.
- **Immutable Catalog / Factory (`RulePackRegistry`, `DefaultRulePackRegistry`, `ParseRulePackJSON`):** `DefaultRulePackRegistry()` constructs the canonical read-only built-in catalog (`List()`, `Get(id)` returning defensive clones, `Default()` returning `choral`), while `ParseRulePackJSON(raw)` acts as the fail-closed factory normalizing untrusted JSON into a valid immutable `RulePack`.
- **Anti-Anemic Verification:** Every exported struct in `pkg/core/lint` (`PartRangeRule`, `VoiceLeadingConfig`, `RulePack`, `RulePackSummary`, `RulePackRegistry`, `Diagnostic`, `ChoralLinter`) has `>= 2` cohesive receiver methods (`ChoralLinter` has `1` per `Linter`), passing `pkg/core/purity_test.go` and `coding-ontology/v1` checks cleanly.
