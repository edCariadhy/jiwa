# 03c. Independent QA Test Plan & Fixtures — `secular-ode-to-joy-demo-and-direct-boot`

> **Epic:** `secular-ode-to-joy-demo-and-direct-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 1 of 4)  
> **Stage:** 3B — QA Agent (Black-Box Independent Oracle)  
> **Upstream Gate Verified:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:fast-boot-dual-viewport-and-secular-demo`, `hitl_required: true`)  
> **Target Verification Consumer:** `seit-agent` (`07-working-tool.md`)

---

## Black-Box Independence Attestation

This test plan and its deterministic fixtures were authored strictly from approved specification artifacts and repository rules:

- **Read:** `docs/epics/secular-ode-to-joy-demo-and-direct-boot/02b-epic-prd.md`, `docs/epics/secular-ode-to-joy-demo-and-direct-boot/04a-trd-i-c4.md` (stub placeholder at authoring time), `AGENTS.md`, and `scripts/goal-fast-boot-secular-demo-oracle.sh`.
- **Upstream Gate Check:** Confirmed via `bizwf board --ws jiwa --json` that `epic-prd` (`02b-epic-prd.md`) and `destination-doc` (`01-destination-document.md`) are `approved` by `goal-charter:fast-boot-dual-viewport-and-secular-demo`, and epic column is `4_Arch_UX_QA`.
- **Forbidden Paths Honored (`forbid_file_match`):** Zero files matching `internal/adapters/*` or `(^|/)src/*` were read or written. All fixtures derive strictly from the PRD contracts so `SEiT` tests remain an independent behavioral oracle.

---

## Oracle Progress & Scope Boundary (Epic 1 of 4)

| Oracle Check ID | Owner | Expected Status After Epic 1 |
| :--- | :--- | :--- |
| `check:go-core-zero-regression` | Epic 1 (Regression) | **PASS** |
| `check:secular-ode-to-joy-demo-asset` | Epic 1 | **PASS** |
| `check:entry-js-bundle-budget-and-code-splitting` | Epic 2 | Expected FAIL (deferred; AC-4 checks legacy demo removal directly) |
| `check:wasm-cache-and-progressive-boot` | Epic 3 | Expected FAIL (deferred) |
| `check:web-typecheck-and-unit-tests` | Epic 1 | **PASS** |
| `check:e2e-auto-loaded-secular-demo-and-lazy-chunks` | Epic 4 | Expected FAIL (deferred; `web/e2e/` untouched) |
| `check:e2e-dual-viewport-desktop-and-mobile-parity` | Epic 4 | Expected FAIL (deferred; `web/e2e/` untouched) |

- **Expected Summary Line:** `FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=3/7 threshold_ok=False`
- **Expected Metric:** `BIZWF_ORACLE_METRIC=42.86`

---

## Acceptance Criteria Test Specifications & Fixtures (`AC-1` – `AC-10`)

### AC-1 — Validated 16-Bar Secular SATB Asset (`US-1`)

**Requirement:** `web/public/demos/ode-to-joy.jiwa.json` conforms to canonical schema `"2.0"` with 16 complete D-major SATB bars, `4/4` time, `120 BPM`, per-staff dynamics, and secular English lyrics across all four parts, passing `jiwa-cli validate`.

#### Deterministic Input Payload & Expected Output Fixture

