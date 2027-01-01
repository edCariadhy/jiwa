# 03c. Independent Test Plan & Fixtures — `core-ast-dynamics-directions-and-director-notes`

> **Epic:** `core-ast-dynamics-directions-and-director-notes` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 1)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Oracle)  
> **Authoritative Upstream Contract:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:expressive-directions-and-director-notes`)  
> **Bounded Domain:** `score-core` (`dev_needed: true`, `fe_needed: false`)  
> **Information Asymmetry Attestation:** Authored strictly from `02b-epic-prd.md` and `AGENTS.md` without reading any implementation files in `pkg/`, `cmd/`, `internal/adapters/*`, or `src/*`.

---

## 1. Test Baseline Fixture Conventions

All fixture cases below operate on a deterministic minimal score fixture (`BASE_SCORE`) with the following IDs unless a case explicitly overrides them:

| Symbol | Value | Role |
| :--- | :--- | :--- |
| `m1`, `m2` | `MeasureID` | Bar 1 and Bar 2 in `MeasureMap` |
| `p1`, `p2` | `PartID` | Part 1 (Soprano) and Part 2 (Alto) |
| `st1` | `StaffID` | Staff belonging to `p1` |
| `ev1`, `ev2` | `EventID` | Notes in `m1` on `st1` (beat 1, beat 2) |
| `ev_m2` | `EventID` | Note in `m2` on `st1` |
| `ev_rest` | `EventID` | Rest event in `m1` on `st1` |
| `ev_grace` | `EventID` | Grace note in `m1` on `st1` |
| `dyn_1` | `SpanID` | Pre-existing `SpanDynamic` on `(st1, ev1)` where needed |
| `dir_1` | `SpanID` | Pre-existing `SpanDirection` on `(st1, ev1)` where needed |
| `dn_1` | `NoteID` | Pre-existing `DirectorNote` on `m1` where needed |

### Canonical Verification Oracle Commands (for `SEiT`)

```bash
# Oracle 1: Full pure-Go core and CLI test suite with race detector
go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/...

# Oracle 2: Targeted AST, DSL, MusicXML warning-matrix, and purity suites
go test -race -count=1 ./pkg/core/score/... ./pkg/core/dsl/... ./pkg/core/musicxml/... ./pkg/core -run 'TestStaticCorePurity'

# Oracle 3: Ontology conformance check (docs/ontology.cue must remain unmodified)
bizwf ontology check

# Oracle 4: Frozen goal oracle (>= 3/11 checks, BIZWF_ORACLE_METRIC >= 27.27)
./scripts/goal-expressive-directions-oracle.sh

# Oracle 5: Static forbidden float-token scan (mirrors oracle Trap #3: includes strings & block comments)
! grep -rnE '\bfloat(32|64)\b' pkg/core/measure pkg/core/note pkg/core/score pkg/core/lint pkg/core/dsl pkg/core/musicxml --include='*.go' --exclude='*_test.go'
```

---

## 2. Acceptance Criteria Coverage Matrix (`AC-1` – `AC-12`)

| AC | Story | Primary Fixture Section | Verification Oracle(s) |
| :--- | :---: | :--- | :--- |
| `AC-1` | US-1 | Section 3.1 (13 Dynamics & Pure-Integer Helpers) | Oracle 1, Oracle 2, Oracle 4 (`check:ast-expanded-dynamics-and-replace`) |
| `AC-2` | US-1 | Section 3.2 (`SetDynamic` Command & Undo/Redo) | Oracle 1, Oracle 2, Oracle 4 (`check:ast-expanded-dynamics-and-replace`) |
| `AC-3` | US-2 | Section 3.3 (`SpanDirection` Codec, Validation & Co-Location) | Oracle 1, Oracle 2, Oracle 4 (`check:ast-directions-and-director-notes`) |
| `AC-4` | US-2 | Section 3.4 (`UpsertDirection` & `RemoveSpan` Lifecycle) | Oracle 1, Oracle 2, Oracle 4 (`check:ast-directions-and-director-notes`) |
| `AC-5` | US-3 | Section 3.5 (`DirectorNote` Schema & JSON Compatibility) | Oracle 1, Oracle 2, Oracle 4 (`check:ast-directions-and-director-notes`) |
| `AC-6` | US-3 | Section 3.6 (`UpsertDirectorNote` & `RemoveDirectorNote`) | Oracle 1, Oracle 2, Oracle 4 (`check:ast-directions-and-director-notes`) |
| `AC-7` | US-3 | Section 3.7 (`UniqueIDSpec` & `DirectorNotesSpec`) | Oracle 1, Oracle 2, Oracle 4 (`check:ast-directions-and-director-notes`) |
| `AC-8` | US-4 | Section 3.8 (Auto-Pruning & Undo/Redo on Structural Edits) | Oracle 1, Oracle 2, Oracle 4 (`check:ast-directions-and-director-notes`) |
| `AC-9` | US-4 | Section 3.9 (Deep-Copy, `Delta` Projection & `BatchCommand` Guard) | Oracle 1, Oracle 2 |
| `AC-10` | US-5 | Section 3.10 (Mini-DSL Expanded Dynamics & Legacy Tests) | Oracle 1, Oracle 2 |
| `AC-11` | US-5 | Section 3.11 (Purity, Zero Floats, Ontology & Protected Paths) | Oracle 1, Oracle 2, Oracle 3, Oracle 4 (`check:corpus-and-ontology-zero-regression`), Oracle 5 |
| `AC-12` | US-5 | Section 3.12 (CLI Parity & Frozen Goal Oracle Gate) | Oracle 1, Oracle 4 |

---

## 3. Detailed Test Fixtures & Mutant-Killing Cases

### 3.1 `AC-1` — 13 Canonical Dynamics & Pure-Integer Helpers (`US-1`)

#### Deterministic Input & Expected Output Matrix

| Token (`DynamicLevel`) | `IsValid()` | `Velocity()` | `IsAccent()` | `IsSustaining()` | `SettleLevel()` | `ResolveAttackVelocity(54)` | `ResolveAttackVelocity(90)` | `ResolveAttackVelocity(110)` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `"ppp"` | `true` | `26` | `false` | `true` | `("ppp", true)` | `26` | `26` | `26` |
| `"pp"` | `true` | `38` | `false` | `true` | `("pp", true)` | `38` | `38` | `38` |
| `"p"` | `true` | `54` | `false` | `true` | `("p", true)` | `54` | `54` | `54` |
| `"mp"` | `true` | `70` | `false` | `true` | `("mp", true)` | `70` | `70` | `70` |
| `"mf"` | `true` | `86` | `false` | `true` | `("mf", true)` | `86` | `86` | `86` |
| `"f"` | `true` | `102` | `false` | `true` | `("f", true)` | `102` | `102` | `102` |
| `"ff"` | `true` | `116` | `false` | `true` | `("ff", true)` | `116` | `116` | `116` |
| `"fff"` | `true` | `124` | `false` | `true` | `("fff", true)` | `124` | `124` | `124` |
| `"sfz"` | `true` | `114` | `true` | `false` | `("", false)` | `114` | `118` | `127` |
| `"sf"` | `true` | `114` | `true` | `false` | `("", false)` | `114` | `118` | `127` |
| `"fz"` | `true` | `114` | `true` | `false` | `("", false)` | `114` | `118` | `127` |
| `"fp"` | `true` | `108` | `true` | `false` | `("p", true)` | `108` | `112` | `127` |
| `"sfp"` | `true` | `108` | `true` | `false` | `("p", true)` | `108` | `112` | `127` |

*Exact math check:*
- `sfz`/`sf`/`fz`: `clamp(max(activeVel + 28, 114), 1, 127)` → `54+28=82 < 114 → 114`; `90+28=118`; `110+28=138 → 127`.
- `fp`/`sfp`: `clamp(max(activeVel + 22, 108), 1, 127)` → `54+22=76 < 108 → 108`; `90+22=112`; `110+22=132 → 127`.

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Input | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC1-B1` | `""`, `"ultra-loud"`, `"rfz"`, `"pppp"`, `"SFZ"` | `IsValid() == false`, `Velocity() == 86`, `IsAccent() == false`, `IsSustaining() == false`, `SettleLevel() == ("", false)` | Missing case-sensitivity or falling back to `true` in default switch branch |
| `AC1-B2` | `ResolveAttackVelocity(86)` on `sfz`, `sf`, `fz` | `114` (`86+28=114`) | Off-by-one `+27` / `+29` or wrong floor `108` |
| `AC1-B3` | `ResolveAttackVelocity(86)` on `fp`, `sfp` | `108` (`86+22=108`) | Mixing `sfz` offset (`+28`) with `fp` offset (`+22`) |
| `AC1-B4` | `ResolveAttackVelocity(87)` on `sfz`, `fp` | `sfz -> 115`, `fp -> 109` | Returning constant velocity instead of computing `max(activeVel + delta, floor)` |
| `AC1-B5` | `ResolveAttackVelocity(127)` on `sfz`, `fp` | `127` (not `155` or `149`) | Missing upper clamp at `127` |
| `AC1-B6` | `SettleLevel()` on `fp`, `sfp` vs `sfz`, `sf`, `fz` | `fp`/`sfp` → `("p", true)`; `sfz`/`sf`/`fz` → `("", false)` | Treating all accents as latching to `p` or none as latching |
| `AC1-B7` | `ResolveAttackVelocity(-50)` on `sfz`, `fp` | `sfz -> 114`, `fp -> 108` | Failing floor or lower clamp at `1` |

**Oracle:** `go test -race -count=1 ./pkg/core/score/...` and `./scripts/goal-expressive-directions-oracle.sh`.

---

### 3.2 `AC-2` — `SetDynamic` Insert, Replace, Clear, No-Op & Undo/Redo (`US-1`)

#### Deterministic Input Payloads & Expected Outputs

1. **Insert new dynamic on `(st1, ev1)`:**
   ```json
   {"type":"SetDynamic","staffId":"st1","startEventId":"ev1","level":"ppp"}
   ```
   - Expected: `err == nil`, `changed == true`, `createdId` starts with `"dyn_"` and matches the appended `SpanDynamic` ID, `NextID` incremented by 1, `Score.Spans` contains `{kind:"dynamic", staffId:"st1", startEventId:"ev1", level:"ppp"}`, `Patch.SpansChanged == true`, `Patch.StructureChanged == false`, `affected == ["m1"]`.

2. **Atomic replace in-place on `(st1, ev1)`:**
   ```json
   {"type":"SetDynamic","staffId":"st1","startEventId":"ev1","level":"sfz"}
   ```
   - Expected: `err == nil`, `changed == true`, `createdId == ""`, existing `SpanID` preserved byte-identically, `NextID` unchanged (no ID burn), still exactly **1** `SpanDynamic` on `(st1, ev1)` with `level: "sfz"`. No duplicate-dynamic error.

3. **No-op replace with identical level:**
   ```json
   {"type":"SetDynamic","staffId":"st1","startEventId":"ev1","level":"sfz"}
   ```
   - Expected: `err == nil`, `changed == false`, `createdId == ""`, `NextID` unchanged.

4. **Clear existing dynamic with explicit JSON `null`:**
   ```json
   {"type":"SetDynamic","staffId":"st1","startEventId":"ev1","level":null}
   ```
   - Expected: `err == nil`, `changed == true`, `createdId == ""`, `SpanDynamic` removed from `(st1, ev1)`.

5. **Clear absent dynamic on `(st1, ev2)`:**
   ```json
   {"type":"SetDynamic","staffId":"st1","startEventId":"ev2","level":null}
   ```
   - Expected: `err == nil`, `changed == false`, `createdId == ""`.

6. **Undo / Redo byte-exactness:**
   - Sequence: insert `ppp` → replace `sfz` → clear `null`.
   - Undo #1 restores `sfz` with original `dyn_*` ID (byte-identical JSON to post-step-2).
   - Undo #2 restores `ppp` with same `dyn_*` ID (byte-identical JSON to post-step-1).
   - Undo #3 removes dynamic (byte-identical JSON to `BASE_SCORE`).
   - Redo #1/#2/#3 replay each state byte-identically.

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Input JSON | Expected Error | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC2-B1` | `{"type":"SetDynamic","staffId":"st1","startEventId":"ev1","level":""}` | `ErrInvalidSpan` | Conflating empty string `""` with JSON `null` (`omitempty` instead of `*DynamicLevel`) |
| `AC2-B2` | `{"type":"SetDynamic","staffId":"st1","startEventId":"ev1","level":"ultra-loud"}` | `ErrInvalidSpan` | Skipping `Level.IsValid()` check on non-nil pointer |
| `AC2-B3` | `{"type":"SetDynamic","staffId":"st1","startEventId":"ev_missing","level":"f"}` | `ErrInvalidTarget` | Skipping event existence check on target `StaffID` |
| `AC2-B4` | `{"type":"SetDynamic","staffId":"st_missing","startEventId":"ev1","level":"f"}` | `ErrInvalidTarget` | Skipping `StaffID` validation |
| `AC2-B5` | `{"type":"SetDynamic","staffId":"","startEventId":"ev1","level":"f"}` | `ErrInvalidTarget` | Accepting empty `StaffID` |
| `AC2-B6` | `{"type":"SetDynamic","staffId":"st1","startEventId":"","level":"f"}` | `ErrInvalidTarget` | Accepting empty `StartEventID` |
| `AC2-B7` | Re-marshal `SetDynamic{Level: nil}` via `json.Marshal` | Output JSON explicitly contains `"level":null` (not omitted) | Accidentally adding `omitempty` to `Level *DynamicLevel` |

**Oracle:** `go test -race -count=1 ./pkg/core/score/...` and `./scripts/goal-expressive-directions-oracle.sh`.

---

### 3.3 `AC-3` — `SpanDirection` Serialization, Validation & Co-Location (`US-2`)

#### Deterministic Input & Expected Output Fixtures

1. **JSON serialization without `voiceSlot`:**
   Input `SpanDirection`:
   ```go
   Span{
       SpanID: "dir_1", Kind: SpanDirection, StaffID: "st1", StartEventID: "ev1",
       Category: DirectionTechnique, Text: "pizz.", Placement: DirectionAbove,
   }
   ```
   Expected JSON:
   ```json
   {"spanId":"dir_1","kind":"direction","staffId":"st1","startEventId":"ev1","category":"technique","text":"pizz.","placement":"above"}
   ```
   - Assert key `"voiceSlot"` is **absent**.
   - Assert existing `SpanTie`, `SpanSlur`, `SpanDynamic`, and `SpanHairpin` JSON outputs remain **byte-identical** to baseline fixtures (no `"category"`, `"text"`, or `"placement"` keys emitted).

2. **Default placement mapping (`Category.DefaultPlacement()` / `Span.EffectivePlacement()`):**
   - `technique` → `"above"`
   - `tempo` → `"above"`
   - `rehearsal` → `"above"`
   - `expression` → `"below"`

3. **Co-location & rest/grace anchoring:**
   - Attach four `SpanDirection`s (`dir_1`: `"pizz."` / `technique`, `dir_2`: `"dolce"` / `expression`, `dir_3`: `"rit."` / `tempo`, `dir_4`: `"A"` / `rehearsal`) all on `(st1, ev1)`.
   - Attach `dir_5` (`"caesura"` / `tempo`) on `(st1, ev_rest)` and `dir_6` (`"leggiero"` / `expression`) on `(st1, ev_grace)`.
   - Expected: `Score.Validate() == nil`, `reconcileSpans()` keeps all 6 spans intact.

4. **Orphan pruning:**
   - Delete `ev_rest` (or construct a score with a `SpanDirection` whose `StartEventID` does not exist).
   - Expected: `reconcileSpans()` removes only the orphaned direction, preserving all co-located valid directions on `ev1`.

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Input Case | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC3-B1` | `SpanDirection` with `Category: "mood"` (invalid) | `ErrInvalidSpan` | Missing `DirectionCategory.IsValid()` check |
| `AC3-B2` | `SpanDirection` with `Text: ""` or `"   \t\n  "` | `ErrInvalidSpan` | Checking `len(Text) == 0` without `strings.TrimSpace` |
| `AC3-B3` | `SpanDirection` with trimmed 120 multi-byte runes (`strings.Repeat("é", 120)`, 240 bytes) | Valid (`err == nil`) | Measuring UTF-8 byte length instead of `utf8.RuneCountInString` |
| `AC3-B4` | `SpanDirection` with trimmed 121 multi-byte runes (`strings.Repeat("é", 121)`) | `ErrInvalidSpan` | Off-by-one `> 121` instead of `> 120` |
| `AC3-B5` | `SpanDirection` with `Placement: "middle"` | `ErrInvalidSpan` | Accepting arbitrary placement strings |
| `AC3-B6` | `SpanDirection` with `Placement: ""` in `Span.Validate()` | Valid (`err == nil`); `EffectivePlacement()` returns category default | Over-rejecting empty placement inside `Span.Validate()` |
| `AC3-B7` | `SpanDirection` with any of `EndEventID`, `TiePitch`, `Level`, `Direction` set | `ErrInvalidSpan` | Missing forbidden-field checks on `SpanDirection` |
| `AC3-B8` | Non-direction span (`SpanDynamic`, `SpanTie`, `SpanSlur`, `SpanHairpin`) with `Category`, `Text`, or `Placement` set | `ErrInvalidSpan` | Missing guard rejecting direction fields on non-direction spans |
| `AC3-B9` | `SpanDirection` whose `SpanID` has prefix `"dyn_"` instead of `"dir_"` | Validation fails | Missing `case SpanDirection: return PrefixDirection` in `Span.Prefix()` |

**Oracle:** `go test -race -count=1 ./pkg/core/score/...` and `./scripts/goal-expressive-directions-oracle.sh`.

---

### 3.4 `AC-4` — `UpsertDirection` & `RemoveSpan` Lifecycle (`US-2`)

#### Deterministic Input Payloads & Expected Outputs

1. **Insert with omitted `placement` and padded `text`:**
   ```json
   {"type":"UpsertDirection","staffId":"st1","startEventId":"ev1","category":"technique","text":"  pizz.  "}
   ```
   - Expected: `err == nil`, `changed == true`, `createdId` starts with `"dir_"`, stored `Text == "pizz."`, stored `Placement == "above"`.

2. **Insert `expression` with omitted `placement`:**
   ```json
   {"type":"UpsertDirection","staffId":"st1","startEventId":"ev1","category":"expression","text":"dolce"}
   ```
   - Expected: `err == nil`, `changed == true`, `createdId` starts with `"dir_"`, stored `Placement == "below"`. Both directions coexist on `(st1, ev1)`.

3. **In-place update preserving `spanId`:**
   ```json
   {"type":"UpsertDirection","spanId":"dir_1","staffId":"st1","startEventId":"ev1","category":"technique","text":"arco","placement":"below"}
   ```
   - Expected: `err == nil`, `changed == true`, `createdId == ""`, `SpanID` remains `"dir_1"`, `NextID` unchanged, `Text == "arco"`, `Placement == "below"`.

4. **Move direction to a different event in `m2`:**
   ```json
   {"type":"UpsertDirection","spanId":"dir_1","staffId":"st1","startEventId":"ev_m2","category":"technique","text":"arco","placement":"below"}
   ```
   - Expected: `err == nil`, `changed == true`, `affected` includes both prior (`m1`) and target (`m2`) measure IDs.

5. **No-op update (normalized equality):**
   ```json
   {"type":"UpsertDirection","spanId":"dir_1","staffId":"st1","startEventId":"ev_m2","category":"technique","text":"  arco  ","placement":"below"}
   ```
   - Expected: `err == nil`, `changed == false`.

6. **Delete via `RemoveSpan` + Undo/Redo:**
   ```json
   {"type":"RemoveSpan","spanId":"dir_1"}
   ```
   - Expected: `dir_1` removed, Undo restores `dir_1` byte-identically, Redo removes it again.

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Input | Expected Error | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC4-B1` | `UpsertDirection` with unknown `spanId: "dir_999"` | `ErrInvalidTarget` | Silently inserting a new span when `spanId` is not found |
| `AC4-B2` | `UpsertDirection` with `spanId: "dyn_1"` (a `SpanDynamic`) | `ErrInvalidTarget` | Allowing `UpsertDirection` to overwrite a non-direction span |
| `AC4-B3` | `UpsertDirection` with `startEventId: "ev_missing"` | `ErrInvalidTarget` | Missing target event check |
| `AC4-B4` | `UpsertDirection` with `category: "tempo"`, `text: "   "` | `ErrInvalidSpan` | Missing trim/non-empty validation |
| `AC4-B5` | `UpsertDirection` with `text` = 121 trimmed runes | `ErrInvalidSpan` | Missing max-rune check in command validation |
| `AC4-B6` | `UpsertDirection` with `placement: "left"` | `ErrInvalidSpan` | Missing placement validation |
| `AC4-B7` | `AddSpan` with `SpanDirection{Text: "  rit.  ", Placement: ""}` | Normalized to `Text: "rit."`, `Placement: "above"` | Calling `Normalize()` only in `UpsertDirection` and forgetting `applyAddSpan` |

**Oracle:** `go test -race -count=1 ./pkg/core/score/...` and `./scripts/goal-expressive-directions-oracle.sh`.

---

### 3.5 `AC-5` — `DirectorNote` Schema & Backward-Compatible JSON (`US-3`)

#### Deterministic Input & Expected Output Fixtures

1. **Empty `DirectorNotes` omission:**
   - Serialize `BASE_SCORE` with `DirectorNotes == nil` or empty slice.
   - Expected: JSON output contains **no** `"directorNotes"` key (byte-identical to baseline `.jiwa.json` fixtures).

2. **Round-trip bar-wide and part-scoped notes:**
   ```json
   "directorNotes": [
     {"noteId":"dn_1","measureId":"m1","text":"Breathe together before bar 2"},
     {"noteId":"dn_2","measureId":"m2","partId":"p1","text":"Soprano watch F# tuning"}
   ]
   ```
   - Expected: Unmarshal → Marshal preserves `dn_1` without `"partId"` key and `dn_2` with `"partId":"p1"`.

3. **Multi-byte Unicode length boundary:**
   - `strings.Repeat("♪", 280)` (280 runes, 840 UTF-8 bytes) → `Validate() == nil`.
   - `strings.Repeat("♪", 281)` (281 runes) → `Validate()` returns `ErrInvalidScore`.

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Input | Expected Output | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC5-B1` | `DirectorNote{Text: ""}` or `"   \n\t "` | Error (`ErrInvalidScore`) | Missing blank/trimmed check |
| `AC5-B2` | `DirectorNote{Text: "  " + strings.Repeat("a", 280) + "  "}` | Valid after `Normalize()`, trimmed to 280 runes | Validating length before trimming whitespace |
| `AC5-B3` | `DirectorNote{Text: strings.Repeat("é", 281)}` | Error (`ErrInvalidScore`) | Wrong ceiling (`281` or byte length) |
| `AC5-B4` | `Score{DirectorNotes: []DirectorNote{}}` | `"directorNotes"` omitted in JSON | Missing `omitempty` or non-nil empty slice leak |

**Oracle:** `go test -race -count=1 ./pkg/core/score/...` and `./scripts/goal-expressive-directions-oracle.sh`.

---

### 3.6 `AC-6` — `UpsertDirectorNote` & `RemoveDirectorNote` Commands (`US-3`)

#### Deterministic Input Payloads & Expected Outputs

1. **Insert bar-wide note:**
   ```json
   {"type":"UpsertDirectorNote","measureId":"m1","text":"  Breathe together before bar 2  "}
   ```
   - Expected: `err == nil`, `changed == true`, `createdId` starts with `"dn_"`, stored `Text == "Breathe together before bar 2"`, `PartID == ""`.

2. **Insert part-scoped note:**
   ```json
   {"type":"UpsertDirectorNote","measureId":"m2","partId":"p1","text":"Soprano watch F# tuning"}
   ```
   - Expected: `err == nil`, `changed == true`, `createdId` starts with `"dn_"`, stored `PartID == "p1"`.

3. **In-place update promoting part-scoped note to bar-wide (`partId: ""`) and moving measure:**
   ```json
   {"type":"UpsertDirectorNote","noteId":"dn_2","measureId":"m1","partId":"","text":"All watch F# tuning"}
   ```
   - Expected: `err == nil`, `changed == true`, `createdId == ""`, `NoteID` preserved as `"dn_2"`, `MeasureID == "m1"`, `PartID == ""`, `Text == "All watch F# tuning"`.

4. **No-op update:**
   - Re-apply identical command (or with extra surrounding spaces on `text`).
   - Expected: `err == nil`, `changed == false`.

5. **Remove last note normalizes slice to `nil`:**
   ```json
   {"type":"RemoveDirectorNote","noteId":"dn_1"}
   ```
   - Expected: `err == nil`, `changed == true`; after removing the last remaining note, `Score.DirectorNotes == nil` and JSON omits `"directorNotes"`.

#### Boundary / Invariant Violation Cases (Mutant Killers)

| Case ID | Input | Expected Error | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC6-B1` | `UpsertDirectorNote` with `noteId: "dn_missing"` | `ErrInvalidTarget` | Inserting instead of rejecting unknown `noteId` |
| `AC6-B2` | `UpsertDirectorNote` with `noteId: "dir_1"` (wrong prefix) | `ErrInvalidTarget` | Missing `"dn"` prefix check on `noteId` |
| `AC6-B3` | `UpsertDirectorNote` with `measureId: "m_missing"` | `ErrInvalidTarget` | Skipping live `MeasureID` check |
| `AC6-B4` | `UpsertDirectorNote` with `partId: "p_missing"` | `ErrInvalidTarget` | Skipping live `PartID` check when non-empty |
| `AC6-B5` | `UpsertDirectorNote` with `text: "   "` or 281 trimmed runes | `ErrInvalidScore` | Missing text validation in command |
| `AC6-B6` | `RemoveDirectorNote` with `noteId: "dn_missing"` | `ErrInvalidTarget` | Silently no-oping on missing `noteId` |
| `AC6-B7` | `UpsertDirectorNote` clearing `partId` (`""`) on an existing part-scoped note | `PartID` becomes `""` | Partial merge preserving old `PartID` instead of full replacement |

**Oracle:** `go test -race -count=1 ./pkg/core/score/...` and `./scripts/goal-expressive-directions-oracle.sh`.

---

### 3.7 `AC-7` — `UniqueIDSpec` & `DirectorNotesSpec` Enforcement (`US-3`)

#### Boundary / Invariant Violation Cases (Mutant Killers)

Construct mutated `Score` values directly and call `Score.Validate()`:

| Case ID | Mutation | Expected Error | Mutant Killed |
| :--- | :--- | :--- | :--- |
| `AC7-B1` | `DirectorNote.NoteID == ""` | Error (`ErrInvalidScore` / ID error) | `UniqueIDSpec` skipping `DirectorNotes` |
| `AC7-B2` | `DirectorNote.NoteID == "dyn_1"` (non-`"dn"` prefix) | Error | Missing `"dn"` prefix check |
| `AC7-B3` | `DirectorNote.NoteID == "dn_bad id!"` (malformed syntax) | Error | Missing ID syntax check |
| `AC7-B4` | Duplicate `NoteID` across two `DirectorNotes` or colliding with a `SpanID`/`EventID` | Error | Separate ID namespace instead of global uniqueness |
| `AC7-B5` | `NoteID` numeric suffix `>= Score.NextID` | Error | Missing `< NextID` bound check |
| `AC7-B6` | `DirectorNote.MeasureID == "m_deleted"` | `ErrInvalidScore` | `DirectorNotesSpec` not registered or not checking `MeasureMap` |
| `AC7-B7` | `DirectorNote.PartID == "p_deleted"` | `ErrInvalidScore` | `DirectorNotesSpec` skipping non-empty `PartID` check |
| `AC7-B8` | `DirectorNote.Text == ""` or `strings.Repeat("x", 281)` | `ErrInvalidScore` | `DirectorNotesSpec` not calling `dn.Validate()` |

**Oracle:** `go test -race -count=1 ./pkg/core/score/...`.

---

### 3.8 `AC-8` — Auto-Pruning & Byte-Exact Undo/Redo Across Structural Edits (`US-4`)

#### Deterministic Scenario Fixtures

1. **`DeleteMeasure` auto-pruning + Undo/Redo:**
   - Setup: `m1` has bar-wide note `dn_1`; `m2` has Soprano-scoped note `dn_2` (`partId: "p1"`).
   - Snapshot JSON as `BEFORE`.
   - Execute `DeleteMeasure{MeasureID: "m2"}`.
   - Expected:
     - `dn_2` is pruned automatically; `dn_1` remains intact.
     - `Score.Validate() == nil` immediately after `DeleteMeasure`.
     - Single `Undo` restores **both** `m2` and `dn_2` with JSON **byte-identical** to `BEFORE`.
     - Single `Redo` deletes `m2` and prunes `dn_2` again (`Validate() == nil`).

2. **`RemovePart` auto-pruning + Undo/Redo:**
   - Setup: `m1` has bar-wide note `dn_1` and part-scoped note `dn_2` (`partId: "p2"`).
   - Snapshot JSON as `BEFORE`.
   - Execute `RemovePart{PartID: "p2"}`.
   - Expected:
     - `dn_2` is pruned automatically; `dn_1` (bar-wide) remains intact.
     - `Score.Validate() == nil` immediately.
     - Single `Undo` restores `p2` and `dn_2` with JSON **byte-identical** to `BEFORE`.
     - Single `Redo` removes `p2` and prunes `dn_2` again.

#### Mutant Killed
- Placing `if p.DirectorNotesChanged` **after** `if p.StructureChanged { return next }` in `Patch.ApplyForward()` or `Patch.ApplyReverse()` leaves `dn_2` missing on Undo of `DeleteMeasure`/`RemovePart`.
- Forgetting to run `reconcileDirectorNotes()` inside `Score.Apply()` leaves dangling references causing `Score.Validate()` to fail.

**Oracle:** `go test -race -count=1 ./pkg/core/score/...` and `./scripts/goal-expressive-directions-oracle.sh`.

---

### 3.9 `AC-9` — Deep-Copy Isolation, `Delta` Projection & `BatchCommand` Reset Guard (`US-4`)

#### Deterministic Scenario Fixtures

1. **Deep-copy isolation across unrelated edits:**
   - Setup: score with `dn_1` on `m1`. Clone via `Score.Clone()` and also execute unrelated edits (`PutEvent`, `SetTempo`).
   - Mutate `clone.DirectorNotes[0].Text = "mutated"`.
   - Expected: original `Score.DirectorNotes[0].Text` is **unchanged** (no slice backing-array aliasing); `PutEvent` and `SetTempo` preserve `dn_1` untouched.

2. **`Patch.ToDelta()` projection:**
   - On `UpsertDirectorNote` / `RemoveDirectorNote` / `DeleteMeasure` (when notes pruned): `Delta.DirectorNotesChanged == true` and `Delta.DirectorNotes` equals post-edit snapshot (nil/omitted when all notes removed).
   - On unrelated edit (`PutEvent`, `SetTempo`): `Delta.DirectorNotesChanged == false` and JSON omits both `"directorNotesChanged"` and `"directorNotes"`.

3. **`BatchCommand` stale-patch reset guard (Trap #1):**
   - Execute a single `BatchCommand` containing:
     1. `UpsertDirectorNote{MeasureID: "m2", Text: "temp note"}`
     2. `DeleteMeasure{MeasureID: "m2"}`
   - Expected:
     - After batch apply, `m2` and the temp note are both absent; `Score.Validate() == nil`.
     - `Patch.DirectorNotesChanged == false` (stale pre-reconcile snapshot cleared because post-reconcile `DirectorNotes` equals `before`).
     - Same assertion for a `BatchCommand` that adds a `SpanDirection` on `ev_m2` and then runs `DeleteMeasure{MeasureID: "m2"}` (`Patch.SpansChanged == false`).
     - Undo followed by Redo leaves zero dangling `DirectorNote` or `SpanDirection` entries; `Score.Validate() == nil`.

**Oracle:** `go test -race -count=1 ./pkg/core/score/...`.

---

### 3.10 `AC-10` — Mini-DSL Expanded Dynamics & Updated Legacy Tests (`US-5`)

#### Deterministic Input & Expected Output Matrix

| Input DSL | Expected Result |
| :--- | :--- |
| `"@sfz c4:4"` | Emits `SetDynamicCommand` with non-nil `Level = DynSFZ` |
| `"@SFZ c4:4"` | Emits `SetDynamicCommand` with non-nil `Level = DynSFZ` (case-insensitive) |
| `"@fp c4:4"` | Emits `SetDynamicCommand` with non-nil `Level = DynFP` |
| `"@ppp c4:4"` | Emits `SetDynamicCommand` with non-nil `Level = DynPPP` |
| `"@fff c4:4"` | Emits `SetDynamicCommand` with non-nil `Level = DynFFF` |
| `"@ppp c4:4 @fff d4:4"` | Two distinct `SetDynamicCommand`s with `DynPPP` and `DynFFF` (kills pointer-aliasing bug if `pendingDyn` address reused!) |
| `"@ultra c4:4"` | Returns `SyntaxError` referencing `@ultra` |
| `"@rfz c4:4"` | Returns `SyntaxError` referencing `@rfz` |

#### Mandatory Legacy Test Updates
- `pkg/core/dsl/dsl_test.go:151`: replaces invalid-token case `"@fff c4:4"` with a genuinely invalid token (`"@ultra c4:4"` and `"@rfz c4:4"`).
- `pkg/core/musicxml/codec_test.go:86`: replaces `<sfz/>` with `<rfz/>` so `WarnDynamicCoerced` remains exercised while production `pkg/core/musicxml/*.go` remains unmodified.

**Oracle:** `go test -race -count=1 ./pkg/core/dsl/... ./pkg/core/musicxml/...`.

---

### 3.11 `AC-11` — Core Purity, Zero Floats, Ontology & Protected Paths (`US-5`)

| Check | Assertion |
| :--- | :--- |
| Purity suite | `TestStaticCorePurity` passes (stdlib only, zero external imports, `<= 4` interface methods) |
| Zero floats (Trap #3) | Zero occurrences of `\bfloat32\b` or `\bfloat64\b` in non-test `pkg/core/{measure,note,score,lint,dsl,musicxml}/*.go`, **including string literals and `/* */` block comments** |
| Race detector | `go test -race -count=1 ./pkg/core/... ./cmd/jiwa-cli/...` exits `0` with zero races |
| Ontology check | `bizwf ontology check` exits `0` with `docs/ontology.cue` unmodified |
| Protected paths | `git diff --name-only` contains **none** of: `docs/ontology.cue`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, or production `pkg/core/musicxml/*.go` |

**Oracle:** Oracles 1, 2, 3, 4, and 5 from Section 1.

---

### 3.12 `AC-12` — CLI Parity & Frozen Goal Oracle Gate (`US-5`)

#### CLI Integration Test Matrix (`cmd/jiwa-cli/main_test.go`)
1. `replay` + `validate` for a command log containing all 13 dynamics (`ppp..fff`, `sfz..sfp`), `SetDynamic` replace & `level: null` clear, `UpsertDirection` (insert + in-place update + co-location), `RemoveSpan`, `UpsertDirectorNote` (bar-wide + part-scoped + in-place update), `RemoveDirectorNote`, and `DeleteMeasure` pruning.
2. `undo` and `redo` across the same log produce byte-identical score JSON.
3. Negative CLI cases (`SetDynamic` with `"ultra-loud"`, `UpsertDirection` with blank text, `UpsertDirectorNote` with missing `measureId`) exit non-zero and surface typed `DomainError` codes (`ErrInvalidSpan` / `ErrInvalidTarget`).

#### Frozen Goal Oracle Gate
Run `./scripts/goal-expressive-directions-oracle.sh` and assert:
- `check:ast-expanded-dynamics-and-replace`: **PASS**
- `check:ast-directions-and-director-notes`: **PASS**
- `check:corpus-and-ontology-zero-regression`: **PASS**
- Total score: **`>= 3/11`** checks passing, **`BIZWF_ORACLE_METRIC >= 27.27`**

**Oracle:** `go test -race -count=1 ./cmd/jiwa-cli/...` and `./scripts/goal-expressive-directions-oracle.sh`.
