# 05a. TRD II — Domain & Essential Complexity Design (`oss-funding-and-rail-policy-ui`)

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 2 of 2)  
> **Bounded Domain:** `oss-funding-and-rail-policy-ui` (Execution Wave 1 — merges onto `main` before Wave 2 `dual-viewport-byok-and-rail-e2e`)  
> **Upstream Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md`, `03c-test-fixtures.md`, `04a-trd-i-c4.md` (approved by `human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`oss-funding-and-rail-policy-ui`)  
> **State Diagram:** `state_diagram_needed: false` — pure stateless boolean eligibility predicate mapped to physical DOM mount/detach plus `dispose()` teardown (zero async retry/approval state machine)  
> **Ontology Law:** `docs/ontology.cue` (read-only law; `web_editor` imports strictly from `web_contracts` and sibling editor modules)

---

## In Three Sentences

Open-source supporters need official GitHub and tip-jar funding links, while desktop arrangers need a quiet support footer that never touches mobile, rehearsal, or shared-link views. This Wave 1 design adds repository funding hygiene, a pure zero-DOM eligibility and fail-closed runtime sponsor policy, and a lazy-loaded desktop-only inspector footer that physically detaches to zero DOM nodes whenever ineligible. Live `window` resize handling, a session-sticky `#s=` shared-link flag, and deterministic `dispose()` cleanup ensure zero leaked listeners, zero static ad scripts, and zero layout overlap against the music sheet.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Exclusive Write Paths** | `.github/FUNDING.yml`, `README.md`, `domain/sustainabilityRailPolicy.ts`, `domain/__tests__/sustainabilityRailPolicy.test.ts`, `adapters/{desktopSustainabilityRailView,arrangeRightInspectorView,lazyStudioPanels,editorShell}.ts`, `adapters/__tests__/desktopSustainabilityRailView.test.ts`, `styles/editor.css` |
| **Pure Eligibility Gate** | `Number.isFinite(viewportWidth) && viewportWidth >= 1280 && posture === "arrange" && hasScore && !isSharedRehearsalLink` |
| **Fail-Closed Sponsor Config** | Offline static OSS support card default (`0` network requests); runtime overrides require `https:`, no credentials, no ad-network hosts, bounded plain text (`60 / 140 / 32`) |
| **Physical `0`-Node Airgap** | Comment anchor inside `.jiwa-right-inspector` with physical `insertBefore` / `remove()` (never `hidden = true`); zero `innerHTML` sinks |
| **Sticky `#s=` & Live Resize** | `EditorShell` records `openedFromSharedLink` at `mount()` (persists past `Edit copy`), wires `window` `resize` -> `lazyPanels.render`, and removes listener in `dispose()` |
| **Structural Locks** | `ports.ts` untouched (`15` interfaces), `editorSession.ts` untouched (`493` LOC), `lazyStudioPanels.ts` exact `7` slots & `<= 500` LOC, `web/index.html` & `web/vite.config.ts` untouched |
| **Wave 1 Exit Gate** | Vitest + typecheck + Vite build + `bizwf ontology check` clean; goal oracle advances from `3/6` (`50.0%`) to `4/6` (`66.67%`) |

---

## Worked Example (Desktop Arrange Rail, Live Resize Detachment & Sticky `#s=` Airgap)

Trace choir arranger Maya (`1440x900`), singer Tika (`390x844`), and supporter Raka across Wave 1 boundaries:

1. **OSS Funding Discovery (Raka):** Raka opens the repository on GitHub and sees `.github/FUNDING.yml` (GitHub Sponsors `edCariadhy` plus clean HTTPS QRIS/GoPay tip-jar entries) and a quiet `## Support jiwa` section in `README.md`, while `web/index.html` stays untouched with `0` ad-network scripts.
2. **Desktop Arrange Activation (Maya at `1440x900`):** Maya clicks `hero-open-score-btn` and enters Arrange. `LazyStudioPanels.loadArrangeBundle()` dynamically imports `desktopSustainabilityRailView.ts`, attaches it to the comment anchor at the bottom of `.jiwa-right-inspector`, and evaluates `SustainabilityRailPolicy.evaluateRailDecision(...)`. All four gates hold (`1440 >= 1280`, `"arrange"`, score loaded, non-shared link), so one `<aside data-testid="desktop-sustainability-rail">` mounts inside the `276px` inspector footer with zero overlap against `.jiwa-sheet`, `.jiwa-header <= 40px`, and `0` outbound network fetches.
3. **Live Resize & Rehearse Physical Detachment:** Maya narrows her window from `1440x900` to `1200x900` without dispatching any score command. `EditorShell`'s `window` `resize` listener invokes `lazyPanels.render(session.snapshot())`; `DesktopSustainabilityRailView` evaluates `1200 < 1280` and calls `railEl.remove()`, dropping `querySelectorAll('[data-testid="desktop-sustainability-rail"]').length` to exact `0`. Widening back to `1440x900` remounts the single node cleanly; switching to Rehearse immediately detaches it back to `0`.
4. **Mobile & Sticky `#s=` Shared Rehearsal Link (Tika & Desktop Unlock):** Tika opens a `#s=` Alto link on `390x844` mobile (`0` Arrange modules loaded, `0` rail DOM nodes). Even if Maya opens that same `#s=` link on `1440x900` desktop and clicks `Edit copy` (which clears `window.location.hash` and `readOnlyHashLock`), `EditorShell`'s session-sticky `openedFromSharedLink` flag stays `true`, keeping `0` rail DOM nodes permanently.

---

## 1. First-Principles Domain Invariants

The domain is governed by two pure deterministic mappings and one adapter lifecycle transition (no multi-step async workflow or retry loop, hence `state_diagram_needed: false`):

```text
F_elig:    (ViewportWidth x Posture x HasScore x IsSharedLink) -> Boolean
F_card:    (OptionalRuntimeSponsorConfig) -> ResolvedSponsorCard  (total function, never throws)
T_rail:    (RailDomState_t x {Render(snap), Resize(width), Dispose}) -> RailDomState_{t+1}
           where RailDomState in {Detached(0 nodes), Mounted(1 node, card), Disposed(0 nodes)}
```

### 1.1 Irreducible Domain Truths

1. **OSS Funding Hygiene & Zero Static Ad-Script Airgap (`AC-1`):** `.github/FUNDING.yml` provides clean open-source sponsorship configuration (GitHub Sponsors + HTTPS QRIS/GoPay tip-jar custom URLs), `README.md` contains a quiet `## Support jiwa` section without badge walls or scripts, and `web/index.html` remains completely untouched with `0` references to `googlesyndication`, `doubleclick`, or `pagead2`.
2. **Strict Four-Gate Eligibility Predicate (`AC-2`):** The sustainability rail is eligible **if and only if**:
   - `Number.isFinite(viewportWidth) && viewportWidth >= 1280` (`NaN`, `Infinity`, `-Infinity`, `0`, negatives, and `1279.99` all fail closed to `false`),
   - `posture === "arrange"`,
   - `hasScore === true`, and
   - `isSharedRehearsalLink === false`.
