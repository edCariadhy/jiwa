# 06. Software Delivery — `studio-render-contracts-and-policy`

> **Epic:** `byok-studio-audio-render-port-and-ui` (`jiwa`, Wave 1 of 2)  
> **Bounded Domain:** `studio-render-contracts-and-policy`  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [docs/ontology.cue](../../../../ontology.cue)

## Summary

Implemented Wave 1's notation-agnostic studio render contracts, single-method `StudioRenderPort` alias, pure zero-DOM `StudioRenderPolicy` state machine, and unit test suite strictly within the declared exclusive write scope. All tasks (`W1-01` through `W1-05`) passed typecheck, unit tests, ontology checks, purity/ISP/LOC/secret audits, and protected-path checks.

## Changed Files

- `web/src/contracts/studioRender.ts` *(new)* — Zero-import DTOs, frozen bounds constants (`44 B`, `16 MiB`, `180 s`, `1000` chars, `32 MiB`, `8000`–`96000 Hz`), union arrays, and immutable Value Objects (`StudioRenderErrorVO`, `StudioRenderBoundsVO`, `StudioRenderConfigVO`).
- `web/src/contracts/index.ts` *(modified)* — Re-exports all types, constants, and Value Objects from `./studioRender`.
- `web/src/editor/domain/ports.ts` *(modified)* — Imports `StudioRenderRequest` / `StudioRenderResult` and declares single-method `export type StudioRenderPort` alias, preserving exact `15` `export interface` blocks.
- `web/src/editor/domain/studioRenderPolicy.ts` *(new, `337` LOC)* — Pure zero-DOM `StudioRenderEndpointVO`, `ScoreRevisionFingerprint`, `IsValidStudioRenderEndpointSpec`, `CanSelectStudioTrackSpec`, `scrubStudioRenderSecret`, and `StudioRenderPolicy` validator and reducer (`StartRender`, `WavExported`, `WavExportFailed`, `RenderSucceeded`, `RenderFailed`, `CancelRender`, `SelectAuditionTrack`, `PlayStudioAudio`, `PauseStudioAudio`, `StudioAudioEnded`, `ScoreSamplesStarted`, `ScoreRevisionChanged`, `LeaveArrangeOrUnloadScore`, `Dispose`).
- `web/src/editor/domain/__tests__/studioRenderPolicy.test.ts` *(new)* — Unit tests covering `AC-1`, `AC-2`, `AC-3`, `AC-6`, and `SD-1`–`SD-3` including every `VAL-OK-*` / `VAL-ERR-*` boundary case, token fencing, secret scrubbing, A/B audition mutual exclusion, score staleness, and terminal disposal.

## Verification Evidence

- **Full web test suite (prior to whitespace/layout trim on `studioRenderPolicy.ts`):** `npm --prefix web run typecheck && npm --prefix web run test` — `78/78` test files passed (`712/712` tests).
- **Post-trim verification gate (`W1-05`):**
  - `npm --prefix web run typecheck` — `0` errors.
  - `npm --prefix web run test -- src/editor/domain/__tests__/studioRenderPolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/contracts/__tests__/agentContracts.test.ts src/editor/domain/__tests__/valueObjects.test.ts src/playback/core/__tests__/soundbankManifest.test.ts` — `5/5` test files passed (`45/45` tests).
  - `bizwf ontology check --json` — `status: "ok"`, `checked_files: 248`, `diagnostics: null`.
  - Static audits:
    - `web/src/contracts/studioRender.ts`: `0` imports, `0` forbidden secret/cloud tokens.
    - `web/src/editor/domain/ports.ts`: `15` `export interface` blocks + single-method `export type StudioRenderPort`.
    - `web/src/editor/domain/studioRenderPolicy.ts`: `337` LOC (`<= 350` target, `<= 500` ratchet), `0` banned browser/DOM tokens.
    - `web/src/editor/domain/editorSession.ts`: untouched (`493` LOC).
  - Protected-path diff check: `PROTECTED_PATHS_CLEAN`.

## Notes for Wave 2

- `StudioRenderEndpointVO.parse` exposes `isSameOriginAs(otherRawUrl)` for Wave 2's Replicate polling guard.
- `StudioRenderPolicy.reduce` emits `StopScoreSamples` strictly before `StartStudioAudio` on `PlayStudioAudio`, scrubs `apiKey` automatically on `RenderFailed`, and treats `disposed` as a terminal sink returning `[]` effects.
- No out-of-scope edits or non-blocking craft defects encountered inside the Wave 1 blast radius.
