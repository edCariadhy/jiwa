# 05b. Implementation Task DAG — `core` (`ssaattbb-8voice-divisi-core-and-links`)

> **Epic:** `ssaattbb-8voice-divisi-core-and-links` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 1, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope (5 files):** `pkg/core/score/score.go`, `pkg/core/score/factory.go`, `pkg/core/score/rehearsal_link.go`, `pkg/core/score/divisi_test.go`, `cmd/jiwa-wasm/protocol_test.go`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/score/command_v2.go`, `pkg/core/score/id.go`, `pkg/core/score/jw1.go`, `pkg/core/measure/**`, `pkg/core/note/**`, `pkg/core/playback/**`, `pkg/core/musicxml/**`, `pkg/core/session/**`, `pkg/core/lint/**`, `pkg/core/dsl/**`, `pkg/core/purity_test.go`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/protocol.go`, `web/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`CORE-01`** | 8-Voice `ssaattbb-choir` Ensemble Preset & Pure-Go Invariant Tests | `[]` | `PresetSSAATTBBChoir` constant, 8-part `presetTemplates` entry, `divisi_test.go` preset/command/playback tests |
| **`CORE-02`** | Divisi (`s1..b2`) & Explicit Part-ID (`part:<nodeId>`) Rehearsal Link Validation & JW1 Round-Trip | `["CORE-01"]` | `validateRehearsalFocus` helper in `rehearsal_link.go`, positive/negative validation matrix & 8-voice JW1 round-trip tests in `divisi_test.go` |
| **`CORE-03`** | WASM Bridge Protocol Parity Tests for SSAATTBB & Divisi Rehearsal Links | `["CORE-02"]` | `TestWasmProtocolSSAATTBBDivisiAndLinks` in `cmd/jiwa-wasm/protocol_test.go` |
| **`CORE-04`** | Full Core/CLI/WASM Race Suite, Purity, WASM Size Budget, Ontology & Frozen Oracle Gate | `["CORE-03"]` | Deterministic verification of all 3 acceptance gates (`>= 2/11` oracle checks, `BIZWF_ORACLE_METRIC >= 18.18`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Floating-Point Types in `pkg/core/score`:** Never use `float32` or `float64` in any non-test `pkg/core/score/*.go` file (including avoiding accidental mentions in code; enforced by `pkg/core/purity_test.go` and `scripts/goal-rehearsal-ux-oracle.sh`).
2. **Stdlib-Only & Zero `regexp`:** `pkg/core/score` remains stdlib-only with zero `"regexp"` import; validate explicit `part:<nodeId>` targets using existing zero-allocation `NodeID.Prefix()` and `NodeID.Validate()`.
3. **No Redundant Wiring:** `InitEnsemblePresetCommand.Validate()`, `cmd/jiwa-cli` (`replay`), and `cmd/jiwa-wasm/protocol.go` (`NewPreset`, `EncodeRehearsalLink`, `DecodeRehearsalLink`) already delegate through `presetTemplates` and `RehearsalLinkCodec`. Do not edit `command_v2.go`, `cmd/jiwa-cli/main.go`, or `cmd/jiwa-wasm/protocol.go`.
4. **Oracle Source-Level Token Literals:** `scripts/goal-rehearsal-ux-oracle.sh` explicitly scans `pkg/core/score/rehearsal_link.go` for the exact quoted string literals `"s1"`, `"s2"`, `"a1"`, `"a2"`, `"t1"`, `"t2"`, `"b1"`, `"b2"` and `"part:"`. Keep them as explicit literals in `pkg/core/score/rehearsal_link.go`.
5. **Complexity & File-Size Ceilings:** Keep every non-test Go file in `pkg/core/score/` `<= 500` LOC, functions `<= 50` LOC, nesting `<= 3`, and cognitive complexity `<= 15` using flat early-return guard clauses.

---

## 3. Detailed Task Specifications

### `CORE-01` — 8-Voice `ssaattbb-choir` Ensemble Preset & Pure-Go Invariant Tests
- **`deps`:** `[]`
- **`blast_radius`:**
  - `pkg/core/score/score.go` *(modify — add `PresetSSAATTBBChoir` constant)*
  - `pkg/core/score/factory.go` *(modify — add `case PresetSSAATTBBChoir:` in `presetTemplates`)*
  - `pkg/core/score/divisi_test.go` *(new — `package score_test`)*
- **Implementation Requirements:**
  - In `pkg/core/score/score.go`, add `PresetSSAATTBBChoir EnsemblePreset = "ssaattbb-choir"` to the `EnsemblePreset` constant block.
  - In `pkg/core/score/factory.go`, add `case PresetSSAATTBBChoir:` in `presetTemplates` returning 8 parts in exact order:
    1. `Soprano 1` (`shortName: "S1"`, `role: RoleSoprano`, `clefs: []string{string(ClefTreble)}`)
    2. `Soprano 2` (`shortName: "S2"`, `role: RoleSoprano`, `clefs: []string{string(ClefTreble)}`)
    3. `Alto 1` (`shortName: "A1"`, `role: RoleAlto`, `clefs: []string{string(ClefTreble)}`)
    4. `Alto 2` (`shortName: "A2"`, `role: RoleAlto`, `clefs: []string{string(ClefTreble)}`)
    5. `Tenor 1` (`shortName: "T1"`, `role: RoleTenor`, `clefs: []string{string(ClefTreble8vb)}`)
    6. `Tenor 2` (`shortName: "T2"`, `role: RoleTenor`, `clefs: []string{string(ClefTreble8vb)}`)
    7. `Bass 1` (`shortName: "B1"`, `role: RoleBass`, `clefs: []string{string(ClefBass)}`)
    8. `Bass 2` (`shortName: "B2"`, `role: RoleBass`, `clefs: []string{string(ClefBass)}`)
  - Create `pkg/core/score/divisi_test.go` (`package score_test`) with tests covering:
    - `TestSSAATTBBPresetInvariants`: constructs `score.NewPreset(score.PresetSSAATTBBChoir, score.Config{})`, asserts `Score.Validate() == nil`, `len(Parts) == 8`, exact `Name`, `ShortName`, `Role`, single `Staff` with exact `Clef`, unique canonical `p_<N>` `PartID`s, and `playback.DefaultPlaybackCompiler{}.Compile(s, 0, playback.CompileOptions{Humanize: false})` succeeds with `TotalDurationSec == 8.0` and `len(MeasureSpans) == 4`.
    - `TestSSAATTBBInitEnsemblePresetCommandUndoRedo`: uses `session.New()`, dispatches `score.InitEnsemblePresetCommand{Preset: score.PresetSSAATTBBChoir}`, verifies 8 parts (`S1..B2`), calls `Undo()` (verifies restoration to 1-part default melody), and `Redo()` (verifies 8 parts restored cleanly).
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestSSAATTBB' ./pkg/core/score/...
  ```
- **`done_when`:** `TestSSAATTBBPresetInvariants` and `TestSSAATTBBInitEnsemblePresetCommandUndoRedo` pass with `-race`, `score.go` and `factory.go` remain `<= 500` LOC with zero floats, and `command_v2.go` is untouched.

---

### `CORE-02` — Divisi (`s1..b2`) & Explicit Part-ID (`part:<nodeId>`) Rehearsal Link Validation & JW1 Round-Trip
- **`deps`:** `["CORE-01"]`
- **`blast_radius`:**
  - `pkg/core/score/rehearsal_link.go` *(modify — extend focus validation via flat helper `validateRehearsalFocus`)*
  - `pkg/core/score/divisi_test.go` *(modify — add focus validation matrix & 8-voice JW1 round-trip tests)*
- **Implementation Requirements:**
  - In `pkg/core/score/rehearsal_link.go`, extract a flat, early-return helper `validateRehearsalFocus(focus string) error` called by `RehearsalLinkParams.Validate(barCount int)`:
    - Accept classic tokens `""`, `"s"`, `"a"`, `"t"`, `"b"`, `"pno"`, `"all"` **and** explicit lowercase divisi tokens `"s1"`, `"s2"`, `"a1"`, `"a2"`, `"t1"`, `"t2"`, `"b1"`, `"b2"` (preserving exact quoted literals in `rehearsal_link.go` for the frozen oracle).
    - When `strings.HasPrefix(focus, "part:")`: set `target := NodeID(strings.TrimPrefix(focus, "part:"))`; return `nil` iff `target.Prefix() == PrefixPart && target.Validate() == nil` (enforces `^part:p_[1-9][0-9]*$` with zero `regexp`), otherwise return `NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid focus %q", focus))`.
    - Fall back to `if PartRole(focus).IsValid() { return nil }`, else return `NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid focus %q", focus))`.
    - Keep `RehearsalLinkParams.Validate(barCount int)` strictly stateless/pure (no Score lookup, no case-folding).
  - In `pkg/core/score/divisi_test.go`, add tests covering:
    - `TestRehearsalLinkDivisiAndPartFocusValidation`: table-driven validation matrix checking:
      - Valid classic aliases (`""`, `"all"`, `"s"`, `"a"`, `"t"`, `"b"`, `"pno"`), vocal roles (`"soprano"`, `"alto"`, `"tenor"`, `"bass"`), all 8 divisi tokens (`"s1"`, `"s2"`, `"a1"`, `"a2"`, `"t1"`, `"t2"`, `"b1"`, `"b2"`), and valid explicit part IDs (`"part:p_1"`, `"part:p_5"`, `"part:p_42"`).
      - Invalid tokens returning `*score.DomainError` with `Code == score.ErrInvalidTarget`: `"part:"`, `"part:p_"`, `"part:p_0"`, `"part:m_1"`, `"part:s_1"`, `"part:v_1"`, `"part:e_1"`, `"part:foo"`, `"part:p_1 extra"`, `"part:P_1"`, `"s0"`, `"s3"`, `"a3"`, `"t0"`, `"b9"`, `"S1"`, `"T2"`, `"kazoo"`.
    - `TestRehearsalLinkSSAATTBBRoundTrip`: encodes an 8-voice `PresetSSAATTBBChoir` score with `RehearsalLinkCodec{}` across divisi focus tokens (`"s2"`, `"t2"`, `"b2"`) and explicit part-ID focus (`"part:" + string(s.Parts[1].PartID)`):
      - Asserts `res.Ok`, `res.CharLength <= score.MaxRehearsalHashChars`, and decoded `Score` preserves all 8 parts' `Name`, `ShortName` (`S1..B2`), `Role`, and `Clef` verbatim alongside `Params.Focus` (never collapsing `s2` into `s1` or `t2` into `t1`).
      - Also verifies decoding a percent-escaped hash variant where `focus=part:p_5` is rewritten to `focus=part%3Ap_5` unescapes cleanly to `Params.Focus == "part:p_5"`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'Test(SSAATTBB|RehearsalLinkDivisi|RehearsalLinkSSAATTBB)' ./pkg/core/score/...
  ```
- **`done_when`:** All positive/negative focus validation cases and 8-voice JW1 round-trip tests (including percent-escaped `part%3Ap_5`) pass with `-race`, `rehearsal_link.go` contains the exact quoted literals `"s1".."b2"` and `"part:"`, has zero `regexp`/float tokens, and stays `<= 500` LOC.

---

### `CORE-03` — WASM Bridge Protocol Parity Tests for SSAATTBB & Divisi Rehearsal Links
- **`deps`:** `["CORE-02"]`
- **`blast_radius`:**
  - `cmd/jiwa-wasm/protocol_test.go` *(modify — append new test function; zero edits to `cmd/jiwa-wasm/protocol.go`)*
- **Implementation Requirements:**
  - Add `TestWasmProtocolSSAATTBBDivisiAndLinks` in `cmd/jiwa-wasm/protocol_test.go` exercising `NewBridgeHandler()`:
    1. Call `h.NewPreset("\"ssaattbb-choir\"")`; assert `resp.Ok`, `resp.FullScore != nil`, `len(resp.FullScore.Parts) == 8`, exact `ShortName`s `["S1","S2","A1","A2","T1","T2","B1","B2"]`, and expected clefs (`treble` x4, `treble-8vb` x2, `bass` x2).
    2. Call `h.CompilePlayback("{\"humanize\":false}")`; assert valid `playback.Plan` with `TotalDurationSec == 8.0` and `len(MeasureSpans) == 4`.
    3. Call `h.EncodeRehearsalLink("{\"mode\":\"rehearse\",\"focus\":\"t2\",\"loop\":{\"startBar\":1,\"endBar\":4},\"rate\":0.85}")` -> assert `Ok == true` and `CharLength <= score.MaxRehearsalHashChars`; call `h.DecodeRehearsalLink(encRes.Hash)` -> assert `ok: true`, `params.focus == "t2"`, and decoded `fullScore.parts` length `8` with `S1..B2`.
    4. Capture `s2PartFocus := "part:" + string(presetResp.FullScore.Parts[1].PartID)`, encode via `h.EncodeRehearsalLink` with `focus: s2PartFocus`, decode via `h.DecodeRehearsalLink`, and assert `ok: true` with exact `params.focus == s2PartFocus`.
    5. Call `h.EncodeRehearsalLink` with invalid focus values (`"part:"`, `"part:m_1"`, `"s3"`) and assert `Ok == false` with `Error.Code == score.ErrInvalidTarget`.
- **`oracle`:**
  ```bash
  go test -race -count=1 -v -run 'TestWasmProtocolSSAATTBB' ./cmd/jiwa-wasm/...
  ```
- **`done_when`:** `TestWasmProtocolSSAATTBBDivisiAndLinks` passes with `-race` and `cmd/jiwa-wasm/protocol.go` remains untouched.

---

### `CORE-04` — Full Core/CLI/WASM Race Suite, Purity, WASM Size Budget, Ontology & Frozen Oracle Gate
- **`deps`:** `["CORE-03"]`
- **`blast_radius`:** Verification-only (zero file edits; proves Gates 1–3 of `01-destination-document.md`).
- **Implementation Requirements:**
  - Run full Go core and CLI/WASM test suite with `-race -count=1` (including `pkg/core/purity_test.go`).
  - Confirm zero `float32`/`float64` tokens in non-comment code and zero `"regexp"` imports in non-test `pkg/core/score/*.go` (enforced via `TestStaticCorePurity`, `bizwf ontology check`, and the frozen oracle), plus `<= 500` LOC ceiling on every non-test `pkg/core/score/*.go` file.
  - Verify real CLI `replay` -> `validate` and `replay` -> `compile-playback --no-humanize` pipelines for `{"preset":"ssaattbb-choir","ops":[]}`.
  - Compile `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-divisi.wasm ./cmd/jiwa-wasm` and verify `gzip -9 -c /tmp/jiwa-core-divisi.wasm | wc -c` is strictly `< 2621440` bytes (`2.5 MB`), then remove `/tmp/jiwa-core-divisi.wasm`.
  - Run `bizwf ontology check` (`0` diagnostics).
  - Verify `git diff --name-only main` contains zero edits outside the 5 target code/test files and `docs/epics/ssaattbb-8voice-divisi-core-and-links/**` (ignoring untracked or pre-existing `.bizwf/goals/.gitignore` runtime metadata).
  - Run `./scripts/goal-rehearsal-ux-oracle.sh` and confirm `check:go-core-zero-regression` and `check:ssaattbb-8voice-divisi-core-and-links` pass (`>= 2/11`, `BIZWF_ORACLE_METRIC >= 18.18`).
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... ./cmd/... && \
  ! grep -rn '"regexp"' --include='*.go' --exclude='*_test.go' pkg/core/score/ && \
  awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' $(ls pkg/core/score/*.go | grep -v '_test.go$') && \
  echo '{"preset":"ssaattbb-choir","ops":[]}' | go run ./cmd/jiwa-cli replay - | go run ./cmd/jiwa-cli validate - && \
  echo '{"preset":"ssaattbb-choir","ops":[]}' | go run ./cmd/jiwa-cli replay - | go run ./cmd/jiwa-cli compile-playback --no-humanize - >/dev/null && \
  GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core-divisi.wasm ./cmd/jiwa-wasm && \
  GZ_BYTES=$(gzip -9 -c /tmp/jiwa-core-divisi.wasm | wc -c) && rm -f /tmp/jiwa-core-divisi.wasm && test "$GZ_BYTES" -lt 2621440 && \
  bizwf ontology check && \
  test -z "$(git diff --name-only -- docs/ontology.cue pkg/core/measure pkg/core/note pkg/core/playback pkg/core/musicxml pkg/core/session pkg/core/lint pkg/core/dsl pkg/core/purity_test.go pkg/core/score/command_v2.go pkg/core/score/id.go pkg/core/score/jw1.go cmd/jiwa-cli cmd/jiwa-wasm/protocol.go web testdata/corpus scripts/goal-rehearsal-ux-oracle.sh scripts/goal-verify.sh .github/workflows Makefile go.mod go.sum)" && \
  ./scripts/goal-rehearsal-ux-oracle.sh | tee /tmp/divisi-oracle.out && \
  grep -q 'BIZWF_ORACLE_METRIC=' /tmp/divisi-oracle.out && \
  awk -F= '/^BIZWF_ORACLE_METRIC=/{exit !($2 >= 18.18)}' /tmp/divisi-oracle.out
  ```
- **`done_when`:** All commands in the oracle exit `0`, WASM gzipped size is `< 2,621,440` bytes, `bizwf ontology check` passes, zero protected/out-of-scope files are modified, and `./scripts/goal-rehearsal-ux-oracle.sh` passes `check:go-core-zero-regression` and `check:ssaattbb-8voice-divisi-core-and-links` (`BIZWF_ORACLE_METRIC >= 18.18`).