| Fixture Field | Expected Value / Assertion |
| :--- | :--- |
| File path | `web/public/demos/ode-to-joy.jiwa.json` (valid UTF-8 JSON object) |
| `schemaVersion` | `"2.0"` |
| `metadata.title` | `"Ode to Joy"` |
| `metadata.composer` | `"Ludwig van Beethoven"` |
| Key signature | D major (`fifths: 2`, `mode: "major"`) |
| Meter & tempo | `4/4`, `120 BPM` quarter-note (`16` bars × `4` beats = exact `32.000s`) |
| `measureMap` length | Strictly `>= 16` (exact `16` full measures); measure `16` has `"barlineRight": "final"` |
| `parts` | `4` canonical SATB parts: Soprano (`treble`), Alto (`treble`), Tenor (`treble-8vb`), Bass (`bass`); `transpose` omitted; `timbre` omitted (inherits `"choir-aah"`) |
| Structural IDs | Every ID matches `^[a-z]+_[1-9][0-9]*$`, suffixes strictly monotonic `< nextId`, span prefixes exact (`dyn_`, `hp_`, `sl_`, `t_`) |
| Duration fractions | Reduced rational strings (`"1/4"`, `"3/8"`, `"1/8"`, `"1/2"`), each measure sums to exact `1/1` |
| Pitch alterations | Explicit sounding `alter: 1` on every `F#` and `C#` |
| Per-staff dynamics | Matching `SpanDynamic` / `SpanHairpin` spans on all 4 staves: `mf` (Bar 1), `f` (Bar 5), `mp` (Bar 9), `cresc` (Bars 11–12), `f` (Bar 13) |
| Lyrics | 60-syllable public-domain secular English verse (8-7-8-7 trochaic) on verse `1` of all 4 parts; exercises `"single"`, `"begin"`, `"middle"`, `"end"`; `"soar!"` on Bar 12 Soprano `A4`; second slurred eighth note of Bars 10 and 11 lyric-less on Soprano |
| Pitched note count | Approximately `242` (strictly `>= 60` minimum threshold) |
| `jiwa-cli validate` | Exit code `0` |

#### Boundary & Mutant-Killing Test Cases

1. **Missing `final` barline:** Verify measure `16` explicitly carries `"barlineRight": "final"` (kills mutant omitting final barline).
2. **Non-reduced or unbalanced bar duration:** Verify every measure across all 4 parts sums to exact `1/1` and no fraction is unreduced (e.g., `"2/4"` or `"2/8"` fails).
3. **Implicit `transpose` zero-struct or explicit non-default `timbre`:** Verify `transpose` key is absent on all 4 parts and `timbre` is absent (default `"choir-aah"`).
4. **Missing dynamics on inner/lower staves:** Verify Alto, Tenor, and Bass each have matching `dyn_`/`hp_` spans covering Bars 1, 5, 9, 11–12, and 13 (kills mutant placing dynamics on Soprano only).
5. **Missing lyric syllabic kinds or non-secular text:** Verify all 4 syllabic values (`single`, `begin`, `middle`, `end`) appear and text contains zero hymn text (*Abide With Me* / *Fast falls the eventide*).
6. **ID regex / monotonicity violation:** Verify every node ID matches `^[a-z]+_[1-9][0-9]*$` and `max(suffix) < nextId`.

#### Verification Oracle Command (`SEiT`)

```bash
go run ./cmd/jiwa-cli validate web/public/demos/ode-to-joy.jiwa.json
python3 - <<'EOF'
import json, re
from fractions import Fraction
with open("web/public/demos/ode-to-joy.jiwa.json", encoding="utf-8") as f:
    s = json.load(f)
assert s["schemaVersion"] == "2.0"
assert s["metadata"]["title"] == "Ode to Joy"
assert s["metadata"]["composer"] == "Ludwig van Beethoven"
assert len(s["measureMap"]) == 16
assert s["measureMap"][-1].get("barlineRight") == "final"
assert len(s["parts"]) == 4
for p in s["parts"]:
    assert "transpose" not in p, f"transpose must be omitted: {p.get('id')}"
    assert "timbre" not in p, f"timbre must be omitted: {p.get('id')}"
print("AC-1 structural assertions OK")
EOF
```

---

### AC-2 — Zero-Diagnostic Choral Lint & Link Ceiling (`US-1`)

**Requirement:** `jiwa-cli lint --pack choral` prints `[]` (`0` diagnostics), and `jiwa-cli encode-link` outputs a valid rehearsal hash strictly `< 4096` characters.

#### Deterministic Input Payload & Expected Output Fixture

