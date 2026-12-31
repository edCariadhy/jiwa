# 05b. Implementation Task DAG — `web-secular-demo-and-direct-boot` (`secular-ode-to-joy-demo-and-direct-boot`)

> **Epic:** `secular-ode-to-joy-demo-and-direct-boot` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 1 of 4)  
> **Bounded Domain:** `web-secular-demo-and-direct-boot` *(single Wave 1 domain, 6 dependency-ordered tasks)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/public/demos/ode-to-joy.jiwa.json`, `web/vite.config.ts`, `web/src/editor/adapters/demoLoader.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/chromeHeaderView.ts`, `web/src/editor/adapters/commandPaletteView.ts`, `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/__tests__/demoLoader.test.ts`, `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/domain/**`, `web/src/editor/adapters/demoAbideWithMe.json`, `web/src/editor/__tests__/fakes.ts`, `web/src/main.ts`, `web/e2e/**`, `web/public/jiwa-core.wasm`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`ODJ-01`** | Author & Certify 16-Bar Secular SATB *Ode to Joy* Asset (`AC-1`, `AC-2`) | `[]` | Validated `web/public/demos/ode-to-joy.jiwa.json` passing `jiwa-cli validate`, `jiwa-cli lint --pack choral` (`[]`), and `jiwa-cli encode-link` (`< 4096` chars) |
| **`ODJ-02`** | Vite `__JIWA_DEMO_HASH__` Define & Self-Contained `demoLoader.ts` (`AC-3`) | `["ODJ-01"]` | `__JIWA_DEMO_HASH__` in `web/vite.config.ts`; `DemoAssetUrl`, `DemoLoaderPort`, `CachedDemoLoader`, `resolveDemoAssetUrl`, `createDemoLoader` in `web/src/editor/adapters/demoLoader.ts` with zero `web_core_client` imports |
| **`ODJ-03`** | Parallel Bare `/` Boot, `ScoreLoadEpochGuard` & Async `LoadDemo` in `EditorShell` (`AC-4`, `AC-5`, `AC-6`) | `["ODJ-02"]` | Remove static `demoAbideWithMe.json` import from `editorShell.ts` (keep file on disk); wire optional `demoLoader`, parallel bare `/` fetch + silent `BootToEmpty` fallback, warm-cache sync fast path, playback stop, `ScoreLoadEpochGuard`, and `DispatchFailed` on explicit click error |
| **`ODJ-04`** | Update *Ode to Joy* UI Labels & D-Major Hero Cadence (`AC-7`) | `[]` | Update `chromeHeaderView.ts`, `commandPaletteView.ts`, and `emptyPresetView.ts` (CTA, preview title/meta, D-major `HeroAuditionCadence`) with zero `"Abide With Me"` copy in production views |
| **`ODJ-05`** | Deterministic Unit Tests (`demoLoader`, `editorShell`, `chromeViews`) (`AC-8`, `AC-9`) | `["ODJ-03", "ODJ-04"]` | New `demoLoader.test.ts`; updated `editorShell.test.ts` (parallel boot, `#s=`/`?preset=` skip, offline/corrupt fallback, `LoadDemo` failure preservation, `disposed`/epoch race) and `chromeViews.test.ts` |
| **`ODJ-06`** | Full Build Hygiene, Ontology Check, Core Regression & `3/7` Oracle Gate (`AC-4`, `AC-8`, `AC-10`) | `["ODJ-05"]` | `go test -race ./pkg/core/...`, `npm --prefix web run typecheck && test && build`, zero legacy demo in `web/dist/assets/*`, `bizwf ontology check --json`, `./scripts/goal-fast-boot-secular-demo-oracle.sh` (`3/7`, `42.86`), and clean Charter Path Guardrail diff |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Ontology Law (`docs/ontology.cue`):** `web_editor` has `allowed_imports: ["web_contracts"]`. **Never** import `wasmLoader.ts` or anything from `web/src/core-client/` inside `web/src/editor/adapters/demoLoader.ts`.
2. **Locked Domain Purity & ISP Ratchets:** Do NOT touch `web/src/editor/domain/ports.ts` (must remain strictly `15` `export interface` blocks, `<= 4` methods each) or `web/src/editor/domain/editorSession.ts` (`482/500` LOC). Do NOT touch `web/src/editor/adapters/demoAbideWithMe.json` or `web/src/editor/__tests__/fakes.ts`.
3. **Craft Ceilings (`coding-ontology/v1`):** Keep every new function/method `<= 50` LOC, nesting `<= 3`, flat early-return guard clauses, zero `any`, and zero anemic `0`-method classes.
4. **Oracle Side-Effect Guard (`web/public/jiwa-core.wasm`):** Check 1 of `./scripts/goal-fast-boot-secular-demo-oracle.sh` copies a freshly compiled `jiwa-core.wasm` into `web/public/jiwa-core.wasm`, which is **outside** Charter Allowed Paths (`web/public/demos/**` and `web/public/sw.js` only). Always run `git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true` after running the oracle so `git status` stays strictly inside Allowed Paths.
5. **Testing Note on `FakeScoreCore.loadJson`:** `web/src/editor/__tests__/fakes.ts`'s `FakeScoreCore.loadJson` catches JSON parse errors and returns `{ ok: true }` for legacy placeholder tests. When testing corrupt JSON fallback on bare `/` (`AC-6`), use `vi.spyOn(core, "loadJson").mockReturnValueOnce({ ok: false, error: { code: "ErrInvalidScore", message: "Invalid JSON" }, history: core.history })` in `editorShell.test.ts` rather than editing `fakes.ts`.

---

## 3. Detailed Task Specifications

### `ODJ-01` — Author & Certify 16-Bar Secular SATB *Ode to Joy* Asset (`AC-1`, `AC-2`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/public/demos/ode-to-joy.jiwa.json` *(create — canonical 16-bar D-major SATB score asset)*
- **Implementation Requirements:**
  - Author `web/public/demos/ode-to-joy.jiwa.json` conforming strictly to `schemaVersion: "2.0"`:
    - `metadata`: `{ "title": "Ode to Joy", "composer": "Ludwig van Beethoven" }`.
    - `measureMap`: exactly `16` measures (`m_1`..`m_16`); `m_1` sets `timeSignature: { beats: 4, beatType: 4 }`, `keySignature: { fifths: 2, mode: "major" }`, and `tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 }`; `m_16` sets `"barlineRight": "final"`.
    - `parts`: `4` canonical concert-pitch SATB parts — Soprano (`treble`), Alto (`treble`), Tenor (`treble-8vb`, sounding octaves `3..4`), Bass (`bass`, range `F2..D4` with `D3` tonic). Omit `transpose` and `timbre` on all 4 parts.
    - Structural IDs: every ID matches `^[a-z]+_[1-9][0-9]*$` with strictly monotonic suffixes `< nextId` and canonical span prefixes (`dyn_`, `hp_`, `sl_`).
    - Durations & pitches: reduced fractions (`1/4`, `3/8`, `1/8`, `1/2`) summing to exact `1/1` per measure across all 4 parts; explicit sounding `alter: 1` on every `F#` and `C#`.
    - Choral lint traps resolved cleanly (`0` diagnostics):
      - Bar 12 Soprano lifted to `D4(1/4) E4(1/4) A4(1/2)` (`MIDI 62 -> 64 -> 69`, never `A3` `MIDI 57`) over A-major dominant (`A:C#4`, `T:E3`, `B:A2`), stepping smoothly to `F#4` at Bar 13.
      - Bass stays inside `MIDI 41..62` (`F#2..E3` roots, `D3` tonic); Tenor stays inside `MIDI 48..67`; Alto inside `MIDI 55..74`; Soprano inside `MIDI 60..79` with zero sustained strain.
      - Zero voice crossings and zero parallel fifths/octaves across all 6 voice pairs (including Bars 4, 8, 16 cadences and Bars 10–11 slurred eighth-note melismas).
    - Expressive dynamics across **all 4 staves**: `SpanDynamic` `mf` (Bar 1), `f` (Bar 5), `mp` (Bar 9), `f` (Bar 13) and `SpanHairpin` `cresc` (Bars 11–12) on Soprano, Alto, Tenor, and Bass staves (`16` dynamics + `4` hairpins), plus `SpanSlur` on Soprano Bars 10 and 11 eighth-note melismas (`2` slurs).
    - Secular public-domain English lyrics (60 syllables, 8-7-8-7 trochaic, verse `1`) across all 4 parts exercising `"single"`, `"begin"`, `"middle"`, and `"end"`, landing `"soar!"` on Bar 12 Soprano `A4` and leaving the second slurred eighth of Bars 10 and 11 lyric-less on Soprano.
- **`oracle`:**
  ```bash
  go run ./cmd/jiwa-cli validate web/public/demos/ode-to-joy.jiwa.json \
    && test "$(go run ./cmd/jiwa-cli lint --pack choral web/public/demos/ode-to-joy.jiwa.json)" = "[]" \
    && LINK_OUT="$(go run ./cmd/jiwa-cli encode-link web/public/demos/ode-to-joy.jiwa.json)" \
    && test -n "$LINK_OUT" && test "${#LINK_OUT}" -lt 4096 \
    && python3 - <<'EOF'
  import json, re
  from fractions import Fraction
  s = json.load(open("web/public/demos/ode-to-joy.jiwa.json", encoding="utf-8"))
  assert s["schemaVersion"] == "2.0"
  assert s["metadata"] == {"title": "Ode to Joy", "composer": "Ludwig van Beethoven"}
  assert len(s["measureMap"]) == 16 and s["measureMap"][-1].get("barlineRight") == "final"
  assert len(s["parts"]) == 4
  syllabics, notes, staff_ids = set(), 0, []
  for p in s["parts"]:
      assert "transpose" not in p and "timbre" not in p
      st = p["staves"][0]
      staff_ids.append(st["staffId"])
      for m in st["measures"]:
          total = Fraction(0, 1)
          for ev in m["voices"][0]["events"]:
              d = ev["duration"]
              assert Fraction(d["num"], d["den"]).numerator == d["num"] and Fraction(d["num"], d["den"]).denominator == d["den"]
              total += Fraction(d["num"], d["den"])
              if ev["kind"] == "note":
                  notes += 1
              for ly in ev.get("lyrics", []):
                  syllabics.add(ly["syllabic"])
          assert total == Fraction(1, 1)
  assert syllabics == {"single", "begin", "middle", "end"}, f"syllabics={syllabics}"
  assert notes >= 200, f"expected ~242 pitched notes, got {notes}"
  dyn_staves = {sp["staffId"] for sp in s["spans"] if sp["kind"] == "dynamic"}
  hp_staves = {sp["staffId"] for sp in s["spans"] if sp["kind"] == "hairpin"}
  assert dyn_staves == set(staff_ids) and hp_staves == set(staff_ids)
  print(f"ODJ-01 OK: notes={notes} spans={len(s['spans'])}")
  EOF
  ```
- **`done_when`:** `web/public/demos/ode-to-joy.jiwa.json` passes `jiwa-cli validate`, emits exact `[]` on `jiwa-cli lint --pack choral`, encodes to `< 4096` chars via `jiwa-cli encode-link`, and passes every structural, lyric, and per-staff dynamic assertion above.

---

### `ODJ-02` — Vite `__JIWA_DEMO_HASH__` Define & Self-Contained `demoLoader.ts` (`AC-3`)
- **`deps`:** `["ODJ-01"]`
- **`blast_radius`:**
  - `web/vite.config.ts` *(modify — add `__JIWA_DEMO_HASH__` build define)*
  - `web/src/editor/adapters/demoLoader.ts` *(create — `DemoAssetUrl`, `DemoLoaderPort`, `CachedDemoLoader`, `resolveDemoAssetUrl`, `createDemoLoader`)*
- **Implementation Requirements:**
  - In `web/vite.config.ts`, add `__JIWA_DEMO_HASH__: JSON.stringify(fileContentHash("public/demos/ode-to-joy.jiwa.json"))` inside `define` alongside `__JIWA_WASM_HASH__` and `__JIWA_WASM_EXEC_HASH__`.
  - Create `web/src/editor/adapters/demoLoader.ts` (~60 LOC) with **zero imports from `web/src/core-client/`** (strict `web_editor` ontology compliance):
    - Declare `declare const __JIWA_DEMO_HASH__: string | undefined;`.
    - Export `DEFAULT_DEMO_ASSET_PATH = "./demos/ode-to-joy.jiwa.json"`.
    - Export immutable Value Object `DemoAssetUrl` (`from(basePath?, hash?)`, `isCacheBusted()`, `toUrl()`): preserves relative path `./demos/...`, omits `?v=` for `"dev"`, `""`, or `undefined`, uses `?` or `&` with `encodeURIComponent(hash)`.
    - Export `resolveDemoAssetUrl(basePath?, hash?)` delegating to `DemoAssetUrl.from(...)` with default `typeof __JIWA_DEMO_HASH__ === "string" ? __JIWA_DEMO_HASH__ : undefined`.
    - Export `DemoLoaderPort` (`load(): Promise<string>`, `peekCached?(): string | null` — `2` methods `<= 4` ISP) and `DemoLoaderConfig` (`url?`, `hash?`, `fetchImpl?`).
    - Implement `CachedDemoLoader implements DemoLoaderPort` and factory `createDemoLoader(config?)`:
      - Returns cached JSON string with `0` `fetch` calls after first `200 OK` non-empty response (`peekCached()` returns cached string or `null`).
      - Deduplicates concurrent `load()` calls via shared `inFlight` promise (`fetch` count === `1`).
      - Throws descriptive `Error` on `!res.ok` (`HTTP <status>`), empty/whitespace body, or missing `fetch` API.
      - Never caches failed responses and always clears `inFlight = null` in `finally` so retries hit the network cleanly.
- **`oracle`:**
  ```bash
  grep -q '__JIWA_DEMO_HASH__' web/vite.config.ts \
    && ! grep -q 'core-client' web/src/editor/adapters/demoLoader.ts \
    && npm --prefix web run typecheck \
    && bizwf ontology check --json
  ```
- **`done_when`:** `web/vite.config.ts` defines `__JIWA_DEMO_HASH__`, `web/src/editor/adapters/demoLoader.ts` compiles cleanly with zero `core-client` imports, and `bizwf ontology check --json` reports `status: "ok"` (`0` diagnostics).

---

### `ODJ-03` — Parallel Bare `/` Boot, `ScoreLoadEpochGuard` & Async `LoadDemo` in `EditorShell` (`AC-4`, `AC-5`, `AC-6`)
- **`deps`:** `["ODJ-02"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/editorShell.ts` *(modify — strip static legacy demo import, wire `demoLoader`, parallel bare `/` boot, `ScoreLoadEpochGuard`, async `LoadDemo`)*
- **Implementation Requirements:**
  - Delete `import demoAbideWithMe from "./demoAbideWithMe.json";` (keep `demoAbideWithMe.json` file on disk untouched).
  - Add `readonly demoLoader?: DemoLoaderPort;` to `EditorShellDeps`, initializing `this.demoLoader = deps.demoLoader ?? createDemoLoader();`.
  - Add behavioral coordinator `ScoreLoadEpochGuard` (`next()`, `invalidate()`, `markDisposed()`, `isCurrent(ticket)`) as a private field `this.loadEpoch = new ScoreLoadEpochGuard();` on `EditorShell`.
  - In `mount(container)`:
    - Bail early `if (this.disposed) return;` after `await import("./onCanvasTokenView")`.
    - Compute `hash` (`this.config.initialHash ?? (typeof window !== "undefined" ? window.location.hash : "")`) and `isBareBoot = !(hash && hash.startsWith("#s=")) && !this.config.initialPreset`.
    - Launch `const demoPromise = isBareBoot ? this.demoLoader.load().catch(() => null) : null;` **before** `await Promise.all([this.deps.coreLife.init(), this.deps.engraver.init()])`.
    - Bail early `if (this.disposed) return;` immediately after `Promise.all`.
    - Hydrate `coreRulePacks` and `timbreStorage`.
    - Branch strictly: `#s=` -> `BootWithHash`; `?preset=` -> `SelectPreset`; bare `/` -> `await this.bootBareWithDemo(demoPromise)`.
    - Bail `if (this.disposed) return;` before applying initial `barReview` items.
  - Implement flat helper `bootBareWithDemo(demoPromise)`:
    - Capture `const ticket = this.loadEpoch.next();`, await `demoPromise`, bail if `!this.loadEpoch.isCurrent(ticket)`.
    - If `!demoJson || demoJson.trim().length === 0`, dispatch `{ type: "BootToEmpty" }` silently.
    - Call `this.recordCoreCall(); const res = this.deps.corePersist.loadJson(demoJson);`.
    - If `!res.ok`, dispatch `{ type: "BootToEmpty" }` silently (zero error banner).
    - Otherwise call `this.handleCoreResult("load", res); this.ui.focusCanvas();`.
  - In `dispatch(action)` / `runEffects(effects, snap)`:
    - Call `this.loadEpoch.invalidate()` on `BootToEmpty`, `HydrateRehearsalLink`, `CreateEnsemblePreset`, `PickAndLoadJson`, `PickAndImportMusicXml`, and `CommitGhostFullScore`.
    - In `case "LoadDemo"`: call `this.teardownGhostDiffAudio()`, `this.deps.pbCtrl.stop()`, `const ticket = this.loadEpoch.next()`. If `this.demoLoader.peekCached?.()` is non-empty, apply synchronously via `this.recordCoreCall(); this.handleCoreResult("load", this.deps.corePersist.loadJson(cached));`; otherwise `void this.handleLoadDemo(ticket)`.
  - Implement flat helper `handleLoadDemo(ticket)`:
    - `try`: `const json = await this.demoLoader.load();`, `if (!this.loadEpoch.isCurrent(ticket)) return;`, `this.recordCoreCall();`, `this.handleCoreResult("load", this.deps.corePersist.loadJson(json));`.
    - `catch (err)`: `if (!this.loadEpoch.isCurrent(ticket)) return;`, dispatch `{ type: "DispatchFailed", error: { code: "ErrInvalidScore", message } }` preserving the active score intact.
  - In `dispose()`: call `this.loadEpoch.markDisposed();` alongside `this.disposed = true;`.
- **`oracle`:**
  ```bash
  ! grep -q 'demoAbideWithMe' web/src/editor/adapters/editorShell.ts \
    && test -f web/src/editor/adapters/demoAbideWithMe.json \
    && npm --prefix web run typecheck
  ```
- **`done_when`:** `editorShell.ts` has zero reference to `demoAbideWithMe`, implements parallel bare `/` boot + silent offline/corrupt fallback + `ScoreLoadEpochGuard` + async `LoadDemo` error preservation, and passes `typecheck`.

---

### `ODJ-04` — Update *Ode to Joy* UI Labels & D-Major Hero Cadence (`AC-7`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/adapters/chromeHeaderView.ts` *(modify — File menu demo label)*
  - `web/src/editor/adapters/commandPaletteView.ts` *(modify — Command Palette demo label)*
  - `web/src/editor/adapters/emptyPresetView.ts` *(modify — Hero CTA, preview title/meta, D-major `HeroAuditionCadence`)*
- **Implementation Requirements:**
  - In `chromeHeaderView.ts`: update `"Load Demo: Abide With Me"` -> `"Load Demo: Ode to Joy"`. Preserve all New Score presets, file import items, and `<= 6` header control groups.
  - In `commandPaletteView.ts`: update `"Load Demo: Abide With Me (SATB)"` -> `"Load Demo: Ode to Joy (SATB)"` in `"score-file"` category.
  - In `emptyPresetView.ts`:
    - Update `hero-open-score-btn` label to `"Ode to Joy (Demo)"`.
    - Update preview title to `"Ode to Joy"` and preview metadata to `"SATB · D Major"`.
    - Update `HeroAuditionCadence` constants to D major (`soprano: [66]`, `alto: [62]`, `tenor: [57]`, `bass: [50]`, and 4-chord D-major progression `[50,57,62,66]`, `[49,57,64,67]`, `[47,54,62,66]`, `[45,57,61,64]`), preserving `.jiwa-empty-picker`, `hero-screen`, 1-arg constructor compatibility, and contiguous preset button ordering.
- **`oracle`:**
  ```bash
  ! grep -rni 'Abide With Me' \
    web/src/editor/adapters/chromeHeaderView.ts \
    web/src/editor/adapters/commandPaletteView.ts \
    web/src/editor/adapters/emptyPresetView.ts \
    && npm --prefix web run typecheck
  ```
- **`done_when`:** All three adapter views display exact frozen *Ode to Joy* labels and D-major preview/audition metadata with zero `"Abide With Me"` strings and clean `typecheck`.

---

### `ODJ-05` — Deterministic Unit Tests (`demoLoader`, `editorShell`, `chromeViews`) (`AC-8`, `AC-9`)
- **`deps`:** `["ODJ-03", "ODJ-04"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/__tests__/demoLoader.test.ts` *(create — full unit coverage for `DemoAssetUrl`, `resolveDemoAssetUrl`, `createDemoLoader`)*
  - `web/src/editor/__tests__/editorShell.test.ts` *(modify — inject fake `demoLoader`, update Tests 2 & 11 for *Ode to Joy* / async load, add bare-`/` parallel boot, precedence skip, offline/corrupt fallback, `LoadDemo` failure preservation, playback stop, and `disposed`/epoch race tests)*
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts` *(modify — update Test 10 `hero-open-score-btn` assertion and assert *Ode to Joy* labels across header, palette, and preview card)*
- **Implementation Requirements:**
  - Create `web/src/editor/adapters/__tests__/demoLoader.test.ts` covering all `AC-3` cases and mutants:
    - `resolveDemoAssetUrl` with 12-char hex hash -> `"./demos/ode-to-joy.jiwa.json?v=<hash>"` (relative `./demos/`, not `/demos/`), with `"dev"` / `undefined` -> bare `"./demos/ode-to-joy.jiwa.json"`, and default build-injected `__JIWA_DEMO_HASH__` matches `/^[0-9a-f]{12}$/`.
    - Sequential `load()` calls hit `fetch` once (`count === 1`) and populate `peekCached?.()`.
    - Concurrent `Promise.all([loader.load(), loader.load()])` deduplicates to `fetch` count === `1`.
    - HTTP `404`/`503`, empty/whitespace body, and network `TypeError` all reject cleanly, do NOT poison cache, and succeed on retry (`fetch` count === `2`).
  - Update `web/src/editor/__tests__/editorShell.test.ts`:
    - Load `web/public/demos/ode-to-joy.jiwa.json` once via `readFileSync` as the default `demoLoader` in `createShell(opts)` (with optional `opts.demoLoader` override so tests can inject deferred/failing fakes).
    - Update Test 2 (`LoadDemoRequested`) to assert `"Ode to Joy"`, `16` measures, `4` parts, pitched soprano notes (awaiting microtask flush if cold cache).
    - Update Test 11 (`LoadDemoRequested` cache invalidation) to await microtask flush when loading demo so `corePersist.loadJson` settles before asserting `stem-export-status` and `compileCount`.
    - Add dedicated test cases covering `AC-5` & `AC-6` mutants:
      1. **Parallel bare `/` boot:** Deferred `coreLife.init()` and `engraver.init()` verify `demoLoader.load()` is invoked **before** either `init()` resolves; once settled, score is `"Ode to Joy"` (`16` bars, `4` parts), substate is `"Navigate"`, `EmptyPresetView` is hidden, and `ui.focusCanvas()` was called.
      2. **Boot precedence skip:** Mounting with `#s=...`, `?preset=satb-choir`, or both `#s=...` + `?preset=satb-choir` invokes `demoLoader.load()` strictly `0` times (`#s=` wins over `?preset=`).
      3. **Offline & corrupt bare `/` fallback:** `demoLoader.load()` rejection and `vi.spyOn(core, "loadJson").mockReturnValueOnce({ ok: false, ... })` each degrade silently to `EmptyPresetPicker` (`errorBanner === null`) with zero unhandled rejections.
      4. **Mid-boot `dispose()` safety:** Calling `shell.dispose()` before `demoLoader.load()` resolves prevents any post-dispose `corePersist.loadJson` call.
      5. **Epoch race (`ScoreLoadEpochGuard`), playback stop & explicit `LoadDemo` failure:** Triggering `LoadDemoRequested` stops active playback (`pbCtrl.stop()`); a newer score load (`SelectPreset`) before a slow `LoadDemo` fetch resolves prevents the stale demo from overwriting the preset; an explicit `LoadDemoRequested` fetch failure dispatches `DispatchFailed` (`ErrInvalidScore`) and keeps the active score intact.
  - Update `web/src/editor/adapters/__tests__/chromeViews.test.ts`:
    - Update `hero-open-score-btn` assertion from `"Abide With Me (Demo)"` to `"Ode to Joy (Demo)"`.
    - Assert `EmptyPresetView` preview title `"Ode to Joy"`, metadata `"SATB · D Major"`, `ChromeHeaderView` menu item `"Load Demo: Ode to Joy"`, and `CommandPaletteView` item `"Load Demo: Ode to Joy (SATB)"` with zero `"Abide With Me"` text in all three views.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck \
    && npm --prefix web run test -- \
      src/editor/adapters/__tests__/demoLoader.test.ts \
      src/editor/__tests__/editorShell.test.ts \
      src/editor/adapters/__tests__/chromeViews.test.ts \
      src/editor/domain/__tests__/valueObjects.test.ts \
      src/editor/domain/__tests__/domainPurity.test.ts \
      src/core-client/__tests__/wasmMcpClient.test.ts
  ```
- **`done_when`:** All new and updated unit suites, domain purity/ISP ratchets, and `wasmMcpClient.test.ts` pass with exit code `0`.

---

### `ODJ-06` — Full Build Hygiene, Ontology Check, Core Regression & `3/7` Oracle Gate (`AC-4`, `AC-8`, `AC-10`)
- **`deps`:** `["ODJ-05"]`
- **`blast_radius`:**
  - Read-only verification across repo + build output (`web/dist/`); restores `web/public/jiwa-core.wasm` if touched by oracle Check 1.
- **Implementation Requirements:**
  - Run full Go core race tests, full web `typecheck`, `test`, and `build`, bundle leakage scan (`web/dist/assets/*` zero `"Abide With Me"` + `"W. H. Monk"`), `bizwf ontology check --json`, locked-file checks (`ports.ts` === `15` interfaces, `editorSession.ts` `<= 500` LOC), and `./scripts/goal-fast-boot-secular-demo-oracle.sh`.
  - Confirm oracle summary reports `checks=3/7` and `BIZWF_ORACLE_METRIC=42.86` with Checks 1 (`check:go-core-zero-regression`), 2 (`check:secular-ode-to-joy-demo-asset`), and 5 (`check:web-typecheck-and-unit-tests`) passing.
  - Restore `web/public/jiwa-core.wasm` (`git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true`) and verify `git diff --name-only` contains zero Protected/Forbidden/Out-of-Scope paths.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... \
    && npm --prefix web run typecheck \
    && npm --prefix web run test \
    && npm --prefix web run build \
    && test -f web/dist/demos/ode-to-joy.jiwa.json \
    && test -f web/src/editor/adapters/demoAbideWithMe.json \
    && test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 \
    && test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 500 \
    && bizwf ontology check --json \
    && python3 - <<'EOF'
  import os
  for fn in sorted(os.listdir("web/dist/assets")):
      p = os.path.join("web/dist/assets", fn)
      if os.path.isfile(p):
          txt = open(p, "rb").read().decode("utf-8", errors="ignore")
          assert not ("Abide With Me" in txt and "W. H. Monk" in txt), f"legacy demo leaked into {fn}"
  print("Bundle hygiene OK")
  EOF
  ORACLE_OUT="$(./scripts/goal-fast-boot-secular-demo-oracle.sh || true)"
  git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true
  printf '%s\n' "$ORACLE_OUT"
  printf '%s\n' "$ORACLE_OUT" | grep -q 'BIZWF_ORACLE_METRIC=42.86'
  printf '%s\n' "$ORACLE_OUT" | grep -q 'FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=3/7'
  ! printf '%s\n' "$ORACLE_OUT" | grep -qE '^FAIL check:(go-core-zero-regression|secular-ode-to-joy-demo-asset|web-typecheck-and-unit-tests):'
  test -z "$(git diff --name-only -- pkg/core web/src/editor/domain web/src/editor/adapters/demoAbideWithMe.json web/src/editor/__tests__/fakes.ts web/public/jiwa-core.wasm web/e2e docs/ontology.cue scripts/goal-fast-boot-secular-demo-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All verification commands succeed, `bizwf ontology check` returns `status: "ok"`, oracle reaches `3/7` (`BIZWF_ORACLE_METRIC=42.86`) with Checks 1, 2, and 5 green, and `git diff` stays strictly inside Charter Allowed Paths.
