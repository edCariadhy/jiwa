# 03c. Independent Test Plan & Fixtures — `core-ast-timbre-schema`

> **Epic:** `core-ast-timbre-schema` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 1)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Plan & Fixtures Author)  
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:customizable-playback-timbre`)  
> **Allowed Inputs Used:** `02b-epic-prd.md` (human-approved), `04a-trd-i-c4.md` (stub), `AGENTS.md`  
> **Information Asymmetry:** Authored strictly without reading implementation code (`internal/adapters/*`, `src/*`, or any Go/TS source files). All fixtures are derived solely from `02b-epic-prd.md` and serve as an independent oracle for `SEiT`.

---

## 1. Test Matrix Summary (`AC-1` – `AC-10`)

| AC | Story | Domain | Focus | Fixture IDs | Mutant-Kill Strategy |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `score-core` | Backward-compatible `Part.Timbre` / `Score.CustomTimbres` & JSON/JW1 codecs | `FIX-AC1-01..03` | Kill missing `omitempty`, legacy fixture regression, JW1 decode crash |
| **AC-2** | US-1 | `score-core` | `*int` shaping bounds, explicit-zero preservation & empty-shape normalization | `FIX-AC2-01..04` | Kill `min-1`/`max+1` acceptance, zero-as-unset bug, noisy `"shape":{}` emission |
| **AC-3** | US-2 | `score-core` | 14-preset built-in catalog, latent vibrato rate, vocal axis & 12-role defaults | `FIX-AC3-01..03` | Kill missing preset, wrong GM/family/integer default, unmapped role |
| **AC-4** | US-2 | `score-core` | 3-layer `ResolvePartTimbre` precedence & explicit-`0` override | `FIX-AC4-01..04` | Kill inverted merge order, dropped explicit `0`, silent error on dangling ref |
| **AC-5** | US-3 | `score-core` | `SetPartTimbre` command, null reset, no-op & 1-step Undo/Redo | `FIX-AC5-01..04` | Kill bad target acceptance, dangling custom ref, non-invertible undo/redo |
| **AC-6** | US-3 | `score-core` | `SaveCustomTimbre` upsert, `DeleteCustomTimbre` detachment & cross-command rules | `FIX-AC6-01..06` | Kill reorder on update, unmerged detach, dropped preset on Undo, `createdID` leak |
| **AC-7** | US-4 | `score-core` | Two-layer validation (`Part.Validate()` & `TimbreSpec`), ASCII ID grammar | `FIX-AC7-01..06` | Kill uppercase/leading-hyphen/`>40` IDs, `custom:` chains, dupes, dangling refs |
| **AC-8** | US-4 | `score-core` | Deep pointer isolation, `Patch` early-return & `BatchCommand` safety | `FIX-AC8-01..05` | Kill `*int` aliasing, `cloneScoreShallow` wipe, `StructureChanged` early return |
| **AC-9** | US-5 | `score-core` | Pure stdlib Go, zero floats, zero `regexp` & protected paths | `FIX-AC9-01..03` | Kill float token in comments/strings, `regexp` WASM bloat, protected-path edits |
| **AC-10** | US-5 | `score-core` | CLI parity (`replay`/`validate`/`compile-playback`) & frozen goal oracle gate | `FIX-AC10-01..04` | Kill CLI exit-code drift, preset failure, oracle regression below `4/12` |

---

## 2. Detailed Fixtures, Boundary Cases & Verification Oracles (`AC-1` – `AC-10`)

### AC-1 — Backward-Compatible AST & JSON Codecs (`US-1`, `score-core`)

**`FIX-AC1-01` — Omit Empty Timbre Fields on Serialization:**
- Input: A valid `Score` with `CustomTimbres: nil` and parts with `Timbre: nil`.
- Expected JSON output: Neither `"customTimbres"` nor `"timbre"` appears anywhere in the serialized JSON (`omitempty` invariant).
- Variant: `CustomTimbres: []CustomTimbrePreset{}` (non-nil empty slice) normalized via command/clone emits no `"customTimbres"` key.

**`FIX-AC1-02` — Populated `Part.Timbre` & `Score.CustomTimbres` Round-Trip:**
- Input JSON payload:
```json
{
  "customTimbres": [
    {
      "id": "velvet-choir",
      "name": "Velvet Choir",
      "basePresetId": "choir-aah",
      "shape": {
        "brightnessPct": 40,
        "warmthPct": 85,
        "vowelMorphPct": 30
      }
    }
  ],
  "parts": [
    {
      "id": "p_1",
      "role": "soprano",
      "timbre": {
        "presetId": "custom:velvet-choir",
        "shape": {
          "vibratoDepthCents": 0,
          "attackMs": 35
        }
      }
    }
  ]
}
```
- Expected: Decodes without error; `EncodeJSON` -> `DecodeJSON` preserves `CustomTimbres[0]` and `Parts[0].Timbre` field-for-field, including `"vibratoDepthCents": 0` (must not be dropped by `omitempty`).

**`FIX-AC1-03` — Legacy Fixtures & `#s=1.` Rehearsal Links (Mutant Killer):**
- Input: Existing corpus/demo fixtures `happy-birthday.jiwa.json`, `demoAbideWithMe.json`, and valid `#s=1.` (`JW1`) rehearsal links.
- Expected: Decode cleanly with `Part.Timbre == nil` and `Score.CustomTimbres == nil`. Re-encoding legacy fixtures produces byte-identical JSON with zero new keys injected.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/... -run 'Test.*Timbre.*JSON|Test.*JW1|Test.*Legacy'
```

---

### AC-2 — `*int` Shaping Bounds & Explicit-Zero Preservation (`US-1`, `score-core`)

**`FIX-AC2-01` — Exact Inclusive Boundary Matrix (`TimbreShape.Validate()`):**

| Field | JSON Key | `min - 1` (Reject `ErrOutOfRange`) | `min` (Accept) | `max` (Accept) | `max + 1` (Reject `ErrOutOfRange`) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Brightness | `brightnessPct` | `-1` | `0` | `100` | `101`, `150` |
| Attack time | `attackMs` | `0`, `-5` | `1` | `500` | `501` |
| Release time | `releaseMs` | `5`, `9` | `10` | `2000` | `2001` |
| Vibrato depth | `vibratoDepthCents` | `-1` | `0` | `50` | `51` |
| Vibrato rate | `vibratoRateTenthsHz` | `-1` | `0` | `100` | `101` |
| Warmth | `warmthPct` | `-1` | `0` | `100` | `101` |
| Vowel morph | `vowelMorphPct` | `-1` | `0` | `100` | `101` |

**`FIX-AC2-02` — Explicit-Zero Preservation (Mutant Killer):**
- Input: `PartTimbre{PresetID: "choir-aah", Shape: &TimbreShape{BrightnessPct: ptr(0), VibratoDepthCents: ptr(0), VibratoRateTenthsHz: ptr(0), WarmthPct: ptr(0), VowelMorphPct: ptr(0)}}`.
- Expected:
  - `Shape.IsEmpty()` returns `false`.
  - JSON contains `"brightnessPct":0`, `"vibratoDepthCents":0`, `"vibratoRateTenthsHz":0`, `"warmthPct":0`, `"vowelMorphPct":0`.
  - Resolving against `choir-aah` (defaults B58, VD12, VR52, W62, VM67) yields `0` for all five fields while keeping `AttackMs == 45` and `ReleaseMs == 260`.

**`FIX-AC2-03` — Empty-Shape Normalization & Equality:**
- Input A: `shape: nil`.
- Input B: `shape: &TimbreShape{}` (all 7 pointers `nil`, or raw JSON `"shape":{}`).
- Expected:
  - Raw JSON decoding accepts `"shape":{}` as valid no-override input.
  - `InputB.IsEmpty() == true`.
  - `InputB.Normalize() == nil`.
  - `InputA.Equal(InputB) == true` and `InputB.Equal(InputA) == true`.
  - Persisting via any timbre command collapses `"shape":{}` to `nil` so serialized output omits `"shape"`.

**`FIX-AC2-04` — All-Fields-Zero Shape Is NOT Equal to `nil` (Mutant Killer):**
- Input A: `nil`.
- Input B: `&TimbreShape{VibratoDepthCents: ptr(0)}`.
- Expected: `InputA.Equal(InputB) == false`, `InputB.IsEmpty() == false`, `InputB.Normalize() != nil`.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/... -run 'Test.*TimbreShape'
```

---

### AC-3 — 14-Preset Built-In Catalog & 12-Role Defaults (`US-2`, `score-core`)

**`FIX-AC3-01` — Complete 14-Preset Catalog Oracle (`BuiltinTimbrePresets()` & `LookupBuiltinTimbre()`):**
Expected count: **exactly 14** unique built-in presets matching every column below:

| # | `ID` | `DisplayName` | `InstrumentFamily` | `MIDIProgram` | `B` | `A` | `R` | `VD` | `VR` | `W` | `VM` |
| :---: | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | `choir-aah` | `Choir Aah` | `vocal` | `53` | `58` | `45` | `260` | `12` | `52` | `62` | `67` |
| 2 | `choir-ooh` | `Choir Ooh` | `vocal` | `54` | `38` | `65` | `320` | `10` | `48` | `78` | `33` |
| 3 | `choir-eeh` | `Choir Eeh` | `vocal` | `53` | `76` | `35` | `220` | `14` | `55` | `42` | `100` |
| 4 | `choir-hum` | `Choir Hum` | `vocal` | `53` | `24` | `85` | `340` | `6` | `45` | `86` | `0` |
| 5 | `grand-piano` | `Grand Piano` | `piano` | `1` | `68` | `4` | `380` | `0` | `50` | `48` | `0` |
| 6 | `felt-piano` | `Felt Piano` | `piano` | `1` | `32` | `18` | `520` | `0` | `50` | `82` | `0` |
| 7 | `electric-piano` | `Electric Piano` | `piano` | `5` | `55` | `6` | `420` | `0` | `48` | `66` | `0` |
| 8 | `bowed-strings` | `Bowed Strings` | `strings` | `49` | `56` | `75` | `360` | `14` | `54` | `72` | `0` |
| 9 | `pizzicato-strings` | `Pizzicato Strings` | `strings` | `46` | `64` | `3` | `140` | `0` | `50` | `50` | `0` |
| 10 | `clarinet` | `Clarinet` | `woodwind` | `72` | `48` | `22` | `130` | `5` | `48` | `68` | `0` |
| 11 | `flute` | `Flute` | `woodwind` | `74` | `74` | `28` | `160` | `12` | `52` | `38` | `0` |
| 12 | `oboe` | `Oboe` | `woodwind` | `69` | `78` | `18` | `120` | `10` | `56` | `36` | `0` |
| 13 | `french-horn` | `French Horn` | `brass` | `61` | `46` | `42` | `240` | `4` | `46` | `76` | `0` |
| 14 | `pipe-organ` | `Pipe Organ` | `organ` | `20` | `72` | `12` | `280` | `0` | `50` | `58` | `0` |

**`FIX-AC3-02` — Catalog Invariants (Mutant Killers):**
- Every preset's `InstrumentFamily` is in `{"vocal", "piano", "strings", "woodwind", "brass", "organ"}`.
- Every preset's `MIDIProgram` is in `1..128`.
- Every preset's 7 default integers pass `TimbreShape.Validate()`.
- Every straight-tone preset (`VD == 0`: `grand-piano`, `felt-piano`, `electric-piano`, `pizzicato-strings`, `pipe-organ`) keeps latent `VR` in `48..50`.
- Vocal formant axis is strictly ordered: `choir-hum (0) < choir-ooh (33) < choir-aah (67) < choir-eeh (100)`.
- `BuiltinTimbrePresets()` returns a fresh copy (mutating the returned slice does not corrupt subsequent calls).
- `LookupBuiltinTimbre("unknown-id")` returns `(_, false)` and `LookupBuiltinTimbre("custom:velvet-choir")` returns `(_, false)`.

**`FIX-AC3-03` — 12-Role Default Mapping (`DefaultTimbrePresetForRole()`):**

| `PartRole` | Expected Built-In Preset ID |
| :--- | :--- |
| `soprano`, `alto`, `tenor`, `bass`, `melody` | `choir-aah` |
| `piano` | `grand-piano` |
| `violin`, `viola`, `cello` | `bowed-strings` |
| `clarinet` | `clarinet` |
| `horn` | `french-horn` |
| `organ` | `pipe-organ` |
| unknown fallback (e.g., `""`, `"kazoo"`) | `choir-aah` |

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/... -run 'Test.*BuiltinTimbre|Test.*DefaultTimbrePreset'
```

---

### AC-4 — 3-Layer `ResolvePartTimbre` Precedence (`US-2`, `score-core`)

**`FIX-AC4-01` — Layer 1 Only (Role Default when `Part.Timbre == nil`):**
- Input: `Part{Role: "piano", Timbre: nil}`, `customTimbres: nil`.
- Expected: `ResolvedTimbre{PresetID: "grand-piano", BasePresetID: "grand-piano", InstrumentFamily: "piano", MIDIProgram: 1, BrightnessPct: 68, AttackMs: 4, ReleaseMs: 380, VibratoDepthCents: 0, VibratoRateTenthsHz: 50, WarmthPct: 48, VowelMorphPct: 0}`.

**`FIX-AC4-02` — Layer 1 + Layer 3 (Built-In Preset + Part Shape Override):**
- Input: `Part{Role: "soprano", Timbre: &PartTimbre{PresetID: "choir-ooh", Shape: {BrightnessPct: 72, AttackMs: 35, ReleaseMs: 220, VibratoDepthCents: 18, VibratoRateTenthsHz: 55, WarmthPct: 60, VowelMorphPct: 80}}}`.
- Expected: `PresetID: "choir-ooh"`, `BasePresetID: "choir-ooh"`, `InstrumentFamily: "vocal"`, `MIDIProgram: 54`, `(B72, A35, R220, VD18, VR55, W60, VM80)`.

**`FIX-AC4-03` — Full 3-Layer Merge with Explicit `0` Overrides (Mutant Killer):**
- Input:
  - Custom preset: `CustomTimbrePreset{ID: "velvet-choir", Name: "Velvet Choir", BasePresetID: "choir-aah", Shape: {BrightnessPct: 40, WarmthPct: 85, VowelMorphPct: 30, VibratoDepthCents: 0}}`.
  - Part: `Part{Role: "soprano", Timbre: &PartTimbre{PresetID: "custom:velvet-choir", Shape: {BrightnessPct: 0, WarmthPct: 90}}}`.
- Expected `ResolvedTimbre`:
  - `PresetID`: `"custom:velvet-choir"`
  - `BasePresetID`: `"choir-aah"`
  - `InstrumentFamily`: `"vocal"`, `MIDIProgram`: `53`
  - `BrightnessPct`: `0` (Layer 3 explicit `0` overrides Layer 2 `40` and Layer 1 `58`)
  - `AttackMs`: `45` (Layer 1 default)
  - `ReleaseMs`: `260` (Layer 1 default)
  - `VibratoDepthCents`: `0` (Layer 2 explicit `0` overrides Layer 1 `12`; Layer 3 is `nil`)
  - `VibratoRateTenthsHz`: `52` (Layer 1 default)
  - `WarmthPct`: `90` (Layer 3 overrides Layer 2 `85` and Layer 1 `62`)
  - `VowelMorphPct`: `30` (Layer 2 overrides Layer 1 `67`)

**`FIX-AC4-04` — Error on Unknown or Dangling Preset References:**
- Input A: `Part.Timbre = &PartTimbre{PresetID: "nonexistent-synth"}` -> **Reject** (error).
- Input B: `Part.Timbre = &PartTimbre{PresetID: "custom:missing-id"}` with empty `customTimbres` -> **Reject** (error).
- Input C: `Part.Timbre = &PartTimbre{PresetID: "custom:bad-base"}` where `bad-base` has `BasePresetID: "custom:other"` -> **Reject** (error).

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/... -run 'Test.*ResolvePartTimbre'
```

---

### AC-5 — `SetPartTimbre` Command & 1-Step Undo/Redo (`US-3`, `score-core`)

**`FIX-AC5-01` — Decode & Apply Built-In Preset + Shape + 1-Step Undo/Redo:**
- Command JSON (via `UnmarshalCommand`):
```json
{
  "type": "SetPartTimbre",
  "partId": "p_1",
  "timbre": {
    "presetId": "choir-ooh",
    "shape": {
      "brightnessPct": 72,
      "attackMs": 35,
      "releaseMs": 220,
      "vibratoDepthCents": 18,
      "vibratoRateTenthsHz": 55,
      "warmthPct": 60,
      "vowelMorphPct": 80
    }
  }
}
```
- Expected:
  - `Part("p_1").Timbre` matches payload; `Score.Validate()` passes.
  - Emits structural patch (`StructureChanged: true`) with empty `affected` measures (triggers `FullScoreReset: true` without engraving churn).
  - 1-step Undo restores `Part("p_1").Timbre == nil` byte-identically to pre-command JSON.
  - 1-step Redo restores the exact `choir-ooh` config byte-identically.

**`FIX-AC5-02` — Clear via `"timbre": null` & No-Op Invariant:**
- Command JSON: `{"type": "SetPartTimbre", "partId": "p_1", "timbre": null}`.
- Expected:
  - When `Part("p_1").Timbre != nil`: resets to `nil`; 1-step Undo restores previous `Timbre`.
  - When `Part("p_1").Timbre == nil`: no-op (does not push redundant change).
  - When `SetPartTimbre` supplies a value `Equal()` to current `Part.Timbre` (including `&TimbreShape{}` vs `nil`): no-op.

**`FIX-AC5-03` — Error Targets & Bounds (Mutant Killers):**
- Unknown `partId` (`"p_999"`) -> `ErrInvalidTarget`.
- Dangling `presetId` (`"custom:does-not-exist"`) -> `ErrInvalidTarget`.
- Unknown built-in `presetId` (`"laser-harp"`) -> `ErrInvalidScore`.
- Out-of-range shaping (`attackMs: 0`, `releaseMs: 5000`, `brightnessPct: 150`) -> `ErrOutOfRange`.

**`FIX-AC5-04` — Shape Normalization on Persist:**
- Input: `SetPartTimbre` with `"shape": {}`.
- Expected: Persisted `Part.Timbre.Shape == nil`; serialized JSON omits `"shape"`.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/... -run 'Test.*SetPartTimbre'
```

---

### AC-6 — `SaveCustomTimbre` Upsert, `DeleteCustomTimbre` Detachment & Cross-Commands (`US-3`, `score-core`)

**`FIX-AC6-01` — `SaveCustomTimbre` Append, Trim, Normalize & Empty `createdID`:**
- Command JSON:
```json
{
  "type": "SaveCustomTimbre",
  "preset": {
    "id": "velvet-choir",
    "name": "  Velvet Choir  ",
    "basePresetId": "choir-aah",
    "shape": {
      "brightnessPct": 40,
      "warmthPct": 85,
      "vowelMorphPct": 30
    }
  }
}
```
- Expected:
  - Appends to `Score.CustomTimbres`.
  - Stored `Name` is trimmed to `"Velvet Choir"`.
  - Returns empty `createdID` (`""`).
  - Raw `"shape": {}` is normalized to `nil`.

**`FIX-AC6-02` — `SaveCustomTimbre` In-Place Update Preserves Slice Order (Mutant Killer):**
- Setup: `Score.CustomTimbres` has `["alpha", "velvet-choir", "omega"]`.
- Action: `SaveCustomTimbre` with `id: "velvet-choir"`, `name: "Velvet Choir II"`, `basePresetId: "choir-ooh"`.
- Expected: Slice order remains `["alpha", "velvet-choir", "omega"]` (index 1 updated in place, not moved to end).
- Re-sending the identical preset is a no-op.

**`FIX-AC6-03` — `DeleteCustomTimbre` Atomic Detachment & Merged Shape Preservation (Mutant Killer):**
- Setup:
  - Custom preset `velvet-choir`: `basePresetId: "choir-aah"`, `shape: {brightnessPct: 40, warmthPct: 85, vowelMorphPct: 30}`.
  - Part `p_1` (Soprano): `timbre: {presetId: "custom:velvet-choir", shape: {warmthPct: 90, vibratoDepthCents: 0}}`.
  - Part `p_2` (Alto): `timbre: {presetId: "custom:velvet-choir"}` (`shape: nil`).
  - Part `p_3` (Tenor): `timbre: {presetId: "choir-ooh"}` (unrelated).
- Action: `{"type": "DeleteCustomTimbre", "id": "velvet-choir"}`.
- Expected immediately after apply:
  - `Score.CustomTimbres == nil` (empty slice normalized to `nil`, omitted in JSON).
  - `Score.Validate()` passes with **zero** errors.
  - `p_1.Timbre` == `&PartTimbre{PresetID: "choir-aah", Shape: {brightnessPct: 40, warmthPct: 90, vowelMorphPct: 30, vibratoDepthCents: 0}}` (part shape wins over deleted custom shape).
  - `p_2.Timbre` == `&PartTimbre{PresetID: "choir-aah", Shape: {brightnessPct: 40, warmthPct: 85, vowelMorphPct: 30}}`.
  - `p_3.Timbre` untouched (`choir-ooh`).
  - `ResolvePartTimbre` for `p_1` and `p_2` produces identical numeric parameters before and after deletion (only `PresetID` changes from `"custom:velvet-choir"` to `"choir-aah"`).
- Expected after 1-step Undo:
  - `Score.CustomTimbres` contains `velvet-choir` again.
  - `p_1.Timbre` and `p_2.Timbre` revert to their exact **unmerged** `"custom:velvet-choir"` references byte-identically.
- Expected after 1-step Redo:
  - Exact post-delete state restored byte-identically.

**`FIX-AC6-04` — `DeleteCustomTimbre` Missing ID:**
- Action: `{"type": "DeleteCustomTimbre", "id": "does-not-exist"}`.
- Expected: Returns `ErrInvalidTarget`.

**`FIX-AC6-05` — `AddPartCommand` Optional `Timbre` Field:**
- Input A: `AddPartCommand` with valid `timbre: {presetId: "custom:velvet-choir"}` (preset exists) -> part created with that timbre.
- Input B: `AddPartCommand` with `timbre: {presetId: "custom:missing"}` -> rejected (`ErrInvalidTarget` / validation error).
- Input C: `AddPartCommand` with `timbre: {presetId: "choir-aah", shape: {attackMs: 0}}` -> rejected (`ErrOutOfRange`).

**`FIX-AC6-06` — `SetPartInstrumentCommand` & `InitEnsemblePresetCommand` Interactions:**
- `SetPartInstrumentCommand`:
  - Part with `Timbre == nil` switched from `soprano` to `piano` keeps `Timbre == nil` and now resolves to `grand-piano`.
  - Part with explicit `Timbre{PresetID: "felt-piano"}` switched from `piano` to `organ` preserves `felt-piano` untouched.
- `InitEnsemblePresetCommand`:
  - Resulting score starts with `CustomTimbres == nil`.
  - 1-step Undo restores the prior score's `CustomTimbres` and `Part.Timbre` values losslessly.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/... -run 'Test.*SaveCustomTimbre|Test.*DeleteCustomTimbre|Test.*AddPart.*Timbre|Test.*SetPartInstrument.*Timbre|Test.*InitEnsemble.*Timbre'
```

---

### AC-7 — Strict Two-Layer Validation (`US-4`, `score-core`)

**`FIX-AC7-01` — Custom Preset ID ASCII Grammar (`^[a-z0-9][a-z0-9-]{0,39}$`):**

| Input `id` | Expected | Reason |
| :--- | :---: | :--- |
| `"a"` | Pass | Min length 1, lowercase alphanumeric |
| `"velvet-choir-2"` | Pass | Lowercase, digits, interior hyphens |
| `"a" + strings.Repeat("b", 39)` (40 chars) | Pass | Exact max length 40 |
| `""` | **Reject** (`ErrInvalidScore`) | Empty ID |
| `"-velvet"` | **Reject** (`ErrInvalidScore`) | Leading hyphen |
| `"Velvet"` | **Reject** (`ErrInvalidScore`) | Uppercase |
| `"velvet_choir"` | **Reject** (`ErrInvalidScore`) | Underscore forbidden |
| `"velvet choir"` | **Reject** (`ErrInvalidScore`) | Space forbidden |
| `"café-1"` | **Reject** (`ErrInvalidScore`) | Non-ASCII forbidden |
| `strings.Repeat("a", 41)` (41 chars) | **Reject** (`ErrInvalidScore`) | Exceeds max length 40 |

**`FIX-AC7-02` — Custom Preset `Name` Validation (1..80 Runes After Trim):**
- `""` and `"   \t\n  "` -> **Reject** (`ErrInvalidScore`).
- `strings.Repeat("é", 80)` (80 multi-byte runes) -> Pass.
- `strings.Repeat("a", 81)` (81 runes) -> **Reject** (`ErrInvalidScore`).
- `"  " + strings.Repeat("a", 80) + "  "` -> Trims to 80 runes -> Pass.

**`FIX-AC7-03` — `BasePresetID` Must Be Built-In (No Custom Chains):**
- `basePresetId: "choir-aah"` -> Pass.
- `basePresetId: "custom:other"` -> **Reject** (`ErrInvalidScore`).
- `basePresetId: "unknown-preset"` -> **Reject** (`ErrInvalidScore`).
- `basePresetId: ""` -> **Reject** (`ErrInvalidScore`).

**`FIX-AC7-04` — Two-Layer Split (`Part.Validate()` vs. `Score.Validate()` / `TimbreSpec`):**
- `Part.Validate()` standalone:
  - Rejects `presetId: ""`, `presetId: "unknown"`, `presetId: "custom:"`, `presetId: "custom:BadID"` (`ErrInvalidScore`).
  - Rejects out-of-range `shape` (`ErrOutOfRange`).
  - Accepts syntactically valid `presetId: "custom:velvet-choir"` (cannot see `Score.CustomTimbres`).
- `Score.Validate()` (`TimbreSpec`):
  - Rejects duplicate `CustomTimbrePreset.ID` values (`ErrInvalidScore`).
  - Rejects any `Part.Timbre` whose `custom:<id>` is absent from `Score.CustomTimbres` (`ErrInvalidScore`).
  - Validates every `CustomTimbrePreset` ID, Name, BasePresetID, and Shape bounds.

**`FIX-AC7-05` — `UniqueIDSpec` Independence:**
- Score with `NextID: 5` and `CustomTimbrePreset.ID: "velvet-choir"` (non-numeric slug, not bounded by `NextID`) -> `Score.Validate()` passes.

**`FIX-AC7-06` — `SaveCustomTimbre` Rejection Cases:**
- Invalid ID, blank name, `>80`-rune name, custom-on-custom `basePresetId`, or out-of-range shape rejected before mutating score state.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/... -run 'Test.*Timbre.*Valid|Test.*TimbreSpec'
```

---

### AC-8 — Deep Pointer Isolation, `Patch` Early-Return & `BatchCommand` Safety (`US-4`, `score-core`)

**`FIX-AC8-01` — Mutating Input Command Pointers After Apply (Mutant Killer):**
- Construct `b := 72`, apply `SetPartTimbre` with `BrightnessPct: &b`, then mutate `b = 1` in caller.
- Expected: Stored `Part.Timbre.Shape.BrightnessPct` remains `72`; Undo/Redo remains `72`.
- Same test for `SaveCustomTimbre` input `*int` pointers.

**`FIX-AC8-02` — Mutating Cloned Score Never Corrupts Original or Undo History:**
- Clone a score containing `CustomTimbres` and `Part.Timbre.Shape`.
- Mutate `clone.CustomTimbres[0].Name`, `*clone.CustomTimbres[0].Shape.BrightnessPct`, and `*clone.Parts[0].Timbre.Shape.AttackMs`.
- Expected: Original score and session undo/redo stack remain completely unchanged.

**`FIX-AC8-03` — `cloneScoreShallow()` Preservation Across Unrelated Edits (Mutant Killer):**
- Setup: Score with custom preset `velvet-choir` and part `p_1` referencing `custom:velvet-choir`.
- Action: Apply unrelated non-structural edits (`PutEvent`, `SetTempo`).
- Expected: Both `Score.CustomTimbres` and `Part("p_1").Timbre` survive intact with zero pointer aliasing to prior undo snapshots.

**`FIX-AC8-04` — `Patch` Early-Return Ordering (`ApplyForward` & `ApplyReverse`):**
- Setup: Execute `DeleteCustomTimbre` (which sets both `CustomTimbresChanged: true` and `StructureChanged: true`).
- Action: Apply patch reverse (Undo) and forward (Redo).
- Expected: Both `CustomTimbres` and `Parts` are restored on Undo and updated on Redo (proving `CustomTimbresChanged` runs **before** the `StructureChanged` early return).

**`FIX-AC8-05` — `BatchCommand` Undo/Redo Atomicity:**
- Batch A: `[SaveCustomTimbre("velvet-choir"), SetPartTimbre("p_1", "custom:velvet-choir")]`.
  - Apply succeeds; `Score.Validate()` passes.
  - 1-step Undo removes `velvet-choir` and restores `p_1.Timbre` to `nil`.
  - 1-step Redo restores both.
- Batch B: `[DeleteCustomTimbre("velvet-choir")]`.
  - 1-step Undo restores `velvet-choir` and `p_1`'s unmerged `custom:velvet-choir` reference.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/score/... -run 'Test.*Timbre.*Clone|Test.*Timbre.*Patch|Test.*Timbre.*Batch|Test.*Timbre.*Isolation'
```

---

### AC-9 — Pure Stdlib Go, Zero Floats, Zero `regexp` & Protected Paths (`US-5`, `score-core`)

**`FIX-AC9-01` — Static Purity & Zero Float-Token Scan (Mutant Killer):**
- `TestStaticCorePurity` passes with zero external imports and `<= 4` methods per interface.
- Zero occurrences of the tokens `float32` or `float64` in any non-test Go file under `pkg/core/score/*.go` (including comments and string literals, because `scripts/goal-timbre-oracle.sh` scans literally).
- Zero imports of `"regexp"` in `pkg/core/score/*.go`.

**`FIX-AC9-02` — Anti-Anemic Receivers & Existing Error Codes:**
- `TimbrePresetID`, `TimbreShape`, `PartTimbre`, `CustomTimbrePreset`, and `ResolvedTimbre` expose domain receiver methods per `02b-epic-prd.md` Decisions 1–2.
- Zero new error codes added to `errors.go` (reuses `ErrInvalidScore`, `ErrOutOfRange`, `ErrInvalidTarget`).

**`FIX-AC9-03` — Protected Path Guardrail:**
- `git diff --name-only` contains zero changes under:
  - `docs/ontology.cue`
  - `scripts/goal-timbre-oracle.sh`
  - `scripts/goal-verify.sh`
  - `testdata/corpus/**`
  - `.bizwf/goals/**`
  - `.github/workflows/**`
  - `Makefile`, `go.mod`, `go.sum`

**Oracle Commands:**
```bash
go test -race -count=1 ./...
! grep -rnE 'float32|float64' --include='*.go' --exclude='*_test.go' pkg/core/score/
! grep -rn '"regexp"' --include='*.go' --exclude='*_test.go' pkg/core/score/
```

---

### AC-10 — CLI Parity & Frozen Goal Oracle Gate (`US-5`, `score-core`)

**`FIX-AC10-01` — CLI `SetPartTimbre` Lifecycle on `demoAbideWithMe.json`:**
- Execute CLI `replay` -> JSON round-trip -> `validate` -> `compile-playback` -> `undo` -> `redo` with `SetPartTimbre` setting all 7 shaping fields (including explicit `0` overrides).
- Expected: Exit code `0` at every step; JSON round-trip preserves explicit `0`s; `undo` restores `Timbre == nil`; `redo` restores the exact shaped config.

**`FIX-AC10-02` — CLI Custom Preset Full Lifecycle:**
- Execute CLI sequence: `SaveCustomTimbre("velvet-choir")` -> `SetPartTimbre("p_1", "custom:velvet-choir")` -> `DeleteCustomTimbre("velvet-choir")` -> `validate` -> `undo` -> `redo`.
- Expected: Exit code `0`; post-delete `validate` passes with detached `choir-aah` and merged shape; `undo` restores both `velvet-choir` and `custom:velvet-choir`.

**`FIX-AC10-03` — CLI All 14 Built-In Presets + Negative Exit-1 `DomainError` Cases:**
- Positive: Loop all 14 built-in preset IDs through CLI `replay`, `validate`, and `compile-playback` -> all exit `0`.
- Negative (each must exit non-zero `1` with `DomainError`):
  1. Unknown built-in preset ID (`"laser-harp"`)
  2. Dangling `custom:<id>` reference
  3. Duplicate custom preset IDs in input JSON
  4. Invalid custom ID (`"-Bad_ID"`)
  5. Blank / `>80`-rune custom name
  6. Custom-on-custom `basePresetId` (`"custom:parent"`)
  7. Out-of-range integer shaping (`attackMs: 0`, `brightnessPct: 150`, `releaseMs: 5`)

**`FIX-AC10-04` — Frozen Goal Oracle Gate (`./scripts/goal-timbre-oracle.sh`):**
- Expected passing checks (at least **4/12**, `BIZWF_ORACLE_METRIC >= 33.33`):
  1. `check:ast-timbre-schema` — **PASS**
  2. `check:ast-custom-presets` — **PASS**
  3. `check:preset-catalog-coverage` — **PASS**
  4. `check:corpus-zero-regression` — **PASS**

**Oracle Commands:**
```bash
go test -race -count=1 ./cmd/jiwa-cli/...
./scripts/goal-timbre-oracle.sh
```

---

## 3. Execution Checklist for `SEiT`

1. Run `go test -race -count=1 ./...` and confirm all unit, purity, invariant, and CLI integration tests pass.
2. Run the static float-token and `regexp` grep guards on `pkg/core/score/`.
3. Verify `git diff --name-only` touches zero protected paths listed in `FIX-AC9-03`.
4. Run `./scripts/goal-timbre-oracle.sh` and record `check:ast-timbre-schema`, `check:ast-custom-presets`, `check:preset-catalog-coverage`, `check:corpus-zero-regression`, and `BIZWF_ORACLE_METRIC >= 33.33`.
5. Record all pass/fail evidence in `07-working-tool.md`.
