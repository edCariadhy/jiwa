# 05b. Implementation Task DAG — `notasi-angka-layout-svg-and-tests` (`notasi-angka-engraver-lens-and-parser`)

> **Epic:** `notasi-angka-engraver-lens-and-parser` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `notasi-angka-layout-svg-and-tests` (Sequential Wave 2 — executes after Wave 1 `notasi-angka-projection-and-parser` merges onto `main`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/engraver/core/notasiAngkaLayout.ts`, `web/src/engraver/core/notasiAngkaSvg.ts`, `web/src/engraver/notasiAngkaEngraver.ts`, `web/src/engraver/__tests__/notasiAngkaLens.test.ts`  
> **Read-Only Dependencies:** Wave 1 frozen exports (`web/src/engraver/core/notasiAngkaProjection.ts`, `web/src/engraver/core/notasiAngkaParser.ts`), frozen contracts (`web/src/contracts/{engraver,score,commands,rational}.ts`), existing engraver core (`web/src/engraver/core/{errors,renderConfig,validate,hitMapNormalizer,hitMapCoverageSpec,ports,spanIndex,keySignature}.ts`), `web/src/editor/adapters/demoAbideWithMe.json` (read via `readFileSync` in tests only), `web/src/styles/editor.css`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/engraver/index.ts`, `web/src/engraver/verovioEngraver.ts`, `web/src/engraver/core/ports.ts`, `web/src/editor/**`, `web/src/styles/**`, `web/e2e/**`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`

---

## In Three Sentences

This task DAG sequences Wave 2 (`notasi-angka-layout-svg-and-tests`) into five deterministic steps with compile, purity, hit-map, security, and goal-oracle checks at every gate. After verifying Wave 1's merged projection and parser contracts on `main`, we build the pure zero-DOM responsive beat-grid layout engine (`notasiAngkaLayout.ts`), the offline Spotlight-compatible XSS-hardened SVG serializer (`notasiAngkaSvg.ts`), and the standalone `NotasiAngkaEngraver` adapter (`notasiAngkaEngraver.ts`). Finally, we author the complete `notasiAngkaLens.test.ts` suite (`AC-1`–`AC-10`, including `91/91` *Abide With Me* hit-map bijection across desktop and mobile widths) and certify the full Web/Go regression suite, ontology compliance, protected-path guardrails, and `4/6` (`66.67%`) lift on the frozen goal oracle.

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`NAL-M1`** | Pure Zero-DOM Responsive Beat-Grid Layout (`notasiAngkaLayout.ts`) | `[]` | `AC-5` (`5A`–`5K`) |
| **`NAL-M2`** | Offline-Safe Spotlight & XSS-Hardened SVG Serializer (`notasiAngkaSvg.ts`) | `["NAL-M1"]` | `AC-6`, `AC-7` |
| **`NAL-M3`** | Standalone Lazy-Loadable `NotasiAngkaEngraver` Adapter (`notasiAngkaEngraver.ts`) | `["NAL-M2"]` | `AC-8` |
| **`NAL-M4`** | Comprehensive Lens, Hit-Map, Projection, Parser & Security Suite (`notasiAngkaLens.test.ts`) | `["NAL-M3"]` | `AC-1`–`AC-10` |
| **`NAL-M5`** | Full Wave 2 & Epic 1 Certification Gate (Boundary, Ontology, Go/Web Regression & `4/6` Oracle) | `["NAL-M4"]` | `AC-11`, `AC-12` |

---

## 2. Detailed Task Specifications

### `NAL-M1` — Pure Zero-DOM Responsive Beat-Grid Layout (`notasiAngkaLayout.ts`)
- **`deps`:** `[]` *(Pre-flight check confirms Wave 1 files `web/src/engraver/core/notasiAngkaProjection.ts` and `web/src/engraver/core/notasiAngkaParser.ts` are present on `main`)*
- **`blast_radius`:**
  - `web/src/engraver/core/notasiAngkaLayout.ts` *(new — pure domain core, target `340–420` LOC, hard ceiling `<= 500` LOC, zero DOM/browser globals, zero external URLs, zero duplicate `Rational`)*
- **Implementation Requirements:**
  - Pre-flight: confirm Wave 1's `notasiAngkaProjection.ts` exports `projectScoreToNotasiAngka` and `ProjectedNotasiScore` (if Wave 1 has not yet merged onto `main`, stop and report blocker via `bizwf block`).
  - Implement immutable Value Object `NotasiLayoutMetrics` (`forConfig(config)`, `estimateTextWidth(text, fontPx)`, `maxBarsPerSystem()`, `usableSystemWidth()`) deriving `pageWidth = Math.max(1, Math.floor(config.pageWidthPx))`, scale factor from `config.scale` (default `40`), compact vs. desktop margins, `mNumClearance >= 6px`, `systemGap >= 24px`, and page `0` compact `30px` archival header metrics (`do = <Key>` left, meter/tempo right).
  - Implement `ResponsiveSystemPackingPolicy` (`implements SystemPackingStrategy`):
    - Estimate natural measure widths from `measure.unifiedOffsets` (accounting for digits, slashes, grace-note lead gutters, multi-voice density, and numeric lyric syllable widths).
    - Pack up to `4` measures/system at desktop (`>= 840px`, yielding `[4, 4]` on *Abide With Me*), `<= 3` at tablet (`560..839px`), and `<= 2` at mobile (`< 560px`, yielding `[2, 2, 2, 2]` at `360px` and `390px`).
    - Rebalance trailing `1`-bar orphans when predecessor has `>= 3` bars (`[4, 1] -> [3, 2]`).
    - Scale bar widths proportionally inside `usableSystemWidth` so every right edge fits strictly within `pageWidth <= config.pageWidthPx` (zero horizontal overflow even on `16` sixteenths at `360px`).
  - Compute unified cross-staff rational beat grids per measure (`measure.unifiedOffsets`) so simultaneous beats across S, A, T, B align at identical X coordinates.
  - Lay out every AST event (`LaidOutEvent`) with finite positive `bbox`, finite `anchorX`, finite `noteheadCenterY`, and `staffTop < staffBottom`:
    - Offset consecutive grace notes left of their principal note with strictly increasing `anchorX`.
    - Stack multi-voice layers (`layerN: 1..4`) on distinct vertical sub-rows inside the staff envelope.
    - Stack chord pitches top-to-bottom (highest pitch smallest Y, lowest pitch largest Y) within one single `EventHitBox`.
    - Preserve sub-pixel `anchorX` precision and enforce strict per-voice `anchorX` monotonicity (`anchorX > prevAnchorX`).
  - Lay out overbar segments (`LaidOutOverbar` for levels `1..3`) spanning each `ProjectedOverbarGroup`'s start-to-end slots cleanly above digits/octave dots.
  - Budget per-`(system, staff)` vertical lanes dynamically (collapsing unused dynamic/slur/overbar/octave-dot/lyric/direction lanes), enforcing `mNumBBox === null` on pickup bar `0`, `mNumBBox.y + mNumBBox.height <= staff1Top - 6` on numbered bars, and `>= 24px` inter-system gaps.
  - Support both `continuous` (single tall page) and `paginated` (splitting systems against `options?.pageHeightPx ?? 1200` with globally contiguous `systemIndex` `0, 1, 2, ...`).
  - Keep every function `<= 50` LOC with flat guard clauses (`nesting <= 3`) and zero `TODO`/`FIXME` markers.
- **`oracle`:**
  ```bash
  test -f web/src/engraver/core/notasiAngkaProjection.ts && \
  test -f web/src/engraver/core/notasiAngkaParser.ts && \
  test "$(wc -l < web/src/engraver/core/notasiAngkaLayout.ts)" -le 500 && \
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/engraver/__tests__/architectureBoundary.test.ts
  ```
- **`done_when`:** `notasiAngkaLayout.ts` stays `<= 500` LOC, compiles with zero TypeScript errors, and passes `architectureBoundary.test.ts` (zero DOM tokens, zero cross-domain imports, zero external URLs, zero duplicate `Rational`).

---

### `NAL-M2` — Offline-Safe Spotlight & XSS-Hardened SVG Serializer (`notasiAngkaSvg.ts`)
- **`deps`:** `["NAL-M1"]`
- **`blast_radius`:**
  - `web/src/engraver/core/notasiAngkaSvg.ts` *(new — pure domain core, target `320–400` LOC, hard ceiling `<= 500` LOC, zero DOM/browser globals, zero external URLs including in comments)*
- **Implementation Requirements:**
  - Implement `sanitizeSvgText(value: string): string` (strip C0/DEL control chars `[\u0000-\u001f\u007f]`, then escape `&`, `<`, `>`, `"`, `'`) and `formatSafeCoord(value: number): string` (verify `Number.isFinite(value)` or throw `EngraverError("ErrInvalidScoreInput", ...)`).
  - Implement Value Object `SvgSafeWriter` supporting only the safe allowlisted tag set (`svg`, `title`, `style`, `g`, `text`, `line`, `path`, `circle`, `rect`) with automatic attribute/text escaping and finite coordinate formatting.
  - Implement `NotasiSvgSafetySpec` (`implements Specification<string>`) asserting zero `<script`, `<foreignObject`, `<use`, `javascript:`, `on[a-z]+=`, `xmlns`, `http://`, `https://`, C0/DEL bytes, or `NaN`/`Infinity` tokens.
  - Implement `renderNotasiAngkaPages(layout: NotasiLayoutDocument): readonly RawPageGeometry[]`:
    - Emit `<svg viewBox="0 0 W H" width="W" height="H" data-lens="notasi-angka">` with **no `xmlns`** and **zero** external URLs anywhere in the file or output.
    - Emit `<title>` (escaped `title` / `composer`), embedded `<style>` using offline stacks (`var(--font-sans, "Plus Jakarta Sans", system-ui, -apple-system, sans-serif)` with `font-weight: 600; font-variant-numeric: tabular-nums` for digits/rests/dots — never `JetBrains Mono`; `var(--font-score, "Newsreader", Georgia, serif)` for header/lyrics/bar numbers/labels/directions; theme-aware `currentColor` and `var(--text-muted, #55607B)`), and page `0`'s compact `30px` archival header strip (`do = <Key>` left, meter/tempo right).
    - Render each system's `<g class="labelAbbr" data-staff="${staffN}">` as siblings outside `g.staff`.
    - Render each `<g class="measure" id="${measureId}" data-n="${measureNumber}">` with **never** a preceding `<g class="ending">` (render voltas inside `g.measure` as `<g class="voltaBracket">`), `<g class="mNum">` on numbered bars only (`measureNumber > 0`), optional mid-score key-change label, and barlines (`single`, `double`, `final`, `repeat-start`, `repeat-end`, `repeat-both`).
    - Render each voice inside `<g class="staff" data-n="${staffN}"><g class="layer" data-n="${layerN}">` with **zero** `data-staff` attributes on any descendant inside `g.staff`:
      - Notes & chords as `<g class="note" id="${eventId}">` (and `class="note chord"` for chords) containing digit `<text>`, diagonal chromatic slash `<line>` strokes (`/` raised, `\` lowered, double strokes for `±2`), octave dot `<circle>`s above/below, sustain dots `.` for multi-beat durations, and articulation/fermata/ornament marks.
      - Tied continuations as `<g class="note" id="${eventId}">` rendering primary `.` sustain dot while preserving `id="${eventId}"`.
      - Rests as `<g class="rest" id="${eventId}">` rendering `0` (plus per-beat `0` visual markers).
      - Overbar `<line>` strokes for levels `1..3` and multi-verse `<g class="syl">` lyrics (`verses 1..4`).
    - Render `g.slur`, `g.dynam`, `g.hairpin`, and `g.dir` (with `id="${spanId}"`) carrying `data-staff="${staffN}"` strictly as **siblings outside** `g.staff[data-n]` (splitting cross-system slurs/hairpins cleanly at system boundaries).
    - Emit exact `RawPageGeometry` arrays (`pageIndex`, `viewBox`, `width`, `height`, `svgMarkup`, `systemCount`, `events`, `measures`, `staves`, `systems`) aligned 1:1 with the layout coordinates, and run `NotasiSvgSafetySpec` on every page before returning.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/engraver/core/notasiAngkaSvg.ts)" -le 500 && \
  ! grep -nE 'https?://' web/src/engraver/core/notasiAngkaSvg.ts && \
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/engraver/__tests__/architectureBoundary.test.ts
  ```
- **`done_when`:** `notasiAngkaSvg.ts` stays `<= 500` LOC, contains zero `http(s)://` strings, compiles cleanly, and passes `architectureBoundary.test.ts`.

---

### `NAL-M3` — Standalone Lazy-Loadable `NotasiAngkaEngraver` Adapter (`notasiAngkaEngraver.ts`)
- **`deps`:** `["NAL-M2"]`
- **`blast_radius`:**
  - `web/src/engraver/notasiAngkaEngraver.ts` *(new — standalone adapter, target `110–150` LOC, zero edits to `web/src/engraver/index.ts`)*
- **Implementation Requirements:**
  - Implement Aggregate Root `NotasiLensSession` governing `"Uninitialized" | "Ready" | "Rendering" | "Disposed"` with `init()`, `beginRender()`, `completeRender()`, `abortRender()`, `dispose()`, `getState()`.
  - Implement `NotasiAngkaEngraver implements EngraverPort` and factory `createNotasiAngkaEngraver(deps?: NotasiAngkaEngraverDeps): EngraverPort`:
    - `init()`: idempotent resolved `Promise<void>`; rejects with `EngraverError("ErrEngraverDisposed", ...)` if already disposed.
    - `render(score, options)`: guards `ErrEngraverNotReady` before `init()` and `ErrEngraverDisposed` after `dispose()`; validates `RenderConfig.fromOptions(options)` and `validateEngraverInput(score)` (throwing `ErrInvalidScoreInput` with structured reasons); runs `projectScoreToNotasiAngka` -> `layoutNotasiAngkaScore` -> `renderNotasiAngkaPages` -> `buildRenderedScore(score, rawPages, durationMs)`; rolls back `"Rendering" -> "Ready"` on any error so invalid inputs never poison the instance.
    - `dispose()`: idempotent transition to `"Disposed"`.
  - Confirm `web/src/engraver/index.ts` remains completely untouched (zero references to `notasi`).
- **`oracle`:**
  ```bash
  ! grep -iq 'notasi' web/src/engraver/index.ts && \
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/engraver/__tests__/architectureBoundary.test.ts
  ```
- **`done_when`:** `notasiAngkaEngraver.ts` compiles cleanly, passes `architectureBoundary.test.ts`, and `web/src/engraver/index.ts` has zero `notasi` references or git diff.

---

### `NAL-M4` — Comprehensive Lens, Hit-Map, Projection, Parser & Security Suite (`notasiAngkaLens.test.ts`)
- **`deps`:** `["NAL-M3"]`
- **`blast_radius`:**
  - `web/src/engraver/__tests__/notasiAngkaLens.test.ts` *(new — comprehensive Vitest suite covering `AC-1` through `AC-10`, loading `demoAbideWithMe.json` via `readFileSync` relative to `__dirname` to avoid cross-domain TS imports)*
- **Implementation Requirements:**
  - **Fixture Loading:** Read `web/src/editor/adapters/demoAbideWithMe.json` via `readFileSync(resolve(__dirname, "../../editor/adapters/demoAbideWithMe.json"), "utf8")` (zero static TS imports from `editor/**`).
  - **`AC-1` & `AC-2` (Projection & Overbars):**
    - All `15` major and `15` minor keys (`fifths: -7..+7`) exact `do = <Major>` and `do = <Major> (la = <Minor>)` headers (including `C` minor `C4 -> 6`).
    - Diatonic octave anchor on *Abide With Me* (`S: 0`, `A: -1..0`, `T: -1`, `B: -2..-1`), high-key `A`/`B` anchors (`A3`/`B3 -> 0`), enharmonic pairs (`Cb4` vs `B3`, `E#4` vs `F4`), chromatic slashes (`A4 -> 4/`, `Db4 -> 7\`, double sharp/flat safety), and mid-score key changes carrying forward.
    - Exact `beatUnit` by meter (`4/4`, `3/4`, `2/4`, `6/8`, `3/8`, `2/2`), sustain dots, `3/16 + 1/16`, `3/32`, `1/12` triplets, cross-beat overbar splitting, Bass bar `6` (`3/8 + 1/8` beamed `. 7,,`), Tenor bar `4` tied continuation `e_156`, rests `0`, and chords stacked top-to-bottom.
  - **`AC-3` & `AC-4` (Parser, Round-Trip & DoS Guards):**
    - Full SATB excerpt (Fixture `3A`) producing valid `ScoreDTO` (`validateEngraverInput === []`), canonical IDs `/^[a-z]+_[1-9][0-9]*$/`, typed `Command[]`, deterministic repeatability, and full parser-to-engraver round-trip (`validateHitMapCoverage === []`).
    - Feature coverage: minor key header, `M:` / `V1:`..`V4:`, chromatic slashes, octave suffixes, rests, cross-bar leading `.` creating `TieSpanDTO`, nested subdivisions up to depth `3` (binary + triplet), `{...}` slurs, all barline styles, and `L1`..`L4` multi-verse lyrics.
    - All negative & DoS fixtures (`4A`–`4P`): under/overfilled bars, invalid key/token, unmatched delimiters, leading bar-1 tie, `> 65_536` chars, `> 2_000` lines, depth `4` nesting, `13` parts, `257` bars, `65` events/bar, `5` verses, out-of-range MIDI (`< 21` / `> 108`), `__proto__`/`constructor` prototype-pollution check, and `60_000`-char linear-time (`< 200 ms`) ReDoS guard.
  - **`AC-5` & `AC-9` (Responsive Layout & *Abide With Me* `91/91` Hit-Map Bijection):**
    - Render *Abide With Me* at `1200px` (`[4, 4]` systems), `390px` (`[2, 2, 2, 2]`), and `360px` (`[2, 2, 2, 2]`), asserting `validateHitMapCoverage(score, rendered) === []`, `91` events, `8` positive `mNumBBox` badges, `staves.length === systems.length * 4`, strictly monotonic `anchorX` per voice, `page.width <= pageWidthPx`, cross-staff beat alignment, system gap `>= 24px`, and `staff1Top - mNumBottom >= 6px`.
    - Continuous vs. paginated mode (`pages.length >= 2`, contiguous `systemIndex`), pickup bar (`mNumBBox === null`), dense `16`-sixteenth bar at `360px`, multi-voice layers `1..4`, grace notes (`grace.anchorX < principal.anchorX`), chords, and compact `30px` archival header.
  - **`AC-6` & `AC-7` (Offline SVG, Spotlight Parity & XSS Hardening):**
    - Assert `<svg ... data-lens="notasi-angka">` with no `xmlns` and zero `http(s)://` URLs; offline sans numerals (never `JetBrains Mono`); `g.staff[data-n]` with sibling `g.labelAbbr`, `g.slur`, `g.dynam`, `g.hairpin`, `g.dir` carrying `[data-staff]` and zero `[data-staff]` nested inside `g.staff`; zero `<g class="ending">` before `<g class="measure">` (voltas render as `<g class="voltaBracket">` inside `g.measure`); allowlisted tags only.
    - Inject all `7` adversarial XSS/control-char/non-finite coordinate payloads across `title`, `composer`, part names, lyrics, directions, voltas, and IDs; assert zero unescaped tags/handlers/control chars/`NaN`/`Infinity`.
  - **`AC-8` (Adapter Lifecycle & Isolation):**
    - Verify `ErrEngraverNotReady` before `init()`, idempotent `init()`, `ErrInvalidScoreInput` non-poisoning rollback followed by successful render, `ErrHitMapIncomplete` enforcement, `ErrEngraverDisposed` after `dispose()`, and zero `notasi` exports in `web/src/engraver/index.ts`.
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/engraver/__tests__/notasiAngkaLens.test.ts
  ```
- **`done_when`:** `notasiAngkaLens.test.ts` exits `0` with all `AC-1`–`AC-10` assertions passing deterministically and fast (`< 50 ms` per *Abide With Me* render).

---

### `NAL-M5` — Full Wave 2 & Epic 1 Certification Gate (Boundary, Ontology, Go/Web Regression & `4/6` Oracle)
- **`deps`:** `["NAL-M4"]`
- **`blast_radius`:**
  - Verification & certification pass only (zero edits outside Wave 2 exclusive write paths).
- **Implementation Requirements:**
  - Verify every `web/src/engraver/core/notasiAngka*.ts` file is `<= 500` LOC with zero DOM tokens, zero external URLs, zero duplicate `Rational`, and zero stub markers.
  - Run `npm --prefix web run typecheck` and full `npm --prefix web run test` (including `architectureBoundary.test.ts` and `notasiAngkaLens.test.ts`).
  - Run `go test -race -count=1 ./pkg/core/...` to certify Go core remains untouched and green.
  - Run `bizwf ontology check --json` and confirm `status: "ok"` with `0` diagnostics.
  - Verify zero diffs on all protected/forbidden paths (`pkg/core/**`, `web/src/contracts/**`, `web/src/engraver/index.ts`, `web/src/engraver/verovioEngraver.ts`, `web/src/engraver/core/ports.ts`, `web/src/editor/**`, `web/src/styles/**`, `web/e2e/**`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/package.json`).
  - Run `./scripts/goal-notasi-angka-oracle.sh` and confirm Checks `1–4` pass (`NOTASI_ANGKA_SUMMARY: checks=4/6`, `BIZWF_ORACLE_METRIC=66.67`).
- **`oracle`:**
  ```bash
  awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' web/src/engraver/core/notasiAngka*.ts && \
  ! grep -rnE 'https?://' web/src/engraver/core/notasiAngka*.ts web/src/engraver/notasiAngkaEngraver.ts && \
  ! grep -iq 'notasi' web/src/engraver/index.ts && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  go test -race -count=1 ./pkg/core/... && \
  bizwf ontology check && \
  test -z "$(git diff --name-only -- pkg/core web/src/contracts web/src/engraver/index.ts web/src/engraver/verovioEngraver.ts web/src/engraver/core/ports.ts web/src/editor web/src/styles web/e2e web/vite.config.ts docs/ontology.cue scripts/goal-notasi-angka-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum web/package.json)" && \
  (./scripts/goal-notasi-angka-oracle.sh || true) | tee /tmp/notasi-angka-oracle-w2.out && \
  grep -q 'NOTASI_ANGKA_SUMMARY: checks=4/6' /tmp/notasi-angka-oracle-w2.out && \
  grep -q 'BIZWF_ORACLE_METRIC=66.67' /tmp/notasi-angka-oracle-w2.out
  ```
- **`done_when`:** All LOC, purity, zero-URL, lazy-isolation, TypeScript, Vitest, Go core, `bizwf ontology check`, protected-path zero-diff, and `4/6` (`BIZWF_ORACLE_METRIC=66.67`) goal-oracle gates exit `0`.
