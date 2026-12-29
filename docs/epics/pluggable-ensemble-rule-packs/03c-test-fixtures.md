# 03c. Independent Test Plan & Fixtures — `pluggable-ensemble-rule-packs`

> **Epic:** `pluggable-ensemble-rule-packs` (Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Stage:** 3B — QA Agent (Independent Black-Box Oracle)  
> **Upstream Gate Verified:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:rule-packs-and-engraved-header`)  
> **Allowed Inputs Used:** `02b-epic-prd.md`, `04a-trd-i-c4.md`, `docs/ontology.cue`, `AGENTS.md` (zero implementation source files read)  
> **Forbidden Paths Respected:** Never read or wrote `internal/adapters/*`, `(^|/)src/*`, `pkg/core/lint/*.go`, `cmd/jiwa-cli/*.go`, `cmd/jiwa-wasm/*.go`, or `web/src/**`.  
> **Scope Boundary:** Covers `AC-1` through `AC-12` (Rule Packs & Arrange Linter Rail). MuseScore Engraved Score Header (Check 7) is out of scope and deferred to Epic 2.

---

## 1. Quick Traceability Matrix (`AC-1` – `AC-12`)

| AC | Domain | Primary Fixture IDs | Verification Oracle |
| :--- | :--- | :--- | :--- |
| **AC-1** | `lint-rule-pack-core` | `F-AC1-REG`, `F-AC1-NOFLOAT`, `F-AC1-STAMP` | `go test -race -count=1 ./pkg/core/...` |
| **AC-2** | `lint-rule-pack-core` | `F-AC2-ABIDE`, `F-AC2-STRINGS`, `F-AC2-KBD`, `F-AC2-NONE`, `F-AC2-CHORD`, `F-AC2-TRANSPOSE` | `go test -race -count=1 ./pkg/core/lint/...` |
| **AC-3** | `lint-rule-pack-core` | `F-AC3-VALID`, `F-AC3-MALFORMED..F-AC3-STRAIN-DUR` | `go test -race -count=1 ./pkg/core/lint/...` |
| **AC-4** | `cli-wasm-rule-pack-bridge` | `F-AC4-DEFAULT`, `F-AC4-FLAGS`, `F-AC4-ESC`, `F-AC4-ERR-*` | `go test -race -count=1 ./cmd/jiwa-cli/...` |
| **AC-5** | `cli-wasm-rule-pack-bridge` | `F-AC5-LIST`, `F-AC5-STATE`, `F-AC5-UNDEF`, `F-AC5-1MIB`, `F-AC5-GZIP` | `go test -race -count=1 ./cmd/jiwa-wasm/...` + WASM build & `gzip -c` |
| **AC-6** | `cli-wasm-rule-pack-bridge` | `F-AC6-ATOMIC`, `F-AC6-PARITY` | `go test -race -count=1 ./cmd/jiwa-wasm/...` + `gate2Parity.test.ts` |
| **AC-7** | `web-rule-pack-editor-ui` | `F-AC7-CONTRACTS`, `F-AC7-ISP`, `F-AC7-LOC` | `npm --prefix web run typecheck` + `valueObjects.test.ts` + `domainPurity.test.ts` |
| **AC-8** | `web-rule-pack-editor-ui` | `F-AC8-HYDRATE`, `F-AC8-SWITCH`, `F-AC8-FAIL`, `F-AC8-JUMP` | `npm --prefix web run test -- editorShell.test.ts` |
| **AC-9** | `web-rule-pack-editor-ui` | `F-AC9-DOM`, `F-AC9-FOCUS`, `F-AC9-REHEARSE` | `npm --prefix web run test -- chromeViews.test.ts` |
| **AC-10** | All | Full unit/integration gate across Go + TS | `go test -race -count=1 ./pkg/core/... ./cmd/... && npm --prefix web run typecheck && npm --prefix web run test` |
| **AC-11** | `web-rule-pack-editor-ui` | `F-AC11-E2E-FLOW` | Rebuild WASM + Vite + `npm --prefix web run test:e2e -- e2e/rule-packs-and-header.spec.ts` |
| **AC-12** | All | `F-AC12-ORACLE`, `F-AC12-PATHS` | `./scripts/goal-rule-packs-oracle.sh` + `git diff --name-only` |

---

## 2. Reusable Canonical JSON Fixtures

### `J-CUSTOM-TIGHT-SOPRANO` (Valid Custom Rule Pack)

```json
{
  "id": "custom-tight-soprano",
  "name": "Tight Soprano Test",
  "description": "Caps soprano at C4..E4 to trigger tessitura violations on SATB demo scores.",
  "ranges": {
    "soprano": {
      "minMidi": 60,
      "maxMidi": 64,
      "strainMidi": -1
    }
  },
  "voiceLeading": {
    "checkParallelFifths": false,
    "checkParallelOctaves": false,
    "checkVoiceCrossing": false,
    "roleOrder": ["soprano"]
  }
}
```

### `J-CUSTOM-STRAIN-RATIONAL` (Valid Custom Rule Pack with Rational Strain)

```json
{
  "id": "custom-strain-2-4",
  "name": "",
  "ranges": {
    "soprano": {
      "minMidi": 60,
      "maxMidi": 76,
      "strainMidi": 74,
      "strainDuration": { "num": 2, "den": 4 }
    }
  },
  "voiceLeading": {
    "checkParallelFifths": true,
    "checkParallelOctaves": true,
    "checkVoiceCrossing": true,
    "roleOrder": ["soprano"]
  }
}
```

Expected normalized output: `builtIn: false`, `name: "custom-strain-2-4"` (blank name defaults to `id`), `strainDuration` reduced to `{ "num": 1, "den": 2 }` via `measure.NewFraction`.

### `J-CUSTOM-NEGATIVE-STRAIN` (Valid Normalization Fixture)

Same as `J-CUSTOM-TIGHT-SOPRANO` with `"strainMidi": -1`. Expected normalized output: `strainMidi` omitted / `nil` (no strain check triggered), `builtIn: false`.

---

## 3. Acceptance Criteria Test Fixtures (`AC-1` – `AC-12`)

### AC-1 — Pure-Go RulePack Exports & Zero Floats

- **Deterministic Fixtures:**
  - `F-AC1-REG`: Call `DefaultRulePackRegistry()`. Assert deterministic ordered pack IDs: `["choral", "strings", "keyboard", "none"]`, all with `builtIn == true`.
    - `choral`: `soprano` `60..79` (strain `79` for `3/4`), `alto` `55..74`, `tenor` `48..67` (strain `67` for `3/4`), `bass` `41..62`; parallel 5ths/8ths/voice-crossing all `true`; `roleOrder: ["soprano", "alto", "tenor", "bass"]`.
    - `strings`: `violin` `55..100`, `viola` `48..84`, `cello` `36..76`; parallel 5ths/8ths/voice-crossing all `true`; `roleOrder: ["violin", "viola", "cello"]`.
    - `keyboard`: `piano` `21..108`, `organ` `36..96`; parallel 5ths/8ths/voice-crossing all `false`.
    - `none`: empty `ranges`, all voice-leading flags `false`.
  - `F-AC1-STAMP`: Run `AnalyzeWithPack(score, choralPack)` on a score with a violating soprano note (MIDI `81`). Assert emitted `Diagnostic` contains `RulePackID == "choral"` and JSON marshals `"rulePackId":"choral"`.
  - `F-AC1-NOFLOAT`: Scan all non-test `pkg/core/lint/*.go` and `pkg/core/score/*.go` for tokens `\bfloat32\b` or `\bfloat64\b`. Expected: `0` matches.
- **Boundary / Mutant-Killing Cases:**
  - `M-AC1-1` (registry order scrambled): Assert index `0..3` exact order, not just set membership.
  - `M-AC1-2` (`builtIn` flag left `false` on built-in packs): Assert all 4 built-in packs have `builtIn == true`.
  - `M-AC1-3` (`RulePackID` omitted when non-empty): Assert JSON payload contains `"rulePackId":"strings"` when analyzed with `strings`.
  - `M-AC1-4` (`strainDuration` uses `float64` `0.75` instead of `3/4` rational): Caught by `F-AC1-NOFLOAT` and `pkg/core/purity_test.go`.
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 ./pkg/core/...
  grep -rnE --exclude='*_test.go' '\b(float32|float64)\b' pkg/core/lint pkg/core/score && exit 1 || echo "OK: zero floats"
  ```

---

### AC-2 — Choral Parity, Multi-Staff & Duplicate-Role Accuracy

- **Deterministic Fixtures:**
  - `F-AC2-ABIDE`: Run both `ChoralLinter{}.Analyze(abide)` and `AnalyzeWithPack(abide, choral)` on *Abide With Me*. Expected: `len(diags) == 0` for both; identical behavior to `lint_test.go` and `abide_golden_test.go` (`< 1.0 ms` hot-edit SLA).
  - `F-AC2-STRINGS` (duplicate-role bug killer): Construct a 4-part string quartet score:
    - Part 0: `role="violin"` (`Violin I`), m1 beat 0: `G5` (MIDI `79`), beat 1: `A5` (MIDI `81`)
    - Part 1: `role="violin"` (`Violin II`), m1 beat 0: `C5` (MIDI `72`), beat 1: `D5` (MIDI `74`)
    - Part 2: `role="viola"` (`Viola`), m1 beat 0: `C4` (MIDI `60`), beat 1: `D4` (MIDI `62`)
    - Part 3: `role="cello"` (`Cello`), m1 beat 0: `C3` (MIDI `48`), beat 1: `D3` (MIDI `50`)
    - Note: `Violin I` (`79->81`) and `Violin II` (`72->74`) form parallel fifths (`P5 -> P5` in ascending motion), and `Cello` (`48->50`) + `Violin II` (`72->74`) or out-of-range `Cello` (`35`, below `36`) trigger diagnostics.
    - Expected: `AnalyzeWithPack(s, strings)` detects the parallel fifths between distinct tracks `(partIdx=0, staffIdx=0)` and `(partIdx=1, staffIdx=0)` AND detects `Cello` MIDI `35` out-of-range. Calling `AnalyzeWithPack(s, choral)` returns `0` diagnostics (no vocal parts).
  - `F-AC2-KBD` (multi-staff + parallels suppressed): Construct a Piano score with **2 staves**:
    - Staff 0 (treble): chord with MIDI `72` + `79` moving to `74` + `81` (idiomatic parallel fifths/octaves).
    - Staff 1 (bass): note MIDI `20` (below Piano `minMidi=21`) and beat-crossing note below/above treble.
    - Expected: `AnalyzeWithPack(s, keyboard)` emits **only** the Staff 1 range violation (`MIDI 20 < 21`) and **0** `PARALLEL_FIFTH`, `PARALLEL_OCTAVE`, or `VOICE_CROSSING` diagnostics.
  - `F-AC2-NONE`: Run `AnalyzeWithPack(violatingScore, none)`. Expected: empty non-nil slice `[]Diagnostic{}` (serializes to `[]`, not `null`).
  - `F-AC2-CHORD`: Single soprano chord event `ev-chord-1` containing pitches MIDI `81`, `83`, `84` (all `> 79`). Expected: deduplicated per `(code, headEventID)` keeping the most extreme pitch (`84` for high/strain, lowest for low). All emitted `Diagnostic.ID` values across the entire slice are strictly unique.
  - `F-AC2-TRANSPOSE`: Part with `role="soprano"`, written MIDI `77`, `transpose=+4` -> sounding concert MIDI `81` (`> 79`). Expected: range violation emitted using concert sounding MIDI (`81`), not written MIDI (`77`).
- **Boundary / Mutant-Killing Cases:**
  - `M-AC2-1` (only `p.Staves[0]` scanned): Caught by `F-AC2-KBD` placing MIDI `20` on `Staves[1]`.
  - `M-AC2-2` (tracks keyed by `p.Role` instead of `(partIdx, staffIdx)`): Caught by `F-AC2-STRINGS` with two `violin` parts.
  - `M-AC2-3` (parallel check ignores `VoiceLeadingConfig` flags): Caught by `F-AC2-KBD` (must produce `0` parallel/crossing diagnostics).
  - `M-AC2-4` (chord emits one diag per note with same `eventId` hash): Caught by `F-AC2-CHORD` uniqueness assertion.
  - `M-AC2-5` (`none` returns `nil` instead of `[]Diagnostic{}`): Caught by JSON marshal check expecting `"[]"` not `"null"`.
  - `M-AC2-6` (exact boundary pitch MIDI `60` or `79` flagged as out-of-range): Assert `minMidi` and `maxMidi` are **inclusive** (`60` and `79` emit `0` range violations; `59` and `80` emit `1`).
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 -v ./pkg/core/lint/...
  ```

---

### AC-3 — Fail-Closed `ParseRulePackJSON` Validation

- **Deterministic Fixtures:**
  - `F-AC3-VALID`: Pass `J-CUSTOM-STRAIN-RATIONAL`. Expected: `err == nil`, `pack.BuiltIn == false`, `pack.Name == "custom-strain-2-4"`, `strainDuration == 1/2`.
  - `F-AC3-NEG-STRAIN`: Pass `J-CUSTOM-NEGATIVE-STRAIN`. Expected: `err == nil`, `strainMidi == nil`, `pack.BuiltIn == false`.
  - **Fail-Closed Rejection Table** (every case MUST return non-nil `*score.DomainError` with matching code):

| Fixture ID | Input Payload Mutation | Expected Error Code |
| :--- | :--- | :--- |
| `F-AC3-EMPTY` | `""` or whitespace only `"   "` | `ErrInvalidScore` |
| `F-AC3-OVER64K` | Valid JSON padded to `65537` bytes (`64 KiB + 1`) | `ErrPayloadTooLarge` |
| `F-AC3-MALFORMED` | `"{not json"` | `ErrInvalidScore` |
| `F-AC3-TRAILING` | `J-CUSTOM-TIGHT-SOPRANO` + `"{}"` trailing garbage | `ErrInvalidScore` |
| `F-AC3-UNKNOWN-FIELD` | Extra key `"foo": 123` at root or inside range rule | `ErrInvalidScore` |
| `F-AC3-DUP-KEY` | Duplicate `"soprano"` key inside `"ranges"` | `ErrInvalidScore` |
| `F-AC3-EMPTY-ID` | `"id": ""` | `ErrInvalidTarget` / `ErrInvalidScore` |
| `F-AC3-PADDED-ID` | `"id": " my-pack "` | `ErrInvalidTarget` / `ErrInvalidScore` |
| `F-AC3-LONG-ID` | `"id"` length `65` chars | `ErrInvalidTarget` / `ErrInvalidScore` |
| `F-AC3-BAD-ID-CHAR` | `"id": "bad/id spaces!"` (outside `[a-zA-Z0-9._-]`) | `ErrInvalidTarget` / `ErrInvalidScore` |
| `F-AC3-LONG-NAME` | `"name"` length `129` chars | `ErrInvalidScore` / `ErrOutOfRange` |
| `F-AC3-LONG-DESC` | `"description"` length `513` chars | `ErrInvalidScore` / `ErrOutOfRange` |
| `F-AC3-TOO-MANY-RANGES` | `33` range entries (`> 32`) | `ErrOutOfRange` / `ErrInvalidScore` |
| `F-AC3-BAD-ROLE` | `"ranges": { "kazoo": { "minMidi": 60, "maxMidi": 72 } }` | `ErrInvalidTarget` |
| `F-AC3-MIDI-LOW` | `"minMidi": -1` | `ErrOutOfRange` |
| `F-AC3-MIDI-HIGH` | `"maxMidi": 128` | `ErrOutOfRange` |
| `F-AC3-MIDI-INVERTED` | `"minMidi": 72, "maxMidi": 60` | `ErrOutOfRange` |
| `F-AC3-STRAIN-RANGE-LOW` | `"minMidi": 60, "maxMidi": 79, "strainMidi": 59` | `ErrOutOfRange` |
| `F-AC3-STRAIN-RANGE-HIGH` | `"minMidi": 60, "maxMidi": 79, "strainMidi": 80` | `ErrOutOfRange` |
| `F-AC3-STRAIN-BELOW-NEG1` | `"strainMidi": -2` | `ErrOutOfRange` |
| `F-AC3-STRAIN-DUR-ZERO-DEN` | `"strainDuration": { "num": 3, "den": 0 }` | `ErrInvalidDuration` |
| `F-AC3-STRAIN-DUR-NEG-NUM` | `"strainDuration": { "num": -1, "den": 4 }` | `ErrInvalidDuration` |
| `F-AC3-STRAIN-DUR-ZERO-NUM` | `"strainDuration": { "num": 0, "den": 4 }` | `ErrInvalidDuration` |
| `F-AC3-BUILTIN-SPOOF` | Valid JSON containing `"builtIn": true` | Rejected as unknown field OR forced `builtIn: false` (never returns `builtIn: true`) |

- **Boundary / Mutant-Killing Cases:**
  - `M-AC3-1` (64 KiB boundary off-by-one): Exact `65536` bytes valid JSON passes; `65537` fails with `ErrPayloadTooLarge`.
  - `M-AC3-2` (ID length boundary off-by-one): Length `64` passes; length `65` fails.
  - `M-AC3-3` (missing duplicate-key check because `encoding/json` silently takes last key): Caught by `F-AC3-DUP-KEY`.
  - `M-AC3-4` (`DisallowUnknownFields` omitted): Caught by `F-AC3-UNKNOWN-FIELD`.
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 -run 'TestParseRulePack' ./pkg/core/lint/...
  ```

---

### AC-4 — CLI `--pack` and `--rules` Flags

- **Deterministic Fixtures:**
  - `F-AC4-DEFAULT`: `jiwa-cli lint <score.json>` -> exit `0`, compact JSON array matching `choral` diagnostics.
  - `F-AC4-FLAGS`: Test all 4 flag forms before AND after positional target plus `--`:
    - `jiwa-cli lint --pack none <score.json>` -> exit `0`, stdout exactly `[]\n`.
    - `jiwa-cli lint <score.json> --pack=strings` -> exit `0`, stdout matches `strings` diagnostics.
    - `jiwa-cli lint --rules tight.json <score.json>` -> exit `0`, stdout matches `J-CUSTOM-TIGHT-SOPRANO` diagnostics with `"rulePackId":"custom-tight-soprano"`.
    - `jiwa-cli lint -- <score.json>` -> exit `0`, treats `<score.json>` as positional path.
    - `cat <score.json> | jiwa-cli lint --rules=tight.json -` -> exit `0`, reads score from stdin.
  - `F-AC4-ESC`: Run CLI on a score triggering `TESSITURA_STRAIN` (message contains `>=`). Assert raw stdout contains literal `>=` and does **NOT** contain `\u003e=`.
  - **CLI Fail-Closed Error Cases** (all MUST exit `1`, emit compact JSON `DomainError` on `stderr`, and empty `stdout`):
    - `F-AC4-ERR-MUTEX`: `--pack choral --rules tight.json <score.json>`
    - `F-AC4-ERR-DUP-PACK`: `--pack choral --pack strings <score.json>`
    - `F-AC4-ERR-DUP-RULES`: `--rules a.json --rules b.json <score.json>`
    - `F-AC4-ERR-UNKNOWN-FLAG`: `--bogus <score.json>`
    - `F-AC4-ERR-MISSING-VAL`: `--pack` (no value) or `--rules` (no value)
    - `F-AC4-ERR-UNKNOWN-PACK`: `--pack jazz <score.json>`
    - `F-AC4-ERR-EXTRA-POS`: `jiwa-cli lint a.json b.json`
    - `F-AC4-ERR-DOUBLE-STDIN`: `jiwa-cli lint --rules - -`
    - `F-AC4-ERR-BAD-RULES-FILE`: `--rules invalid.json <score.json>`
- **Boundary / Mutant-Killing Cases:**
  - `M-AC4-1` (using Go `flag.FlagSet`): Stops parsing at positional `<score.json>`, fails `jiwa-cli lint <score.json> --pack=strings`.
  - `M-AC4-2` (forgetting `SetEscapeHTML(false)`): Breaks `F-AC4-ESC` and `gate2Parity.test.ts`.
  - `M-AC4-3` (returning `null` instead of `[]` for `none`): Breaks `F-AC4-FLAGS`.
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-cli/...
  ```

---

### AC-5 — Stateful WASM Bridge & Size Budget

- **Deterministic Fixtures:**
  - `F-AC5-LIST`: Call `listRulePacks()`. Returns valid JSON array of 4 `RulePackSummary` objects in order `choral`, `strings`, `keyboard`, `none` with camelCase field `"builtIn": true`.
  - `F-AC5-STATE`: On a session holding an SATB score with a soprano note MIDI `70`:
    1. Call `setRulePack('{"packId":"choral"}')` -> `{ ok: true, activePack: ... }`; `lint()` returns `[]`.
    2. Call `setRulePack('{"customJson":' + JSON.stringify(JSON.stringify(J_CUSTOM_TIGHT_SOPRANO)) + '}')` -> `{ ok: true, activePack: { id: "custom-tight-soprano", builtIn: false, ... } }`.
    3. Verify `activePack` persists across: `lint()`, `dispatch(...)`, `parseDslAndApply(...)`, `undo()`, `redo()`, `loadJSON(...)`, `importMusicXML(...)`, `decodeRehearsalLink(...)`, `newPreset(...)` — every call returns diagnostics stamped with `"rulePackId":"custom-tight-soprano"`.
    4. Call `lint("none")` (stateless override) -> returns `[]` **without** mutating `activePack` (`lint()` right after still reports `custom-tight-soprano`).
    5. Call `newSession()` -> resets `activePack` back to `choral`.
  - `F-AC5-UNDEF`: Invoke `lint(undefined)` and `lint(null)` (simulating `GlobalWasmCommandBridge.call("lint")` passing `len(args)==1` with `js.TypeUndefined`). Expected: uses `activePack`, zero panic, zero error.
  - `F-AC5-1MIB`: Invoke `setRulePack` with a `1,048,577`-byte string (`(1 << 20) + 1`). Expected: rejected with `{ ok: false, error: { code: "ErrPayloadTooLarge", ... } }` before full Go decoding; `activePack` unchanged.
  - `F-AC5-GZIP`: Build `GOOS=js GOARCH=wasm go build -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` and measure `gzip -c /tmp/jiwa-core.wasm | wc -c`. Expected: strictly `< 2,621,440` bytes (`2.50 MiB`).
- **Boundary / Mutant-Killing Cases:**
  - `M-AC5-1` (omitting `js.TypeUndefined` check): Crashes or treats `"undefined"` as an unknown pack ID on zero-arg `lint()`.
  - `M-AC5-2` (`newSession()` forgets to reset `activePack`): Caught by step 5 of `F-AC5-STATE`.
  - `M-AC5-3` (`lint("none")` mutates `h.activePack`): Caught by step 4 of `F-AC5-STATE`.
  - `M-AC5-4` (importing `regexp` bloats WASM over budget): Caught by `F-AC5-GZIP`.
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/...
  GOOS=js GOARCH=wasm go build -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm && test "$(gzip -c /tmp/jiwa-core.wasm | wc -c)" -lt 2621440
  ```

---

### AC-6 — WASM Fail-Closed Atomicity & CLI Parity

- **Deterministic Fixtures:**
  - `F-AC6-ATOMIC`: Set `activePack` to `choral`. Invoke each invalid `setRulePack` payload and assert `{ ok: false, error: ... }` AND that subsequent `lint()` still reflects `choral`:
    - `""`, `"not-json"`, `"{}"` (neither `packId` nor `customJson`),
    - `{"packId":"choral","customJson":"{}"}` (both mutually exclusive fields),
    - `{"packId":"unknown"}`,
    - `{"customJson":"{\"id\":\"\"}"}` (invalid custom pack).
  - `F-AC6-PARITY`: Run both `jiwa-cli lint` and WASM `lint()` on identical score JSON for `choral`, `strings`, `keyboard`, `none`, and a score producing `TESSITURA_STRAIN` (`>=`). Assert **byte-identical** JSON output.
- **Boundary / Mutant-Killing Cases:**
  - `M-AC6-1` (mutating `h.activePack = nil` before parsing `customJson`): Caught by `F-AC6-ATOMIC`.
  - `M-AC6-2` (HTML escaping mismatch `>=` vs `\u003e=`): Caught by `F-AC6-PARITY` and `gate2Parity.test.ts`.
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 ./cmd/jiwa-wasm/...
  npm --prefix web run test -- src/core-client/__tests__/gate2Parity.test.ts
  ```

---

### AC-7 — TypeScript Contracts, WASM Client & ISP Cap

- **Deterministic Fixtures:**
  - `F-AC7-CONTRACTS`: Typecheck confirms `web/src/contracts` exports `RulePackSummary`, `SetRulePackRequest`, `SetRulePackResult`, `LintDiagnostic.rulePackId?`, and `ScoreCorePort.{listRulePacks,setRulePack}`. CamelCase keys match Go wire contract (`builtIn`, `packId`, `customJson`, `activePack`, `rulePackId`).
  - `F-AC7-ISP`: `web/src/editor/domain/ports.ts` contains **strictly `15`** `export interface` blocks, each with `<= 4` methods. `RulePackPort` is declared as `export type RulePackPort = { ... }` (2 methods). `EditorShellDeps.coreRulePacks` is optional so `timbre.test.ts` remains green.
  - `F-AC7-LOC`: Every file matching `web/src/editor/domain/*.ts` has `<= 500` lines (`rulePackPolicy.ts` extracted to keep `editorSession.ts` below `490` lines).
- **Boundary / Mutant-Killing Cases:**
  - `M-AC7-1` (declaring `export interface RulePackPort` instead of `export type`): Immediately breaks `valueObjects.test.ts` (`16 != 15`).
  - `M-AC7-2` (inlining policy into `editorSession.ts` pushing it `> 500` LOC): Immediately breaks `domainPurity.test.ts`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run typecheck
  npm --prefix web run test -- src/editor/__tests__/valueObjects.test.ts src/editor/__tests__/domainPurity.test.ts src/core-client/__tests__/wasmClient.test.ts
  ```

---

### AC-8 — Editor Session & Click-to-Jump Navigation

- **Deterministic Fixtures:**
  - `F-AC8-HYDRATE`: On `EditorShell.mount()`, `coreRulePacks.listRulePacks()` is called once after `coreLife.init()`, dispatching `HydrateRulePacks` and setting default `activeRulePackId === "choral"`.
  - `F-AC8-SWITCH`: Selecting `"strings"`, `"keyboard"`, `"none"` updates `activeRulePackId` and `diagnostics`, emits `RenderOverlay` and `AnnouncePolite`, and calls `engraver.render` **0** additional times (zero Verovio re-engraving).
  - `F-AC8-FAIL`: Submitting invalid JSON via `ApplyCustomRulePackJson` sets non-null `rulePackError`, preserves draft text in custom drawer, and leaves `activeRulePackId` and `diagnostics` unchanged.
  - `F-AC8-JUMP`: Clicking a diagnostic row dispatches `JumpToDiagnostic` with `eventId = diag.eventIds[0]`. Session moves cursor and single-event selection to `eventId`, emitting `RenderOverlay`, `ScrollEventIntoView`, and `FocusCanvas`.
- **Boundary / Mutant-Killing Cases:**
  - `M-AC8-1` (calling `engraver.render` on pack switch): Caught by render spy count `=== 0`.
  - `M-AC8-2` (clearing draft JSON on failed apply): Caught by `F-AC8-FAIL`.
  - `M-AC8-3` (`JumpToDiagnostic` emits `FocusCanvas` without updating `selectedIds`): Breaks hairline illumination and `F-AC8-JUMP`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/editor/__tests__/editorShell.test.ts
  ```

---

### AC-9 — Arrange Linter Rail UI & Rehearse Airgap

- **Deterministic Fixtures:**
  - `F-AC9-DOM`: In Arrange posture with loaded score, `ChoralLinterRailView` (constructible with zero args) renders:
    - `.jiwa-linter-rail` (`hidden === false`)
    - `[data-testid="rule-pack-select"]` with options `choral`, `strings`, `keyboard`, `none`, `custom`
    - When `custom` selected: `[data-testid="rule-pack-custom-drawer"]`, `[data-testid="rule-pack-custom-json"]`, `[data-testid="rule-pack-apply-btn"]`, `[data-testid="rule-pack-cancel-btn"]`, `[data-testid="rule-pack-error"]` (`hidden === true` when `rulePackError === null`)
    - Diagnostic rows as `<button type="button" class="jiwa-linter-item" data-testid="linter-item" data-lint-code="..." data-event-id="...">`, adding `.is-selected` when active.
  - `F-AC9-FOCUS`: While typing in `rule-pack-custom-json` `<textarea>`, trigger multiple `renderViews` updates (hover / playhead ticks). Assert `document.activeElement === textarea` and cursor/value remain intact.
  - `F-AC9-REHEARSE`: Switch snapshot posture to `"rehearse"`. Assert `root.hidden === true` AND `root.children.length === 0`.
- **Boundary / Mutant-Killing Cases:**
  - `M-AC9-1` (`root.replaceChildren()` called on every render in Arrange): Destroys textarea focus; caught by `F-AC9-FOCUS`.
  - `M-AC9-2` (hiding rail with CSS only in Rehearse while leaving DOM children mounted): Caught by `root.children.length === 0`.
  - `M-AC9-3` (making constructor deps required): Breaks zero-arg construction check in `chromeViews.test.ts`.
- **SEiT Verification Oracle:**
  ```bash
  npm --prefix web run test -- src/editor/__tests__/chromeViews.test.ts
  ```

---

### AC-10 — Unit & Integration Suite Green

- **Deterministic Check:** Full Go core + CLI + WASM test suite with `-race`, TypeScript strict typecheck, and Vitest unit suite all exit `0` with zero failures or skipped suites.
- **SEiT Verification Oracle:**
  ```bash
  go test -race -count=1 ./pkg/core/... ./cmd/... && npm --prefix web run typecheck && npm --prefix web run test
  ```

---

### AC-11 — Playwright E2E Verification (`1440×900`, Offline)

- **Deterministic Fixture (`F-AC11-E2E-FLOW`):**
  1. Launch `web/e2e/rule-packs-and-header.spec.ts` (`test.describe("Rule Packs & Linter Rail", ...)`) offline at `1440×900`. Track `console.error`, `pageerror`, and HTTP `>= 400` / external network requests (all must equal `0`).
  2. Click the real `Abide With Me (Demo)` button; assert rendered SVG `g.note` count `> 20`.
  3. Confirm `[data-testid="rule-pack-select"]` defaults to `"choral"` with `0` diagnostics.
  4. Switch through `"strings"`, `"keyboard"`, `"none"`; confirm zero errors and empty list on `"none"`.
  5. Select `"custom"`, paste `{"id":"","ranges":{}}`, click `[data-testid="rule-pack-apply-btn"]`; confirm `[data-testid="rule-pack-error"]` is visible and textarea draft text is preserved.
  6. Replace textarea with `J-CUSTOM-TIGHT-SOPRANO`, click `[data-testid="rule-pack-apply-btn"]`; confirm `linter-item` count `> 0` and tessitura halos render on canvas.
  7. Click the first `[data-testid="linter-item"]`; confirm it gains `.is-selected` and corresponding note is selected.
  8. Press `\` to enter Rehearse posture; confirm `0` visible `.jiwa-linter-rail` nodes and zero child nodes.
- **SEiT Verification Oracle:**
  ```bash
  GOOS=js GOARCH=wasm go build -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm \
    && npm --prefix web run build \
    && npm --prefix web run test:e2e -- e2e/rule-packs-and-header.spec.ts
  ```

---

### AC-12 — Goal Progress & Charter Proof Gate

- **Deterministic Fixtures:**
  - `F-AC12-ORACLE`: Run `./scripts/goal-rule-packs-oracle.sh`. Expected: Checks 1–6 pass (`6/7`, `BIZWF_ORACLE_METRIC=85.71`). Only Check 7 (Engraved Score Header, Epic 2) remains failing.
  - `F-AC12-PATHS`: Verify `git diff --name-only origin/main...HEAD` (or working tree diff) touches **only** Charter Allowed Paths (`pkg/core/lint/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`) and has **zero** edits to `pkg/core/score/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
- **SEiT Verification Oracle:**
  ```bash
  ./scripts/goal-rule-packs-oracle.sh
  git diff --name-only
  ```

---

## 4. Behavioral Mutant-Kill Summary

| Mutant Behavior | Fixture That Kills It |
| :--- | :--- |
| Using `float64` anywhere in `pkg/core/lint` or `pkg/core/score` | `F-AC1-NOFLOAT` |
| Bucket voice-leading tracks by `role` instead of `(partIdx, staffIdx)` | `F-AC2-STRINGS` |
| Scanning only `p.Staves[0]` on multi-staff Piano/Organ parts | `F-AC2-KBD` |
| Leaving parallel/crossing checks enabled on `keyboard` pack | `F-AC2-KBD` |
| Using written MIDI instead of sounding MIDI (`written + transpose`) | `F-AC2-TRANSPOSE` |
| Emitting duplicate `Diagnostic.ID` values on multi-note chords | `F-AC2-CHORD` |
| Allowing duplicate JSON keys, unknown fields, or `> 64 KiB` payloads | `F-AC3-DUP-KEY`, `F-AC3-UNKNOWN-FIELD`, `F-AC3-OVER64K` |
| Using Go `flag.FlagSet` (stops at positional arg) | `F-AC4-FLAGS` |
| Omitting `SetEscapeHTML(false)` in CLI JSON encoder | `F-AC4-ESC`, `F-AC6-PARITY` |
| Forgetting `js.TypeUndefined` guard on zero-arg WASM `lint()` | `F-AC5-UNDEF` |
| Mutating `activePack` on failed `setRulePack` or stateless `lint(pack)` | `F-AC6-ATOMIC`, `F-AC5-STATE` |
| Declaring `RulePackPort` as `export interface` (`16` interfaces) | `F-AC7-ISP` |
| Exceeding `500` LOC in `web/src/editor/domain/*.ts` | `F-AC7-LOC` |
| Re-engraving Verovio on pack switch | `F-AC8-SWITCH` |
| Rebuilding rail DOM on hover/playhead tick (loses textarea focus) | `F-AC9-FOCUS` |
| Leaving rail DOM nodes mounted in Rehearse posture | `F-AC9-REHEARSE`, `F-AC11-E2E-FLOW` |