- **Input:** `web/public/demos/ode-to-joy.jiwa.json`
- **Expected `lint` stdout:** `[]` (JSON empty array, length `0`), exit code `0`
- **Expected `encode-link` stdout:** non-empty encoded link/hash string with `len(hash) < 4096`, exit code `0`
- **Musical Invariant Checkpoints:**
  - Bar 12 Soprano pitch sequence is lifted to `D4(1/4) E4(1/4) A4(1/2)` (`MIDI 62 -> 64 -> 69`), never `A3` (`MIDI 57`).
  - Bass pitches stay inside `41..62` (`F2..D4`), with tonic at `D3` (`MIDI 50`) and roots in `F#2..E3` (`MIDI 42..52`).
  - Tenor pitches are stored at sounding octaves `3..4` (`MIDI 48..67`), never written octave-up.

#### Boundary & Mutant-Killing Test Cases

1. **Trap 1 — Soprano Bar 12 low `A3` mutant:** If Bar 12 beat 3 is lowered from `A4` (`MIDI 69`) to `A3` (`MIDI 57`), `jiwa-cli lint --pack choral` must emit `TESSITURA_LOW` (confirms lint pack enforces soprano floor `MIDI 60`).
2. **Trap 2 — Bass low `D2`/`E2` mutant:** If Bass tonic drops to `D2` (`MIDI 38`), choral lint flags out-of-range bass below `F2` (`MIDI 41`).
3. **Voice-crossing & parallel 5th/8ve check:** Zero diagnostics returned across all 6 voice pairs (`S-A`, `S-T`, `S-B`, `A-T`, `A-B`, `T-B`), including dotted-quarter/eighth cadences (Bars 4, 8, 16) and slurred melismas (Bars 10, 11).
4. **Link ceiling boundary:** Encoded rehearsal hash length is strictly `< 4096` characters (reject `>= 4096`).

#### Verification Oracle Command (`SEiT`)

```bash
LINT_OUT="$(go run ./cmd/jiwa-cli lint --pack choral web/public/demos/ode-to-joy.jiwa.json)"
test "$LINT_OUT" = "[]"
LINK_OUT="$(go run ./cmd/jiwa-cli encode-link web/public/demos/ode-to-joy.jiwa.json)"
test -n "$LINK_OUT" && test "${#LINK_OUT}" -lt 4096
echo "AC-2 OK: lint=[] link_len=${#LINK_OUT}"
```

---

### AC-3 — Vite Content-Hash Define & Cache-Busted Loader (`US-2`)

**Requirement:** `web/vite.config.ts` defines `__JIWA_DEMO_HASH__` as a 12-char SHA-256 hex digest of `public/demos/ode-to-joy.jiwa.json`, and `web/src/editor/adapters/demoLoader.ts` implements `DemoLoaderPort`, `resolveDemoAssetUrl`, and `createDemoLoader` with single-flight caching and unpoisoned error retry.

#### Deterministic Input Payload & Expected Output Fixture

| Case | Input | Expected Output |
| :--- | :--- | :--- |
| **Hashed URL (prod)** | `resolveDemoAssetUrl("a1b2c3d4e5f6")` | `"./demos/ode-to-joy.jiwa.json?v=a1b2c3d4e5f6"` |
| **Dev sentinel** | `resolveDemoAssetUrl("dev")` | `"./demos/ode-to-joy.jiwa.json"` (no `?v=`) |
| **Undefined hash** | `resolveDemoAssetUrl(undefined)` | `"./demos/ode-to-joy.jiwa.json"` (no `?v=`) |
| **Warm cache hit** | `load()` called twice sequentially after HTTP `200` `{"schemaVersion":"2.0"}` | Both resolve identical string; underlying `fetch` call count === `1` |
| **Single-flight dedupe** | Two concurrent `Promise.all([loader.load(), loader.load()])` | Both resolve identical string; underlying `fetch` call count === `1` |
| **HTTP non-OK** | `fetch` returns `{ ok: false, status: 404 }` | `load()` rejects with descriptive error; next `load()` calls `fetch` again (`count === 2`) |
| **Empty body** | `fetch` returns `{ ok: true, status: 200, text: async () => "   " }` | `load()` rejects; failure is NOT cached; retry calls `fetch` again |
| **Network rejection** | `fetch` rejects with `TypeError("Failed to fetch")` | `load()` rejects; in-flight slot cleared in `finally`; subsequent `load()` succeeds on `200 OK` |