3. **Permanent Sticky `#s=` Shared-Link Airgap (`AC-2`, `AC-5`):** A session is treated as a shared rehearsal link whenever `(openedFromSharedLink || currentHash.startsWith("#s=") || snap.rehearsal.readOnlyHashLock)` is true. Unlocking a `#s=` session via `Edit copy` (`ForkToArrange`) never re-enables the rail for that session.
4. **Fail-Closed Runtime Sponsor Config & Zero Default Network I/O (`AC-3`):** `resolveSponsorCard(config?)` is a total function that never throws. When `config` is absent or fails any check (`https:` scheme only, zero embedded `username`/`password`, zero forbidden ad-network host tokens case-insensitively, trimmed plain-text lengths `title in 1..60`, `body in 1..140`, `ctaLabel in 1..32`), it returns `DEFAULT_OFFLINE_SPONSOR_CARD` (`source: "static-offline"`, `0` network requests).
5. **Physical `0`-Node DOM Detachment & Zero-`innerHTML` Hygiene (`AC-4`):** `DesktopSustainabilityRailView` never hides `[data-testid="desktop-sustainability-rail"]` with `hidden = true` or CSS `display: none`. Ineligible transitions and `dispose()` physically call `railEl.remove()`, guaranteeing `querySelectorAll('[data-testid="desktop-sustainability-rail"]').length === 0`. All elements are built via `document.createElement` and populated strictly via `.textContent` (zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write`); every `<a>` carries `target="_blank"` and `rel="noopener noreferrer"`; zero `<script>`, `<iframe>`, or tracking `<img>` elements are created.
6. **Lazy Bundle Isolation, Live Resize & Deterministic Teardown (`AC-5`):** `desktopSustainabilityRailView.ts` is loaded exclusively via dynamic `import()` inside `LazyStudioPanels.loadArrangeBundle()` (`0` Arrange loads on Studio Home, Rehearse, or mobile `#s=`). `EditorShell` attaches a `window` `resize` listener on `mount()` that triggers `lazyPanels.render(session.snapshot())` and deterministically removes that listener via `unsubs` on `dispose()`, while `LazyStudioPanels.dispose()` calls `sustainabilityRail?.dispose()`.
7. **Non-Overlapping Inspector Footer & Structural Ratchets (`AC-2`, `AC-6`):** `.jiwa-sustainability-rail` docks as a `flex: 0 0 auto` footer below `.jiwa-inspector-body` inside `.jiwa-right-inspector` (never reparented to `floatingHost`), leaving `--inspector-right-width: 276px` (`web/src/styles/tokens.css`), `.jiwa-header <= 40px`, `.jiwa-sheet` geometry, `ArrangeRightInspectorViewModel`, `web/src/editor/domain/ports.ts` (`15` interfaces), `web/src/editor/domain/editorSession.ts` (`493` LOC), `web/src/editor/adapters/lazyStudioPanels.ts` (`7` slots, `<= 500` LOC), `web/vite.config.ts`, and `docs/ontology.cue` completely compliant.

---

## 2. Essential Complexity (Pure Domain Core)

All pure business rules live in one zero-DOM, side-effect-free domain module: `web/src/editor/domain/sustainabilityRailPolicy.ts` (target `150`–`220` LOC, strictly `<= 500` LOC, zero references to `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, or `../adapters/`).

### 2.1 Constants & Immutable Types

```ts
export const SUSTAINABILITY_RAIL_MIN_WIDTH_PX = 1280;
export const SUSTAINABILITY_RAIL_MAX_TITLE_CHARS = 60;
export const SUSTAINABILITY_RAIL_MAX_BODY_CHARS = 140;
export const SUSTAINABILITY_RAIL_MAX_CTA_CHARS = 32;

export const FORBIDDEN_AD_HOST_TOKENS: readonly string[] = Object.freeze([
  "googlesyndication",
  "doubleclick",
  "pagead2",
  "googleadservices",
  "adservice",
]);

export interface SustainabilityRailEligibilityInput {
  readonly viewportWidth: number;
  readonly posture: "arrange" | "rehearse";
  readonly hasScore: boolean;
  readonly isSharedRehearsalLink: boolean;
}

export interface SustainabilityRailSponsorConfig {
  readonly title: string;
  readonly body: string;
  readonly ctaLabel: string;
  readonly ctaUrl: string;
}

export interface ResolvedSponsorCard {
  readonly source: "static-offline" | "runtime-validated";
  readonly title: string;
  readonly body: string;
  readonly ctaLabel: string;
  readonly ctaUrl: string;
}

export type SustainabilityRailDecision =
  | { readonly eligible: false; readonly card: null }
  | { readonly eligible: true; readonly card: ResolvedSponsorCard };
```

### 2.2 Rich Domain Value Objects & Specifications (`BaseSpec<T>`)

- **`SponsorUrlVO` (Immutable Value Object):**
  - `static parse(rawUrl: unknown): SponsorUrlParseResult` — Parse-don't-validate boundary:
    1. Reject non-string or empty trimmed input.
    2. Parse via `new URL(trimmed)` inside `try/catch`; reject malformed URLs or empty `hostname`.
    3. Require exact `parsed.protocol === "https:"` (automatically rejects `http:`, `javascript:`, `data:`, `blob:`, `vbscript:` in any letter case).
    4. Require `parsed.username === "" && parsed.password === ""` (rejects embedded credentials such as `https://user:pass@...`).
    5. Compute `const hostLower = parsed.hostname.toLowerCase();` and reject if any token in `FORBIDDEN_AD_HOST_TOKENS` appears in `hostLower`.
    6. Freeze and return `{ ok: true, value: new SponsorUrlVO(parsed) }`.
  - Methods: `href(): string`, `hostname(): string`, `equals(other: SponsorUrlVO): boolean`.

- **`SponsorCardVO` (Immutable Value Object):**
  - `static defaultOffline(): SponsorCardVO` — returns frozen static offline OSS support card (`source: "static-offline"`, `title: "Support jiwa"`, `body: "Open-source choral studio built for choirs. Help sustain independent development."`, `ctaLabel: "Sponsor on GitHub"`, `ctaUrl: "https://github.com/sponsors/edCariadhy"`).
  - `static fromRuntimeConfig(config?: SustainabilityRailSponsorConfig | null): SponsorCardVO` — validates non-null object, trims string fields `title` (`1..60`), `body` (`1..140`), `ctaLabel` (`1..32`), parses `ctaUrl` via `SponsorUrlVO.parse(...)`, and returns a frozen `runtime-validated` `SponsorCardVO` or fails closed to `SponsorCardVO.defaultOffline()` without throwing.
  - Methods: `isRuntimeValidated(): boolean`, `equals(other: SponsorCardVO | null): boolean`, `toDTO(): ResolvedSponsorCard`.

- **Composable Specifications (extending `BaseSpec<T>` from `web/src/editor/domain/specifications.ts`):**
  - `IsDesktopViewportWidthSpec extends BaseSpec<number>`: `Number.isFinite(width) && width >= SUSTAINABILITY_RAIL_MIN_WIDTH_PX`.
  - `IsSustainabilityRailEligibleSpec extends BaseSpec<SustainabilityRailEligibilityInput>`: checks `widthSpec.isSatisfiedBy(input.viewportWidth) && input.posture === "arrange" && input.hasScore === true && input.isSharedRehearsalLink === false`.
  - `IsSafeSponsorUrlSpec extends BaseSpec<string>`: delegates to `SponsorUrlVO.parse(rawUrl).ok`.

- **`SustainabilityRailPolicy` (Stateless Domain Service / Facade):**
  - `static evaluateEligibility(input: SustainabilityRailEligibilityInput): boolean` — delegates to `ELIGIBLE_SPEC.isSatisfiedBy(input)`.
  - `static resolveSponsorCard(config?: SustainabilityRailSponsorConfig | null): ResolvedSponsorCard` — delegates to `SponsorCardVO.fromRuntimeConfig(config).toDTO()`.
  - `static evaluateRailDecision(input: SustainabilityRailEligibilityInput, config?: SustainabilityRailSponsorConfig | null): SustainabilityRailDecision` — returns `{ eligible: false, card: null }` when ineligible, or `{ eligible: true, card: SustainabilityRailPolicy.resolveSponsorCard(config) }` when eligible.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All repository metadata, DOM manipulation, `window` resize events, dynamic chunk loading, and CSS styling stay isolated outside `web/src/editor/domain/`.

### 3.1 Open-Source Funding Hygiene (`.github/FUNDING.yml`, `README.md`)

- **`.github/FUNDING.yml`:**
  ```yaml
  github: edCariadhy
  custom:
    - https://saweria.co/edCariadhy
    - https://trakteer.id/edCariadhy
  ```
  Clean, valid GitHub Sponsors YAML compatible with GitHub's Sponsor button and Indonesian QRIS/GoPay tip-jar platforms (`Saweria`, `Trakteer`), zero ad-network links.
- **`README.md`:** Append a quiet, concise `## Support jiwa` section (immediately before `## License` or `## Documentation`, 4–6 lines, zero badge walls, zero HTML scripts) explaining that `jiwa` is free open-source software and linking to GitHub Sponsors and QRIS/GoPay tip-jar platforms (Saweria / Trakteer).
- **`web/index.html`:** Zero edits (`git diff --exit-code web/index.html` passes; `0` occurrences of `googlesyndication`, `doubleclick`, or `pagead2`).

### 3.2 Physical `0`-Node `DesktopSustainabilityRailView` (`web/src/editor/adapters/desktopSustainabilityRailView.ts`)

Target `110`–`170` LOC (`<= 220` LOC), zero `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `document.write`, zero outbound `fetch`/`XMLHttpRequest`:

- **Dependencies (`DesktopSustainabilityRailDeps`):**
  - `readonly getViewportWidth?: () => number;` (defaults to `typeof window !== "undefined" ? window.innerWidth : 0` — fail-closed `0` in non-browser contexts)
  - `readonly isSharedRehearsalLink?: () => boolean;` (defaults to `() => false`)
  - `readonly runtimeSponsorConfig?: SustainabilityRailSponsorConfig | null;`
- **Lifecycle (`implements DockableSustainabilityRail`):**
  - `attachAnchor(anchor: Comment): void`: stores `this.anchor = anchor`; if a mounted `railEl` already exists and `anchor.parentNode` is present, re-anchors it cleanly.
  - `render(snap: EditorSnapshot): void`:
    1. If `this.disposed`, return immediately (never remount after `dispose()`).
    2. Resolve `viewportWidth` and `isSharedRehearsalLink = (this.deps.isSharedRehearsalLink?.() ?? false) || snap.rehearsal.readOnlyHashLock`.
    3. Call `SustainabilityRailPolicy.evaluateRailDecision({ viewportWidth, posture: snap.posture, hasScore: snap.score !== null, isSharedRehearsalLink }, this.deps.runtimeSponsorConfig)`.
    4. If `!decision.eligible`, call `this.detach()` (`this.railEl?.remove(); this.railEl = null; this.renderedCard = null;`) and return.
    5. If `decision.eligible`:
       - Guard `if (!this.anchor || !this.anchor.parentNode) return;`.
       - Build `<aside class="jiwa-sustainability-rail" data-testid="desktop-sustainability-rail" aria-label="Support jiwa">` once via `document.createElement`, with `.jiwa-sustainability-rail-title` (`<p>`), `.jiwa-sustainability-rail-body` (`<p>`), and `.jiwa-sustainability-rail-cta` (`<a>` with `target="_blank"`, `rel="noopener noreferrer"`).
       - Populate copy strictly via `.textContent` and link URL via `ctaEl.href = decision.card.ctaUrl` (only mutating DOM when `renderedCard` differs to avoid redundant DOM writes on playhead ticks).
       - Insert before `this.anchor` via `this.anchor.parentNode.insertBefore(this.railEl, this.anchor)` only when `this.railEl.parentNode !== this.anchor.parentNode`.
  - `dispose(): void`: sets `this.disposed = true`, calls `this.detach()`, and sets `this.anchor = null`.

### 3.3 Backward-Compatible Inspector Anchor (`web/src/editor/adapters/arrangeRightInspectorView.ts`)

- Export narrow 3-method `DockableSustainabilityRail` interface directly in `arrangeRightInspectorView.ts` (matching `DockableStudioRenderPanel`, keeping `ports.ts` untouched at `15` interfaces).
- Add optional `readonly sustainabilityRail?: DockableSustainabilityRail | null;` to `ArrangeRightInspectorDeps`.
- Create `private readonly sustainabilityAnchor = document.createComment("jiwa-anchor:sustainability-rail");` and append it after `body` inside `this.root` (`this.root.append(this.tabBar, body, this.sustainabilityAnchor);`).
- Attach `this.sustainabilityRail?.attachAnchor(this.sustainabilityAnchor)` in the constructor and expose `attachSustainabilityRail(rail: DockableSustainabilityRail | null): void` for late attachment.
- In `render(snap)`, invoke `this.sustainabilityRail?.render(snap)` on every render pass — including when `!vm.visible` — so leaving Arrange or unloading a score physically detaches `[data-testid="desktop-sustainability-rail"]` immediately.
- Leave `ArrangeRightInspectorViewModel` and `reconcileTimbreHost` completely unchanged; never reparent the sustainability rail into `floatingHost`.

### 3.4 Dynamic Import in `LazyStudioPanels` (`web/src/editor/adapters/lazyStudioPanels.ts`)

- Keep `LazyPanelSlotName` and `LazyPanelLoaderMap` locked at exact `7` slots and total file size strictly `<= 500` LOC (currently `461` LOC -> projected `~473` LOC).
- Add optional `readonly isSharedRehearsalLink?: () => boolean;` and `readonly runtimeSponsorConfig?: SustainabilityRailSponsorConfig | null;` to `LazyStudioPanelsDeps`, and optional `readonly sustainabilityRail?: DockableSustainabilityRail;` to `ArrangePanelBundle`.
- Inside `loadArrangeBundle()`: dynamically `import("./desktopSustainabilityRailView")` in the existing `Promise.all([...])` call, construct `DesktopSustainabilityRailView({ getViewportWidth, isSharedRehearsalLink: this.deps.isSharedRehearsalLink, runtimeSponsorConfig: this.deps.runtimeSponsorConfig })`, pass `sustainabilityRail` to `ArrangeRightInspectorView`, and include it on the returned `ArrangePanelBundle`.
- Inside `dispose()`: invoke `this.arrangeSlot.get()?.sustainabilityRail?.dispose()` alongside `studioRenderPanel?.dispose()`.
- Keep `web/vite.config.ts` completely untouched.

### 3.5 Sticky `#s=` Flag & Live `window` Resize in `EditorShell` (`web/src/editor/adapters/editorShell.ts`)

- Add `private openedFromSharedLink = false;` on `EditorShell`.
- In `mount()`: immediately after reading `hash`, set `this.openedFromSharedLink = Boolean(hash && hash.startsWith("#s="));`.
- In `runEffects()` under `case "HydrateRehearsalLink":`: if `eff.hash.startsWith("#s=")`, also set `this.openedFromSharedLink = true;` so dynamic `#s=` hydration stays sticky.
- Pass into `new LazyStudioPanels({ ... })`:
  ```ts
  isSharedRehearsalLink: () =>
    this.openedFromSharedLink ||
    (typeof window !== "undefined" && window.location.hash.startsWith("#s=")) ||
    this.session.snapshot().rehearsal.readOnlyHashLock,
  ```
- Inside the `if (typeof window !== "undefined")` block of `mount()`:
  ```ts
  const onResize = () => {
    if (!this.disposed) this.lazyPanels.render(this.session.snapshot());
  };
  window.addEventListener("resize", onResize);
  ```
  and push `() => window.removeEventListener("resize", onResize)` into `this.unsubs` so `dispose()` deterministically removes the listener with zero leaks.

### 3.6 Non-Overlapping Inspector Footer CSS (`web/src/styles/editor.css`)

- Add compact `.jiwa-sustainability-rail` styles at the end of the right-inspector block in `web/src/styles/editor.css`:
  - `.jiwa-sustainability-rail`: `flex: 0 0 auto; display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-2) 10px; border-top: 1px solid var(--border-subtle); background: var(--surface-tile);`
  - `.jiwa-sustainability-rail-title`: `margin: 0; font-size: var(--text-xs); font-weight: 600; color: var(--ink-primary); line-height: 1.3;`
  - `.jiwa-sustainability-rail-body`: `margin: 0; font-size: var(--text-xs); color: var(--text-muted); line-height: 1.35;`
  - `.jiwa-sustainability-rail-cta`: `align-self: flex-start; font-size: var(--text-xs); font-weight: 600; color: var(--accent-primary); text-decoration: none;` with `:hover` underline.
- Keep `web/src/styles/tokens.css` untouched (`--inspector-right-width: 276px`), preserve `.jiwa-header` height (`<= 40px`), and preserve `@media (max-width: 1024px) { .jiwa-right-inspector { display: none; } }`.

---

## 4. SOLID Interface Contracts & API Schemas

Every new or extended contract obeys ISP (`<= 4` methods per interface) and DIP (adapter contracts depend on `web/src/editor/domain/sustainabilityRailPolicy.ts`; `web/src/editor/domain/ports.ts` stays completely untouched at exact `15` exported interfaces).

### 4.1 Segregated Consumer-Owned Interfaces

```ts
// web/src/editor/adapters/arrangeRightInspectorView.ts (3 methods)
export interface DockableSustainabilityRail {
  attachAnchor(anchor: Comment): void;
  render(snap: EditorSnapshot): void;
  dispose(): void;
}
```

```ts
// web/src/editor/adapters/desktopSustainabilityRailView.ts (pure callback/config DTO)
export interface DesktopSustainabilityRailDeps {
  readonly getViewportWidth?: () => number;
  readonly isSharedRehearsalLink?: () => boolean;
  readonly runtimeSponsorConfig?: SustainabilityRailSponsorConfig | null;
}
```

### 4.2 Interface Method-Count & Ontology Audit

| Interface / Class | Location | Methods | SOLID / Ontology Role |
| :--- | :--- | :---: | :--- |
| **`DockableSustainabilityRail`** | `web/src/editor/adapters/arrangeRightInspectorView.ts` | `3` | Segregated inspector-to-rail anchor, render, and disposal contract (`ISP <= 4`) |
| **`SponsorUrlVO`** | `web/src/editor/domain/sustainabilityRailPolicy.ts` | `4` | Parse-don't-validate HTTPS & anti-ad-host Value Object (`static parse` + 3 queries) |
| **`SponsorCardVO`** | `web/src/editor/domain/sustainabilityRailPolicy.ts` | `3` | Fail-closed sponsor copy & offline-fallback Value Object |
| **`IsSustainabilityRailEligibleSpec`** | `web/src/editor/domain/sustainabilityRailPolicy.ts` | `1` (+ `BaseSpec`) | Composable `Specification<T>` encoding the 4-gate eligibility invariant |
| **`SustainabilityRailPolicy`** | `web/src/editor/domain/sustainabilityRailPolicy.ts` | `3` | Pure zero-DOM policy facade (`evaluateEligibility`, `resolveSponsorCard`, `evaluateRailDecision`) |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Wave 1 Implementation |
| :--- | :--- |
| **II. Dependencies** | Zero new npm, Go, or third-party ad SDK dependencies; native `URL` and DOM APIs only |
| **III. Config** | Optional runtime sponsor config validated fail-closed via `SponsorCardVO` / `SponsorUrlVO` with offline static fallback; zero ad scripts in `web/index.html` |
| **VI. Stateless Processes** | `sustainabilityRailPolicy.ts` is 100% pure, deterministic, and zero-DOM (`domainPurity.test.ts` verified) |
| **IX. Disposability** | `DesktopSustainabilityRailView.dispose()` calls `railEl.remove()` and blocks post-dispose mounts; `EditorShell.dispose()` removes the `window` `resize` listener via `unsubs` |
| **XI. Observability / Predictability** | Explicit `ResolvedSponsorCard.source` (`"static-offline"` vs `"runtime-validated"`) and deterministic `data-testid="desktop-sustainability-rail"` contract for unit and E2E oracles |
| **XII. Admin / Verification** | Automated Vitest suites (`sustainabilityRailPolicy.test.ts`, `desktopSustainabilityRailView.test.ts`, `domainPurity.test.ts`, `arrangeErgonomicsViews.test.ts`, `lazyStudioPanels.test.ts`), Vite build, `bizwf ontology check`, and frozen goal oracle (`4/6` = `66.67%`) |

---

## 6. Domain Design Patterns & Behavioral Richness

Every design pattern below satisfies its `coding-ontology/v1` Pull Precondition; zero anemic `0`-method classes are introduced.

- **Value Object (`SponsorUrlVO`, `SponsorCardVO` in `web/src/editor/domain/sustainabilityRailPolicy.ts`):** Encapsulate parse-don't-validate URL normalization (`https:` only, zero embedded credentials, case-insensitive forbidden ad-host rejection) and bounded plain-text sponsor card construction (`60 / 140 / 32` chars, fail-closed static offline fallback) as frozen immutable objects with behavioral methods (`href`, `hostname`, `equals`, `isRuntimeValidated`, `toDTO`).
- **Specification (`IsDesktopViewportWidthSpec`, `IsSustainabilityRailEligibleSpec`, `IsSafeSponsorUrlSpec` extending `BaseSpec<T>` in `web/src/editor/domain/sustainabilityRailPolicy.ts`):** Express the four-gate desktop Arrange airgap invariant and URL safety check as composable, unit-testable domain predicates matching `web/src/editor/domain/specifications.ts` conventions.
- **Policy / Domain Service (`SustainabilityRailPolicy` in `web/src/editor/domain/sustainabilityRailPolicy.ts`):** Coordinates eligibility evaluation and fail-closed card resolution into a single pure decision (`evaluateEligibility`, `resolveSponsorCard`, `evaluateRailDecision`) consumed by the UI adapter without leaking DOM globals into `web/src/editor/domain/`.
- **Adapter (`DesktopSustainabilityRailView` in `web/src/editor/adapters/desktopSustainabilityRailView.ts`):** Isolates physical DOM insertion/detachment before a comment anchor, zero-`innerHTML` construction, `noopener noreferrer` link hygiene, and idempotent `dispose()` teardown behind the 3-method `DockableSustainabilityRail` port.
