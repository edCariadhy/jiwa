# 03c. Independent Test Plan & Fixtures — `playback-musicxml-timbre`

> **Epic:** `playback-musicxml-timbre` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 2)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Plan & Fixtures Author)  
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:customizable-playback-timbre`)  
> **Allowed Inputs Used:** `02b-epic-prd.md` (human-approved), `04a-trd-i-c4.md` (stub), `AGENTS.md`, `scripts/goal-timbre-oracle.sh`  
> **Information Asymmetry:** Authored strictly without reading implementation code (`internal/adapters/*`, `src/*`, or any Go/TS source files). All fixtures are derived solely from the approved PRD contract and serve as an independent oracle for `SEiT`.

---

## 1. Test Matrix Summary (`AC-1` – `AC-10`)

| AC | User Story | Domain | Focus | Fixture IDs | Primary Mutant-Kill Strategy |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `playback-compiler` | Ordered `Plan.PartTimbres`, 12 keys, explicit `0` | `FIX-AC1-01..03` | Kill map-order shuffle, skipped `nil` parts, and `omitempty` dropping explicit `0` |
| **AC-2** | US-1 | `playback-compiler` | Custom preset layering, validation, determinism | `FIX-AC2-01..04` | Kill inverted merge precedence, duplicate `PartID`, missing error on dangling ref, non-determinism |
| **AC-3** | US-2 | `playback-compiler` | `TimedEvent.Instrument` override & transposition | `FIX-AC3-01..03` | Kill role-based instrument leak, lost/double transpose, bypassed `[21..108]` clamp |
| **AC-4** | US-3 | `musicxml-codec` | Timbre-aware `<midi-program>` & untimbred compat | `FIX-AC4-01..03` | Kill hardcoded role `<midi-program>`, melody `<instrument-sound>` leak, broken 11/11 role spec |
| **AC-5** | US-3 | `musicxml-codec` | Unified `<identification><miscellaneous>` export | `FIX-AC5-01..04` | Kill duplicate `<identification>`, wrong field order, unescaped XML chars, empty tag emission |
| **AC-6** | US-4 | `musicxml-codec` | Lossless `jiwa:timbre:*` round-trip, zero warnings | `FIX-AC6-01..03` | Kill lost `custom:<id>`, wiped explicit `0` / over-populated `nil`, `PartID` drift, warnings |
| **AC-7** | US-4 | `musicxml-codec` | External `<midi-program>` mapping & DAW `prog=1` guard | `FIX-AC7-01..04` | Kill `prog=1` piano overwrite, Tier-2 overriding Tier-1, unmapped/0 crash, role regression |
| **AC-8** | US-4 | `musicxml-codec` | Malformed & dangling metadata graceful fallback | `FIX-AC8-01..05` | Kill import error on bad JSON/bounds, second-wins duplicate ID, dangling ref passing `Validate` |
| **AC-9** | US-5 | Both | Static purity, DAG & protected paths | `FIX-AC9-01..02` | Kill `float32`/`float64`, `regexp`/external imports, protected-path edits |
| **AC-10** | US-5 | Both | Corpus zero regression, CLI parity & goal oracle | `FIX-AC10-01..03` | Kill CLI/package divergence, corpus regression, `< 6/12` oracle checks |

---

## 2. Detailed Fixtures & Verification Oracles (`AC-1` – `AC-10`)

### AC-1 — Ordered `Plan.PartTimbres` & Explicit-Zero Serialization (`playback-compiler`)

**Required 12 JSON keys on every `PartTimbrePlan` entry (zero float fields):**
`partId`, `presetId`, `basePresetId`, `instrument`, `midiProgram`, `brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `vibratoRateTenthsHz`, `warmthPct`, `vowelMorphPct`.

**`FIX-AC1-01` — Ordered Multi-Part Mixed Fixture (Built-in + Untimbred `nil`):**
- **Input Score:** 4 parts in order `[P1 (soprano), P2 (alto), P3 (tenor), P4 (bass)]`:
  - `P1`: `timbre: { "presetId": "flute", "shape": { "brightnessPct": 85, "attackMs": 25, "releaseMs": 180, "vibratoDepthCents": 15, "vibratoRateTenthsHz": 52, "warmthPct": 30 } }`
  - `P2`: `timbre: null` *(omitted / untimbred — must resolve via role default)*
  - `P3`: `timbre: { "presetId": "choir-ooh", "shape": { "vowelMorphPct": 85 } }`
  - `P4`: `timbre: { "presetId": "pizzicato-strings", "shape": { "brightnessPct": 65, "attackMs": 5, "releaseMs": 120 } }`
- **Expected `plan.partTimbres`:**
  - Exact slice length: `4`, ordered strictly `[P1, P2, P3, P4]` (matching `s.Parts`).
  - `plan.partTimbres[0]`: `partId: "P1"`, `presetId: "flute"`, `basePresetId: "flute"`, `instrument: "woodwind"`, `midiProgram: 74`, `brightnessPct: 85`, `attackMs: 25`, `releaseMs: 180`, `vibratoDepthCents: 15`, `vibratoRateTenthsHz: 52`, `warmthPct: 30`, plus integer `vowelMorphPct` key present.
  - `plan.partTimbres[1]`: `partId: "P2"`, populated from `DefaultTimbrePresetForRole(alto)` (non-empty `presetId`, `basePresetId`, valid `instrument`, `midiProgram` in `1..128`, all 12 keys present).
  - `plan.partTimbres[2]`: `partId: "P3"`, `presetId: "choir-ooh"`, `basePresetId: "choir-ooh"`, `instrument: "vocal"`, `midiProgram: 54`, `vowelMorphPct: 85`.
  - `plan.partTimbres[3]`: `partId: "P4"`, `presetId: "pizzicato-strings"`, `basePresetId: "pizzicato-strings"`, `instrument: "strings"`, `midiProgram: 46`, `brightnessPct: 65`, `attackMs: 5`, `releaseMs: 120`.

**`FIX-AC1-02` — Explicit-Zero Serialization (Mutant Killer for `omitempty`):**
- **Input:** Single part `P1` with `presetId: "flute"` and explicit zeros:
  ```json
  {
    "presetId": "flute",
    "shape": {
      "brightnessPct": 0,
      "vibratoDepthCents": 0,
      "vibratoRateTenthsHz": 0,
      "warmthPct": 0,
      "vowelMorphPct": 0
    }
  }
  ```
- **Expected raw JSON (`MarshalPlan`):**
  - Every one of `"brightnessPct":0`, `"vibratoDepthCents":0`, `"vibratoRateTenthsHz":0`, `"warmthPct":0`, `"vowelMorphPct":0` MUST appear verbatim as an integer key in the serialized JSON object (never omitted).
  - `PartTimbrePlan.HasVibrato()` returns `false` when `vibratoDepthCents == 0` or `vibratoRateTenthsHz == 0`, and `true` when both are `> 0`.

**`FIX-AC1-03` — Order-Stability Mutant Killer:**
- **Input:** Score with 6 parts whose IDs are NOT lexicographically sorted (`["p_zeta", "p_alpha", "p_mu", "p_beta", "p_omega", "p_gamma"]`).
- **Expected:** `[e.partId for e in plan.partTimbres]` equals `["p_zeta", "p_alpha", "p_mu", "p_beta", "p_omega", "p_gamma"]` (exact `s.Parts` order, neither sorted nor map-randomized).

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/playback/... -run 'Test.*PartTimbre'
```

---

### AC-2 — Custom Preset Layering, Validation & Byte-Identical Determinism (`playback-compiler`)

**`FIX-AC2-01` — Three-Layer Override Precedence (Built-in -> Custom -> Part, Explicit `0` Honored):**
- **Input Score:**
  - `customTimbres`:
    ```json
    [
      {
        "id": "dry-flute",
        "name": "Dry Flute",
        "basePresetId": "flute",
        "shape": {
          "brightnessPct": 40,
          "vibratoDepthCents": 0,
          "warmthPct": 80
        }
      }
    ]
    ```
  - `P1`: `timbre: { "presetId": "custom:dry-flute" }`
  - `P2`: `timbre: { "presetId": "custom:dry-flute", "shape": { "brightnessPct": 0, "vibratoDepthCents": 22 } }`
- **Expected:**
  - `P1`: `presetId: "custom:dry-flute"`, `basePresetId: "flute"`, `instrument: "woodwind"`, `midiProgram: 74`, `brightnessPct: 40`, `vibratoDepthCents: 0` (custom `0` overrides built-in non-zero!), `warmthPct: 80`.
  - `P2`: `presetId: "custom:dry-flute"`, `basePresetId: "flute"`, `brightnessPct: 0` (part `0` overrides custom `40`!), `vibratoDepthCents: 22` (part `22` overrides custom `0`!), `warmthPct: 80` (inherited from custom).

**`FIX-AC2-02` — `PartTimbrePlan.Validate()` Boundary Violations (Mutant Killers):**

| Case | Mutated Field | Expected Result |
| :--- | :--- | :---: |
| Missing IDs | `partId: ""` or `presetId: ""` or `basePresetId: ""` | **Reject** (error) |
| Invalid instrument | `instrument: "kazoo"` | **Reject** (error) |
| GM program out of range | `midiProgram: 0` or `midiProgram: 129` | **Reject** (error) |
| Brightness bounds | `brightnessPct: -1` or `101` | **Reject** (error) |
| Attack bounds | `attackMs: 0` or `501` | **Reject** (error) |
| Release bounds | `releaseMs: 9` or `2001` | **Reject** (error) |
| Vibrato depth bounds | `vibratoDepthCents: -1` or `51` | **Reject** (error) |
| Vibrato rate bounds | `vibratoRateTenthsHz: -1` or `101` | **Reject** (error) |
| Warmth bounds | `warmthPct: -1` or `101` | **Reject** (error) |
| Vowel morph bounds | `vowelMorphPct: -1` or `101` | **Reject** (error) |
| Valid extremes (min) | `midiProgram:1, brightness:0, attack:1, release:10, vibDepth:0, vibRate:0, warmth:0, vowel:0` | **Pass** |
| Valid extremes (max) | `midiProgram:128, brightness:100, attack:500, release:2000, vibDepth:50, vibRate:100, warmth:100, vowel:100` | **Pass** |

**`FIX-AC2-03` — `Plan.Validate()` Duplicate ID & Empty Literal Compatibility:**
- `Plan` with two `PartTimbres` sharing `partId: "P1"` -> `Plan.Validate()` MUST return an error.
- Hand-built `Plan` with `PartTimbres: nil` or `PartTimbres: []PartTimbrePlan{}` (all other fields valid) -> `Plan.Validate()` MUST pass.
- `playback.Compile` on a score whose part references `custom:nonexistent` or `not-a-preset` -> MUST return a non-nil error.

**`FIX-AC2-04` — Byte-Identical Determinism (`--no-humanize`):**
- Invoke `jiwa-cli compile-playback --no-humanize -` twice (or `playback.Compile` + `MarshalPlan` 5 times) on `FIX-AC2-01`.
- Expected: `bytes.Equal(run1, run2) == true` (100% byte-identical JSON).

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/playback/... && go test -race -count=1 ./cmd/jiwa-cli/... -run TestCLITimbreSubcommands
```

---

### AC-3 — `TimedEvent.Instrument` Override & Transposition Preservation (`playback-compiler`)

**`FIX-AC3-01` — All 14 Built-in Presets Family Routing:**
- Compile a single-part score (role `soprano`, 1 note) with each of the 14 mandatory presets:
  - Vocal (`vocal`): `choir-aah`, `choir-ooh`, `choir-eeh`, `choir-hum`
  - Piano (`piano`): `grand-piano`, `felt-piano`, `electric-piano`
  - Strings (`strings`): `bowed-strings`, `pizzicato-strings`
  - Woodwind (`woodwind`): `clarinet`, `flute`, `oboe`
  - Brass (`brass`): `french-horn`
  - Organ (`organ`): `pipe-organ`
- Expected: For every preset, every `TimedEvent.Instrument` emitted for that part equals `plan.partTimbres[0].instrument` (never stuck on `soprano`'s default `vocal`!).
- Verify a `custom:<id>` preset with `basePresetId: "french-horn"` routes every event to `brass`.

**`FIX-AC3-02` — Transposition & Written-Key Trill Preservation (Mutant Killer):**
- **Input:** `clarinet` part (`Transpose{Diatonic: -1, Chromatic: -2, OctaveChange: 0}`, `Semitones() == -2`) with `timbre: { "presetId": "flute" }`, containing a quarter note written `C5` (MIDI 72) and a written `C5` note carrying a whole-tone trill ornament.
- **Expected:**
  - `TimedEvent.Instrument` is `"woodwind"` (matches `flute`).
  - Sounding MIDI pitch of written `C5` is `70` (`72 + (-2)`, Bb4), NOT `72` (dropped transpose) and NOT `68` (double transpose).
  - Trill upper-neighbor realization stays computed in the part's written key, shifted by `-2` semitones identically to untimbred compilation.

**`FIX-AC3-03` — MIDI Clamping `[21..108]` Untouched (Mutant Killer):**
- **Input:** Part with `timbre: { "presetId": "pipe-organ" }` containing written `C0` (MIDI 12) and written `C9` (MIDI 120).
- **Expected:** `TimedEvent.Instrument == "organ"`, low note clamped to `21` (`>= 21`), high note clamped to `108` (`<= 108`).

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/playback/... -run 'Test.*(Timbre|Instrument|Transpos|Clamp)'
```

---

### AC-4 — Timbre-Aware `<midi-program>` Export & Untimbred Backward Compatibility (`musicxml-codec`)

**`FIX-AC4-01` — Explicit Timbre `<midi-program>` Export:**
- **Input:** Score with 4 parts:
  - `P1` (`soprano`): `timbre: { "presetId": "flute" }`
  - `P2` (`alto`): `timbre: { "presetId": "choir-ooh" }`
  - `P3` (`tenor`): `timbre: { "presetId": "electric-piano" }`
  - `P4` (`bass`): `timbre: { "presetId": "pizzicato-strings" }`
- **Expected XML:**
  - `P1` `<score-part>` carries `<midi-program>74</midi-program>` AND retains soprano's `<instrument-sound>`.
  - `P2` carries `<midi-program>54</midi-program>` AND retains alto's `<instrument-sound>`.
  - `P3` carries `<midi-program>5</midi-program>` AND retains tenor's `<instrument-sound>`.
  - `P4` carries `<midi-program>46</midi-program>` AND retains bass's `<instrument-sound>`.
  - Re-importing yields the exact same `PartRole` values (no role clobber).

**`FIX-AC4-02` — `score.RoleMelody` with Explicit Timbre:**
- **Input:** 1-part score with `role: "melody"` and `timbre: { "presetId": "flute" }`.
- **Expected XML:**
  - `<score-instrument id="P1-I1"><instrument-name>Melody</instrument-name></score-instrument>` with **NO** `<instrument-sound>` child and no competing role keywords.
  - `<midi-instrument id="P1-I1">` carrying `<midi-program>74</midi-program>`.

**`FIX-AC4-03` — Untimbred Fast Path (`p.Timbre == nil`, Backward Compatibility):**
- **Input:** 12-role untimbred score (all `p.Timbre == nil`).
- **Expected XML:**
  - `RoleMelody` omits `<score-instrument>` and `<midi-instrument>` completely.
  - `RoleViolin` emits `<midi-program>41</midi-program>`, `RoleViola` emits `42`, `RoleCello` emits `43`.
  - `TestExportInstrumentMetadataRoundTripAllRoles` remains `11/11` passing unchanged.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/musicxml/... -run 'Test.*(ExportInstrumentMetadata|Timbre)'
```

---

### AC-5 — Unified `<identification><miscellaneous>` Export (`musicxml-codec`)

**`FIX-AC5-01` — Combined Composer + Custom Timbres + Part Timbres:**
- **Input:** Score with `composer: "J.S. Bach"`, `customTimbres: [{ id: "warm-reed", name: "Warm & Reed <1>", basePresetId: "oboe", shape: { warmthPct: 90 } }]`, `P1.timbre = { presetId: "custom:warm-reed" }`, `P2.timbre = nil`, `P3.timbre = { presetId: "flute", shape: { vibratoDepthCents: 0 } }`.
- **Expected XML:**
  - **Exactly one** `<identification>` element in the document (`strings.Count(xml, "<identification>") == 1`).
  - `<creator type="composer">J.S. Bach</creator>` appears **before** `<miscellaneous>`.
  - `<miscellaneous>` contains `miscellaneous-field` entries in exact deterministic order:
    1. `name="jiwa:timbre:custom"` (properly XML-escaped, so `Warm &amp; Reed &lt;1&gt;` does not break XML parsing).
    2. `name="jiwa:timbre:part:P1"` (keyed by exported XML ID `P1`).
    3. `name="jiwa:timbre:part:P3"` (keyed by exported XML ID `P3`; `P2` is omitted because `P2.Timbre == nil`).

**`FIX-AC5-02` — Empty Metadata Omission (Mutant Killer):**
- **Input:** Score with `composer: ""`, `customTimbres: nil`, and all `p.Timbre == nil`.
- **Expected XML:** **Zero** `<identification>` elements and zero `<miscellaneous>` elements.

**`FIX-AC5-03` — Timbre-Only (No Composer):**
- **Input:** Score with `composer: ""`, `customTimbres: nil`, `P1.timbre = { presetId: "flute" }`.
- **Expected XML:** Exactly one `<identification>` containing `<miscellaneous>` with `jiwa:timbre:part:P1`, and **zero** `<creator>` elements.

**`FIX-AC5-04` — Export Determinism:**
- Export `FIX-AC5-01` twice -> byte-identical XML output.

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/musicxml/... -run 'Test.*Identification|Test.*TimbreExport'
```

---

### AC-6 — Lossless `jiwa:timbre:*` Round-Trip & Zero Warnings (`musicxml-codec`)

**`FIX-AC6-01` — Full Round-Trip (Built-in Variants, Custom Preset, Sparse `*int` Shape, Explicit `0`):**
- **Input Score:**
  - `customTimbres`: `[{ id: "velvet-choir", name: "Velvet Choir", basePresetId: "choir-aah", shape: { brightnessPct: 40, vibratoDepthCents: 0, warmthPct: 85 } }]`
  - `P1` (`soprano`, internal ID `"part-internal-aaa"`): `presetId: "custom:velvet-choir"`, `shape: { attackMs: 35, vibratoDepthCents: 0 }`
  - `P2` (`alto`, internal ID `"part-internal-bbb"`): `presetId: "felt-piano"` *(distinct from `grand-piano`!)*
  - `P3` (`tenor`, internal ID `"part-internal-ccc"`): `presetId: "choir-eeh"`, `shape: { vowelMorphPct: 12 }`
  - `P4` (`bass`, internal ID `"part-internal-ddd"`): `presetId: "choir-hum"`
- **Action:** `Export` -> `Import` (which mints fresh internal `PartID`s).
- **Expected:**
  - `Score.Validate()` passes.
  - Zero warnings with `code == "WarnUnsupportedElement"`.
  - `Score.CustomTimbres` contains `velvet-choir` with exact `basePresetId: "choir-aah"` and exact sparse shape (`brightnessPct: 40`, `vibratoDepthCents: 0`, `warmthPct: 85`, unset fields remain `nil`).
  - `parts[0].Timbre` == `{ presetId: "custom:velvet-choir", shape: { attackMs: 35, vibratoDepthCents: 0 } }` (explicit `0` preserved, unset fields remain `nil`).
  - `parts[1].Timbre.PresetID == "felt-piano"`.
  - `parts[2].Timbre` == `{ presetId: "choir-eeh", shape: { vowelMorphPct: 12 } }`.
  - `parts[3].Timbre.PresetID == "choir-hum"`.

**`FIX-AC6-02` — Exported `Abide With Me` Fixture Check (Matches Goal Oracle Check 5):**
- `P1`: `flute` with `brightnessPct: 85`, `attackMs: 25`, `releaseMs: 180`, `vibratoDepthCents: 15`, `vibratoRateTenthsHz: 52`, `warmthPct: 30`.
- `P2`: `choir-ooh` with `vowelMorphPct: 85`.
- `P4`: `pizzicato-strings` with `brightnessPct: 65`, `attackMs: 5`, `releaseMs: 120`.
- Export contains `<midi-program>74</midi-program>`, `<midi-program>54</midi-program>`, `<midi-program>46</midi-program>`; re-import restores exact `presetId` and integer shapes with zero `WarnUnsupportedElement`.

**`FIX-AC6-03` — Internal `PartID` Re-Minting Resilience:**
- Confirm re-imported `parts[0..3]` preserve their exact timbres even when re-imported internal `PartID`s differ from pre-export IDs (verifying `P1..Pn` binding).

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/musicxml/... -run 'Test.*TimbreRoundTrip'
```

---

### AC-7 — External `<midi-program>` Mapping & DAW Program-1 Guard (`musicxml-codec`)

**`FIX-AC7-01` — Complete GM Mapping Table (No `jiwa:timbre:*` Tags):**

| `<midi-program>` | Expected `Part.Timbre.PresetID` |
| :--- | :--- |
| `2`, `3`, `4` | `grand-piano` |
| `5`, `6` | `electric-piano` |
| `17`, `18`, `19`, `20`, `21` | `pipe-organ` |
| `41`, `42`, `43`, `44`, `49`, `50`, `51`, `52` | `bowed-strings` |
| `46` | `pizzicato-strings` |
| `53`, `55` | `choir-aah` |
| `54` | `choir-ooh` |
| `61` | `french-horn` |
| `69`, `70` | `oboe` |
| `72` | `clarinet` |
| `73`, `74`, `75`, `76` | `flute` |

**`FIX-AC7-02` — Mandatory DAW `<midi-program>1</midi-program>` Placeholder Guard (Mutant Killer):**
- **Input:** Single-staff external MusicXML part named `"Soprano"` with `<midi-program>1</midi-program>` and no `jiwa:timbre:*`.
- **Expected:** `part.Timbre == nil` (NOT `grand-piano`). `part.Role == "soprano"`.
- **Input:** Two-staff external MusicXML part named `"Piano"` with `<midi-program>1</midi-program>`.
- **Expected:** `part.Timbre == nil`, `part.Role == "piano"`, and `score.ResolvePartTimbre` resolves it to `grand-piano` via Tier 3.

**`FIX-AC7-03` — Zero & Unmapped Programs:**
- `<midi-program>0</midi-program>`, `<midi-program>25</midi-program>` (Acoustic Guitar), `<midi-program>128</midi-program>` (Gunshot) -> `part.Timbre == nil`, import succeeds, `Score.Validate()` passes.

**`FIX-AC7-04` — Tier-1 Over Tier-2 Precedence (Mutant Killer):**
- **Input:** MusicXML with `<miscellaneous-field name="jiwa:timbre:part:P1">{"presetId":"felt-piano"}</miscellaneous-field>` AND `<midi-program>74</midi-program>` (Flute).
- **Expected:** `part.Timbre.PresetID == "felt-piano"` (Tier 1 wins over Tier 2).

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/musicxml/... -run 'Test.*MIDIProgram|Test.*ExternalTimbre'
```

---

### AC-8 — Malformed & Dangling Metadata Graceful Fallback (`musicxml-codec`)

Every case below MUST: (a) return `err == nil` from `Import`, (b) pass `Score.Validate()`, and (c) emit **zero** `WarnUnsupportedElement` warnings.

| Fixture | Malformed Input | Expected Fallback |
| :--- | :--- | :--- |
| **`FIX-AC8-01`** | `jiwa:timbre:custom` contains `"{not-json"` + `P1` has `jiwa:timbre:part:P1 = {"presetId":"custom:foo"}` + `<midi-program>74</midi-program>` | `Score.CustomTimbres` empty; `P1` falls back to Tier-2 `flute` |
| **`FIX-AC8-02`** | `jiwa:timbre:custom` contains duplicate `id: "dup"` (first has `basePresetId: "oboe"`, second has `basePresetId: "flute"`) | First valid entry wins (`oboe`); second is ignored |
| **`FIX-AC8-03`** | `jiwa:timbre:part:P1` contains invalid JSON `"{broken"` + `<midi-program>5</midi-program>` | Falls back to Tier-2 `electric-piano` |
| **`FIX-AC8-04`** | `jiwa:timbre:part:P1` has out-of-range shaping `{"presetId":"flute","shape":{"brightnessPct":150}}` or `{"presetId":"flute","shape":{"attackMs":0}}` + no `<midi-program>` | Discards invalid Tier-1 field; `P1.Timbre == nil` |
| **`FIX-AC8-05`** | `jiwa:timbre:part:P1` has unknown preset `{"presetId":"kazoo-supreme"}` or dangling `{"presetId":"custom:missing"}` + `<midi-program>1</midi-program>` | Discards invalid Tier-1 field; `prog=1` guard leaves `P1.Timbre == nil` |

**Oracle Command:**
```bash
go test -race -count=1 ./pkg/core/musicxml/... -run 'Test.*Malformed|Test.*Fallback|Test.*Dangling'
```

---

### AC-9 — Static Purity, DAG & Protected Paths (`playback-compiler`, `musicxml-codec`)

**`FIX-AC9-01` — Static Purity & Zero-Float Gate:**
- Zero `float32` or `float64` anywhere in non-test `pkg/core/musicxml/*.go` (including string literals).
- Zero float fields on `PartTimbrePlan` in `pkg/core/playback`.
- Zero `regexp` or external/non-stdlib imports in `pkg/core/playback` and `pkg/core/musicxml`.
- 8-domain DAG respected (`playback -> {measure, note, score}`, `musicxml -> {measure, note, score}`).

**`FIX-AC9-02` — Protected Paths Unmodified:**
- `git diff --name-only` contains **zero** edits under:
  `pkg/core/score/**`, `cmd/jiwa-cli/main.go`, `docs/ontology.cue`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, `go.sum`.

**Oracle Command:**
```bash
go test -race -count=1 ./... && \
! grep -rnE '\b(float32|float64)\b' pkg/core/musicxml/*.go --exclude='*_test.go' && \
git diff --name-only | grep -E '^(pkg/core/score/|cmd/jiwa-cli/main\.go$|docs/ontology\.cue$|scripts/goal-timbre-oracle\.sh$|scripts/goal-verify\.sh$|testdata/corpus/|\.bizwf/goals/|Makefile$|go\.mod$|go\.sum$)' && exit 1 || true
```

---

### AC-10 — Corpus Zero Regression, CLI Parity & Frozen Goal Oracle (`playback-compiler`, `musicxml-codec`)

**`FIX-AC10-01` — Corpus Zero Regression (16/16 Scores):**
- `TestCorpusMXLRoundTripCLI` passes for all 16 corpus scores with zero regression and zero false `grand-piano` assignment from DAW `<midi-program>1</midi-program>`.

**`FIX-AC10-02` — CLI Integration Parity (`TestCLITimbreSubcommands` in `cmd/jiwa-cli/main_test.go`):**
- Subtest (a): `compile-playback --no-humanize` with built-in, custom, explicit-`0`, and `nil` part timbres -> byte-identical across 2 runs, all 12 JSON keys verified.
- Subtest (b): `export-xml` -> `import-xml` round-trip verifying `<midi-program>` (`74`, `54`, `46`), custom presets, explicit `0` overrides, and zero `WarnUnsupportedElement`.
- Subtest (c): external `<midi-program>` import (`74`, `5`, `46`, `54`) without `jiwa:timbre:*`.

**`FIX-AC10-03` — Frozen Goal Oracle (`>= 6/12`, `>= 50.00%`):**
- `./scripts/goal-timbre-oracle.sh` exits with `check:playback-plan-timbre-compilation` and `check:musicxml-timbre-roundtrip` passing alongside all four prior checks (`check:ast-timbre-schema`, `check:ast-custom-presets`, `check:preset-catalog-coverage`, `check:corpus-zero-regression`).

**Oracle Command:**
```bash
go test -race -count=1 ./cmd/jiwa-cli/... -run 'TestCorpusMXLRoundTripCLI|TestCLITimbreSubcommands' && \
./scripts/goal-timbre-oracle.sh
```

---

## 3. Handoff Readiness Checklist

- [x] Upstream human gate verified: `02b-epic-prd.md` approved by `goal-charter:customizable-playback-timbre`.
- [x] Black-box independence preserved: zero reads/writes of `internal/adapters/*`, `src/*`, or Go/TS implementation files.
- [x] All 10 acceptance criteria (`AC-1`..`AC-10`) covered with deterministic fixtures, mutant-killing boundary cases, and exact `SEiT` oracle commands.