#### Boundary & Mutant-Killing Test Cases

1. **Absolute path mutant:** Assert URL starts with `./demos/` (relative, GitHub Pages subpath safe), NOT `/demos/`.
2. **Error-poisoning mutant:** First call fails (`503` or network reject), second call returns `200 OK` JSON; assert second call resolves the JSON and `fetch` count is `2`.
3. **In-flight leak mutant:** First concurrent pair rejects; assert third call triggers a fresh `fetch` rather than returning the stale rejected promise.
4. **Build-time hash format:** Confirm `__JIWA_DEMO_HASH__` in `web/vite.config.ts` uses `fileContentHash("public/demos/ode-to-joy.jiwa.json")` and yields 12 lowercase hex chars (`/^[0-9a-f]{12}$/`).

#### Verification Oracle Command (`SEiT`)

```bash
grep -n '__JIWA_DEMO_HASH__' web/vite.config.ts
npm --prefix web run test -- demoLoader.test.ts
```

---

### AC-4 — Zero Inlined Legacy Demo in Production Bundle (`US-2`)

**Requirement:** `editorShell.ts` removes the static import of `demoAbideWithMe.json`, `web/dist/assets/` contains zero combined `"Abide With Me"` + `"W. H. Monk"` payload, and `web/src/editor/adapters/demoAbideWithMe.json` remains on disk for legacy test fixtures.

#### Deterministic Input Payload & Expected Output Fixture

- **Production build:** `npm --prefix web run build` exits `0`.
- **Bundle scan:** Every file under `web/dist/assets/*` fails the dual-string check (`"Abide With Me" in content and "W. H. Monk" in content` is `False`).
- **Source import check:** `web/src/editor/adapters/editorShell.ts` contains zero matches for `demoAbideWithMe`.
- **Legacy fixture preservation:** `test -f web/src/editor/adapters/demoAbideWithMe.json` exits `0`.
- **Published demo asset:** `test -f web/dist/demos/ode-to-joy.jiwa.json` exits `0` (copied from `web/public/demos/`).

#### Boundary & Mutant-Killing Test Cases

1. **Re-introduced static import mutant:** Fails if any chunk in `web/dist/assets/` (not just `index-*.js`) contains both `"Abide With Me"` and `"W. H. Monk"`.
2. **Accidental deletion mutant:** Fails if `web/src/editor/adapters/demoAbideWithMe.json` is deleted from disk.

#### Verification Oracle Command (`SEiT`)

```bash
npm --prefix web run build
test -f web/src/editor/adapters/demoAbideWithMe.json
test -f web/dist/demos/ode-to-joy.jiwa.json
! grep -q 'demoAbideWithMe' web/src/editor/adapters/editorShell.ts
python3 - <<'EOF'
import os
assets = "web/dist/assets"
for fn in sorted(os.listdir(assets)):
    p = os.path.join(assets, fn)
    if not os.path.isfile(p):
        continue
    txt = open(p, "rb").read().decode("utf-8", errors="ignore")
    assert not ("Abide With Me" in txt and "W. H. Monk" in txt), f"legacy demo leaked into {fn}"
print("AC-4 OK: zero legacy demo leakage in web/dist/assets")
EOF
```

---

### AC-5 — Parallel Direct Auto-Load on Bare `/` (`US-3`)

**Requirement:** On bare `/` (neither `#s=` hash nor `?preset=` query), `EditorShell.mount()` starts `demoLoader.load()` before awaiting `Promise.all([coreLife.init(), engraver.init()])`, loads the score via `corePersist.loadJson(json)`, lands in `Navigate` with focused canvas and `EmptyPresetView` hidden, and skips demo fetching whenever `#s=` or `?preset=` is present.

#### Deterministic Input Payload & Expected Output Fixture

