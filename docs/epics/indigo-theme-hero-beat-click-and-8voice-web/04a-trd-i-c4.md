# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`indigo-theme-hero-beat-click-and-8voice-web`)

> **Epic:** `indigo-theme-hero-beat-click-and-8voice-web` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 2)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: goal-charter:free-choral-wedge`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false` *(inline UI/token spec frozen in `02b`)*, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [web-8voice-and-playhead-domain, web-indigo-hero-chrome-e2e]`  
> **Execution Waves:** `domain_waves: [web-8voice-and-playhead-domain:1, web-indigo-hero-chrome-e2e:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 8).

---

## In Three Sentences

Although the Go core already supports eight-part divisi choir scores and exact part links, the web studio still renders generic blue chrome, slides its playhead across note progress, and collapses sibling voices together. This architecture delivers pure eight-voice contracts, collision-free link codecs, beat-clicking playhead projection, paired vocal roles, and stabilized parallel parity tests in Wave 1, followed by locked Indigo/Lilac/Pop offline tokens, the asymmetric first-run audition hero, jargon-free Rehearse chrome, active-bar glow rendering, and offline Playwright checks in Wave 2. All work stays strictly inside the browser layer with zero external network calls, zero `ports.ts` interface growth, and zero changes to the Go engine or protected files.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains & Waves** | Ordered waves: `web-8voice-and-playhead-domain` (Wave 1) then `web-indigo-hero-chrome-e2e` (Wave 2) |
| **Ontology Delta** | Zero changes — frozen `docs/ontology.cue` passes cleanly (`177` files, `0` diagnostics) |
| **Domain Purity & LOC** | Pure `studioMood.ts` & `playheadProjector.ts`; `editorSession.ts` stays `491/500` LOC; `ports.ts` stays `15` interfaces |
| **Chrome & Hero Geometry** | `.jiwa-header <= 40px` & `<= 6` groups (3 mood dots in `help`); `60/40` Hero fits `<= 900px` at `1440×900` |
| **Beat-Click & 8-Voice** | Spotlight-aware `anchorX` snap (zero glide), `.jiwa-active-bar-glow`, `s1..b2` / `part:<id>`, `1..9` keys, `1..12` CSS |
| **Goal Oracle Progress** | Advance `./scripts/goal-rehearsal-ux-oracle.sh` from `2/11` (`18.18%`) to `>= 7/11` (`63.64%`) |
| **Amendment (`04b`)** | None required — full Option B, purity, asset cache-busting, and boundary compliance |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir director "Nadia" and singer "Rafi" through an offline rehearsal session at `1440×900`:

