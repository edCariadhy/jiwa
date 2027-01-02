# 07. Working Tool Verification Report — `acoustic-choir-dsp-and-cc-by-license`

> **Epic:** `acoustic-choir-dsp-and-cc-by-license` (`jiwa`, Fast-Track)  
> **Stage:** `7_SEiT_Verify` (SEiT Agent — Black-Box Verification & Certification)  
> **Verdict:** **PASS — Certified**  
> **Upstream Contracts:** [01-destination-document.md](./01-destination-document.md) | [05b-tasks.md](./domains/core/05b-tasks.md) | [06-software.md](./domains/core/06-software.md)

---

## Pre-Flight & Tech Lead Gate

- `bizwf check --epic acoustic-choir-dsp-and-cc-by-license`: `OK` (`column=7_SEiT_Verify`, `domains=1`, `0 errors`).
- `bizwf board --json`: Domain `core` software artifact confirmed `status: approved`, `review_status: approved_by_tech_lead`.
- Black-box isolation respected: zero reads of `internal/adapters/*` or `(^|/)src/*`, zero edits to test fixtures or implementation files.

---

## End-to-End Verification Results

| Gate / Oracle | Command | Result | Key Metrics |
| :--- | :--- | :---: | :--- |
| Go Core & CLI/WASM | `go test -race -count=1 ./...` | **PASS** | 13/13 packages passed with `-race` |
| Web Typecheck | `npm --prefix web run typecheck` | **PASS** | `tsc --noEmit`, exit `0` |
| Web Test Suite | `npm --prefix web run test` | **PASS** | `75/75` files, `676/676` tests passed in `11.57s` |
| Web Production Build | `npm --prefix web run build` | **PASS** | `150` modules transformed, built in `958ms` |
| Ontology Check | `bizwf ontology check` | **PASS** | `240` files checked, `0` violations |
| Mutation Testing | `bizwf mutate --repo . --json` | **PASS** | `total_mutants: 0`, `survived_mutants: 0` |

### Notable Verification Highlights

- **WASM / CLI Gate #2 Parity (`gate2Parity.test.ts`):** 6/6 tests passed in `11.03s`, confirming payload budget, latency, leak safety, and CLI↔WASM byte parity across corpus scores.
- **CI Self-Heal Stability (`stemExporter.test.ts`):** Full web suite runs cleanly with zero timeouts after byte-for-byte comparison helper optimization on PR #142.

---

## Acceptance Criteria Traceability

- `ALLOWED_LICENSES` permits `"CC-BY-4.0"` while rejecting NC/SA/unrecognized licenses (covered by `soundbankManifest.test.ts` in the `75/75` passing suite).
- `Cc0NoteExpression.forNote` and `SoundFontNoteExpression.forNote` preserve vocal formants (`>= 2400 Hz` default cutoff on Bass C3 `choir-aah`) and scale monotonically with `brightnessPct` and velocity hairpins.
- Default acoustic/choral presets play without artificial `t=0` sine pitch LFOs; explicitly elevated vibrato ramps smoothly from `0`.
- Manifest fetches (`cc0/manifest.json`, `soundfont/manifest.json`) use network-first refresh (`bypassCache: true` / `cache: "no-cache"`) with safe offline/timeout cache fallback while binary audio assets remain cached under versioned URLs.

---

## Closed-Loop Feedback for Next `idea-intake` Cycle

1. **Mutation test coverage gap:** `bizwf mutate --repo . --json` reported `0` configured mutants for this repository. Adding targeted mutation probes for playback license allowlists and manifest cache policies would strengthen future SEiT gates.
2. **Test buffer comparison ergonomics:** The PR #142 timeout in `stemExporter.test.ts` came from Vitest's deep `toEqual` on large `Uint8Array` WAV buffers. Consider promoting the strict byte-equality helper into a shared test utility to prevent similar CI flakiness on future audio epics.
