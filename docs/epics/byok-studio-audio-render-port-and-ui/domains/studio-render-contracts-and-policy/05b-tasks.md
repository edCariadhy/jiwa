# 05b. Implementation Task DAG — `studio-render-contracts-and-policy` (`byok-studio-audio-render-port-and-ui`)

> **Epic:** `byok-studio-audio-render-port-and-ui` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `studio-render-contracts-and-policy` (Wave 1 — merges onto `main` before Wave 2 `studio-render-adapter-and-lazy-ui`)  
> **Specifications:** [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `web/src/contracts/studioRender.ts`, `web/src/contracts/index.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/studioRenderPolicy.ts`, `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/editor/domain/editorSession.ts` (locked at `493` LOC), `web/src/editor/adapters/**` (Wave 2), `web/src/styles/**` (Wave 2), `web/src/playback/**`, `web/src/engraver/**`, `web/src/core-client/**`, `web/vite.config.ts`, `web/index.html`, `pkg/core/**`, `docs/ontology.cue`, `.github/FUNDING.yml`, `README.md`, `web/e2e/**`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`W1-01`** | Author Studio Render Contracts & Immutable VOs | `[]` | Zero-import `web/src/contracts/studioRender.ts` (DTOs, constants, 3 VOs) + re-exports in `contracts/index.ts` (`AC-1`) |
| **`W1-02`** | Declare Segregated `StudioRenderPort` Type Alias | `["W1-01"]` | 1-method `export type StudioRenderPort` in `web/src/editor/domain/ports.ts` preserving `15` interfaces (`AC-2`) |
| **`W1-03`** | Implement Pure Zero-DOM `StudioRenderPolicy` | `["W1-01", "W1-02"]` | `studioRenderPolicy.ts` (`<= 350` LOC): endpoint VO, specs, validator, secret scrubber, pure state machine (`AC-3`, `AC-6`, `SD-1`–`SD-3`) |
| **`W1-04`** | Author Comprehensive Policy & Contract Unit Suite | `["W1-03"]` | `studioRenderPolicy.test.ts` proving all `AC-1`, `AC-2`, `AC-3`, `AC-6` fixtures and boundary mutants |
| **`W1-05`** | Wave 1 Purity, ISP, Ontology & Guardrail Gate | `["W1-04"]` | Full `typecheck`, `vitest`, `bizwf ontology check`, LOC/ISP/secret/zero-import audits, protected-path check |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero-Import Contracts (`docs/ontology.cue` & `AC-1`):** `web/src/contracts/studioRender.ts` MUST contain strictly `0` `import ... from` statements and re-export every symbol from `web/src/contracts/index.ts`.
2. **Locked `15`-Interface `ports.ts` Gate (`AC-2`):** `StudioRenderPort` MUST be declared as `export type StudioRenderPort = { renderAudio(req: StudioRenderRequest): Promise<StudioRenderResult>; };`. Never use `export interface StudioRenderPort`, never add a second method, and never include cloud URL examples or secret prefixes even in comments.
3. **Raw-Text Domain Purity & `500`-Line Ratchet (`AC-3`):** `web/src/editor/domain/studioRenderPolicy.ts` MUST stay `<= 500` split lines (target `260`–`340` lines) with `0` occurrences (including comments) of `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, `class Rational`, `fetch`, `localStorage`, `sessionStorage`, `HTMLAudioElement`, `createObjectURL`, or `AbortController`. Never edit `web/src/editor/domain/editorSession.ts` (must remain exact `493` lines).
4. **Zero Secret Prefixes & Cloud URLs:** Never write secret key prefixes (`sk-` + `proj-`, `AIza` + `Sy`, `AK` + `IA`) or commercial cloud API URL prefixes anywhere in Wave 1 production files.
5. **Complexity Ceilings (`coding-ontology/v1`):** Keep every function `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, and positional parameters `<= 4` using flat early-return guard clauses.

---

## 3. Detailed Task Specifications

### `W1-01` — Author Studio Render Contracts & Immutable VOs (`AC-1`)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/contracts/studioRender.ts` *(new — zero-import DTOs, frozen constants, `StudioRenderErrorVO`, `StudioRenderBoundsVO`, `StudioRenderConfigVO`)*
  - `web/src/contracts/index.ts` *(modify — re-export all types, constants, and VOs from `./studioRender`)*
- **Implementation Requirements:**
  - Create `web/src/contracts/studioRender.ts` with strictly `0` `import` statements.
  - Export exact constants:
    - `STUDIO_RENDER_PROVIDERS = ["replicate", "fal", "custom"] as const`
    - `STUDIO_RENDER_STORAGE_MODES = ["memory", "session", "local"] as const`
    - `STUDIO_RENDER_AUDITION_TRACKS = ["score-samples", "studio-render"] as const`
    - `STUDIO_RENDER_ERROR_STAGES = ["validation", "export", "network", "http", "response", "cancelled"] as const`
    - `STUDIO_RENDER_MIN_WAV_BYTES = 44`
    - `STUDIO_RENDER_MAX_WAV_BYTES = 16 * 1024 * 1024`
    - `STUDIO_RENDER_MAX_DURATION_SEC = 180`
    - `STUDIO_RENDER_MAX_PROMPT_CHARS = 1000`
    - `STUDIO_RENDER_MAX_OUTPUT_BYTES = 32 * 1024 * 1024`
    - `STUDIO_RENDER_MIN_SAMPLE_RATE = 8000`
    - `STUDIO_RENDER_MAX_SAMPLE_RATE = 96000`
  - Export readonly DTO interfaces and unions matching `05a-trd-ii.md` §4.2.A (`StudioRenderProvider`, `StudioRenderStorageMode`, `StudioRenderAuditionTrack`, `StudioRenderErrorStage`, `StudioRenderConfig`, `StudioRenderRedactedConfig`, `StudioRenderRequest`, `StudioRenderError`, `StudioRenderSuccess`, `StudioRenderFailure`, `StudioRenderResult`).
  - Implement frozen behavioral Value Objects:
    - `StudioRenderErrorVO` (`create`, `isCancelled`, `isValidationError`, `isRetryable`, `toDTO`)
    - `StudioRenderBoundsVO` (`DEFAULT`, `of`, `isWavByteLengthValid`, `isDurationValid`, `isSampleRateValid`, `isPromptValid`, `isOutputByteLengthValid`)
    - `StudioRenderConfigVO` (`empty`, `fromConfig`, `isSupportedProvider`, `isSupportedStorageMode`, `usesVolatileMemoryOnly`, `redactedSummary`, `withClearedKey`, `withStorageMode`)
  - Re-export all new types, constants, and Value Objects from `web/src/contracts/index.ts`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/contracts/__tests__/agentContracts.test.ts && \
  python3 -c "import re; s=open('web/src/contracts/studioRender.ts').read(); assert not re.search(r'^\s*import\b', s, re.M), 'studioRender.ts must have 0 imports'; print('W1-01_OK')"
  ```
- **`done_when`:** Typecheck and `agentContracts.test.ts` pass, `studioRender.ts` has `0` imports and `0` forbidden secret/cloud URL tokens, and every exported contract symbol is importable from `web/src/contracts/index.ts`.

---

### `W1-02` — Declare Segregated `StudioRenderPort` Type Alias (`AC-2`)
- **`deps`:** `["W1-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/ports.ts` *(modify — import `StudioRenderRequest`, `StudioRenderResult` from `../../contracts` and add `export type StudioRenderPort`)*
- **Implementation Requirements:**
  - Add `StudioRenderRequest` and `StudioRenderResult` to the existing `import type { ... } from "../../contracts";` block in `web/src/editor/domain/ports.ts`.
  - Add a single-method `export type` alias alongside `BarReviewOverlayPort`:
    ```ts
    /** Provider-neutral BYOK studio audio-to-audio render port (type alias preserves 15 export interfaces in ports.ts) */
    export type StudioRenderPort = {
      renderAudio(req: StudioRenderRequest): Promise<StudioRenderResult>;
    };
    ```
  - Keep exact `15` `export interface` blocks untouched and include zero secret prefixes or cloud URL strings in code or comments.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/contracts/__tests__/agentContracts.test.ts src/editor/domain/__tests__/valueObjects.test.ts src/playback/core/__tests__/soundbankManifest.test.ts && \
  python3 -c "import re; s=open('web/src/editor/domain/ports.ts').read(); n=len(re.findall(r'^export interface ', s, re.M)); assert n==15, f'expected 15, got {n}'; m=re.search(r'^export type StudioRenderPort\s*=\s*\{([\s\S]*?)\n\};', s, re.M); assert m, 'missing StudioRenderPort alias'; methods=[l.strip() for l in m.group(1).splitlines() if re.match(r'^\w+\??\s*\(', l.strip())]; assert len(methods)==1, f'expected 1 method, got {len(methods)}'; print('W1-02_OK', n, methods)"
  ```
- **`done_when`:** Typecheck and all 3 port-invariant suites pass, `ports.ts` has exact `15` `export interface` blocks, and `StudioRenderPort` is a 1-method `export type` alias with zero forbidden tokens.

---

### `W1-03` — Implement Pure Zero-DOM `StudioRenderPolicy` (`AC-3`, `AC-6`, `SD-1`–`SD-3`)
- **`deps`:** `["W1-01", "W1-02"]`
- **`blast_radius`:**
  - `web/src/editor/domain/studioRenderPolicy.ts` *(new — pure zero-DOM VOs, specifications, validators, secret scrubber, and state reducer)*
- **Implementation Requirements:**
  - Import only from `../../contracts` and `./specifications` (`BaseSpec`). Zero DOM, browser, WASM, or `../adapters/` references (including inside comments).
  - Implement immutable Value Objects:
    - `StudioRenderEndpointVO` (`parse`, `isLoopback`, `requiresApiKey`, `isSameOriginAs`) using `new URL(...)`, rejecting empty/malformed URLs, rejecting embedded `username`/`password`, allowing `https:` globally and `http:` strictly on `localhost`, `127.0.0.1`, `[::1]`.
    - `ScoreRevisionFingerprint` (`of(historyRevision, scoreRef)`, `equals(other)`, `isStaleAgainst(current)`) with zero mutable module state.
  - Implement Specifications extending `BaseSpec`:
    - `IsValidStudioRenderEndpointSpec`
    - `CanSelectStudioTrackSpec`
  - Implement `scrubStudioRenderSecret(text: string, apiKey: string): string` redacting echoed `Authorization: (Token|Key|Bearer) <val>`, literal trimmed `apiKey` (length `>= 4`), and `encodeURIComponent(trimmedKey)` with `[REDACTED]`.
  - Implement `StudioRenderPolicy`:
    - `initialState(): StudioRenderState` (`phase: "idle"`, `requestToken: 0`, `auditionTrack: "score-samples"`, `isPlayingStudioAudio: false`, `error: null`, `renderedRevision: null`, `isStale: false`).
    - `validateEndpointUrl(rawUrl)`, `validateConfigAndPrompt(config, stylePrompt)`, `validateWavPayload(wavBytes, durationSec, sampleRate)`, `validateRequest(req)`.
    - `reduce(state, cmd): StudioRenderTransition` implementing every transition in `05a-trd-ii.md` §2.2.C (`StartRender`, `WavExported`, `WavExportFailed`, `RenderSucceeded`, `RenderFailed`, `CancelRender`, `SelectAuditionTrack`, `PlayStudioAudio`, `PauseStudioAudio`, `StudioAudioEnded`, `ScoreSamplesStarted`, `ScoreRevisionChanged`, `LeaveArrangeOrUnloadScore`, `Dispose`), with monotonic `requestToken` fencing, automatic secret scrubbing on `RenderFailed`, `StopScoreSamples` strictly before `StartStudioAudio`, and terminal `"disposed"` sink.
  - Keep file strictly `<= 350` lines (`<= 500` ratchet) and leave `web/src/editor/domain/editorSession.ts` untouched at exact `493` lines.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/domainPurity.test.ts && \
  python3 -c "p=open('web/src/editor/domain/studioRenderPolicy.ts').read(); lines=p.splitlines(); assert len(lines)<=350, f'policy {len(lines)} > 350'; banned=('fetch','localStorage','sessionStorage','HTMLAudioElement','createObjectURL','AbortController'); found=[b for b in banned if b in p]; assert not found, f'banned browser tokens: {found}'; e=open('web/src/editor/domain/editorSession.ts').read().splitlines(); assert len(e)==493, f'editorSession {len(e)} != 493'; print('W1-03_OK', len(lines), len(e))"
  ```
- **`done_when`:** Typecheck and `domainPurity.test.ts` pass, `studioRenderPolicy.ts` is `<= 350` LOC with zero banned tokens, and `editorSession.ts` stays untouched at exact `493` lines.

---

### `W1-04` — Author Comprehensive Policy & Contract Unit Suite (`AC-1`, `AC-2`, `AC-3`, `AC-6`)
- **`deps`:** `["W1-03"]`
- **`blast_radius`:**
  - `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts` *(new — Vitest unit tests covering all Wave 1 acceptance criteria and boundary mutants)*
- **Implementation Requirements:**
  - **Contract & VO tests (`AC-1`):**
    - Assert exact constants (`44`, `16_777_216`, `180`, `1000`, `33_554_432`, `8000`, `96000`) and union arrays imported strictly from `../../../contracts`.
    - Test `StudioRenderErrorVO`, `StudioRenderBoundsVO` (including `of` throwing `RangeError` on invalid bounds), and `StudioRenderConfigVO` (`empty` memory default, fail-closed invalid provider/storageMode normalization, `redactedSummary` excluding `apiKey`, immutable `withClearedKey`).
    - Static check confirming `web/src/contracts/studioRender.ts` has `0` imports and `0` forbidden secret/cloud URL prefixes.
  - **Port ISP & static audit (`AC-2`):**
    - Compile-time structural check for `StudioRenderPort` (`renderAudio`) and static check confirming `ports.ts` has `15` `export interface` blocks + `export type StudioRenderPort` with exact `1` method.
  - **Validation boundary matrix (`AC-3` — every `03c` `VAL-OK-*` & `VAL-ERR-*` case):**
    - Valid Replicate HTTPS + key, valid custom loopback (`127.0.0.1`, `localhost`, `[::1]`) with empty key, valid prompt length `1000`, valid WAV `44 B` & `16 MiB`, valid duration `180s`, valid sample rates `8000` & `96000`.
    - Reject empty/whitespace prompt, `1001`-char prompt, non-loopback `http://`, `javascript:`, `file:`, `data:`, embedded `https://user:pass@host/...`, malformed/empty URL, missing remote API key (`replicate`, `fal`, remote `custom`), WAV `0 B` / `43 B` / `16 MiB + 1`, duration `0` / `-1` / `NaN` / `Infinity` / `180.01`, sample rate `7999` / `96001` / `22050.5`.
    - Test `StudioRenderEndpointVO.isSameOriginAs` (exact origin match vs. scheme/host/port mismatch vs. embedded credentials).
  - **Secret scrubbing tests (`AC-6`):**
    - Synthetic key `"test-byok-key-9f8e7d6c+ab/cd="` + its URL-encoded variant + `Authorization: Token/Key/Bearer ...` echoed in error text are completely redacted to `[REDACTED]` while preserving readable stage/status context.
  - **Pure reducer state machine tests (`SD-1`, `SD-2`, `SD-3`):**
    - Happy path `idle -> exporting-wav -> rendering -> ready`, monotonic `requestToken` increments, retry after `error` and `cancelled`.
    - Stale token fence: completing token `1` after token `2` started (or after `CancelRender`) returns unchanged state with `[]` effects.
    - Invalid pre-flight `StartRender` and out-of-bounds `WavExported` fail closed with `0` downstream I/O effects.
    - `RenderFailed` scrubs `apiKey` automatically inside the reducer.
    - A/B audition: default `"score-samples"`, switching to `"studio-render"` before `"ready"` fails closed, `PlayStudioAudio` emits `StopScoreSamples` strictly before `StartStudioAudio`, `ScoreSamplesStarted` pauses studio audio and resets track to `"score-samples"`.
    - Score revision staleness: `ScoreRevisionFingerprint.of(3, s1)` vs `(3, s1)` -> `isStale: false`; `(4, s1)` or `(3, s2)` -> `isStale: true` while keeping `phase === "ready"` and audition/download enabled.
    - `LeaveArrangeOrUnloadScore` resets to `idle` with cleanup effects; `Dispose` transitions to terminal `"disposed"` emitting `[AbortInFlight, PauseStudioAudio, RevokeAudioUrl]` and ignoring all subsequent commands.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/studioRenderPolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/contracts/__tests__/agentContracts.test.ts
  ```
- **`done_when`:** All tests in `studioRenderPolicy.test.ts`, `domainPurity.test.ts`, and `agentContracts.test.ts` pass `100%` with zero skipped cases and complete boundary mutant coverage.

---

### `W1-05` — Wave 1 Purity, ISP, Ontology & Guardrail Gate (`AC-1`–`AC-3`, `AC-6`, `AC-12` Wave 1 slice)
- **`deps`:** `["W1-04"]`
- **`blast_radius`:**
  - Verification-only gate across `web/src/contracts/**` and `web/src/editor/domain/**` (zero production edits unless fixing a gate failure)
- **Implementation Requirements:**
  - Run full TypeScript typecheck and full Vitest suite across `web/`.
  - Run `bizwf ontology check --json` confirming `status: "ok"` and `0` diagnostics.
  - Run static checks confirming:
    - `web/src/contracts/studioRender.ts` has `0` imports.
    - `web/src/editor/domain/ports.ts` has exact `15` `export interface` blocks + `export type StudioRenderPort`.
    - `web/src/editor/domain/studioRenderPolicy.ts <= 500` LOC and `editorSession.ts === 493` LOC.
    - `0` forbidden secret prefixes or hardcoded cloud URL prefixes in Wave 1 production files.
  - Audit `git diff --name-only` confirming zero edits outside Wave 1 exclusive write scope (`web/src/contracts/studioRender.ts`, `web/src/contracts/index.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/studioRenderPolicy.ts`, `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts`) and zero edits to any Forbidden or Protected Path.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  bizwf ontology check --json && \
  python3 -c '
import os, re, sys
bad = ("sk-" + "proj-", "AIza" + "Sy", "AK" + "IA", "https://" + "api.", "https://" + "generativelanguage.")
for p in ("web/src/contracts/studioRender.ts", "web/src/contracts/index.ts", "web/src/editor/domain/ports.ts", "web/src/editor/domain/studioRenderPolicy.ts"):
    txt = open(p, encoding="utf-8").read()
    for tok in bad:
        if tok in txt:
            print(f"FORBIDDEN TOKEN {tok} in {p}"); sys.exit(1)
sr = open("web/src/contracts/studioRender.ts", encoding="utf-8").read()
assert not re.search(r"^\s*import\b", sr, re.M), "studioRender.ts must have 0 imports"
ports = open("web/src/editor/domain/ports.ts", encoding="utf-8").read()
assert len(re.findall(r"^export interface ", ports, re.M)) == 15, "ports.ts must have 15 interfaces"
assert re.search(r"^export type StudioRenderPort\b", ports, re.M), "missing StudioRenderPort"
assert len(open("web/src/editor/domain/studioRenderPolicy.ts").read().splitlines()) <= 500
assert len(open("web/src/editor/domain/editorSession.ts").read().splitlines()) == 493
print("W1-05_OK: Wave 1 contracts, ISP, purity, LOC, and secret gates passed")
' && \
  test -z "$(git diff --name-only -- web/src/editor/domain/editorSession.ts web/src/editor/adapters web/src/styles web/src/playback web/src/engraver web/src/core-client web/vite.config.ts web/index.html web/e2e pkg/core docs/ontology.cue .github/FUNDING.yml README.md scripts/goal-byok-studio-and-sustainability-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All commands exit `0` with `0` typecheck errors, `0` Vitest failures, `0` ontology diagnostics, exact `15` interfaces in `ports.ts`, `editorSession.ts === 493` LOC, `studioRenderPolicy.ts <= 500` LOC, and `0` out-of-scope or protected-path diffs.