1. **Instant offline audition on the 60/40 Hero:** Nadia opens `/?audio=synth` offline. Before mounting the shell, `main.ts` hydrates `document.documentElement.dataset.theme = "indigo"` from `?theme=` -> `localStorage("jiwa:studio-mood")` -> `"indigo"`. Nadia sees `[data-testid="hero-screen"]` split cleanly above the 900px fold, clicks **Audition SATB** (`hero-play-btn`) to hear a four-chord offline `choir-aah` cadence, clicks **A** to hear Alto alone, and opens **Abide With Me (Demo)** (`>= 80` SVG `g.note` elements).
2. **Jargon-free Rehearse bar & Studio Mood switching:** Nadia presses `\` to enter Rehearse mode. The `<= 40px` top bar (`<= 6` `.jiwa-header-control` groups) hides `"Cmd+K"`, displays **Share** (`share-trigger`) and **Edit copy**, and exposes three compact mood dots inside `[data-control-group="help"]`. Clicking `mood-btn-lilac` switches `data-theme` to `"lilac"` and persists it across reload; `?theme=pop` overrides on boot.
3. **Beat-clicking caret with active-bar glow:** Nadia presses `Space`. On every frame, `PlayheadInterpolationStrategy.project` snaps `x` strictly to the active event's `anchorX` (preferring the spotlighted part's active staff when Spotlight or Hard Solo is active), emits `barGlow` and repeat-pass-distinct `onsetKey`, and `SvgOverlayRenderer` paints `<rect class="jiwa-active-bar-glow" data-testid="active-bar-glow">` plus a zero-reflow beat pulse with zero CSS X-slide transition.
4. **Collision-free 8-voice SSAATTBB divisi rehearsal:** Rafi opens **New: SSAATTBB Divisi (8-Part)** from the `jiwa ▾` file menu (or `/?preset=ssaattbb-choir`), enters Rehearse mode, and presses `6` (`T2`) or `8` (`B2`). `KeyIntentPolicy` dispatches `SetSpotlightByIndex`, CSS dims all seven non-focused staves (`1..12` spotlight rules), `DIVISI_ARC_DEFAULTS` keeps all eight 2D stage nodes non-overlapping (`>= 0.16` apart), `PartProfileResolver` pairs vocal formants as `S,S,A,A,T,T,B,B`, and `RehearsalState` encodes/decodes `s1..b2` and `part:<id>` links without collapsing siblings.

### Non-Negotiable Architectural Invariants

- **Strict Option B separation (`AGENTS.md`):** Zero edits to `pkg/core/**` or `cmd/**`. All AST mutations still travel exclusively as typed Commands through `EditorSession` -> `WasmScoreCoreClient`.
- **Pure domain ratchet (`<= 500` LOC, zero DOM globals):** `domainPurity.test.ts` scans every `web/src/editor/domain/*.ts` file for `<= 500` lines and zero browser/DOM/WASM/Verovio references. `editorSession.ts` currently sits at `491` lines; keeping Studio Mood in `studioMood.ts`, beat-click projection in `playheadProjector.ts`, and changing only the copy string on line 144 (`"Fork to Arrange"` -> `"Edit copy"`) holds `editorSession.ts` strictly at `491` lines.
- **Frozen `ports.ts` 15-interface ratchet:** `valueObjects.test.ts` asserts strictly `15` `export interface` blocks (`<= 4` methods each) in `web/src/editor/domain/ports.ts`. Carrying `barGlow`/`onsetKey` on `PlayheadGeometry` and injecting `StudioMoodAdapter` directly into `EditorShell` requires **zero edits to `ports.ts`**.
- **Strict offline purity & Chrome Detox:** Zero external CDN font/CSS URLs in `web/index.html` or `web/src/styles/**`. Preserve `.jiwa-header <= 40px`, `.jiwa-header-control <= 6`, single `<button>` in `transport` and `share`, `--spotlight-dim: 0.28`, `.jiwa-empty-picker`, `"Abide With Me (Demo)"`, and contiguous file/empty menu button adjacency asserted by existing tests.
- **Protected & forbidden paths (hard proof gate):** Never modify `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 2, `jiwa` upgrades its client-heavy offline web studio to match the eight-voice Go Core foundation delivered in Epic 1, uniting offline Indigo studio moods, an asymmetric first-run audition hero, beat-clicking playhead precision, and collision-free eight-voice divisi rehearsal.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Choir Director ("Nadia")** | End User | Auditions SATB chords on the 60/40 Hero, switches Indigo/Lilac/Pop moods, opens 8-part scores, shares clean Rehearse links |
| **Choir Singer ("Rafi")** | End User | Spotlights exact divisi lines (`S2`, `T2`, `B2`) via `1..9` / `Shift+1..9`, reads `1..12` dimmed staves, follows beat-clicking caret |
| **Browser Storage & Web Audio** | Runtime Host | Persists `jiwa:studio-mood` in `localStorage`, hydrates `?theme=`, renders local system fonts, synthesizes offline `choir-aah` audio |
| **Go Core WASM & Verovio** | Frozen Upstream | Validates 8-voice `ssaattbb-choir` AST and lowercase divisi `#s=` links; engraves local MEI->SVG with exact event hit-map |
| **Vitest, Playwright & Goal Oracle** | Verification Gate | Stabilized `gate2Parity`, offline `1440×900` / `390×844` E2E (`ac17`, `ac28` + regressions), and `>= 7/11` `goal-rehearsal-ux-oracle.sh` |

---

## 3. C4 Level 2 — Containers & Bounded Domains

This epic executes across **two sequentially ordered bounded domains** (`domains: [web-8voice-and-playhead-domain, web-indigo-hero-chrome-e2e]`, `domain_waves: [web-8voice-and-playhead-domain:1, web-indigo-hero-chrome-e2e:2]`) respecting `web_contracts`, `web_editor`, `web_playback`, and `web_core_client` in `docs/ontology.cue`.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

> **Layer-2 State Handoff Omission (`state_diagram_needed: false`):** Studio Mood selection, 8-voice focus resolution, beat-click playhead projection, and the asymmetric first-run Hero introduce zero new multi-stage lifecycles or cross-domain approval state machines; all existing `EditorSession` postures and substates remain unchanged, so `04a-state-handoff.excalidraw` is intentionally omitted.

### Bounded Domain Ownership Matrix (Ordered Wave 1 -> Wave 2)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`web-8voice-and-playhead-domain` (Wave 1)** | `web/src/contracts/{score,interop,index}.ts`, `web/src/editor/domain/{studioMood,playheadProjector,overlayProjector,rehearsalState,keyIntentPolicy,editorSession}.ts`, `web/src/playback/core/mixAndStage.ts`, `web/src/editor/domain/__tests__/**`, `web/src/playback/core/__tests__/**` *(or existing `playback` unit tests)*, `web/src/core-client/__tests__/gate2Parity.test.ts` | Frozen `pkg/core/score/rehearsal_link.go` (parity reference), `web/src/editor/domain/ports.ts` | `web/index.html`, `web/src/main.ts`, `web/src/styles/**`, `web/src/editor/adapters/**`, `web/e2e/**`, `web/src/editor/domain/ports.ts`, `pkg/core/**`, `cmd/**`, protected paths |
| **`web-indigo-hero-chrome-e2e` (Wave 2)** | `web/index.html`, `web/src/main.ts`, `web/src/styles/{tokens,editor}.css`, `web/src/editor/adapters/{studioMoodAdapter,svgOverlayRenderer,emptyPresetView,chromeHeaderView,commandPaletteView,shortcutModalView,rehearseDockView,editorShell}.ts`, `web/src/editor/adapters/__tests__/**`, `web/e2e/ac17-rehearsal-link-mobile.spec.ts`, `web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts` | Wave 1 exports merged on `main` (`contracts`, `studioMood`, `playheadProjector`, `overlayProjector`, `rehearsalState`, `keyIntentPolicy`) | `web/src/contracts/**`, `web/src/editor/domain/**`, `web/src/playback/**`, `web/src/core-client/**`, `pkg/core/**`, `cmd/**`, protected paths |

### Architectural Rationale for Ordered Waves (`web-8voice-and-playhead-domain:1` -> `web-indigo-hero-chrome-e2e:2`)

1. **Compile-time contract & domain export dependency:** Wave 2 adapters (`main.ts`, `StudioMoodAdapter`, `ChromeHeaderView`, `EmptyPresetView`, `CommandPaletteView`, `SvgOverlayRenderer`, `EditorShell`) directly import `"ssaattbb-choir"` (`EnsemblePreset`), pure `StudioMood` helpers (`resolveStudioMood`, `isStudioMood`, `STUDIO_MOOD_STORAGE_KEY`), and the extended `PlayheadGeometry` (`barGlow`, `onsetKey`, `beatIndex`, `measureId`) plus `resolvePreferredPlayheadStaffId` exported by Wave 1.
2. **Disjoint file ownership (zero merge conflicts):** Wave 1 exclusively owns contracts, pure domain modules, `mixAndStage.ts`, and `gate2Parity.test.ts`; Wave 2 exclusively owns HTML, CSS, `main.ts`, DOM/SVG adapters, adapter unit tests, and Playwright E2E specs.
3. **Early purity & parallel-stability proof:** Merging Wave 1 first certifies `domainPurity.test.ts` (`<= 500` LOC, zero DOM globals), `valueObjects.test.ts` (`15` interfaces in `ports.ts`), `bizwf ontology check --json`, and non-flaky parallel `gate2Parity.test.ts` before any DOM/CSS/Playwright work starts.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Changes (Frozen & Verified Compliant)

`docs/ontology.cue` is a protected path under the `free-choral-wedge` charter and already models every web domain touched in this epic (`web_contracts`, `web_core_client`, `web_editor`, `web_engraver`, `web_playback`). Running `bizwf ontology check --json` passes cleanly across `177` checked files with `0` diagnostics.

| Ontology Domain | Declared `allowed_imports` | Epic 2 Compliance Verification |
| :--- | :--- | :--- |
| **`web_contracts`** | `[]` | `score.ts`, `interop.ts`, and `index.ts` remain pure type/VO exports with zero external imports |
| **`web_editor`** | `["web_contracts"]` | New `studioMood.ts`, `playheadProjector.ts`, and `studioMoodAdapter.ts` import only `web_contracts` and intra-domain modules |
| **`web_playback`** | `["web_contracts"]` | `mixAndStage.ts` stays strictly inside `web_playback` importing only `web_contracts` and local playback ports |
| **`web_core_client`** | `["web_contracts"]` | Only `gate2Parity.test.ts` (test file) is hardened; production `wasmClient.ts` stays untouched |
| **Go Domains (`pkg/core/*`)** | Pure stdlib | 100% untouched; zero AST actions or invariants altered |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell:** Theme precedence (`studioMood.ts`), beat-click snapping (`playheadProjector.ts`), divisi focus resolution (`rehearsalState.ts`), and keyboard intent (`keyIntentPolicy.ts`) contain zero browser globals; `localStorage`, `document.documentElement.dataset.theme`, Web Audio timers, and SVG DOM mutations stay strictly inside `web/src/editor/adapters/`.
- **Deep modules & LOC caps:** Extracting `playheadProjector.ts` (~110 LOC) from `overlayProjector.ts` (currently 397 LOC -> ~310 LOC) and adding cohesive `studioMood.ts` (~40 LOC) keeps every domain file well below the `500`-LOC ceiling while leaving `editorSession.ts` untouched at `491` LOC.
- **Parse-don't-validate at boundaries:** `StudioMoodAdapter` parses raw `?theme=` and `localStorage` strings through `resolveStudioMood` inside `try/catch`, degrading invalid values or disabled storage safely to `"indigo"`. `RehearsalState.fromRehearsalLinkParams` enforces strict `part:<id>` non-fallback parsing so invalid part IDs never silently hijack another voice.
- **Flat guard clauses & ISP preservation:** All new policy functions use flat early returns (`<= 3` nesting depth, `<= 4` parameters) and preserve all `15` consumer-owned interfaces in `ports.ts` without modification.

---

## 5. Frozen Cross-Domain & Package Contracts

### 5.1 Wave 1 Domain: `web-8voice-and-playhead-domain`

#### A. 8-Voice TypeScript Contracts (`web/src/contracts/score.ts`, `interop.ts`, `index.ts`)

```ts
// web/src/contracts/score.ts
export type EnsemblePreset =
  | "satb-choir"
  | "ssaattbb-choir"
  | "satb-piano"
  | "single-melody"
  | "string-quartet"
  | "clarinet-piano";

// web/src/contracts/interop.ts (exported via contracts/index.ts)
export type DivisiFocusToken = "s1" | "s2" | "a1" | "a2" | "t1" | "t2" | "b1" | "b2";
export type RehearsalFocus =
  | "s" | "a" | "t" | "b" | "pno" | "all"
  | DivisiFocusToken
  | PartRole
  | `part:${string}`;

export interface RehearsalLinkParams {
  readonly mode: "rehearse";
  readonly focus: RehearsalFocus;
  readonly loop?: { readonly startBar: number; readonly endBar: number };
  readonly rate?: number;
}
```

Every emitted token aligns verbatim with `validateRehearsalFocus` in `pkg/core/score/rehearsal_link.go` (lowercase-only aliases, `s1..b2`, valid `PartRole`, or `part:<partId>` matching `^p_[1-9]\d*$`).

#### B. Collision-Free Divisi Links & 8-Voice Stage Geometry (`web/src/editor/domain/rehearsalState.ts`)

| Capability | Frozen Deterministic Contract |
| :--- | :--- |
| **`fromRehearsalLinkParams` Precedence** | After empty / `"all"` (Full Mix), resolve strictly in order: **(1)** `part:<id>` -> exact `part.partId === id` match (if absent, leave Full Mix; **never** fall back to another part); **(2)** exact case-insensitive `part.shortName` match (`s1..b2`, `s/a/t/b`, `pno`); **(3)** classic `FOCUS_ALIAS_TO_ROLE` role match (`s`->`soprano`, `alto`->`alto`, etc.). |
| **`toRehearsalLinkParams` Encoding** | If unfocused -> `"all"`. Count parts sharing `focusedPart.role`: if `count === 1`, emit compact alias `ROLE_TO_FOCUS[role]`; if `count > 1`, emit lowercase `shortName` when it is in `{"s1","s2","a1","a2","t1","t2","b1","b2"}` AND unique across `score.parts`, else emit `` `part:${focusedPart.partId}` `` when `^p_[1-9]\d*$` matches (falling back to `ROLE_TO_FOCUS[role]` only for synthetic non-standard IDs). |
| **Stage Coordinates (`CHORAL_ARC_DEFAULTS` + `DIVISI_ARC_DEFAULTS`)** | Keep `CHORAL_ARC_DEFAULTS` untouched so 4-part SATB tests remain identical. When `count(part.role) > 1` in `createDefault`: match lowercase `shortName` against `DIVISI_ARC_DEFAULTS` (`s1: {0.14, 0.18}`, `s2: {0.32, 0.22}`, `a1: {0.68, 0.22}`, `a2: {0.86, 0.18}`, `t1: {0.20, 0.62}`, `t2: {0.38, 0.68}`, `b1: {0.62, 0.68}`, `b2: {0.80, 0.62}` — every sibling pair separated by `>= 0.18 > 0.16`); for arbitrary duplicate roles not in `DIVISI_ARC_DEFAULTS`, fan out horizontally around the role base `x` clamped to `[0.08, 0.92]` so no two parts share identical `(x, y)`. |

#### C. Rehearse `1..9` & `Shift+1..9` Shortcuts (`web/src/editor/domain/keyIntentPolicy.ts`)

- In `KeyIntentPolicy.resolveRehearse`: keep `0` -> `{ type: "SetFullMix" }`. Expand digit spotlight/hard-solo from `1..5` to **`1..9`** (`index = digit - 1`, `0..8`).
- Resolve the digit from: (1) physical `ev.code` matching `/^Digit([1-9])$/` (works identically for shifted US/UK keyboards), (2) `ev.key` matching `/^[1-9]$/`, or (3) shifted symbol fallback (`!`, `@`/`"`, `#`/`£`, `$`, `%`, `^`, `&`, `*`, `(` -> `1..9`) when `ev.shiftKey` is true.
- Dispatch `SetHardSoloByIndex` when `ev.shiftKey`, else `SetSpotlightByIndex`. Out-of-range indices on smaller ensembles safely no-op in `EditorSession.handleRehearsalAction`.

#### D. Beat-Clicking Playhead Projection (`web/src/editor/domain/playheadProjector.ts`, `overlayProjector.ts`)

```ts
// web/src/editor/domain/playheadProjector.ts (re-exported verbatim from overlayProjector.ts)
export interface PlayheadGeometry {
  readonly pageIndex: number;
  readonly x: number;
  readonly y1: number;
  readonly y2: number;
  readonly isPaused: boolean;
  readonly measureId?: string;
  readonly barGlow?: RectOverlay;
  readonly onsetKey?: string;
  readonly beatIndex?: number;
}

export function resolvePreferredPlayheadStaffId(snapshot: EditorSnapshot): string | undefined;

export class PlayheadInterpolationStrategy {
  public static project(
    frame: PlayheadFrame | null,
    rendered: RenderedScore,
    plan: PlaybackPlan | null,
    isPaused = false,
    preferredStaffId?: string,
  ): PlayheadGeometry | null;
}
```

| Projection Rule | Deterministic Behavior |
| :--- | :--- |
| **Spotlight-Aware Staff Selection** | `resolvePreferredPlayheadStaffId(snapshot)` returns `part.staves[0]?.staffId` iff `snapshot.posture === "rehearse"` and `mixState.mode` is `"spotlight"` or `"hard-solo"` and `focusedPartId` resolves in `snapshot.score`. `project(...)` checks `preferredStaffId ? frame.activeEventIdsByStaff[preferredStaffId] : undefined`, then `frame.activeEventId`, then `Object.values(frame.activeEventIdsByStaff)[0]`. |
| **Zero Horizontal Gliding** | When `activeHit` resolves in `rendered.events`, return `x = activeHit.anchorX` directly with **zero** interpolation by `frame.progressInEvent` (`0.05` and `0.85` yield identical `x`). Neither `playheadProjector.ts` nor `overlayProjector.ts` may add `progressInEvent` to `activeHit.anchorX`. |
| **Discrete Beat-Step Measure Fallback** | When no `activeHit` exists for the frame, derive integer `beatsInBar = Math.max(1, Math.round(measureSpan.durationSec / measureSpan.beatDurationSec))` (default `4` when `plan`/span unavailable), compute `beatIndex = Math.min(beatsInBar - 1, Math.max(0, Math.floor(progress * beatsInBar)))`, and snap `x = measureHit.contentStartX + ((measureHit.contentEndX - measureHit.contentStartX) * beatIndex) / beatsInBar`. |
| **Active-Bar Glow & Repeat-Safe `onsetKey`** | Always populate `measureId = frame.activeMeasureId` and `barGlow = { x: measureHit.bbox.x, y: y1, width: measureHit.bbox.width, height: y2 - y1 }`. Resolve the active repeat-pass `measureSpan` (`timeSec` inside `[startSec, startSec + durationSec]`) so `onsetKey` incorporates pass start time (`${measureId}@${passKey}:${activeHit.eventId}` or `${measureId}@${passKey}:beat:${beatIndex}`), ensuring repeated measures trigger fresh beat pulses. |
| **Pure Caller Compatibility** | `OverlayProjector.project` passes `resolvePreferredPlayheadStaffId(snapshot)` automatically; existing 3- or 4-argument callers of `PlayheadInterpolationStrategy.project(...)` remain 100% source-compatible. |

#### E. Pure Studio Mood Policy (`web/src/editor/domain/studioMood.ts`) & Session Copy Fix

```ts
// web/src/editor/domain/studioMood.ts (pure, zero DOM globals)
export type StudioMood = "indigo" | "lilac" | "pop";
export const DEFAULT_STUDIO_MOOD: StudioMood = "indigo";
export const STUDIO_MOOD_STORAGE_KEY = "jiwa:studio-mood";

export function isStudioMood(value: unknown): value is StudioMood;
export function resolveStudioMood(queryTheme: string | null | undefined, storedTheme: string | null | undefined): StudioMood;
```

- Precedence: valid lowercase `queryTheme` -> valid lowercase `storedTheme` -> `"indigo"`.
- Same-line copy fix in `web/src/editor/domain/editorSession.ts` (line 144): change `"Read-only rehearsal link — click Fork to Arrange to edit."` -> `"Read-only rehearsal link — click Edit copy to edit."` (net LOC delta = `0`, stays at `491/500`).

#### F. 8-Voice Vocal Pairing (`web/src/playback/core/mixAndStage.ts`) & `gate2Parity.test.ts` Hardening

- **`PartProfileResolver` (`mixAndStage.ts`):**
  - Extend `inferRoleFromId` to recognize divisi tokens (`s1`/`s2` -> `soprano`, `a1`/`a2` -> `alto`, `t1`/`t2` -> `tenor`, `b1`/`b2` -> `bass` with `/^p?_?s[12]?\b/` etc.).
  - In `assignRoles`: when `vocalEntries.length === 8` (and IDs are numeric like `p_1..p_8`), assign paired `["soprano", "soprano", "alto", "alto", "tenor", "tenor", "bass", "bass"]` (`satbOrder[Math.floor(vocalIdx / 2)]`) instead of `vocalIdx % 4`, while keeping 1-part (`melody`) and 4-part (`S,A,T,B`) assignments unchanged.
- **`gate2Parity.test.ts` Stabilization:**
  - Build both `cliBin` (`./cmd/jiwa-cli`) and a fresh temporary `wasmBin` (`GOOS=js GOARCH=wasm go build -ldflags=-s -w -o <tmp>/jiwa-core.wasm ./cmd/jiwa-wasm`) inside `beforeAll` (timeout `120_000ms`, `GOMAXPROCS: "2"`), pre-reading `wasmBytes` once into memory so stale local `web/public/jiwa-core.wasm` never causes false parity skew.
  - Pass `env: { ...process.env, GOMAXPROCS: "1" }` and `maxBuffer: CLI_MAX_BUFFER` to every `execFileSync` CLI call (`runReplayViaCli`, `runMxlImportViaCli`, `runEncodeLinkViaCli`).
  - Add a `5_000ms` boot deadline inside `bootRealWasmClient`, wrap every test body in `try { ... } finally { client.dispose(); await exitPromise; }`, and set explicit `30_000ms` / `60_000ms` Vitest test timeouts on multi-fixture parity tests.
  - Measure cold boot as the minimum of up to 3 isolated cold instantiations (`< 300ms`), use a unified `15ms` p95 ceiling for local and CI parallel workers, and run a 200-cycle warm-up before measuring the 1,000-cycle steady-state heap delta (`< 15 MB`).

---

### 5.2 Wave 2 Domain: `web-indigo-hero-chrome-e2e`

#### A. Locked Offline Design Tokens & 1..12 Staff Spotlight (`web/index.html`, `web/src/styles/tokens.css`, `editor.css`)

- **Zero external URLs:** Strictly forbid `fonts.googleapis.com`, `fonts.gstatic.com`, `cdn.jsdelivr.net`, and `unpkg.com` in `web/index.html`, `tokens.css`, and `editor.css`. Use local font stacks (`--font-sans: "Plus Jakarta Sans", "Avenir Next", system-ui, -apple-system, sans-serif`; `--font-display: "Instrument Serif", Georgia, "Times New Roman", serif`).
- **Locked Theme Blocks (`tokens.css`):** Define `:root, :root[data-theme="indigo"]` (`--desk-bg: #EEF2F7`, `--sheet-bg: #FCFCFA`, `--sheet-ink: #14151A`, `--ink-primary: #161748`, `--accent-cta: #161748`, `--accent-spark: #F95D9B`, `--dock-bg: rgba(22, 23, 72, 0.94)`, `--v-soprano: #1C88B5`, `--v-alto: #F24C8B`, `--v-tenor: #E59500`, `--v-bass: #3C8254`), `:root[data-theme="lilac"]` (`#E5EAF5`, `#2D1F4F`, `#8458B3`, `#D0BDF4`, etc.), and `:root[data-theme="pop"]` (`#F3F6FF`, `#00358A`, `#0049B7`, `#FF1D58`, etc.), mapping legacy `--bg-canvas`, `--bg-surface`, `--text-primary`, `--accent-primary` to the active theme variables while preserving `--spotlight-dim: 0.28` and `--header-height: 36px`.
- **1..12 Staff Spotlight (`editor.css`):** Extend `.jiwa-sheet[data-spotlight-staff="N"] g.staff[data-n="N"], .jiwa-sheet[data-spotlight-staff="N"] [data-staff="N"]` from `1..6` through **`1..12`** (`opacity: 1`).
- **Beat-Click Playhead & Reduced Motion (`editor.css`):**
  - Style `.jiwa-active-bar-glow` (`fill: var(--accent-spark)` or indigo-tinted translucent bar wash, `fill-opacity: 0.10`) and `.jiwa-playhead--pulse-a` / `.jiwa-playhead--pulse-b` (`stroke-width` / `opacity` pulse animation ONLY — strictly **zero** `transition` on `transform`, `left`, or `x`).
  - Add `@media (prefers-reduced-motion: reduce)` disabling `.jiwa-hero-wave-bar` and `.jiwa-playhead--pulse-*` animations.
  - Enable `flex-wrap: wrap` on `.jiwa-rehearse-dock` part pills so 8-voice scores wrap cleanly without clipping.

#### B. Studio Mood Adapter & Pre-Mount Boot (`web/src/editor/adapters/studioMoodAdapter.ts`, `web/src/main.ts`)

```ts
// web/src/editor/adapters/studioMoodAdapter.ts
export class StudioMoodAdapter {
  public hydrate(search?: string): StudioMood;
  public current(): StudioMood;
  public apply(mood: StudioMood, persist?: boolean): StudioMood;
}
```

- `main.ts`:
  - Call `const studioMood = new StudioMoodAdapter(); studioMood.hydrate(window.location.search);` **before** mounting `EditorShell` (zero FOUC, ensures `document.documentElement.dataset.theme` is `"indigo"` / `"lilac"` / `"pop"` immediately on `domcontentloaded`).
  - Add `"ssaattbb-choir"` to the `?preset=` URL parser in `parseConfig()`.
  - Pass `studioMood` as an optional dependency on `EditorShellDeps` (keeping existing `editorShell.test.ts` callers working with a default internal `StudioMoodAdapter` fallback and zero edits to `ports.ts`).

#### C. Asymmetric 60/40 First-Run Audition Hero (`web/src/editor/adapters/emptyPresetView.ts`, `editor.css`, `editorShell.ts`)

- **DOM & Testid Contract:** Keep class `.jiwa-empty-picker` on `root` and add `data-testid="hero-screen"`. Render a two-column asymmetric CSS grid (`0.92fr 1.08fr` at `>= 960px`, single-column below `900px`) sized compactly so at `1440×900` both `hero-play-btn.x < hero-preview-card.x` and `hero-preview-card.bottom <= 900`.
- **Left Column:** Headline, concise choral studio copy, SATB Audition Card (`data-testid="hero-play-btn"`, animated `data-testid="hero-waveform"`, S/A/T/B quick audition buttons), primary CTA `[data-testid="hero-open-score-btn"]` with exact accessible text `"Abide With Me (Demo)"`, plus `"New SATB Choir"`, `"New SSAATTBB (8-Part)"`, and `"Import .musicxml / .mxl"` (`data-testid="empty-import-musicxml-btn"`), followed by compact secondary buttons preserving exact adjacency (`New SATB + Piano`, `Single Melody`, `New: String Quartet`, `New: Clarinet + Piano`, `Import .jiwa.json`).
- **Right Column (`data-testid="hero-preview-card"`):** Elevated archival score preview card containing a self-contained inline SVG four-staff miniature of *Abide With Me* and chromatic S/A/T/B voice legend (zero external assets).
- **Offline Audition Wiring:** Accept optional `audition?: { playProgression(): void; stop(): void; playVoice(role: "soprano" | "alto" | "tenor" | "bass"): void }` second parameter in `EmptyPresetView` constructor (preserving 1-arg unit tests). `EditorShell` unlocks Web Audio (`pbCtrl.unlock()`) and schedules a short 4-chord Eb-major SATB cadence via `pbAudition.auditionChord(pitches, role)` (offline `"choir-aah"` synth), clearing timers when leaving `EmptyPresetPicker` or on `dispose()`.

#### D. Chrome Detox Header, Copy Cleanup & Menus (`chromeHeaderView.ts`, `commandPaletteView.ts`, `shortcutModalView.ts`)

| View | Frozen Change & Compatibility Invariant |
| :--- | :--- |
| **`ChromeHeaderView`** | Keep strictly `6` `.jiwa-header-control` groups and `.jiwa-header <= 40px`. Keep `transport` and `share` at strictly `1` `<button>` each. Mount 3 compact mood buttons (`mood-btn-indigo`, `mood-btn-lilac`, `mood-btn-pop` with `aria-pressed`) inside `[data-control-group="help"]` beside `?`. Rename `"Share #s="` -> `"Share"` (`data-testid="share-trigger"`); rename `"Fork to Arrange"` -> `"Edit copy"`; hide `"Cmd+K"` (`paletteBtn`) when `snap.posture === "rehearse"` or mobile `<= 767px`. Insert `"New: SSAATTBB Divisi (8-Part)"` right after `"New: SATB Choir"` in `jiwa ▾` so `"New: Single Melody"`, `"New: String Quartet"`, and `"New: Clarinet + Piano"` remain strictly contiguous. |
| **`CommandPaletteView`** | Add `{ label: "New: SSAATTBB Divisi (8-Part)", shortcut: "", action: { type: "SelectPreset", preset: "ssaattbb-choir" } }`. |
| **`ShortcutModalView`** | Update Rehearse shortcut legend row from `1–5 / Shift+1–5 / M / 0` to `1–9 / Shift+1–9 / M / 0`. |

#### E. Active-Bar Glow, 0-Reflow Beat Pulse & Multi-Page Fix (`svgOverlayRenderer.ts`, `editorShell.ts`)

- **`SvgOverlayRenderer.attachPage`:** Append `<rect class="jiwa-active-bar-glow" data-testid="active-bar-glow" visibility="hidden">` BEFORE `staticGroup` and `playhead`, storing `barGlow` and `lastOnsetKey: string | null` + `pulseToggle: boolean` per page layer.
- **`SvgOverlayRenderer.renderOverlays`:** Fix the multi-page playhead wipe bug by invoking `this.updatePlayhead(models.find((m) => m.playhead !== null)?.playhead ?? null)` **once after** the per-page loop.
- **`SvgOverlayRenderer.updatePlayhead`:** Position `barGlow` from `geometry.barGlow` (hiding on non-active pages or `null`), position `playhead` at `geometry.x` using theme CSS stroke (`var(--accent-cta)` / `#F59E0B` when paused), and when `geometry.onsetKey && geometry.onsetKey !== layer.lastOnsetKey`, flip `pulseToggle` and toggle `jiwa-playhead--pulse-a` / `jiwa-playhead--pulse-b` with zero `offsetWidth` reads.
- **`EditorShell` (`UpdatePlayheadFastPath`):** Pass `resolvePreferredPlayheadStaffId(snap)` into `PlayheadInterpolationStrategy.project(eff.frame, this.rendered, this.cachedPlan, snap.transport === "Paused", preferredStaffId)` so the 60fps fast path matches `OverlayProjector.project` identically.

#### F. Offline Playwright & Adapter Test Updates (`chromeViews.test.ts`, `ac17`, `ac28`)

- Update `web/src/editor/adapters/__tests__/chromeViews.test.ts` for `"Share"` (`share-trigger`), `"Edit copy"`, hidden `"Cmd+K"` in Rehearse, 3 mood buttons in `help`, `"New: SSAATTBB Divisi (8-Part)"`, and `EmptyPresetView` hero markers while verifying button adjacency invariants.
- Update `web/e2e/ac17-rehearsal-link-mobile.spec.ts` line 7 from `getByRole("button", { name: "Share #s=" })` to `getByTestId("share-trigger")`.
- Add `web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts` running under `offlineHarness` to certify `1440×900` 60/40 Hero layout & Demo opening (`>= 80` `g.note`), Indigo/Lilac/Pop persistence + `?theme=pop`, jargon-free Rehearse header (`<= 40px`, `<= 6` controls), `.jiwa-active-bar-glow` + `.jiwa-playhead` during playback, and `ssaattbb-choir` spotlight keys `6` and `8` with real computed CSS opacity dimming (`op1 < 0.5 && op8 > 0.9`).

---

## 6. Performance, Envelopes & Verification Gates

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :---: |
| **Frozen Goal Oracle** | `>= 7/11` checks (`63.64%`) | `0` regressions on Checks 1–2 | `AC-10` |
| **Domain Purity & LOC** | `0` DOM refs, `editorSession` `491` LOC | Every `editor/domain/*.ts <= 500` LOC | `AC-4` |
| **ISP `ports.ts` Guard** | `15` interfaces (zero edits) | Strictly `15` `export interface` blocks | `AC-4` |
| **Chrome Detox Geometry** | `36px` tall, `6` control groups | `<= 40px` height, `<= 6` groups, `1` btn in `transport`/`share` | `AC-8` |
| **Hero Above-the-Fold** | `playBtn.x < preview.x` at `1440×900` | `preview.bottom <= 900px`, `0` external URLs | `AC-6`, `AC-7` |
| **Playhead & Spotlight** | `0` Verovio renders on Spotlight, `0` reflow | `0` CSS X-slide, identical `anchorX` across `progressInEvent` | `AC-3`, `AC-9` |

### Ordered Verification Sequence (Wave 1 -> Wave 2 -> Integration Gate)

1. **Wave 1 Gate (`web-8voice-and-playhead-domain`, `AC-1`–`AC-5`):**
   - `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run test` (consecutive full parallel Vitest runs verifying `rehearsalState`, `keyIntentPolicy`, `playheadProjector`/`overlayProjector`, `studioMood`, `mixAndStage`, `domainPurity`, `valueObjects`, and stabilized `gate2Parity.test.ts`).
   - `bizwf ontology check --json` (`status: "ok"`, `0` diagnostics).
2. **Wave 2 Gate (`web-indigo-hero-chrome-e2e`, `AC-6`–`AC-9`):**
   - `npm --prefix web run typecheck && npm --prefix web run test`.
   - Offline Playwright suite across `ac28-indigo-hero-beat-click-8voice.spec.ts`, updated `ac17-rehearsal-link-mobile.spec.ts`, and regression specs (`ac01`, `ac02`, `ac06`, `ac11`, `ac14`, `ac15`, `ac21`, `ac26`, `ac27`) with zero console, page, external-network, or HTTP `>= 400` errors.
3. **Final Epic Certification Gate (Stage 7, `AC-10`):**
   - `go test -race -count=1 ./...`, `bizwf ontology check --json`, and `./scripts/goal-rehearsal-ux-oracle.sh` passing at least `7/11` checks (`go-core-zero-regression`, `ssaattbb-8voice-divisi-core-and-links`, `web-typecheck-and-unit-tests`, `design-tokens-and-offline-fonts`, `beat-click-playhead-contract`, `e2e-asymmetric-first-run-hero`, `e2e-studio-moods-and-rehearse-copy`) with zero diffs outside Allowed Paths.

---

## 7. 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in `indigo-theme-hero-beat-click-and-8voice-web` |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new npm or Go dependencies; vanilla TypeScript + CSS custom properties only |
| **Config & Backing Services (III, IV)** | Zero servers, secrets, or external CDN fonts; `localStorage("jiwa:studio-mood")` isolated inside `StudioMoodAdapter` |
| **Build/Release Parity (V, X)** | Existing `?v=<sha256>` WASM cache-busting stays intact; `gate2Parity.test.ts` builds fresh WASM alongside `jiwa-cli` to eliminate local skew |
| **Stateless Pure Core (VI)** | `PlayheadInterpolationStrategy`, `RehearsalState`, `KeyIntentPolicy`, and `resolveStudioMood` are pure stateless functions |
| **Diagnostics & Agentic Contracts (XI, 12-Factor)** | Frozen `data-testid` hooks, deterministic `part:<id>` / `s1..b2` link tokens, ARIA live cleanup, and offline headless Playwright verification |

---

## 8. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Completely untouched in Epic 2; zero Go code or rational-beat changes |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutation; all preset/score actions dispatch typed Commands via `EditorSession` |
| **1.3 Delegated Engraving & Asset Hashing** | **PASS** | Zero custom engraving or *notasi angka* footprint; `?v=<sha256>` WASM asset contract untouched; `0` Verovio re-renders on Spotlight |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/indigo-theme-hero-beat-click-and-8voice-web/` with paired Excalidraw v2 scenes and zero YAML frontmatter |
| **3. Deterministic Verification Gates** | **PASS** | Go test zero-regression, TS typecheck, consecutive Vitest runs, real Demo click (`>= 80` `g.note`) E2E, and `>= 7/11` goal oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 9. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **two ordered waves**:

1. **Wave 1 — `domains/web-8voice-and-playhead-domain/` (`contracts/{score,interop,index}.ts`, `editor/domain/{studioMood,playheadProjector,overlayProjector,rehearsalState,keyIntentPolicy,editorSession}.ts`, `playback/core/mixAndStage.ts`, domain/playback unit tests, `gate2Parity.test.ts`):**
   - Extend `EnsemblePreset` with `"ssaattbb-choir"` and `RehearsalFocus` with lowercase `s1..b2` & `part:${string}` matching `pkg/core/score/rehearsal_link.go`.
   - Implement collision-free `RehearsalState.fromRehearsalLinkParams` (`part:<id>` non-fallback -> case-insensitive `shortName` -> role alias), `toRehearsalLinkParams`, and `DIVISI_ARC_DEFAULTS` (`>= 0.16` sibling spacing) without altering 4-part `CHORAL_ARC_DEFAULTS`.
   - Expand `KeyIntentPolicy.resolveRehearse` to `1..9` & `Shift+1..9` (`ev.code` `Digit1..Digit9` + shifted symbols) while preserving `0 = SetFullMix`.
   - Extract beat-clicking `PlayheadInterpolationStrategy` + `resolvePreferredPlayheadStaffId` into `playheadProjector.ts` (re-exported by `overlayProjector.ts`) with strict `activeHit.anchorX` snap, quantized measure beat-step fallback, `barGlow`, and repeat-safe `onsetKey`.
   - Add pure `studioMood.ts`, make the same-line `"Edit copy"` fix on `editorSession.ts:144` (`491/500` LOC), keep `ports.ts` untouched (`15` interfaces), update `PartProfileResolver` for 8-voice `S,S,A,A,T,T,B,B` pairing, and harden `gate2Parity.test.ts` for consecutive parallel Vitest stability.
2. **Wave 2 — `domains/web-indigo-hero-chrome-e2e/` (`web/index.html`, `web/src/main.ts`, `web/src/styles/{tokens,editor}.css`, `web/src/editor/adapters/{studioMoodAdapter,svgOverlayRenderer,emptyPresetView,chromeHeaderView,commandPaletteView,shortcutModalView,rehearseDockView,editorShell}.ts`, adapter unit tests, `ac17`, `ac28` — begins after Wave 1 merges onto `main`):**
   - Land locked Indigo 2026 / Lilac / Pop offline CSS tokens, chromatic S/A/T/B voice tokens, `--spotlight-dim: 0.28`, `1..12` spotlight dimming rules, `@media (prefers-reduced-motion: reduce)`, zero playhead X-slide, and zero external CDN URLs.
   - Implement `StudioMoodAdapter`, pre-mount hydration and `?preset=ssaattbb-choir` in `main.ts`, Asymmetric 60/40 First-Run Audition Hero in `EmptyPresetView` + offline `choir-aah` chord audition in `EditorShell`, jargon-free Chrome Detox header (`<= 40px`, `<= 6` groups, 3 mood dots in `help`, `"Share"`, `"Edit copy"`, hide `"Cmd+K"` in Rehearse, `"New: SSAATTBB Divisi (8-Part)"` preserving button adjacency), Command Palette & Shortcut Modal updates, and wrapping 8-voice dock pills.
   - Add persistent `.jiwa-active-bar-glow` (`data-testid="active-bar-glow"`), 0-reflow `pulse-a`/`pulse-b`, and multi-page playhead fix to `SvgOverlayRenderer`, wire `resolvePreferredPlayheadStaffId` in `EditorShell`'s `UpdatePlayheadFastPath`, update `chromeViews.test.ts` & `ac17-rehearsal-link-mobile.spec.ts`, add `ac28-indigo-hero-beat-click-8voice.spec.ts`, and certify `>= 7/11` `./scripts/goal-rehearsal-ux-oracle.sh`.
