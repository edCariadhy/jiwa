# jiwa Offline Public-Domain Corpus (`testdata/corpus`)

This directory holds 16 curated, offline public-domain MusicXML fixtures (14 compressed `.mxl` containers + 2 uncompressed `.xml` scores, ~431 KB total) used by the deterministic Tier-1 oracle (`scripts/goal-corpus-oracle.sh`) to measure real-world choral, chamber, wind/transposing ensemble, Lieder, and keyboard support in `jiwa`.

## Provenance & License

- **Compositions:** Public Domain.
- **Encodings:** Sourced from the [`cuthbertLab/music21`](https://github.com/cuthbertLab/music21) corpus (`master/music21/corpus/`), redistributed under the BSD-3-Clause license.
- **Integrity:** Every file's source URL, byte size, format, and SHA-256 digest is recorded in [`manifest.json`](./manifest.json).

## Categories

| Category | Style Analogue | Count | Formats |
| --- | --- | ---: | --- |
| `choral` | CPDL (Bach chorales, Monteverdi madrigal, voice-leading fixture) | 5 | 5 `.mxl` |
| `chamber` | OpenScore / IMSLP / KernScores (string quartets, Baroque trio sonata) | 5 | 4 `.mxl`, 1 `.xml` |
| `ensemble` | IMSLP / PDMX / Orchestra (clarinet concertino, vocal-instrumental arias) | 3 | 3 `.mxl` |
| `keyboard-vocal` | OpenScore Lieder / Mutopia (art song, grand-staff piano) | 3 | 2 `.mxl`, 1 `.xml` |
| **Total** | | **16** | **14 `.mxl`, 2 `.xml`** |

Do not modify or remove files in this directory during goal execution; they are frozen oracle inputs.
