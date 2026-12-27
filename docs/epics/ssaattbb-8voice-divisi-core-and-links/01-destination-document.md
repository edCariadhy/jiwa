# 01. Destination Document — `ssaattbb-8voice-divisi-core-and-links`

> **Epic:** `ssaattbb-8voice-divisi-core-and-links` (`jiwa` — Goal `free-choral-wedge`, `.bizwf/goals/free-choral-wedge/charter.md`, Vertical Epic 1)  
> **Workflow Track:** `--type fast` (single bounded pure-Go core + WASM protocol test slice: `pkg/core/score` + `cmd/jiwa-wasm/protocol_test.go`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: false`

- **Goal:** `free-choral-wedge` (`.bizwf/goals/free-choral-wedge/charter.md`)
- **Rationale:** Foundational Go core prerequisite for the Free Choral Wedge goal: adds the 8-voice `ssaattbb-choir` divisi ensemble preset and collision-free divisi rehearsal link focus tokens (`s1..b2` and `part:<id>`) before downstream web UI, rehearsal dock, and share-sheet epics build on the WASM contract. Strictly scoped to 5 files (`--type fast`) with zero `float64`, zero edits to CLI/WASM runtime routing (already wired through `presetTemplates` and `RehearsalLinkCodec`), and full CLI/WASM parity.

## Target Paths

- `pkg/core/score/score.go`
- `pkg/core/score/factory.go`
- `pkg/core/score/rehearsal_link.go`
- `pkg/core/score/divisi_test.go`
- `cmd/jiwa-wasm/protocol_test.go`
- `docs/epics/ssaattbb-8voice-divisi-core-and-links/**`

## Verification Criteria

- `PresetSSAATTBBChoir` (`"ssaattbb-choir"`) produces an invariant-valid 8-part score with `shortName`s `["S1", "S2", "A1", "A2", "T1", "T2", "B1", "B2"]`, full `name`s `["Soprano 1", "Soprano 2", "Alto 1", "Alto 2", "Tenor 1", "Tenor 2", "Bass 1", "Bass 2"]`, matching vocal roles (`soprano` x2, `alto` x2, `tenor` x2, `bass` x2), and choral clefs (`treble` x4, `treble-8vb` x2, `bass` x2).
- `jiwa-cli replay` with `{"preset":"ssaattbb-choir","ops":[]}` succeeds and its output passes both `jiwa-cli validate -` and `jiwa-cli compile-playback --no-humanize -`.
- `RehearsalLinkParams.Validate` and `RehearsalLinkCodec` `Encode`/`Decode` accept divisi focus tokens `"s1"`, `"s2"`, `"a1"`, `"a2"`, `"t1"`, `"t2"`, `"b1"`, `"b2"` and explicit `"part:<nodeId>"` focus tokens (validating canonical part `NodeID` syntax `p_<[1-9][0-9]*>` and rejecting empty/malformed `part:` targets), and round-trip an 8-voice SSAATTBB score through `JW1` without data loss.
- WASM bridge protocol tests in `cmd/jiwa-wasm/protocol_test.go` verify `NewPreset("ssaattbb-choir")`, `CompilePlayback`, and `EncodeRehearsalLink`/`DecodeRehearsalLink` with divisi tokens (`"t2"`) and explicit `"part:<id>"` focus (plus invalid `"part:"` rejection).
- Zero `float64`/`float32` in non-test `pkg/core/score/*.go`, `go test -race -count=1 ./pkg/core/... ./cmd/...` passes, `GOOS=js GOARCH=wasm go build -ldflags="-s -w" ./cmd/jiwa-wasm` builds under `2.5 MB` (2,621,440 bytes) gzipped, and `./scripts/goal-rehearsal-ux-oracle.sh` passes `check:go-core-zero-regression` and `check:ssaattbb-8voice-divisi-core-and-links`.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/score/**`, `cmd/**`, `web/index.html`, `web/src/**`, `web/public/fonts/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
`jiwa` currently supports 4-part `satb-choir`, `satb-piano`, `single-melody`, `string-quartet`, and `clarinet-piano`, but cannot construct an 8-voice divisi choral score or address individual divisi parts unambiguously in `JW1` rehearsal links:
- **No 8-Voice Divisi Preset (`pkg/core/score/score.go`, `factory.go`):** `EnsemblePreset` and `presetTemplates` have no `ssaattbb-choir` entry, so `NewPreset`, `InitEnsemblePresetCommand`, `jiwa-cli replay`, and `cmd/jiwa-wasm` reject `"ssaattbb-choir"`.
- **Role-Only Focus Collision (`pkg/core/score/rehearsal_link.go`):** `RehearsalLinkParams.Validate` only accepts `""`, `"all"`, `"s"`, `"a"`, `"t"`, `"b"`, `"pno"`, and `PartRole` values (`soprano`, `alto`, `tenor`, `bass`, etc.). It rejects divisi focus tokens (`"s1"`, `"s2"`, `"a1"`, `"a2"`, `"t1"`, `"t2"`, `"b1"`, `"b2"`) and explicit part-ID focus tokens (`"part:<nodeId>"`), making it impossible to share a rehearsal link targeting `Soprano 2` without colliding with `Soprano 1` (or `Tenor 2` with `Tenor 1`).

### Target Outcome & Measurable Exit Criteria
Deliver the **8-voice `ssaattbb-choir` preset and divisi-safe rehearsal link focus validation/codec support** in `pkg/core/score`, verified end-to-end across `pkg/core/score`, `jiwa-cli`, and `cmd/jiwa-wasm` — turning `check:ssaattbb-8voice-divisi-core-and-links` green while preserving `check:go-core-zero-regression` (`>= 2/11` oracle checks) with zero regressions.

- **Measurable Exit Criteria:**
  1. **Canonical `PresetSSAATTBBChoir` (`pkg/core/score/score.go`, `factory.go`):**
     - Define `PresetSSAATTBBChoir EnsemblePreset = "ssaattbb-choir"`.
     - Add `case PresetSSAATTBBChoir:` to `presetTemplates` constructing 8 parts in exact order:
       - `Soprano 1` (`S1`, `RoleSoprano`, `ClefTreble`), `Soprano 2` (`S2`, `RoleSoprano`, `ClefTreble`)
       - `Alto 1` (`A1`, `RoleAlto`, `ClefTreble`), `Alto 2` (`A2`, `RoleAlto`, `ClefTreble`)
       - `Tenor 1` (`T1`, `RoleTenor`, `ClefTreble8vb`), `Tenor 2` (`T2`, `RoleTenor`, `ClefTreble8vb`)
       - `Bass 1` (`B1`, `RoleBass`, `ClefBass`), `Bass 2` (`B2`, `RoleBass`, `ClefBass`)
     - Verify `NewPreset(PresetSSAATTBBChoir, cfg)` and `InitEnsemblePresetCommand{Preset: PresetSSAATTBBChoir}` produce invariant-valid scores passing `Score.Validate()` and `DefaultPlaybackCompiler.Compile`.
  2. **Collision-Free Divisi & Explicit Part Focus (`pkg/core/score/rehearsal_link.go`):**
     - Extend `RehearsalLinkParams.Validate(barCount int)` to accept `"s1"`, `"s2"`, `"a1"`, `"a2"`, `"t1"`, `"t2"`, `"b1"`, `"b2"` and `"part:<nodeId>"` where `<nodeId>` satisfies `target.Prefix() == PrefixPart && target.Validate() == nil` (`^part:p_[1-9][0-9]*$`).
     - Reject empty or malformed `part:` targets (`"part:"`, `"part:p_"`, `"part:p_0"`, `"part:m_1"`, `"part:s_1"`, `"part:foo"`, `"part:p_1 extra"`) and invalid divisi tokens (`"s0"`, `"s3"`, `"S1"`) with `ErrInvalidTarget`.
     - Preserve lossless `RehearsalLinkCodec.Encode` / `Decode` round-trip of an 8-voice SSAATTBB score within `MaxRehearsalHashChars` (`4096`) for both divisi (`"s2"`, `"t2"`) and explicit (`"part:p_..."`) focus tokens.
  3. **Pure-Go & WASM Protocol Verification (`pkg/core/score/divisi_test.go`, `cmd/jiwa-wasm/protocol_test.go`):**
     - Dedicated unit tests in `pkg/core/score/divisi_test.go` covering 8-voice preset invariants, `InitEnsemblePresetCommand` undo/redo, divisi & `part:<id>` validation matrix (positive + negative cases), and `JW1` round-trip.
     - Bridge protocol tests in `cmd/jiwa-wasm/protocol_test.go` covering `NewPreset("ssaattbb-choir")`, `CompilePlayback`, and `EncodeRehearsalLink` / `DecodeRehearsalLink` with `"t2"` and `"part:<id>"`.

### Core Architectural Invariants (Non-Negotiable)
1. **Pure Stdlib Go & Zero Floats (`AGENTS.md`, `pkg/core/purity_test.go`):** Zero `float32`/`float64` anywhere in non-test `pkg/core/score/*.go`; zero external dependencies or forbidden imports; maintain 8-domain acyclic DAG.
2. **WASM Size Budget:** `GOOS=js GOARCH=wasm go build -ldflags="-s -w" ./cmd/jiwa-wasm` remains strictly `< 2.5 MB` (2,621,440 bytes) gzipped.
3. **Protected Paths Zero-Diff:** Never modify `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single bounded pure-Go core slice touching 5 files in `pkg/core/score` and `cmd/jiwa-wasm/protocol_test.go` with zero cross-language contract churn, zero UI changes, and deterministic CLI/WASM verification.
- **`dev_needed: true`**: Requires production Go changes in `score.go`, `factory.go`, and `rehearsal_link.go` plus unit/protocol tests.
- **`fe_needed: false`**: Strictly Go core + WASM protocol tests; web UI, 8-staff CSS spotlight, 2D Choir Stage arc offsets, and Share Sheet are scoped to downstream epics.
- **`state_diagram_needed: false`**: Opt-out is deliberate to avoid diagram theater. Ensemble preset construction and stateless `RehearsalLinkParams.Validate` have no stateful lifecycles, status transitions, or approval gates.

### Anti-Agreement Challenges & Zero-Code Falsification Findings

A zero-code audit of `pkg/core/score/{score,factory,command_v2,id,jw1,rehearsal_link,validate}.go`, `cmd/jiwa-cli/main.go`, `cmd/jiwa-wasm/protocol.go`, and `scripts/goal-rehearsal-ux-oracle.sh` surfaced **four concrete technical traps** to honor during implementation:

1. **No Redundant Wiring Needed in `command_v2.go`, `jiwa-cli`, or `jiwa-wasm/protocol.go`:**
   - *Empirical finding:* `InitEnsemblePresetCommand.Validate()` (`pkg/core/score/command_v2.go:103`) delegates directly to `presetTemplates(c.Preset)`, and both `cmd/jiwa-cli/main.go` (`replay`) and `cmd/jiwa-wasm/protocol.go` (`NewPreset`) delegate to `session.NewPreset`/`ResetPreset` -> `score.NewPreset`.
   - *Decision:* Keep implementation strictly within the 5 target files; do not touch `command_v2.go`, `cmd/jiwa-cli/main.go`, or `cmd/jiwa-wasm/protocol.go`.

2. **Strict `part:<nodeId>` Validation vs. Permissive Regex (`pkg/core/score/id.go:38`):**
   - *Empirical finding:* Canonical `PartID`s are minted via `s.MintID(PrefixPart)` matching `^p_[1-9][0-9]*$` (`NodeID.Prefix() == PrefixPart && NodeID.Validate() == nil`). A naive `strings.HasPrefix(focus, "part:")` check would accept `"part:"`, `"part:p_0"`, `"part:m_1"` (a measure ID!), or `"part:foo"`.
   - *Decision:* Validate `"part:"` targets using `target := NodeID(strings.TrimPrefix(p.Focus, "part:"))` requiring `target.Prefix() == PrefixPart && target.Validate() == nil`, returning `NewDomainError(ErrInvalidTarget, ...)` on any mismatch. Keep validation case-sensitive lowercase (`"s1".."b2"`, `"part:p_..."`) consistent with existing `"s"`, `"a"`, `"t"`, `"b"`, `"pno"`, `"all"`.

3. **URL Hash Delimiter Safety & JW1 `PartID` Re-Minting Caveat (`rehearsal_link.go:156,287`, `jw1.go:108`):**
   - *Empirical finding:* `Encode` writes `&focus=` + `params.Focus` verbatim and `parseHashQuery` splits on `&` and `=` then runs `percentUnescape`. The colon in `part:p_5` does not collide with `&` or `=`, and percent-encoded `part%3Ap_5` also unescapes cleanly to `part:p_5`. However, `parseJW1` re-mints `NodeID`s sequentially from `NextID=1` on decode (so edited scores may receive different `PartID`s after JW1 round-trip, whereas `ShortName`s `S1..B2` are preserved verbatim in `P` lines).
   - *Decision:* `RehearsalLinkParams.Validate(barCount)` stays pure/stateless (syntax-only validation of `part:p_<N>`) and `divisi_test.go` verifies lossless JW1 round-trip of 8-part `Name`, `ShortName`, `Role`, `Clef`, and both raw (`part:p_5`) and percent-escaped (`part%3Ap_5`) focus tokens. Downstream web Share Sheet (Epic 2+) should prefer `s1..b2` for standard SSAATTBB scores and fall back to `part:<id>` for arbitrary duplicate-role ensembles.

4. **Oracle Source-Level Token Check (`scripts/goal-rehearsal-ux-oracle.sh:171-178`):**
   - *Empirical finding:* `check:ssaattbb-8voice-divisi-core-and-links` directly inspects `pkg/core/score/rehearsal_link.go` for the exact quoted string literals `"s1"`, `"s2"`, `"a1"`, `"a2"`, `"t1"`, `"t2"`, `"b1"`, `"b2"` and `"part:"`.
   - *Decision:* Keep the explicit `case` list in `pkg/core/score/rehearsal_link.go` using those exact string literals (do not hide them behind a runtime generator or separate helper file).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope:**
- `PresetSSAATTBBChoir` (`"ssaattbb-choir"`) constant in `pkg/core/score/score.go` and 8-part template in `pkg/core/score/factory.go`.
- Divisi (`"s1".."b2"`) and explicit part-ID (`"part:p_<N>"`) focus validation in `pkg/core/score/rehearsal_link.go`.
- Unit and JW1 round-trip tests in `pkg/core/score/divisi_test.go`.
- WASM bridge protocol tests in `cmd/jiwa-wasm/protocol_test.go`.

**Explicitly Out of Scope (Deferred to Downstream `free-choral-wedge` Epics):**
- Any edits to `web/**` (TypeScript contracts, `rehearsalState.ts` focus resolution, 8-staff CSS spotlight, `1..9` shortcuts, 2D Choir Stage arc offsets, Indigo 2026 tokens, beat-click playhead, Share Sheet, or WAV stem exporter).
- Any edits to `pkg/core/playback`, `pkg/core/musicxml`, `pkg/core/lint`, `cmd/jiwa-cli/main.go`, or `cmd/jiwa-wasm/protocol.go`.
- Any edits to frozen/protected paths (`scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `Makefile`, `go.mod`, `go.sum`).

---

## Acceptance & Verification

1. **Gate 1 — Pure-Go Unit, Race & Purity Gate:**
   - `go test -race -count=1 ./pkg/core/... ./cmd/...` passes with zero errors, including `pkg/core/purity_test.go` (zero `float32`/`float64` in non-test `pkg/core/score/*.go`), `pkg/core/score/divisi_test.go`, and `cmd/jiwa-wasm/protocol_test.go`.
2. **Gate 2 — CLI & WASM Size Parity Gate:**
   - `echo '{"preset":"ssaattbb-choir","ops":[]}' | go run ./cmd/jiwa-cli replay - | go run ./cmd/jiwa-cli validate -` exits `0`.
   - `echo '{"preset":"ssaattbb-choir","ops":[]}' | go run ./cmd/jiwa-cli replay - | go run ./cmd/jiwa-cli compile-playback --no-humanize -` exits `0`.
   - `GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o /tmp/jiwa-core.wasm ./cmd/jiwa-wasm` builds cleanly with gzipped size `< 2,621,440` bytes (`2.5 MB`).
3. **Gate 3 — Frozen Goal Oracle Gate:**
   - `./scripts/goal-rehearsal-ux-oracle.sh` passes `check:go-core-zero-regression` and `check:ssaattbb-8voice-divisi-core-and-links` (`>= 2/11` checks, `BIZWF_ORACLE_METRIC >= 18.18`) with zero diffs outside Allowed Paths.

---

## Nominated Research Council Experts

`nominated_personas: [symbolic-music-ast-architect, go-core-purity-reviewer]`

1. **`symbolic-music-ast-architect`**: Verifies `PresetSSAATTBBChoir` part ordering, roles, clefs, `shortName`s, and `RehearsalLinkParams.Focus` divisi + `part:<nodeId>` grammar for collision-free `JW1` round-tripping and downstream `web/` rehearsal resolution.
2. **`go-core-purity-reviewer`**: Verifies zero `float32`/`float64` in `pkg/core/score`, canonical `NodeID` prefix validation (`PrefixPart`), WASM `< 2.5 MB` gzip budget, and strict 5-file fast-track containment.
