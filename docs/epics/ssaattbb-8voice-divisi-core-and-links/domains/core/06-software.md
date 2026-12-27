# 06. Software Delivery Report — `core` (`ssaattbb-8voice-divisi-core-and-links`)

> **Epic:** `ssaattbb-8voice-divisi-core-and-links` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 1, `--type fast`)  
> **Bounded Domain:** `core`  
> **Status:** Complete — Ready for Tier 2 Tech Lead Review  
> **Write Scope (5 code/test files):** `pkg/core/score/score.go`, `pkg/core/score/factory.go`, `pkg/core/score/rehearsal_link.go`, `pkg/core/score/divisi_test.go`, `cmd/jiwa-wasm/protocol_test.go`

---

## 1. Summary of Changes

Implemented the 8-voice `ssaattbb-choir` divisi ensemble preset and collision-free rehearsal link focus tokens (`s1..b2` and `part:<nodeId>`) with pure-Go unit tests, JW1 round-trip tests, and WASM bridge protocol parity tests. Zero runtime routing files (`command_v2.go`, `cmd/jiwa-cli/**`, `cmd/jiwa-wasm/protocol.go`) or out-of-scope/protected paths were modified.

| Task ID | Files Touched | Summary |
| :--- | :--- | :--- |
| **`CORE-01`** | `pkg/core/score/score.go` (+1/-0), `pkg/core/score/factory.go` (+11/-0), `pkg/core/score/divisi_test.go` (new) | Added `PresetSSAATTBBChoir EnsemblePreset = "ssaattbb-choir"` and 8-part template (`S1`, `S2`, `A1`, `A2`, `T1`, `T2`, `B1`, `B2` with vocal roles and `treble` x4 / `treble-8vb` x2 / `bass` x2 clefs). Added invariant, playback compilation, and `InitEnsemblePresetCommand` undo/redo tests. |
| **`CORE-02`** | `pkg/core/score/rehearsal_link.go` (+21/-6), `pkg/core/score/divisi_test.go` | Extracted flat early-return `validateRehearsalFocus(focus string) error` accepting classic tokens (`""`, `"s"`, `"a"`, `"t"`, `"b"`, `"pno"`, `"all"`), explicit lowercase divisi tokens (`"s1"`, `"s2"`, `"a1"`, `"a2"`, `"t1"`, `"t2"`, `"b1"`, `"b2"`), explicit canonical part IDs (`"part:"` + `NodeID` with `PrefixPart` and `Validate() == nil`, zero `regexp`), and valid `PartRole` values. Added 40-case validation matrix and 8-voice JW1 round-trip tests (including percent-escaped `focus=part%3Ap_5`). |
| **`CORE-03`** | `cmd/jiwa-wasm/protocol_test.go` (+81/-0) | Appended `TestWasmProtocolSSAATTBBDivisiAndLinks` covering `NewPreset("ssaattbb-choir")`, `CompilePlayback`, `EncodeRehearsalLink`/`DecodeRehearsalLink` for `"t2"` and explicit `"part:<id>"`, and `ErrInvalidTarget` rejection for `"part:"`, `"part:m_1"`, and `"s3"`. |
| **`CORE-04`** | Verification only | Verified full race test suite, purity/LOC checks, CLI pipelines, WASM gzip size budget, ontology check, protected-path diff check, and frozen goal oracle. |

---

## 2. TDD & Design Compliance

- **TDD Red-Green-Refactor:** Created `pkg/core/score/divisi_test.go` first and confirmed compile failure (`undefined: score.PresetSSAATTBBChoir`) before editing `score.go`, `factory.go`, and `rehearsal_link.go`.
- **Purity & Complexity Ceilings:**
  - Zero `float32`/`float64` in non-test `pkg/core/score/*.go` (verified by `TestStaticCorePurity` and frozen oracle).
  - Zero `"regexp"` imports in non-test `pkg/core/score/*.go`.
  - Exact quoted literals `"s1"`, `"s2"`, `"a1"`, `"a2"`, `"t1"`, `"t2"`, `"b1"`, `"b2"`, and `"part:"` kept explicitly in `pkg/core/score/rehearsal_link.go`.
  - Non-test file sizes: `score.go` (`321` LOC), `factory.go` (`193` LOC), `rehearsal_link.go` (`359` LOC) — all well below `500` LOC.