| Boot URL Scenario | Expected `demoLoader.load()` Calls | Expected Boot Outcome |
| :--- | :---: | :--- |
| Bare `/` (`hash=""`, `search=""`) | `1` (invoked **before** `coreLife.init()` resolves) | `corePersist.loadJson(demoJson)` called; mode = `Navigate`; canvas focused; `EmptyPresetView` hidden |
| Rehearsal link (`hash="#s=<valid>"`) | `0` | Hydrates shared link; skips demo fetch |
| Preset query (`search="?preset=satb"`) | `0` | Creates requested preset; skips demo fetch |
| Precedence conflict (`hash="#s=<valid>"`, `search="?preset=satb"`) | `0` | `#s=` wins over `?preset=` and bare `/` |

#### Boundary & Mutant-Killing Test Cases

1. **Sequential-boot mutant:** Use a deferred promise spy for `coreLife.init()` and `engraver.init()`; assert `demoLoader.load()` call count is already `1` **before** resolving `coreLife.init()` / `engraver.init()`.
2. **Unnecessary-fetch-on-link mutant:** Mount with `#s=<encoded>`; assert `demoLoader.load()` call count is strictly `0`.
3. **Unnecessary-fetch-on-preset mutant:** Mount with `?preset=satb`; assert `demoLoader.load()` call count is strictly `0`.
4. **Missing-focus mutant:** On bare `/` success, assert `focusCanvas()` was invoked so immediate `Space` playback works.

#### Verification Oracle Command (`SEiT`)

```bash
npm --prefix web run test -- editorShell.test.ts
```

---

### AC-6 — Graceful Offline Fallback & Async Safety (`US-3`)

**Requirement:** Bare-`/` demo fetch rejection or invalid JSON degrades silently to `BootToEmpty` (`EmptyPresetPicker`) with zero uncaught rejections. `EditorShell` guards async `mount()` and `LoadDemo` continuations with `this.disposed` and `scoreLoadEpoch`, stops active playback before `LoadDemo`, and preserves the active score with `DispatchFailed` if an explicit `LoadDemoRequested` fetch fails.

#### Deterministic Input Payload & Expected Output Fixture

| Scenario | Input / Fault Injection | Expected State & Side Effects |
| :--- | :--- | :--- |
| **Cold offline bare `/`** | `demoLoader.load()` rejects with `Error("offline")` | Silent fallback to `BootToEmpty` (`EmptyPresetPicker`); zero uncaught rejections; zero error banner |
| **Corrupt JSON on bare `/`** | `demoLoader.load()` resolves `"not-json"`; `corePersist.loadJson` returns error | Silent fallback to `BootToEmpty`; zero uncaught rejections |
| **Dispose during `mount()`** | Call `shell.dispose()` before `demoLoader.load()` resolves | Continuation bails; `corePersist.loadJson` NOT called after dispose |
| **Epoch race during `LoadDemo`** | Trigger `LoadDemoRequested`, then load/switch score before fetch settles | Stale `LoadDemo` continuation bails; newer score stays active |
| **Stop playback on `LoadDemo`** | Transport in `"Playing"` when `LoadDemoRequested` succeeds | `pbCtrl.stop()` invoked before applying new demo score |
| **Explicit `LoadDemo` failure** | Active score loaded; user triggers `LoadDemoRequested`; fetch rejects | Active score preserved intact; `DispatchFailed` (`ErrInvalidScore`) emitted |

#### Boundary & Mutant-Killing Test Cases

1. **Uncaught-rejection mutant:** Ensure `demoLoader.load()` rejection during `mount()` never propagates out of `mount()` or triggers `unhandledRejection`.
2. **Zombie-mount mutant:** Dispose shell while `mount()` awaits; resolve loader afterwards; assert zero post-dispose `loadJson` / UI calls.
3. **Stale-overwrite mutant:** Delay first `LoadDemo` fetch behind a faster preset/score load; assert the delayed response does not overwrite the newer score (`scoreLoadEpoch` mismatch).
4. **Silent-click-failure mutant:** Unlike bare `/` boot, an explicit `LoadDemoRequested` rejection MUST dispatch `DispatchFailed` (not `BootToEmpty`) and preserve the active score.

