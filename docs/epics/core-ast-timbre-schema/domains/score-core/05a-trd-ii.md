# 05a. TRD II — Domain & Essential Complexity Design (`score-core`)

> **Epic:** `core-ast-timbre-schema` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 1)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Upstream Human Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:customizable-playback-timbre`), `02b-epic-prd.md` (`approved_by: goal-charter:customizable-playback-timbre`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:customizable-playback-timbre`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`score-core`)  
> **State Diagram:** `state_diagram_needed: false` *(pure single-step reducer `(Score, Command) -> (Score, Patch) | DomainError` adding declarative per-part timbre assignments, score-scoped custom presets, a 14-preset built-in catalog, and three atomic undoable commands; zero multi-stage lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — owns `score` [`pkg/core/score`, `allowed_imports: ["measure", "note"]`, `pure: true`], enforcing `INV-CORE-PURE` and `INV-RATIONAL-BEATS-SCORE`)  
> **Exclusive Write Scope:** `pkg/core/score/**`, `cmd/jiwa-cli/main_test.go`  
> **Frozen / Forbidden Paths:** `docs/ontology.cue`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/playback/**`, `pkg/core/musicxml/**`, `pkg/core/session/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/**`, `web/**`, `testdata/corpus/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Every part in a `jiwa` score is currently fixed to a static role sound because `pkg/core/score` lacks per-part timbre state, score-scoped custom presets, a canonical preset catalog, and undoable timbre commands. This design defines the pure-Go timbre value objects, fourteen curated built-in presets with bounded integer defaults, two-layer validation, and three atomic undoable commands with deep copy-on-write snapshot isolation. Existing `.jiwa.json` fixtures, `#s=1.` rehearsal links, and corpus benchmarks stay byte-compatible while downstream playback compilation, MusicXML round-tripping, and Web UI controls wait for Vertical Epics 2–4.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Reducer Scope** | `pkg/core/score/**` (stdlib-only, zero floats, zero `regexp`) + `cmd/jiwa-cli/main_test.go` |
| **Canonical AST Additions** | Optional `Part.Timbre *PartTimbre` (`omitempty`) and `Score.CustomTimbres []CustomTimbrePreset` (`omitempty`) |
| **Catalog & Resolution** | 14 built-in presets, 12 `PartRole` defaults, 3-layer `ResolvePartTimbre` helper |
| **Commands & Undo** | `SetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`, plus optional `AddPart.Timbre` |
| **Patch Ordering Invariant** | Apply `CustomTimbresChanged` strictly before `if p.StructureChanged { return next }` |
| **State Diagram** | `state_diagram_needed: false` (declarative AST values mutated atomically) |

---

## 1. First-Principles Domain Invariants

Before naming any CLI binary, WASM bridge, MusicXML tag, or Web Audio synth node, `score-core` is governed by **eight irreducible domain truths** enforced by a pure, copy-on-write state reducer:

```text
Apply:     Score_t x Command -> (Score_{t+1}, Patch, AffectedMeasureIDs, CreatedID) | DomainError
Undo/Redo: Patch.ApplyReverse(Score_{t+1}) == Score_t  AND  Patch.ApplyForward(Score_t) == Score_{t+1}
```

### 1.1 Irreducible Domain Truths

1. **Notation-Agnostic Optional Timbre Storage & Backward-Compatible JSON (`AC-1`):**
   - `Part.Timbre` (`*PartTimbre`, `json:"timbre,omitempty"`) and `Score.CustomTimbres` (`[]CustomTimbrePreset`, `json:"customTimbres,omitempty"`) are strictly optional metadata attached at part and score scope.
   - `Part.Timbre == nil` means "inherit the canonical built-in preset for `Part.Role`". Empty `Score.CustomTimbres` normalizes to `nil` so legacy `.jiwa.json` files and `#s=1.` (`JW1`) rehearsal links decode and re-encode with zero injected keys (`FIX-AC1-01..03`).
2. **Bounded Integer Shaping with Explicit-Zero Preservation (`AC-2`):**
   - All seven timbre shaping fields on `TimbreShape` use `*int` pointers (zero floating-point types anywhere in `pkg/core/score`):
     - `BrightnessPct` (`brightnessPct`): `0..100`
     - `AttackMs` (`attackMs`): `1..500`
     - `ReleaseMs` (`releaseMs`): `10..2000`
     - `VibratoDepthCents` (`vibratoDepthCents`): `0..50`
     - `VibratoRateTenthsHz` (`vibratoRateTenthsHz`): `0..100` (`0.0..10.0` Hz)
     - `WarmthPct` (`warmthPct`): `0..100`
     - `VowelMorphPct` (`vowelMorphPct`): `0..100`
   - `nil` means "inherit lower layer"; non-nil `0` is an explicit override (e.g., `vibratoDepthCents: 0` disables vibrato) and must never be dropped by `omitempty` (`FIX-AC2-02`).
   - `TimbreShape.IsEmpty()` is `true` iff `s == nil` or all seven pointers are `nil`. `Normalize()` collapses an empty shape to `nil` while deep-copying non-empty shapes. `Equal()` treats `nil` and all-nil `&TimbreShape{}` as equal (`FIX-AC2-03`), and treats `&TimbreShape{VibratoDepthCents: ptr(0)}` as unequal to `nil` (`FIX-AC2-04`).
3. **Single-Source 14-Preset Built-In Catalog, 12-Role Defaults & 3-Layer Resolution (`AC-3`, `AC-4`):**
   - Exactly 14 immutable built-in presets exist in canonical order (`choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`, `grand-piano`, `felt-piano`, `electric-piano`, `bowed-strings`, `pizzicato-strings`, `clarinet`, `flute`, `oboe`, `french-horn`, `pipe-organ`), each carrying `InstrumentFamily` in `{"vocal","piano","strings","woodwind","brass","organ"}`, GM `MIDIProgram` in `1..128`, and valid integer defaults (`FIX-AC3-01..02`).
   - `DefaultTimbrePresetForRole(role)` maps every one of the 12 `PartRole` values (plus unknown fallback) to a valid built-in `TimbrePresetID` (`FIX-AC3-03`).
   - `ResolvePartTimbre(part, customTimbres)` deterministically merges three layers: **Layer 1** built-in defaults -> **Layer 2** `CustomTimbrePreset.Shape` (when referencing `custom:<id>`) -> **Layer 3** `Part.Timbre.Shape`, honoring explicit `0` overrides at every layer and returning `ErrInvalidScore` on unknown or dangling references (`FIX-AC4-01..04`).
4. **ASCII Custom Preset Grammar, Non-Transitive Base & Uniqueness (`AC-7`):**
   - Custom preset slugs obey `^[a-z0-9][a-z0-9-]{0,39}$` verified via a hand-written ASCII byte loop (zero `regexp` import to protect WASM gzip budget; `FIX-AC7-01`).
   - `CustomTimbrePreset.Name` trims leading/trailing whitespace on command persist and must contain `1..80` Unicode runes (`utf8.RuneCountInString`) after trimming (`FIX-AC7-02`).
   - `BasePresetID` MUST be a built-in preset ID (`IsBuiltIn() == true`), strictly forbidding `custom:...` chains (`FIX-AC7-03`).
   - Custom preset IDs are unique within `Score.CustomTimbres` and are independent of `UniqueIDSpec` (`NodeID` monotonic counter; `FIX-AC7-05`).
5. **Two-Layer Validation Split (`AC-7`):**
   - `Part.Validate()` validates non-nil `Part.Timbre` locally (built-in membership or `custom:<valid-slug>` syntax -> `ErrInvalidScore`; shape bounds -> `ErrOutOfRange`).
   - Score-level `TimbreSpec` (appended after `HeaderSpec` in `scoreValidationSpec`) validates every `CustomTimbrePreset` (ID grammar, uniqueness, trimmed `Name`, built-in `BasePresetID`, shape bounds) and rejects any `Part.Timbre` referencing a `custom:<id>` absent from `Score.CustomTimbres` (`ErrInvalidScore`; `FIX-AC7-04`).
6. **Atomic Command Semantics, In-Place Upsert & Lossless Detachment (`AC-5`, `AC-6`):**
   - `SetPartTimbre`: validates `partId` (`ErrInvalidTarget`), normalizes `Timbre`, verifies `custom:<id>` exists (`ErrInvalidTarget`), no-ops if equal (`FIX-AC5-02`), and commits via `buildStructuralPatch` with empty `affected` measures (`FIX-AC5-01`).
   - `SaveCustomTimbre`: trims `Name`, normalizes `Shape`, updates existing ID in-place (preserving slice order) or appends new ID, no-ops if equal, and returns empty `createdID` (`""`; `FIX-AC6-01..02`).
   - `DeleteCustomTimbre`: rejects missing ID with `ErrInvalidTarget` (`FIX-AC6-04`), removes the preset (normalizing empty slice to `nil`), and atomically detaches every part referencing `custom:<id>` to `&PartTimbre{PresetID: deleted.BasePresetID, Shape: deleted.Shape.Merge(pt.Shape).Normalize()}` so `Score.Validate()` passes immediately with unchanged resolved acoustics; 1-step Undo restores both `Score.CustomTimbres` and every unmerged `custom:<id>` reference byte-identically (`FIX-AC6-03`).
   - Cross-command rules: `AddPartCommand` supports optional `Timbre *PartTimbre` validated against `Score.CustomTimbres` (`FIX-AC6-05`); `SetPartInstrumentCommand` leaves `Part.Timbre` untouched; `InitEnsemblePresetCommand` resets `CustomTimbres` to `nil` while recording `BeforeCustomTimbres` in its structural patch for lossless Undo (`FIX-AC6-06`).
7. **Deep Pointer Isolation & `Patch` Early-Return Ordering (`AC-8`):**
   - Every `*int` inside `TimbreShape` is cloned via fresh allocation (`cloneIntPtr`) in `TimbreShape.Clone()`, `Normalize()`, `Merge()`, `PartTimbre.Clone()`, `CustomTimbrePreset.Clone()`, `Part.Clone()`, `Score.Clone()`, and **`cloneScoreShallow()`** (`FIX-AC8-01..03`).
   - In both `Patch.ApplyForward` and `Patch.ApplyReverse` (`delta.go`), `if p.CustomTimbresChanged` executes **strictly before** `if p.StructureChanged { return next }` so `DeleteCustomTimbre`, `SaveCustomTimbre`, `BatchCommand`, and `InitEnsemblePreset` never drop `CustomTimbres` restoration (`FIX-AC8-04..05`).
   - `partsStructureEqual`, `buildStructuralPatch`, and `buildDiffPatch` (`apply_helpers.go`) account for `Part.Timbre.Equal` and `customTimbresEqual`.
8. **Stdlib-Only Purity, Zero Float Tokens, Zero `regexp` & Protected-Path Law (`AC-9`, `AC-10`):**
   - `pkg/core/score` stays 100% Go 1.27 stdlib + `{measure, note}` DAG imports only (`docs/ontology.cue`).
   - Non-test `pkg/core/score/*.go` files contain **zero** occurrences of the literal float type tokens (even in comments or string literals, because `scripts/goal-timbre-oracle.sh` and `FIX-AC9-01` scan literally) and **zero** `"regexp"` imports.
   - Zero new error codes in `errors.go`, zero edits to `jw1.go`, zero edits to protected paths, and every non-test Go file stays `<= 500` LOC.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Per-part timbre overrides and score-level custom presets are declarative AST values mutated through the existing single-step copy-on-write reducer (`Validate -> Guard -> CoW -> reconcileSpans + Validate -> Patch`) with zero multi-stage lifecycles.

---

## 2. Essential Complexity (Pure Domain Core — `pkg/core/score`)

### 2.1 File Layout & LOC Budget (`coding-ontology/v1` `<= 500` LOC)

#### New Pure-Go Timbre Modules (`pkg/core/score`)

| File | Responsibility | Est. LOC |
| :--- | :--- | :---: |
| `pkg/core/score/timbre.go` | `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, ASCII slug validator, bounds, `Clone`/`Equal`/`Normalize`/`Merge`/`Validate`, slice helpers | ~290 |
| `pkg/core/score/timbre_catalog.go` | `TimbrePresetSpec`, `ResolvedTimbre`, 14-preset catalog, `BuiltinTimbrePresets`, `LookupBuiltinTimbre`, `DefaultTimbrePresetForRole`, `ApplyShape`, `ResolvePartTimbre` | ~195 |
| `pkg/core/score/command_timbre.go` | `CmdSetPartTimbre`, `CmdSaveCustomTimbre`, `CmdDeleteCustomTimbre` + command structs (`CommandType`, `Validate`) | ~70 |
| `pkg/core/score/apply_timbre.go` | `findCustomTimbreIndex`, `applySetPartTimbre`, `applySaveCustomTimbre`, `applyDeleteCustomTimbre` | ~110 |

#### Surgical Extensions to Existing Files (`pkg/core/score` & `cmd/jiwa-cli`)

| File | Current -> Est. LOC | Exact Responsibility Delta |
| :--- | :---: | :--- |
| `pkg/core/score/score.go` | 318 -> ~322 | Add `CustomTimbres []CustomTimbrePreset` (`omitempty`) on `Score`; clone in `Score.Clone()` |
| `pkg/core/score/part.go` | 319 -> ~328 | Add `Timbre *PartTimbre` (`omitempty`) on `Part`; clone in `Part.Clone()`; validate in `Part.Validate()` |
| `pkg/core/score/validate.go` | 332 -> ~378 | Add `TimbreSpec` (`Specification[*Score]`) and append after `HeaderSpec` in `scoreValidationSpec` |
| `pkg/core/score/delta.go` | 353 -> ~372 | Add `CustomTimbresChanged`/`Before`/`After` on `Patch`; apply before `StructureChanged` early return; deep-copy in `cloneScoreShallow` |
| `pkg/core/score/apply_helpers.go` | 253 -> ~264 | Compare `Part.Timbre.Equal` in `partsStructureEqual`; snapshot/compare `CustomTimbres` in `buildStructuralPatch` and `buildDiffPatch` |
| `pkg/core/score/command.go` | 448 -> ~454 | Register 3 timbre commands in `commandDecoders` |
| `pkg/core/score/command_v2.go` | 487 -> ~497 | Add `Timbre *PartTimbre` to `AddPartCommand` + nil-safe validate; dispatch 3 timbre commands in `applyWithoutReconcile` |
| `pkg/core/score/apply_structure.go` | 244 -> ~258 | Normalize `c.Timbre` and verify `custom:<id>` membership in `applyAddPart` |
| `cmd/jiwa-cli/main_test.go` | 154 -> ~320 | Add CLI integration tests for `FIX-AC10-01..03` (zero changes to `cmd/jiwa-cli/main.go`) |

Splitting `timbre_catalog.go` from `timbre.go` keeps every single production file comfortably under the `500` LOC ceiling (`command_v2.go` at ~497 LOC, all other files `< 460` LOC). Every function stays `<= 50` LOC with flat early returns (`nesting <= 3`, `params <= 4`).

### 2.2 Detailed Core Algorithms & Edge Cases

#### A. Value Objects, Bounds & ASCII Slug Validation (`timbre.go`)
- **Inclusive Bound Constants:**
  - `MinTimbreBrightnessPct = 0`, `MaxTimbreBrightnessPct = 100`
  - `MinTimbreAttackMs = 1`, `MaxTimbreAttackMs = 500`
  - `MinTimbreReleaseMs = 10`, `MaxTimbreReleaseMs = 2000`
  - `MinTimbreVibratoDepthCents = 0`, `MaxTimbreVibratoDepthCents = 50`
  - `MinTimbreVibratoRateTenthsHz = 0`, `MaxTimbreVibratoRateTenthsHz = 100`
  - `MinTimbreWarmthPct = 0`, `MaxTimbreWarmthPct = 100`
  - `MinTimbreVowelMorphPct = 0`, `MaxTimbreVowelMorphPct = 100`
  - `MaxCustomTimbreIDLen = 40`, `MaxCustomTimbreNameRunes = 80`
- **Zero-`regexp` ASCII Slug Validator (`isValidCustomTimbreID(id string) bool`):**
  - Return `false` if `len(id) < 1 || len(id) > MaxCustomTimbreIDLen`.
  - Require `isLowerASCIIAlnum(id[0])` (`'a' <= b && b <= 'z'` or `'0' <= b && b <= '9'`).
  - For `i := 1; i < len(id); i++`, require `isLowerASCIIAlnum(id[i]) || id[i] == '-'`.
  - Rejects empty string, leading hyphen, uppercase, underscore, spaces, non-ASCII UTF-8 bytes (`>= 0x80`), and length `> 40` (`FIX-AC7-01`).
- **`TimbrePresetID` Methods:**
  - `IsBuiltIn() bool`: `_, ok := LookupBuiltinTimbre(id); return ok`.
  - `IsCustom() bool`: `strings.HasPrefix(string(id), CustomTimbrePrefix)`.
  - `CustomID() (string, bool)`: `strings.CutPrefix(string(id), CustomTimbrePrefix)`.
  - `Validate() error`:
    - If `id.IsCustom()`: extract `cid, _ := id.CustomID()`; reject `!isValidCustomTimbreID(cid)` with `ErrInvalidScore`; else return `nil`.
    - If `id.IsBuiltIn()`: return `nil`.
    - Otherwise return `NewDomainError(ErrInvalidScore, fmt.Sprintf("unknown timbre presetId %q", id))`.
- **`TimbreShape` Methods (all nil-safe):**
  - `IsEmpty() bool`: returns `true` if `s == nil` or all 7 `*int` fields are `nil`.
  - `Clone() *TimbreShape`: returns `nil` if `s == nil`; otherwise allocates fresh `*TimbreShape` cloning every `*int` via `cloneIntPtr`.
  - `Normalize() *TimbreShape`: returns `nil` if `s.IsEmpty()`; otherwise returns `s.Clone()`.
  - `Equal(other *TimbreShape) bool`: if `s.IsEmpty() && other.IsEmpty()` return `true`; if `s.IsEmpty() || other.IsEmpty()` return `false`; compare all 7 pointers via `intPtrEqual`.
  - `Merge(overlay *TimbreShape) *TimbreShape`: starts from `base.Clone()` (or `&TimbreShape{}` if `base == nil`), overlays every non-nil `*int` from `overlay` via `cloneIntPtr` (explicit `0` overrides `base`), and returns `nil` if result `IsEmpty()`, else the merged copy.
  - `Validate() error`: nil-safe; checks each non-nil `*int` via helper `validateIntRange(field string, p *int, minV, maxV int) error` returning `NewDomainError(ErrOutOfRange, ...)` on violation (`FIX-AC2-01`).
- **`PartTimbre` & `CustomTimbrePreset` Methods:**
  - `(*PartTimbre)` nil-safe `Clone()`, `Normalize()`, `Equal(other *PartTimbre) bool`, `Validate() error` (validates `PresetID` -> `ErrInvalidScore`, then `Shape` -> `ErrOutOfRange`).
  - `CustomTimbrePreset`: `Clone()`, `Normalize()` (trims `Name` via `strings.TrimSpace` and calls `Shape.Normalize()`), `Equal(other CustomTimbrePreset) bool`, `Validate() error` (validates `isValidCustomTimbreID(p.ID)`, trimmed rune count `1..80`, `p.BasePresetID.IsBuiltIn()`, and `p.Shape.Validate()`).
  - Slice helpers: `cloneCustomTimbres(src []CustomTimbrePreset) []CustomTimbrePreset` returns **`nil`** when `len(src) == 0` (preserving `omitempty` nil-empty invariant) and deep-clones every entry otherwise; `customTimbresEqual(a, b []CustomTimbrePreset) bool` compares lengths and element-wise `Equal`.

#### B. 14-Preset Catalog, 12-Role Defaults & 3-Layer Resolver (`timbre_catalog.go`)
- Store the canonical 14 entries in an unexported package slice `builtinTimbreCatalog` in the exact order frozen in `04a-trd-i-c4.md` Section 5.2, plus an unexported `builtinTimbreIndex` map built once at package init (zero mutation after init).
- **`BuiltinTimbrePresets() []TimbrePresetSpec`:** returns a fresh slice copy (`append([]TimbrePresetSpec(nil), builtinTimbreCatalog...)`) so callers cannot mutate the catalog (`FIX-AC3-02`).
- **`LookupBuiltinTimbre(id TimbrePresetID) (TimbrePresetSpec, bool)`:** O(1) lookup returning `(spec, true)` only for the 14 built-in IDs (returns `(_, false)` for unknown IDs and `custom:...`; `FIX-AC3-02`).
- **`DefaultTimbrePresetForRole(role PartRole) TimbrePresetID`:**
  - `RoleSoprano`, `RoleAlto`, `RoleTenor`, `RoleBass`, `RoleMelody` -> `"choir-aah"`
  - `RolePiano` -> `"grand-piano"`
  - `RoleViolin`, `RoleViola`, `RoleCello` -> `"bowed-strings"`
  - `RoleClarinet` -> `"clarinet"`
  - `RoleHorn` -> `"french-horn"`
  - `RoleOrgan` -> `"pipe-organ"`
  - default fallback -> `"choir-aah"` (`FIX-AC3-03`)
- **`TimbrePresetSpec.ToResolved(presetID TimbrePresetID) ResolvedTimbre`:** seeds `PresetID`, `BasePresetID: s.ID`, `InstrumentFamily`, `MIDIProgram`, and all 7 integer defaults.
- **`ResolvedTimbre.ApplyShape(shape *TimbreShape) ResolvedTimbre`:** overlays every non-nil `*int` field onto a value copy of `ResolvedTimbre` (explicit `0` overwrites lower layer).
- **`ResolvePartTimbre(part Part, customTimbres []CustomTimbrePreset) (ResolvedTimbre, error)`:**
  1. If `part.Timbre == nil`: resolve `defID := DefaultTimbrePresetForRole(part.Role)` and return `spec.ToResolved(defID), nil` (`FIX-AC4-01`).
  2. If `part.Timbre.PresetID.IsCustom()`: find `cid` in `customTimbres` (else `ErrInvalidScore`), look up `custom.BasePresetID` via `LookupBuiltinTimbre` (else `ErrInvalidScore`, rejecting custom-on-custom chains), then return `spec.ToResolved(part.Timbre.PresetID).ApplyShape(custom.Shape).ApplyShape(part.Timbre.Shape), nil` (`FIX-AC4-03`, `FIX-AC4-04`).
  3. Else: look up `part.Timbre.PresetID` via `LookupBuiltinTimbre` (else `ErrInvalidScore`), then return `spec.ToResolved(spec.ID).ApplyShape(part.Timbre.Shape), nil` (`FIX-AC4-02`, `FIX-AC4-04`).

#### C. Score-Level `TimbreSpec` & `Part.Validate()` Split (`part.go`, `validate.go`)
- **`Part.Validate()` (`part.go`):** right after `p.Transpose.Validate()`, call `if err := p.Timbre.Validate(); err != nil { return err }`.
- **`TimbreSpec` (`validate.go`):** implements `Specification[*Score]` and runs right after `HeaderSpec` in `scoreValidationSpec`:
  1. Build `defined := make(map[string]struct{}, len(s.CustomTimbres))`.
  2. For each `preset` in `s.CustomTimbres`:
     - Call `if err := preset.Validate(); err != nil { return err }`.
     - If `_, dup := defined[preset.ID]; dup`, return `NewDomainError(ErrInvalidScore, fmt.Sprintf("duplicate custom timbre id %q", preset.ID))`.
     - Record `defined[preset.ID] = struct{}{}`.
  3. For each `p` in `s.Parts`:
     - If `p.Timbre == nil || !p.Timbre.PresetID.IsCustom()` -> `continue`.
     - Extract `cid, _ := p.Timbre.PresetID.CustomID()`.
     - If `_, ok := defined[cid]; !ok`, return `NewDomainError(ErrInvalidScore, fmt.Sprintf("part %s references missing custom timbre %q", p.PartID, cid))`.
- **`UniqueIDSpec` (`validate.go`):** untouched — never inspects `CustomTimbrePreset.ID` (`FIX-AC7-05`).

#### D. Commands, Appliers & Atomic `Patch` Wiring (`command_timbre.go`, `apply_timbre.go`, `delta.go`, `apply_helpers.go`, `apply_structure.go`)
- **`SetPartTimbreCommand` / `applySetPartTimbre`:**
  - `Validate()`: `PartID.Validate() == nil` (else `ErrInvalidTarget`) and `Timbre.Validate()`.
  - `applySetPartTimbre`: `pIdx, err := s.findPartIndex(c.PartID)`; `norm := c.Timbre.Normalize()`; verify custom ref exists via `s.validateCustomTimbreRef(norm)` (`ErrInvalidTarget`); no-op if `s.Parts[pIdx].Timbre.Equal(norm)`; clone shallow, set `next.Parts[pIdx].Timbre = norm`, return `next, buildStructuralPatch(s, next), []string{}, "", true, nil`.
- **`SaveCustomTimbreCommand` / `applySaveCustomTimbre`:**
  - `Validate()`: `c.Preset.Validate()`.
  - `applySaveCustomTimbre`: `norm := c.Preset.Normalize()`; locate `idx := s.findCustomTimbreIndex(norm.ID)`; if found and `s.CustomTimbres[idx].Equal(norm)` -> no-op; else clone shallow, update `next.CustomTimbres[idx] = norm` in-place (or append if `idx < 0`), return `next, buildStructuralPatch(s, next), []string{}, "", true, nil` (empty `createdID`).
- **`DeleteCustomTimbreCommand` / `applyDeleteCustomTimbre`:**
  - `Validate()`: `!isValidCustomTimbreID(c.ID)` -> `ErrInvalidTarget`.
  - `applyDeleteCustomTimbre`: locate `idx := s.findCustomTimbreIndex(c.ID)` (else `ErrInvalidTarget`); clone shallow; remove `idx` normalizing empty slice to `nil`; detach every part referencing `custom:<deleted.ID>` to `&PartTimbre{PresetID: deleted.BasePresetID, Shape: deleted.Shape.Merge(pt.Shape).Normalize()}`; return `next, buildStructuralPatch(s, next), []string{}, "", true, nil`.
- **`AddPartCommand` (`command_v2.go`, `apply_structure.go`):**
  - Add `Timbre *PartTimbre` (`json:"timbre,omitempty"`); validate `c.Timbre.Validate()` in `AddPartCommand.Validate()`.
  - In `applyAddPart`: `normTimbre := c.Timbre.Normalize()`; call `s.validateCustomTimbreRef(normTimbre)` (returns `ErrInvalidTarget` on dangling `custom:<id>`); set `Timbre: normTimbre` on constructed `Part`.
- **`Patch` & Diff Helpers (`delta.go`, `apply_helpers.go`):**
  - Add `CustomTimbresChanged bool`, `BeforeCustomTimbres []CustomTimbrePreset`, `AfterCustomTimbres []CustomTimbrePreset` to `Patch`.
  - Apply `if p.CustomTimbresChanged { next.CustomTimbres = cloneCustomTimbres(...) }` **before** `if p.StructureChanged { return next }` in both `ApplyForward` and `ApplyReverse`.
  - Copy `Timbre: p.Timbre.Clone()` and `CustomTimbres: cloneCustomTimbres(s.CustomTimbres)` in `cloneScoreShallow`.
  - Compare `!a[i].Timbre.Equal(b[i].Timbre)` in `partsStructureEqual`; populate `CustomTimbresChanged`/`Before`/`After` in `buildStructuralPatch`; route `buildDiffPatch` to `buildStructuralPatch` when `!customTimbresEqual(before.CustomTimbres, after.CustomTimbres)`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

`score-core` contains **zero** I/O, filesystem, CLI, WASM, DOM, network, or Web Audio code. All adapters remain outside `pkg/core/score`:

- **Native CLI (`cmd/jiwa-cli`):** `cmd/jiwa-cli/main.go` requires **zero edits** because `replay`, `validate`, and `compile-playback` already delegate to `score.DecodeJSON`, `score.UnmarshalCommand`, `session.Session`, and `score.EncodeJSON`. `score-core` only adds integration tests in `cmd/jiwa-cli/main_test.go` (`AC-10`).
- **Session & WASM Protocol (`pkg/core/session`, `cmd/jiwa-wasm`):** Requires **zero edits**. Structural patches (`StructureChanged: true`) set `FullScoreReset: true` in `session.Session`, causing `cmd/jiwa-wasm/protocol.go` to emit `FullScore` automatically.
- **Downstream Epics 2–4 Consumers (Out of Scope):** Epic 2 (`pkg/core/playback`, `pkg/core/musicxml`) consumes `BuiltinTimbrePresets`, `LookupBuiltinTimbre`, `DefaultTimbrePresetForRole`, `ResolvePartTimbre`, and `Part.Timbre`; Epic 3 mirrors JSON schemas into `web/src/contracts` and builds Web Audio DSP; Epic 4 adds the browser Timbre panel and `localStorage` persistence.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Interface Contracts (ISP: All `<= 2` Methods `<= 4`)

No new interfaces are introduced (avoiding premature abstractions for a single pure-Go implementation); all existing interfaces remain strictly owned by `pkg/core/score` (`DIP`) and within `ISP <= 4`:

| Package | Interface | Methods | ISP Budget |
| :--- | :--- | :--- | :---: |
| `pkg/core/score` | `Command` | `CommandType`, `Validate` | `2 / 4` |
| `pkg/core/score` | `Specification[T]` | `IsSatisfiedBy` | `1 / 4` |
| `pkg/core/score` | `ScoreCodec` | `EncodeScore`, `DecodeScore` | `2 / 4` |
| `pkg/core/score` | `LinkCodec` | `Encode`, `Decode` | `2 / 4` |
| `pkg/core/score` | `VoicingTransformStrategy` | `Kind`, `Transform` | `2 / 4` |

### 4.2 Frozen Go & JSON Wire Schemas

```go
// pkg/core/score/timbre.go
type TimbrePresetID string

const CustomTimbrePrefix = "custom:"

type TimbreShape struct {
	BrightnessPct       *int `json:"brightnessPct,omitempty"`
	AttackMs            *int `json:"attackMs,omitempty"`
	ReleaseMs           *int `json:"releaseMs,omitempty"`
	VibratoDepthCents   *int `json:"vibratoDepthCents,omitempty"`
	VibratoRateTenthsHz *int `json:"vibratoRateTenthsHz,omitempty"`
	WarmthPct           *int `json:"warmthPct,omitempty"`
	VowelMorphPct       *int `json:"vowelMorphPct,omitempty"`
}

type PartTimbre struct {
	PresetID TimbrePresetID `json:"presetId"`
	Shape    *TimbreShape   `json:"shape,omitempty"`
}

type CustomTimbrePreset struct {
	ID           string         `json:"id"`
	Name         string         `json:"name"`
	BasePresetID TimbrePresetID `json:"basePresetId"`
	Shape        *TimbreShape   `json:"shape,omitempty"`
}

// pkg/core/score/part.go & score.go (additions)
// Part:  Timbre        *PartTimbre          `json:"timbre,omitempty"`
// Score: CustomTimbres []CustomTimbrePreset `json:"customTimbres,omitempty"`

// pkg/core/score/command_timbre.go
const (
	CmdSetPartTimbre      CommandKind = "SetPartTimbre"
	CmdSaveCustomTimbre   CommandKind = "SaveCustomTimbre"
	CmdDeleteCustomTimbre CommandKind = "DeleteCustomTimbre"
)

type SetPartTimbreCommand struct {
	PartID NodeID      `json:"partId"`
	Timbre *PartTimbre `json:"timbre"` // explicit null clears override; never omitempty
}

type SaveCustomTimbreCommand struct {
	Preset CustomTimbrePreset `json:"preset"`
}

type DeleteCustomTimbreCommand struct {
	ID string `json:"id"`
}
```

### 4.3 Frozen Error Mapping Table (Zero Additions to `errors.go`)

| Failure Condition | Returned `DomainErrorCode` |
| :--- | :--- |
| Unknown built-in `presetId`, malformed `custom:<id>` slug, invalid custom ID/name/duplicate ID, non-built-in `basePresetId`, or dangling `custom:<id>` during `Validate`/`ResolvePartTimbre` (`FIX-AC4-04`, `FIX-AC7-01..04`) | `ErrInvalidScore` |
| Any of the 7 `*int` fields on `TimbreShape` outside its inclusive bounds (`FIX-AC2-01`) | `ErrOutOfRange` |
| Unknown `partId` or dangling `custom:<id>` in `SetPartTimbre` / `AddPart`, or invalid/missing `id` in `DeleteCustomTimbre` (`FIX-AC5-03`, `FIX-AC6-04..05`) | `ErrInvalidTarget` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `score-core` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; 100% Go 1.27 stdlib + `{measure, note}` DAG (`INV-CORE-PURE`); zero `regexp`, frozen `go.mod` |
| **III. Config & IV. Backing Services** | Zero env vars, flags, filesystems, databases, or sockets; all inputs passed explicitly as immutable Go values |
| **VI. Stateless Processes** | Every `Score.Apply`, `ResolvePartTimbre`, `TimbreSpec`, and JSON codec transition is pure and referentially transparent |
| **X. Dev/Prod Parity** | Identical Go source compiles to native `jiwa-cli` and browser `jiwa-core.wasm` (`GOOS=js GOARCH=wasm`) with `< 10 KB` gzip delta |
| **XI. Logs & 12-Factor Agent** | Zero stdout/stderr writes in `pkg/core/score`; structured `*DomainError` values anchored to deterministic `partId`s and preset slugs |

---

## 6. Domain Design Patterns & Behavioral Richness

Every new domain type owns rich receiver methods (zero anemic `0`-method structs; verified by `TestStaticCorePurity` and `coding-ontology/v1` `System` tier):

- **Aggregate Root (`score.Score`):** Owns cross-part and score-level custom preset invariants (`TimbreSpec`, atomic `DeleteCustomTimbre` detachment, `SaveCustomTimbre` in-place upsert, `SetPartTimbre`, `AddPart.Timbre`, and invertible structural `Patch` snapshots) behind the single `Score.Apply(cmd Command)` mutation boundary.
- **Rich Value Objects (`TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, `TimbrePresetSpec`, `ResolvedTimbre`):** Self-validating, deep-cloning value objects owning `IsBuiltIn`, `IsCustom`, `CustomID`, `IsEmpty`, `Clone`, `Normalize`, `Equal`, `Merge`, `Validate`, `ToResolved`, and `ApplyShape`. Enforces "parse, don't validate" at command and JSON boundaries so out-of-range integers, custom-on-custom chains, empty `"shape":{}`, or aliased `*int` pointers cannot leak into committed state.
- **Specification Pattern (`score.TimbreSpec` implementing `Specification[*Score]`):** Composes directly into `scoreValidationSpec` (`CompositeSpec[*Score]`) after `HeaderSpec`, enforcing custom preset uniqueness and cross-part `custom:<id>` referential integrity uniformly across JSON decode, command commit, and CLI `validate`.
- **Command Pattern (`SetPartTimbreCommand`, `SaveCustomTimbreCommand`, `DeleteCustomTimbreCommand`, extended `AddPartCommand`):** Polymorphic `Command` implementations (`CommandType()`, `Validate()`) registered in `commandDecoders` and dispatched inside `Score.applyWithoutReconcile`, emitting invertible structural `Patch` transitions supporting 1-step Undo/Redo standalone and inside `BatchCommand`.
- **`coding-ontology/v1` Craft Guardrails:** Cohesive module split (`timbre.go`, `timbre_catalog.go`, `command_timbre.go`, `apply_timbre.go`) keeps every non-test file strictly `<= 500` LOC (including `command_v2.go` at ~497 LOC), every function `<= 50` LOC with flat guard clauses (`nesting <= 3`), and zero premature interfaces (`ISP <= 4`).
