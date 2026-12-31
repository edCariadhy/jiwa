# 06. Software Implementation — `core` (`studio-sample-bank-and-manifest`)

> **Epic:** `studio-sample-bank-and-manifest` (`jiwa` — Goal `natural-sampled-orchestral-and-choir-playback`, Vertical Epic 1 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Status:** Complete & Ready for Review  
> **Task Plan:** [05b-tasks.md](./05b-tasks.md)

---

## 1. Summary of Changes

Implemented `BANK-01` through `BANK-04` within the exact blast radius declared in `05b-tasks.md`, leaving the 18-asset fast-boot pack (`manifest.json` v2.0, `413,218 B`), `pkg/**`, `web/src/contracts/**`, `web/src/playback/adapters/**`, `web/src/playback/ports.ts`, and all Forbidden/Protected paths untouched.

| File | Action | Purpose |
| :--- | :--- | :--- |
| `scripts/build-audio-pack.mjs` | Modified | Added pure-Node.js deterministic synthesizer and `--verify` suite for the 7-family Studio Sample Bank (`26` mono 16-bit 22.05 kHz PCM WAVs) + stereo concert-hall IR (`ir-concert-hall.wav`), `encodeWav16Stereo` / `parseWav16`, `?v=<sha256>` relative local URL enforcement, `studio-bank.json` v1.0 writer, and updated `LICENSE.txt` writer. Zero `ffmpeg` dependency for studio WAVs. |
| `web/public/audio/studio/*.wav` | Created | 27 deterministic CC0-1.0 WAV files (`choir`, `strings`, `brass`, `woodwinds`, `organ` sustained integer-cycle loops with `loopDelta = 0`; `piano`, `percussion` decaying one-shots; stereo 1.1s `ir-concert-hall.wav`), totaling `775,162 B` (`<= 1,572,864 B` budget). |
| `web/public/audio/studio-bank.json` | Created | Manifest `schemaVersion: "1.0"`, `license: "CC0-1.0"`, SHA-256 digests, loop metadata, relative local `?v=<sha256>` URLs, and stereo `impulseResponse` metadata (`12,163 B`). |
| `web/public/audio/LICENSE.txt` | Modified | Documents `CC0-1.0` public domain dedication for both the fast-boot pack (`manifest.json` v2.0) and the lazy-loaded Studio Sample Bank + Concert-Hall IR (`studio-bank.json` v1.0). |
| `web/src/playback/core/studioBankCatalog.ts` | Created | Pure `337 LOC` (`<= 350 LOC`) domain module containing immutable Value Objects (`StudioBankZone`, `StudioImpulseResponse`, `StudioBankCatalog`), `instrumentToStudioFamily`, `isValidRelativeCacheBustedUrl`, and `parseStudioBankManifest`. Imports only `../../contracts/playback` types and `./errors`. |
| `web/src/playback/index.ts` | Modified | Re-exports all public `StudioBankCatalog` classes, helpers, constants, and types. |
| `web/src/playback/core/__tests__/studioBankCatalog.test.ts` | Created | Vitest suite covering real disk `studio-bank.json` parsing + file existence, MIDI `21..108` sweep across all 7 families with downward tie-breaks, `InstrumentKind` bridge + `requiredZonesFor` deduplication/ordering, and negative rejection for external/unversioned/mismatched URLs, bad licenses, missing/empty families, bad IR, bad loops, invalid MIDI, and absent families. |

---

## 2. Verification & Oracle Evidence

| Check | Command | Result |
| :--- | :--- | :--- |
| **`BANK-01` Syntax Check** | `node --check scripts/build-audio-pack.mjs` | Exit `0` |
| **`BANK-02` Determinism & Verify** | Run `build-audio-pack.mjs` twice, compare `studio-bank.json` SHA-256, run `--verify`, diff fast-boot pack | `H1 = H2 = 1cc83d857bf29ac25341a509c4e3ae42c1258c6109a411f0c31f49bd0de69364`; fast-boot pack unchanged (`413,218 B`, `vocal=106,016 B`); studio bank verified (`775,162 B <= 1,572,864 B`, `26` mono WAVs + `1` stereo IR, `loopDelta = 0`) |
| **`BANK-03` TDD Red -> Green** | `studioBankCatalog.test.ts` failed initially (`Cannot find module '../studioBankCatalog'`), then passed with `purity.test.ts` and `valueObjects.test.ts` | `337 LOC <= 350`; `tsc --noEmit` exit `0`; `3/3` files, `18/18` tests passed |
| **`BANK-04` Full Web Suite & Build** | `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build` | `55/55` test files, `434/434` tests passed (including `gate2Parity.test.ts` cold boot `< 300ms`); Vite build succeeded in `663ms` |
| **Ontology Gate** | `bizwf ontology check` | `OK ontology check passed (204 files checked)` |
| **Goal Oracle** | `./scripts/goal-natural-playback-oracle.sh` | `BIZWF_ORACLE_METRIC=50.0`, `NATURAL_PLAYBACK_SUMMARY: checks=3/6 threshold_ok=False` (`check:go-core-zero-regression`, `check:offline-audio-pack-and-studio-manifest`, `check:web-typecheck-and-unit-tests` all green; Epics 2–4 checks pending as expected) |
| **Protected / Out-of-Scope Diff** | `git diff --name-only main -- <protected paths>` (after restoring `web/public/jiwa-core.wasm`) | Empty (0 unauthorized edits) |

---

## 3. Non-Blocking Notes for Downstream Epics

- Fast-boot startup does not fetch `studio-bank.json` yet; lazy loading, `StudioSample` voice rendering, and `ConvolverNode` reverb wiring belong to Epic 2.
- All studio bank assets use relative `?v=<sha256>` local URLs matching `AGENTS.md` §1 cache-busting rules.
- Non-blocking craft note: `scripts/build-audio-pack.mjs` is now `> 500 LOC` as a single CLI generator/verifier script; if future epics add further sample packs or encoders, consider splitting synthesis and verification helpers into sibling `scripts/audio-pack/*.mjs` modules.
