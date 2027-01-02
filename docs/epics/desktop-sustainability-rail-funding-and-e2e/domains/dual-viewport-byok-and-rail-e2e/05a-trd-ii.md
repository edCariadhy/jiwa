# 05a. TRD II — Domain & Essential Complexity Design (`dual-viewport-byok-and-rail-e2e`)

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 2 of 2 — Final)  
> **Bounded Domain:** `dual-viewport-byok-and-rail-e2e` (Execution Wave 2 — merges after Wave 1 `oss-funding-and-rail-policy-ui`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`dual-viewport-byok-and-rail-e2e`)  
> **State Diagram:** `state_diagram_needed: false` (explicitly disabled in `01`, `02b`, and `04a`; Wave 2 is a stateless offline Playwright verification harness with zero domain reducer or async retry state machine)  
> **Ontology Law:** `docs/ontology.cue` (read-only law; zero edits to `docs/ontology.cue`, `pkg/core/**`, or `web/src/**`)

---

## In Three Sentences

Wave 1 delivers repository funding hygiene, a pure desktop-Arrange eligibility policy, and a lazy sustainability rail that physically detaches to zero DOM nodes when ineligible. This Wave 2 design specifies a single offline-deterministic Playwright verification suite (`web/e2e/byok-studio-render-and-desktop-rail.spec.ts`) that proves Epic 1's BYOK studio audio render A/B audition pipeline and Wave 1's desktop rail geometry plus four-way physical zero-node airgap across `1440x900` desktop and `390x844` mobile viewports. Every outbound WAV header, header-only auth check, non-overlap geometry invariant, and sticky `#s=` link guarantee runs offline with zero external traffic to close the frozen goal oracle at `6/6` (`100.0%`).

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Exclusive Write Path** | `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (single self-contained E2E file, `<= 420` LOC) |
| **Wave 1 Prerequisite** | `.github/FUNDING.yml`, `README.md`, `sustainabilityRailPolicy.ts`, `desktopSustainabilityRailView.ts`, resize & sticky `#s=` merged on `main` |
| **LIFO Route Contract** | Register `bootSatbEditorOffline` first, then `page.route("https://mock-studio-render.test/**", ...)` immediately afterward |
| **Track A (`AC-8`)** | `1440x900` real user boot (`hero-open-score-btn`) -> fail-closed validation (`0` hits) -> mocked BYOK WAV wire check -> A/B audition |
| **Track B (`AC-9`)** | `1440x900` rail disjoint from `.jiwa-sheet`, `.jiwa-header <= 40px`, `0` ad scripts, and `toHaveCount(0)` across all 4 airgap modes + Studio Home |
| **Goal Oracle Exit (`AC-10`)** | `typecheck`, Vitest, Vite build, `bizwf ontology check`, Playwright spec, and `goal-byok-studio-and-sustainability-oracle.sh` at `6/6` (`100.0%`) |

---

## Worked Example (Offline Dual-Viewport Proof for Maya `1440x900` & Tika `390x844`)

Trace how `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` exercises the live bundled application end-to-end without touching any external network:

1. **Desktop BYOK Studio Render & A/B Audition (`1440x900`, Track A):**
   - The harness sets viewport `1440x900`, calls `bootSatbEditorOffline(page, "?audio=synth")` to install the catch-all offline guard, attaches an HTTP `>= 400` collector, and **afterward** registers `page.route("https://mock-studio-render.test/**", ...)` so Playwright's LIFO matching intercepts only the synthetic BYOK endpoint while still failing on any stray external or ad-network URL.
   - Maya clicks `[data-testid="hero-open-score-btn"]` on Studio Home, waits for `[data-testid="score-header-title"]` (`"Ode to Joy"`) and `.jiwa-page svg g.note` (`count > 0`), and opens `[data-testid="inspector-tab-studio-render"]`.
   - Clicking `[data-testid="studio-render-btn"]` with empty fields displays `[data-testid="studio-render-error"]` with `mockHitCount === 0`; filling endpoint + prompt without an API key also fails closed with `mockHitCount === 0`.
   - Filling `"https://mock-studio-render.test/v1/render"`, synthetic key `"test-byok-key-9f8e7d6c"`, and prompt `"Warm cathedral chamber choir with subtle hall reverb and legato phrasing"` triggers offline WAV export and one `POST` request. The mock verifies non-empty `Authorization` header, zero key substring in the URL, and a valid `"data:audio/wav;base64,..."` payload decoding to `>= 44` bytes with `"RIFF"` (`0..3`) and `"WAVE"` (`8..11`), then fulfills `200 OK` with `Content-Type: audio/wav` and a valid 0.1-second silent PCM16 WAV (`4454` bytes, `>= 44` bytes).
   - `[data-testid="studio-render-status"]` transitions to `"Studio Audio Ready"`, `[data-testid="studio-render-track-studio"]` and `[data-testid="studio-render-track-score"]` toggle mutually exclusive `aria-pressed` states cleanly, playback toggles without error, and `guard.assertZeroErrors()` + `httpErrors === []` pass.