#### Verification Oracle Command (`SEiT`)

```bash
npm --prefix web run test -- editorShell.test.ts
```

---

### AC-7 — Updated UI Labels & One-Click Creation (`US-4`)

**Requirement:** All three adapter views display *Ode to Joy* copy with zero `"Abide With Me"` strings, while keeping blank New Score presets and file import one click away.

#### Deterministic Input Payload & Expected Output Fixture

| View File | UI Surface / Selector | Exact Expected Copy |
| :--- | :--- | :--- |
| `web/src/editor/adapters/chromeHeaderView.ts` | Top `jiwa ▾` File menu | `"Load Demo: Ode to Joy"` |
| `web/src/editor/adapters/commandPaletteView.ts` | `Cmd+K` Score & File section | `"Load Demo: Ode to Joy (SATB)"` |
| `web/src/editor/adapters/emptyPresetView.ts` | `hero-open-score-btn` CTA | `"Ode to Joy (Demo)"` |
| `web/src/editor/adapters/emptyPresetView.ts` | Fallback preview card title | `"Ode to Joy"` |
| `web/src/editor/adapters/emptyPresetView.ts` | Fallback preview metadata | `"SATB · D Major"` |

#### Boundary & Mutant-Killing Test Cases

1. **Stale hymn string mutant:** Zero occurrences of `"Abide With Me"` (case-insensitive) in `chromeHeaderView.ts`, `commandPaletteView.ts`, `emptyPresetView.ts`, or `editorShell.ts`.
2. **Missing creation affordance mutant:** Blank presets (`New: SATB Choir`, `New: Single Melody`) and file import remain present and clickable in the top `jiwa ▾` menu and Command Palette.

#### Verification Oracle Command (`SEiT`)

```bash
npm --prefix web run test -- chromeViews.test.ts
! grep -rni 'Abide With Me' \
  web/src/editor/adapters/chromeHeaderView.ts \
  web/src/editor/adapters/commandPaletteView.ts \
  web/src/editor/adapters/emptyPresetView.ts \
  web/src/editor/adapters/editorShell.ts
```

---

### AC-8 — Locked Domain Purity & ISP Contracts (`US-5`)

**Requirement:** `web/src/editor/domain/ports.ts` stays untouched (`15` `export interface` blocks, `<= 4` methods each), `web/src/editor/domain/editorSession.ts` stays untouched (`<= 500` LOC), and domain purity/value-object unit tests pass.

#### Deterministic Input Payload & Expected Output Fixture

- `git diff --name-only` contains neither `web/src/editor/domain/ports.ts` nor `web/src/editor/domain/editorSession.ts`.
- `export interface` count in `web/src/editor/domain/ports.ts` === `15`.
- Line count of `web/src/editor/domain/editorSession.ts` `<= 500`.
- `valueObjects.test.ts` and `domainPurity.test.ts` pass with exit code `0`.

#### Boundary & Mutant-Killing Test Cases

1. **Port bloat mutant:** Adding a 16th `export interface` to `ports.ts` fails ISP gate.
2. **Domain network leak mutant:** Importing `demoLoader` or `fetch` inside `web/src/editor/domain/` fails `domainPurity.test.ts`.

#### Verification Oracle Command (`SEiT`)

```bash
test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15
test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 500
npm --prefix web run test -- valueObjects.test.ts domainPurity.test.ts
```

---

### AC-9 — Comprehensive Unit Test Coverage (`US-5`)

**Requirement:** `demoLoader.test.ts`, `editorShell.test.ts`, and `chromeViews.test.ts` cover all specified behaviors, and full web typecheck + unit tests exit `0`.

#### Deterministic Input Payload & Expected Output Fixture

- `web/src/editor/adapters/__tests__/demoLoader.test.ts` exists and passes (URL hashing, caching, single-flight dedupe, HTTP error handling, unpoisoned retry).
- `web/src/editor/adapters/__tests__/editorShell.test.ts` passes (parallel bare-`/` boot, fetch-failure fallback, async `LoadDemo` failure preservation, `this.disposed` and `scoreLoadEpoch` safety).
- `web/src/editor/adapters/__tests__/chromeViews.test.ts` passes (updated *Ode to Joy* labels across all 3 views).
- `npm --prefix web run typecheck` exits `0`.
- `npm --prefix web run test` exits `0`.

