# 06. Software Implementation — `score-core` (`articulations-fermata-ornaments`)

> **Epic:** `articulations-fermata-ornaments` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 3)  
> **Bounded Domain:** `score-core` (Wave 1)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Complete — Ready for Tier 2 Tech Lead Review  
> **Exclusive Write Scope:** `pkg/core/note/**`, `pkg/core/score/**`

---

## 1. Summary of Changes (`SC-01` – `SC-04`)

Implemented the pure, rational-time expression AST, rest-fermata pinning invariants, typed atomic expression commands, and backward-compatible `jw1` rehearsal-link serialization via TDD Red-Green-Refactor:

| Task | Files | LOC | Summary |
| :--- | :--- | :---: | :--- |
| **`SC-01`** | `pkg/core/note/expression.go` *(new)* | 298 | Closed `ArticulationKind` (`staccato < accent < marcato < tenuto`), `FermataKind` (`normal`, `angled`, `square`), `OrnamentKind` (`trill < turn < mordent`) with `Rank()` / `IsValid()`; $O(n)$ bitmap normalizers `NormalizeArticulations` / `NormalizeOrnaments`; `Event` methods `HasExpressions`, `ToggleArticulation`, `WithFermata`, `ToggleOrnament`, `EqualExpressions`, `validateExpressions`. |
| **`SC-01`** | `pkg/core/note/event.go` | 429 | Added `Articulations`, `Fermata`, `Ornaments` with `omitempty` JSON tags; invoked `validateExpressions()` across `KindNote`, `KindChord`, and `KindRest`; deep-copied all three fields in `Clone()`. |
| **`SC-01`** | `pkg/core/note/expression_test.go` *(new)* | 351 | Covers `F-01A`, `F-01B`, `F-01C` (JSON `omitempty`), `F-01D` (dedup/ordering/non-mutation), `F-01N1`–`F-01N5`, `M-01`, `M-02`, `M-03`, and event mutator guards. |
| **`SC-02`** | `pkg/core/score/apply_event.go` | 467 | Pinned `(ev.IsPitched() \|\| ev.Fermata != nil)` in `collectSurvivingNotes`; added `collectSurvivingWithinCapacity`. |
| **`SC-02`** | `pkg/core/score/apply_score.go` | 339 | Updated `applySetTimeSignature` and `applySetPickupDuration` to filter surviving rest fermatas via `collectSurvivingWithinCapacity`. |
| **`SC-02`** | `pkg/core/score/apply_helpers.go` | 215 | Added `ea.EqualExpressions(eb)` comparison in `measureEqual` so `buildDiffPatch` captures expression-only deltas. |
| **`SC-02`** | `pkg/core/score/rest_fermata_test.go` *(new)* | 219 | Covers `F-02A`, `F-02B`, `F-02C`, `F-02N1`, `F-02N2`, `measureEqual` / `buildDiffPatch`, and kills `M-04`, `M-05`, `M-07`. |
| **`SC-03`** | `pkg/core/score/command_expression.go` *(new)* | 73 | Exported `CmdToggleArticulation`, `CmdSetFermata`, `CmdToggleOrnament` and `ToggleArticulationCommand`, `SetFermataCommand`, `ToggleOrnamentCommand` with `CommandType()` and `Validate()`. |
| **`SC-03`** | `pkg/core/score/apply_expression.go` *(new)* | 63 | Implemented `locateAnyEvent`, `applyToggleArticulation`, `applySetFermata` (idempotent no-op when unchanged), and `applyToggleOrnament` via `replaceSingleEvent`. |
| **`SC-03`** | `pkg/core/score/command.go` | 438 | Registered all 3 expression command decoders in `commandDecoders`. |
| **`SC-03`** | `pkg/core/score/command_v2.go` | 466 | Wired all 3 expression command cases in `Score.applyWithoutReconcile`. |
| **`SC-03`** | `pkg/core/score/command_expression_test.go` *(new)* | 281 | Covers `F-03A`–`F-03D`, `F-03N1`–`F-03N3`, JSON `UnmarshalCommand` round-trips (including `"fermata": null`), 1-step Undo/Redo, `BatchCommand` diff/undo, and kills `M-06`, `M-07`. |
| **`SC-04`** | `pkg/core/score/jw1_expression.go` *(new)* | 106 | Added `jw1EventLoc`, `encodeJW1Expressions` (emits `E\t<evSeq>\t<articCSV>\t<fermata>\t<ornCSV>` only when `ev.HasExpressions()`), and `parseJW1Expression`. |
| **`SC-04`** | `pkg/core/score/jw1.go` | 463 | Emitted expression lines in `serializeJW1`, tracked `evLocBySeq` in `parseJW1`, and dispatched `case "E":`. |
| **`SC-04`** | `pkg/core/score/jw1_expression_test.go` *(new)* | 169 | Covers `F-01C` legacy byte-compatibility (`M-03`), `F-01D` expressive `jw1`/codec/JSON round-trip with delimiter-containing lyrics, and 11 malformed `E`-line rejection cases. |