- **Minor Spec Alignment Note:** `05b-tasks.md` `CORE-03` referred to `fullScore.parts` on `DecodeRehearsalLink`, whereas the existing `RehearsalDecodeBridgeResponse` contract in `cmd/jiwa-wasm/protocol.go` serializes the decoded score under JSON key `"score"` (`decResp.Score`). `protocol.go` was left untouched and the test asserts against `decResp.Score`.
- **Note on Existing `01-destination-document.md` / `05b-tasks.md`:** Left `.bizwf/goals/.gitignore` (pre-existing unstaged runtime diff) untouched.

---

## 3. Verification & Oracle Evidence

| Check | Command | Result |
| :--- | :--- | :--- |
| **`CORE-01` / `CORE-02` Targeted Tests** | `go test -race -count=1 -v -run 'Test(SSAATTBB\|RehearsalLinkDivisi\|RehearsalLinkSSAATTBB)' ./pkg/core/score/...` | PASS (`1.030s`, all subtests green) |
| **`CORE-03` WASM Protocol Test** | `go test -race -count=1 -v -run 'TestWasmProtocolSSAATTBB' ./cmd/jiwa-wasm/...` | PASS (`1.023s`) |
| **Full Core / CLI / WASM Race Suite** | `go test -race -count=1 ./pkg/core/... ./cmd/...` | PASS (`pkg/core`, `dsl`, `lint`, `measure`, `musicxml`, `note`, `playback`, `score`, `session`, `jiwa-cli`, `jiwa-wasm` all ok; includes `TestStaticCorePurity`) |
| **Zero `regexp` & `<= 500` LOC** | `grep -rn '"regexp"' pkg/core/score/` + `awk` LOC check | PASS (0 hits; max modified file 359 LOC) |
| **CLI Replay / Validate / Playback** | `echo '{"preset":"ssaattbb-choir","ops":[]}' \| go run ./cmd/jiwa-cli replay - \| go run ./cmd/jiwa-cli validate -` & `compile-playback --no-humanize -` | PASS (`{"ok":true}`, exit `0`) |
| **WASM Gzip Size Budget** | `GOOS=js GOARCH=wasm go build -ldflags="-s -w" ./cmd/jiwa-wasm` + `gzip -9` | PASS (`2,053,760` bytes < `2,621,440` bytes / `2.5 MB`) |
| **Ontology Check** | `bizwf ontology check` | PASS (`177 files checked`, 0 diagnostics) |
| **Protected / Out-of-Scope Diff Guard** | `git diff --name-only -- <protected/out-of-scope paths>` | PASS (empty) |
| **Frozen Goal Oracle** | `./scripts/goal-rehearsal-ux-oracle.sh` | PASS for Epic 1 (`BIZWF_ORACLE_METRIC=27.27 >= 18.18`, `checks=3/11`: `check:go-core-zero-regression`, `check:ssaattbb-8voice-divisi-core-and-links`, and `check:web-typecheck-and-unit-tests` passed; remaining 8 failures are downstream `free-choral-wedge` web UI/playback/E2E epics, so script exits `1` because full-goal threshold is `11/11`) |

### Changed Files (`git diff --stat`)
- `pkg/core/score/score.go`: `+1 / -0`
- `pkg/core/score/factory.go`: `+11 / -0`
- `pkg/core/score/rehearsal_link.go`: `+21 / -6`
- `pkg/core/score/divisi_test.go`: new (`199` lines)
- `cmd/jiwa-wasm/protocol_test.go`: `+81 / -0`