2. **Desktop Rail Geometry & 3 Desktop Airgap Transitions (`1440x900`, Track B Part 1):**
   - On Studio Home (`score === null`), `[data-testid="desktop-sustainability-rail"]` has `toHaveCount(0)`.
   - After clicking `hero-open-score-btn`, `desktop-sustainability-rail` has `toHaveCount(1)` and is visible; its bounding box has positive area and is strictly disjoint from `.jiwa-sheet`; `.jiwa-header` height is `<= 40px`; and the DOM contains `0` `<script>` tags referencing `googlesyndication`, `doubleclick`, or `pagead2`.
   - Switching to `Rehearse` drops the rail to `toHaveCount(0)`; returning to `Arrange` restores `toHaveCount(1)`.
   - Live resizing to `1200x900` and `1279x900` drops the rail to `toHaveCount(0)`; resizing back to `1280x900` and `1440x900` restores `toHaveCount(1)`.
   - Opening the Share Sheet (`share-trigger`) and clicking `share-copy-part-alto` yields an Alto `#s=` URL (`share-last-link[data-url]`). Opening that `#s=` URL in a **fresh `BrowserContext` page** at `1440x900` (guaranteeing a real cold `EditorShell.mount()` rather than a same-document hashchange) shows `.jiwa-rehearse-dock` and `toHaveCount(0)` rail nodes; clicking `Edit copy` makes `[data-testid="arrange-right-inspector"]` visible while keeping `desktop-sustainability-rail` permanently at `toHaveCount(0)`.
3. **Mobile Singer Rehearsal & Zero-Overflow Airgap (`390x844`, Track B Part 2):**
   - Tika opens the generated `#s=` Alto link (and also tests a standard `hero-open-score-btn` demo boot) on a fresh `390x844` mobile page with `bootSatbEditorOffline`.
   - Real SVG notes render (`.jiwa-page svg g.note` count `> 0`), `desktop-sustainability-rail` stays strictly at `toHaveCount(0)`, `0` ad-network `<script>` tags exist, `document.documentElement.scrollWidth <= window.innerWidth + 1`, and zero console, page, HTTP `>= 400`, or blocked network errors occur.

---

## 1. First-Principles Domain Invariants

Formally, the dual-viewport verification harness evaluates a pure transition check over browser observations:

```text
Observation_t x BrowserAction -> Observation_{t+1} U AssertionFailure
```

Because Wave 2 owns **only** an end-to-end verification spec with no persistent domain state machine or async retry loop of its own, `state_diagram_needed` is explicitly `false` (matching `01`, `02b`, and `04a`). Every assertion in the spec encodes an irreducible, mutant-killing invariant:

1. **Real User Entry Point & Rendered Musical Content (`AGENTS.md §3`):** Every test boots through the real Studio Home entry point (`/?audio=synth` -> clicking `[data-testid="hero-open-score-btn"]`) or a real `#s=` rehearsal URL produced by Share Sheet, and asserts actual rendered musical SVG content (`.jiwa-page svg g.note` count `> 0` and `"Ode to Joy"` metadata), never container visibility alone.
2. **LIFO Offline Isolation (`AC-8`, `AC-9`):** `bootSatbEditorOffline` registers `page.route("**/*", ...)` to abort and fail any non-loopback network call. Registering `page.route("https://mock-studio-render.test/**", ...)` strictly **after** `bootSatbEditorOffline` guarantees LIFO precedence for the single synthetic BYOK endpoint while preserving fail-fast protection against any stray third-party or ad-network request.
3. **Fail-Closed Pre-Flight & Header-Only Wire Hygiene (`AC-8`):** Empty inputs and missing remote API keys must surface `[data-testid="studio-render-error"]` with `mockHitCount === 0`. Valid submits must transmit `Authorization` solely in HTTP headers, never include the API key in the request URL, and transmit a real offline-exported PCM16 WAV (`length >= 44`, bytes `0..3 === "RIFF"`, bytes `8..11 === "WAVE"`).
4. **Mutually Exclusive A/B Audition State (`AC-8`):** After the mock returns valid `audio/wav`, status must reach `"Studio Audio Ready"`, `[data-testid="studio-render-track-studio"]` must enable, and toggling between `studio-render-track-studio` and `studio-render-track-score` must maintain exact mutually exclusive `aria-pressed` booleans (`"true"` vs. `"false"`) without throwing or emitting console/page errors during playback.
5. **Physical `0`-Node Airgap via `toHaveCount(0)` (`AC-9`):** Ineligible views MUST be asserted with `await expect(rail).toHaveCount(0)` (never `toBeHidden()`), killing any Wave 1 mutant that hides `[data-testid="desktop-sustainability-rail"]` via `hidden = true` or `display: none`.
6. **True Cold-Boot Verification for Sticky `#s=` Airgap (`AC-9`):** Navigating from `/?audio=synth` to `/?audio=synth#s=...` on the same page only triggers a browser hashchange without re-running `EditorShell.mount()`. The spec MUST open the `#s=` URL on a fresh page (or distinct document load) so `EditorShell.mount()` executes cleanly, then click `Edit copy`, confirm `[data-testid="arrange-right-inspector"]` becomes visible, and confirm `[data-testid="desktop-sustainability-rail"]` remains at `toHaveCount(0)`.
7. **Strict Geometry, Header Budget & Mobile Zero-Overflow (`AC-9`):** On `1440x900` Arrange, the rail bounding box (`width > 0`, `height > 0`) must be strictly disjoint from `.jiwa-sheet` (`1px` subpixel tolerance), `.jiwa-header` height must stay `<= 40px`, and `0` `<script>` tags may match `googlesyndication|doubleclick|pagead2`. On `390x844` mobile, `document.documentElement.scrollWidth <= window.innerWidth + 1` must hold alongside `0` rail DOM nodes.
8. **Zero-Error Session Purity & Charter Path Boundary (`AC-8`, `AC-9`, `AC-10`):** Every test asserts `0` console errors, `0` uncaught `pageerror` events, `0` HTTP `>= 400` responses, and `0` blocked external requests. Wave 2 modifies strictly `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (zero edits to `web/src/**`, `pkg/core/**`, `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, or frozen oracle scripts).

---

## 2. Essential Complexity (Pure Verification Domain Logic)

All deterministic verification logic inside `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` is factored into pure, zero-Playwright, zero-DOM Value Objects and Specifications so wire parsing, WAV synthesis, geometry disjointness, and ad-script checks stay crisp, readable, and `<= 50` LOC per function:

### 2.1 `Pcm16WavFixture` (Pure Value Object)

Encapsulates both synthetic WAV generation (for the mock response) and outbound WAV wire validation (for inspecting the browser's exported stem):

- **`Pcm16WavFixture.createSilent(durationSamples = 2205, sampleRate = 22050): Uint8Array`:** Builds a canonical `44 + durationSamples * 2` byte mono 16-bit PCM WAV (`RIFF`, chunk size `size - 8`, `WAVE`, `fmt ` PCM `1`, `1` channel, `sampleRate`, byte rate `sampleRate * 2`, block align `2`, `16` bits, `data`, data size `durationSamples * 2`). Using `2205` silent samples (`0.1s`, `4454` bytes) satisfies `>= 44` bytes while ensuring headless Chromium's `HTMLAudioElement` decodes and plays the returned `blob:` URL cleanly with zero media decode console warnings.
- **`Pcm16WavFixture.parseOutboundDataUri(payload: unknown): Pcm16WavFixture`:** Extracts the outbound WAV data URI across all supported `StudioRenderWireCodec` provider envelopes (`body.input?.audio ?? body.audio_url ?? body.audio_data_uri`), verifies the `"data:audio/wav;base64,"` prefix, decodes the base64 payload into `Uint8Array`, and enforces `byteLength >= 44`, ASCII `"RIFF"` at bytes `0..3`, and ASCII `"WAVE"` at bytes `8..11`.
- **`isValidPcm16Header(): boolean` & `byteLength`:** Exposes verified RIFF/WAVE header invariants cleanly without raw byte-index arithmetic scattered through test bodies.

### 2.2 `ViewportBoundingBox` & `DisjointFromSheetSpec` (Pure Value Object + Specification)

- **`ViewportBoundingBox.from(box: { x: number; y: number; width: number; height: number } | null, label: string): ViewportBoundingBox`:** Fails fast if `box === null` or `width <= 0 || height <= 0`, and computes immutable `left`, `top`, `right`, `bottom`, `width`, and `height`.
- **`DisjointFromSheetSpec.isSatisfiedBy({ rail, sheet, tolerancePx = 1 }): boolean`:** Returns `true` strictly when:
  ```text
  rail.right <= sheet.left + tolerancePx
    || rail.left >= sheet.right - tolerancePx
    || rail.bottom <= sheet.top + tolerancePx
    || rail.top >= sheet.bottom - tolerancePx
  ```
- **`NoAdNetworkScriptSpec.isSatisfiedBy(scriptSignals: readonly string[]): boolean`:** Rejects any `<script>` `src` or inline text matching `/googlesyndication|doubleclick|pagead2/i`.

### 2.3 Canonical Synthetic Fixtures (Zero Real Secrets)

```ts
const MOCK_BYOK_URL_PATTERN = "https://mock-studio-render.test/**";
const MOCK_BYOK_ENDPOINT = "https://mock-studio-render.test/v1/render";
const SYNTHETIC_BYOK_KEY = "test-byok-key-9f8e7d6c";
const SYNTHETIC_STYLE_PROMPT =
  "Warm cathedral chamber choir with subtle hall reverb and legato phrasing";
```

---

## 3. Accidental Complexity (Playwright Adapter & Browser Execution)

All Playwright `Page`, `Route`, DOM locator, and viewport interactions are isolated into focused helper classes and three crisp `test(...)` blocks inside `web/e2e/byok-studio-render-and-desktop-rail.spec.ts`:

### 3.1 `ByokMockRouteHandler` (Playwright Route Adapter)

Encapsulates LIFO route registration and wire-level assertions:

- **`install(page: Page)`:** Calls `await page.route(MOCK_BYOK_URL_PATTERN, (route) => this.handle(route))` strictly **after** `bootSatbEditorOffline(...)`.
- **`handle(route: Route)`:**
  1. Increments `this.hitCount` and records `{ url, method, authorizationHeader, outboundWavBytes }`.
  2. Verifies `request.method() === "POST"`, non-empty `authorization` header, and `!url.includes(SYNTHETIC_BYOK_KEY)`.
  3. Parses `request.postDataJSON()` via `Pcm16WavFixture.parseOutboundDataUri(...)` to prove a real `>= 44`-byte `RIFF/WAVE` stem left `jiwa`'s offline exporter.
  4. Fulfills `200 OK` with `contentType: "audio/wav"` and `body: Buffer.from(Pcm16WavFixture.createSilent())`.
- **`getHitCount(): number` & `getCapturedRequests(): readonly CapturedByokRequest[]`:** Gives deterministic assertions for `0` hits during fail-closed checks and `1` verified hit on valid render.

### 3.2 `PageFailureCollector` (HTTP `>= 400` + Offline Session Guard)

Wraps `bootSatbEditorOffline(page, query, hash)` alongside a `page.on("response", ...)` listener recording any HTTP status `>= 400`, exposing a single `assertClean()` method that verifies both `guard.assertZeroErrors()` (console errors, uncaught pageerrors, blocked external requests) and `httpErrors === []`.

### 3.3 Playwright Test Structure (`3` Focused Scenarios)

1. **`test("Desktop 1440x900: BYOK Studio Render fail-closed validation, WAV wire check, and A/B audition", ...)` (`AC-8`):**
   - Sets viewport `1440x900`, boots offline (`/?audio=synth`), installs `ByokMockRouteHandler` **after** `bootSatbEditorOffline`.
   - Clicks `hero-open-score-btn`, waits for `[data-testid="score-header-title"]` (`"Ode to Joy"`) and `.jiwa-page svg g.note` (`count >= 20`).
   - Opens `inspector-tab-studio-render`, verifies empty-input submit surfaces `studio-render-error` with `hitCount === 0`, and missing-API-key submit surfaces `studio-render-error` with `hitCount === 0`.
   - Submits valid endpoint + synthetic key + prompt; awaits `studio-render-status` containing `"Studio Audio Ready"` (`timeout: 15_000`) and `studio-render-error` hidden.
   - Verifies `hitCount === 1`, non-empty `Authorization` header, key absent from URL, and outbound WAV `RIFF`/`WAVE`/`>= 44` bytes.
   - Clicks `studio-render-track-studio` -> asserts `aria-pressed="true"` on studio track and `"false"` on score track; clicks `studio-render-play-btn` cleanly.
   - Clicks `studio-render-track-score` -> asserts `aria-pressed="true"` on score track and `"false"` on studio track; triggers play/pause cleanly so audio stops before teardown.
   - Calls `collector.assertClean()`.

2. **`test("Desktop 1440x900: sustainability rail geometry, header budget, zero ad scripts, and Rehearse / resize / sticky #s= airgap", ...)` (`AC-9` Desktop):**
   - Sets viewport `1440x900`, boots offline (`/?audio=synth`).
   - Asserts `desktop-sustainability-rail` `toHaveCount(0)` on Studio Home (`score === null`).
   - Clicks `hero-open-score-btn`, waits for `"Ode to Joy"` and `.jiwa-page svg g.note` (`count >= 20`).
   - Asserts `desktop-sustainability-rail` `toHaveCount(1)` and `toBeVisible()`.
   - Verifies `DisjointFromSheetSpec` against `.jiwa-sheet`, `.jiwa-header` height `<= 40px`, and `NoAdNetworkScriptSpec` (`0` ad `<script>` tags).
   - **Airgap 1 (Rehearse):** Clicks `Rehearse` (`getByRole("button", { name: "Rehearse", exact: true })`) -> asserts `.jiwa-rehearse-dock` visible and rail `toHaveCount(0)`; clicks `Arrange` -> asserts rail `toHaveCount(1)` and visible.
   - **Airgap 2 (Live Resize):** Resizes `1200x900` (`toHaveCount(0)`) -> `1279x900` (`toHaveCount(0)`) -> `1280x900` (`toHaveCount(1)`) -> `1440x900` (`toHaveCount(1)`).
   - **Airgap 3 (Sticky `#s=` Shared Link on Fresh Cold-Boot Page):** Opens Share Sheet (`share-trigger`), clicks `share-copy-part-alto`, extracts `#s=...` from `[data-testid="share-last-link"]`'s `data-url` attribute. Opens a fresh page via `context.newPage()` at `1440x900` with `bootSatbEditorOffline(sharedPage, "?audio=synth", hash)`. Asserts `.jiwa-rehearse-dock` visible, `.jiwa-page svg g.note` count `> 0`, and rail `toHaveCount(0)`. Clicks `Edit copy`, asserts `[data-testid="arrange-right-inspector"]` is visible AND rail remains `toHaveCount(0)` with `0` ad scripts and zero errors, then closes `sharedPage`.
   - Calls `collector.assertClean()`.

3. **`test("Mobile 390x844: zero sustainability rail DOM nodes, zero ad scripts, and zero horizontal overflow on shared #s= link and demo score", ...)` (`AC-9` Mobile):**
   - Generates a valid Alto `#s=` hash (either via a quick helper page or a deterministic Share Sheet round-trip on a `1440x900` helper page closed immediately after obtaining the hash).
   - Opens the mobile page at `390x844` via `bootSatbEditorOffline(page, "?audio=synth", hash)`, waits for `.jiwa-rehearse-dock` and `.jiwa-page svg g.note` (`count > 0`).
   - Asserts `desktop-sustainability-rail` `toHaveCount(0)`, `NoAdNetworkScriptSpec` (`0` ad scripts), and `document.documentElement.scrollWidth <= window.innerWidth + 1`.
   - Also opens a fresh `390x844` page to `/?audio=synth`, clicks `hero-open-score-btn`, waits for `.jiwa-page svg g.note` (`count > 0`), and asserts `desktop-sustainability-rail` `toHaveCount(0)`, `0` ad scripts, and `document.documentElement.scrollWidth <= window.innerWidth + 1`.
   - Asserts zero console, page, HTTP `>= 400`, or blocked network errors on every page.

---

## 4. SOLID Interface Contracts & API Schemas

Every internal helper contract inside `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` adheres to ISP (`<= 4` methods per interface) and consumes existing Epic 1 and Wave 1 UI/wire contracts strictly through public `data-testid` / ARIA / HTTP boundaries (never reaching into private DOM internals or window globals):

### 4.1 Segregated E2E Helper Contracts (`<= 4` Methods Each)

```ts
interface CapturedByokRequest {
  readonly url: string;
  readonly method: string;
  readonly authorization: string;
  readonly wavByteLength: number;
}

interface ByokMockController {
  install(page: Page): Promise<void>;
  getHitCount(): number;
  getCapturedRequests(): readonly CapturedByokRequest[];
}

interface CleanSessionVerifier {
  assertClean(): void;
}
```

### 4.2 Frozen Wire & Selector Contracts Consumed by Wave 2

| Contract Surface | Exact Schema / Selector | Producer |
| :--- | :--- | :--- |
| **Hero Demo Boot** | `[data-testid="hero-open-score-btn"]` -> `[data-testid="score-header-title"]` (`"Ode to Joy"`), `.jiwa-page svg g.note` | Core UI (`emptyPresetView.ts`) |
| **Studio Render Tab & Form** | `inspector-tab-studio-render`, `studio-render-endpoint`, `studio-render-key`, `studio-render-prompt`, `studio-render-btn`, `studio-render-status`, `studio-render-error` | Epic 1 (`studioRenderPanelView.ts`) |
| **Studio Render A/B Controls** | `studio-render-track-score`, `studio-render-track-studio` (`aria-pressed`), `studio-render-play-btn` | Epic 1 (`studioRenderPanelView.ts`) |
| **BYOK Outbound Wire (`POST`)** | Header `Authorization: Token|Key|Bearer <key>`, JSON `{ input: { prompt, audio: "data:audio/wav;base64,..." } }` (default `replicate`), response `200 OK` `Content-Type: audio/wav` binary | Epic 1 (`byokStudioRenderAdapter.ts`) |
| **Desktop Sustainability Rail** | `[data-testid="desktop-sustainability-rail"]` inside `[data-testid="arrange-right-inspector"]`, disjoint from `.jiwa-sheet`, `.jiwa-header` height `<= 40px` | Wave 1 (`desktopSustainabilityRailView.ts`) |
| **Posture & Shared `#s=` Flow** | `Rehearse`, `Arrange`, `Edit copy` role buttons; `share-trigger`, `share-copy-part-alto`, `share-last-link[data-url]`, `.jiwa-rehearse-dock` | Core UI (`chromeHeaderView.ts`, `shareSheetView.ts`) |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Wave 2 Implementation |
| :--- | :--- |
| **II. Dependencies** | Zero new npm or Go dependencies; reuses `@playwright/test`, Node `Buffer`, and existing `web/e2e/helpers/offlineHarness.ts` |
| **III. Config** | Runs strictly against `web/playwright.config.ts` (`http://127.0.0.1:4173`, `npm run preview`); synthetic mock endpoint & key constants contain zero real credentials |
| **VI. Stateless Processes** | Every Playwright `test(...)` runs in an isolated browser context with fresh state and zero cross-test global mutation |
| **IX. Disposability** | Any auxiliary `context.newPage()` opened for cold-boot `#s=` or mobile checks is explicitly closed in `finally` to prevent leaked pages |
| **XI. Logs & Diagnostics** | `PageFailureCollector` and `ByokMockRouteHandler` fail with exact URL, HTTP status, console message, or WAV byte offset diagnostics on violation |
| **XII. Admin / Verification** | Executed deterministically by `npx --prefix web playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts --reporter=list` and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` (`6/6` = `100.0%`) |

---

## 6. Domain Design Patterns & Behavioral Richness

Every helper class in `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` carries cohesive domain behavior (zero anemic `0`-method classes) and satisfies its `coding-ontology/v1` Pull Precondition:

- **Immutable Value Object (`Pcm16WavFixture`):** Encapsulates canonical silent PCM16 WAV binary construction (`createSilent`) and outbound `data:audio/wav;base64,...` extraction + `RIFF`/`WAVE`/`>= 44`-byte validation (`parseOutboundDataUri`, `isValidPcm16Header`), keeping binary header math out of test orchestration.
- **Immutable Value Object (`ViewportBoundingBox`):** Parses Playwright nullable bounding boxes with fail-fast positive-dimension validation (`from`) and exposes derived geometry coordinates (`left`, `top`, `right`, `bottom`) plus height-ceiling checks (`isHeightWithin`).
- **Specification (`DisjointFromSheetSpec` & `NoAdNetworkScriptSpec`):** Encodes geometric non-overlap against `.jiwa-sheet` and the static/runtime ad-network script ban (`googlesyndication|doubleclick|pagead2`) as named, reusable boolean predicates instead of inline multi-clause `if` chains.
- **Wire Interceptor / Strategy (`ByokMockRouteHandler` implementing `ByokMockController`):** Isolates Playwright LIFO route interception, header-only auth verification, URL secret-leak checking, outbound WAV decoding, and `200 OK` `audio/wav` fulfillment behind a clean `3`-method contract.