Every non-test Go file under `pkg/core/note/` and `pkg/core/score/` remains strictly `<= 500` LOC (max `467` LOC in `apply_event.go`). Zero `float32` / `float64` identifiers were introduced in either package.

---

## 2. Verification Oracle Results (`SC-05`)

All deterministic gates exited `0` with zero errors:

- **`SC-01` (`go test -race -count=1 -v ./pkg/core/note/...`):** PASS (`1.022s`)
- **`SC-02` (`go test -race -count=1 -v -run 'Test(RestFermata|PreserveExpressions|MeasureEqual)' ./pkg/core/score/...`):** PASS (`1.012s`)
- **`SC-03` (`go test -race -count=1 -v -run 'Test(ExpressionCommand|ToggleArticulation|SetFermata|ToggleOrnament|BatchExpression)' ./pkg/core/score/...`):** PASS (`1.015s`)
- **`SC-04` (`go test -race -count=1 -v -run 'Test(JW1Expression|RehearsalLink|Codec|Abide)' ./pkg/core/score/... ./pkg/core`):** PASS (`1.017s`)
- **Full Go Race Suite (`go test -race -count=1 ./...`):** PASS across all 11 packages:
  - `cmd/jiwa-cli` (`14.083s`), `cmd/jiwa-wasm` (`3.715s`), `pkg/core` (`1.178s`), `dsl` (`1.016s`), `lint` (`1.029s`), `measure` (`1.023s`), `musicxml` (`6.082s`), `note` (`1.017s`), `playback` (`1.159s`), `score` (`1.302s`), `session` (`1.320s`).
- **WASM Compile (`GOOS=js GOARCH=wasm go build -o /dev/null ./cmd/jiwa-wasm`):** PASS (no `web/public/jiwa-core.wasm` written).
- **Ontology Check (`bizwf ontology check`):** `OK ontology check passed (140 files checked)`.
- **Command Regex Check (`pillar:editor-commands`):** PASS (`ToggleArticulationCommand`, `SetFermataCommand`, `ToggleOrnamentCommand` in `pkg/core/score/command_expression.go`).
- **Frozen-Boundary Diff Check:** PASS — zero diffs under `docs/ontology.cue`, `pkg/core/{measure,musicxml,playback,session,lint,dsl}`, `pkg/core/purity_test.go`, `cmd`, `web`, `testdata/corpus`, `scripts/goal-*.sh`, `.bizwf/goals`, `.github/workflows`, `Makefile`, `go.mod`, `go.sum`.

---

## 3. Shared-Checkout Handoff Note for Tech Lead Review

> **Note:** Wave 1 domains `score-core` and `engraver-mei` executed concurrently in `/home/edcariadhy/projects/jiwa`. When `engraver-mei` ran `bizwf handoff`, commit `fe7dde4` (branch `epic/articulations-fermata-ornaments/05-engraver-mei-impl`, PR #38) captured the working tree including all `score-core` files under `pkg/core/note/**` and `pkg/core/score/**` (as well as an unrelated pre-existing working-tree edit to `docs/epics/chords-and-multi-voice/07-working-tool.md`).
>
> To avoid disrupting the active `engraver-mei` Tech Lead review (`t1rm`) running in the shared checkout, this agent did not switch branches or rewrite `fe7dde4`. `score-core`'s authored changes are strictly confined to `pkg/core/note/**`, `pkg/core/score/**`, and this `docs/epics/articulations-fermata-ornaments/domains/score-core/06-software.md` artifact. If separate per-domain PR diffs are desired before merging, cherry-pick/isolate the `pkg/core/{note,score}/**` paths from `fe7dde4` + this file onto `epic/articulations-fermata-ornaments/05-score-core-impl` branched from `844ebf1` after `t1rm` finishes.