#### Verification Oracle Command (`SEiT`)

```bash
test -f web/src/editor/adapters/__tests__/demoLoader.test.ts
npm --prefix web run typecheck && npm --prefix web run test
```

---

### AC-10 — Goal Progress & Charter Proof Gate

**Requirement:** `go test -race -count=1 ./pkg/core/...` passes, `./scripts/goal-fast-boot-secular-demo-oracle.sh` passes Checks 1, 2, and 5 (`3/7`, `BIZWF_ORACLE_METRIC=42.86`), and all modified tracked files remain strictly inside Charter Allowed Paths with zero edits to Forbidden/Protected Paths.

#### Protected / Forbidden Paths (Must Have Empty `git diff`)

- `pkg/core/**`
- `web/src/editor/domain/ports.ts`
- `web/src/editor/domain/editorSession.ts`
- `scripts/goal-fast-boot-secular-demo-oracle.sh`
- `scripts/goal-verify.sh`
- `testdata/corpus/**`
- `docs/ontology.cue`
- `.bizwf/goals/**`
- `.github/workflows/**`
- `Makefile`, `go.mod`, `go.sum`
- `web/e2e/**` (deferred to Epic 4)

#### Verification Oracle Command (`SEiT`)

```bash
go test -race -count=1 ./pkg/core/...
./scripts/goal-fast-boot-secular-demo-oracle.sh || true
# Assert summary contains: checks=3/7 and BIZWF_ORACLE_METRIC=42.86
# And assert Checks 1, 2, 5 are NOT listed in FAIL lines.
git diff --name-only -- \
  pkg/core web/src/editor/domain/ports.ts web/src/editor/domain/editorSession.ts \
  scripts/goal-fast-boot-secular-demo-oracle.sh scripts/goal-verify.sh \
  testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows \
  Makefile go.mod go.sum web/e2e
```

---

## Summary Mutant-Killing Matrix

| Behavioral Mutant | Killing AC / Test Case |
| :--- | :--- |
| Soprano Bar 12 literal `A3` (`MIDI 57`) | AC-2 `jiwa-cli lint --pack choral` (`TESSITURA_LOW`) |
| Bass tonic `D2` (`MIDI 38`) or Tenor octave-up | AC-2 `jiwa-cli lint --pack choral` range & crossing checks |
| Missing `final` barline or unreduced fraction | AC-1 structural Python assertions & `jiwa-cli validate` |
| Dynamics placed on Soprano only | AC-1 per-staff `dyn_`/`hp_` span check across all 4 parts |
| Absolute `/demos/...` URL breaks subpath hosting | AC-3 `resolveDemoAssetUrl` expects `./demos/...` |
| Cached failed fetch poisons retries | AC-3 error-then-200 retry test (`fetch` count === `2`) |
| Duplicate concurrent fetches | AC-3 single-flight `Promise.all` test (`fetch` count === `1`) |
| Static `demoAbideWithMe.json` left in bundle | AC-4 `web/dist/assets/*` dual-string leakage scan |
| Sequential instead of parallel bare-`/` boot | AC-5 deferred `init()` spy asserting `load()` called first |
| Bare `/` fetch on `#s=` or `?preset=` | AC-5 boot precedence test (`load()` count === `0`) |
| Unhandled rejection on offline bare `/` | AC-6 silent `BootToEmpty` fallback test |
| Stale async `LoadDemo` overwrites newer score | AC-6 `scoreLoadEpoch` & `this.disposed` race tests |
| Click `LoadDemo` failure wipes active score | AC-6 explicit failure preserves score + emits `DispatchFailed` |
| Stale `"Abide With Me"` in UI views | AC-7 label assertions & case-insensitive grep |
| `ports.ts` or `editorSession.ts` modified | AC-8 `15`-interface / `<= 500` LOC checks + `git diff` |
