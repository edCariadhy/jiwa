# 03c. Independent Test Plan & Deterministic Fixtures — `mxl-container-web-import`

> **Epic:** `mxl-container-web-import` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Vertical Slice 1)  
> **Stage:** 3B — QA Agent (Independent Black-Box Test Plan & Fixtures Author)  
> **Upstream Human Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:corpus-mxl-ensemble-support`)  
> **Planned Bounded Domains:** `musicxml-core`, `wasm-bridge`, `web-editor-import`  
> **Black-Box Attestation:** Authored strictly from `02b-epic-prd.md`, `testdata/corpus/manifest.json`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, and `AGENTS.md`. Zero files under `internal/adapters/*`, `(^|/)src/*`, or implementation code were read or written.

---

## 1. Test Strategy & Coverage Summary

Every Acceptance Criterion (`AC-1`–`AC-12`) from `02b-epic-prd.md` is mapped to:
1. **Deterministic Input Payload & Expected Output Fixtures** (byte-reproducible synthetic archives, MusicXML snippets, pinned corpus files with SHA-256 digests, and typed UI/bridge inputs).
2. **Boundary & Invariant Violation Cases** engineered to kill behavioral mutants (off-by-one caps, scalar state leaks, skipped reconciliation, UTF-8 byte mangling, swallowed/uncaught errors, banner conflation).
3. **Exact Verification Oracle Commands** for `SEiT` (`07-working-tool.md`).

| AC | Domain | User Story | Fixture Prefix | Primary Verification Mode |
| :--- | :--- | :--- | :--- | :--- |
| **AC-1** | `musicxml-core` | US-1 | `FX-1.*` | Go unit tests (`pkg/core/musicxml`) |
| **AC-2** | `musicxml-core` | US-2 | `FX-2.*` | Go red-team security suite (`pkg/core/musicxml`) |
| **AC-3** | `musicxml-core` | US-3 | `FX-3.*` | Go span-hygiene & reconciliation tests |
| **AC-4** | `musicxml-core` | US-1, US-3 | `FX-4.*` | Native `jiwa-cli` round-trip corpus suite |
| **AC-5** | `musicxml-core` | US-1, US-2 | `FX-5.*` | `go test -race`, static purity, ontology & frozen-file diff |
| **AC-6** | `wasm-bridge` | US-4 | `FX-6.*` | Go WASM bridge & Vitest binary/OOM tests |
| **AC-7** | `wasm-bridge` | US-4 | `FX-7.*` | `gate2Parity.test.ts` & `gzip -9` budget gate |
| **AC-8** | `web-editor-import` | US-5 | `FX-8.*` | Vitest ISP, purity & `BrowserFileAdapter` tests |
| **AC-9** | `web-editor-import` | US-6 | `FX-9.*` | Vitest banner & reducer independence tests |
| **AC-10** | `web-editor-import` | US-5, US-6 | `FX-10.*` | Playwright E2E `web/e2e/ac21-mxl-import.spec.ts` |
| **AC-11** | `wasm-bridge`, `web-editor-import` | US-4, US-5 | `FX-11.*` | WASM build, Vite build, `?v=<sha256>` hash check |
| **AC-12** | All | All | `FX-12.*` | Local preview + live Pages `goal-verify.sh` & `goal-corpus-oracle.sh` |

---

## 2. Shared Minimal Valid MusicXML Payload (`MIN_SCORE_XML`)

All synthetic `.mxl` container fixtures (`FX-1.*`, `FX-2.*`) embed this minimal valid 1-part, 1-bar, 1-note (C4 quarter, rest-padded or 1/4 time) MusicXML score unless noted otherwise:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>Soprano</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>4</duration>
        <type>whole</type>
      </note>
    </measure>
  </part>
</score-partwise>
```

Expected parsed core properties for `MIN_SCORE_XML`:
- `len(score.Parts) == 1` (`PartName == "Soprano"`)
- `len(score.MeasureMap) == 1`
- Pitched tone count == `1` (C4, duration `4/4` = `1/1`)
- `score.Validate() == nil`
- `warnings == []` (zero warnings)

---

## 3. Acceptance Criteria Test Fixtures (`AC-1` – `AC-12`)

### AC-1: Container & Rootfile Resolution (`musicxml-core`)

**Contract:** `MusicXMLCodec.Import` extracts valid `.mxl` archives via Go stdlib `archive/zip` covering omitted `media-type`, `./` prefix, multi-`<rootfile>` priority, case-insensitive `META-INF/container.xml`, and UTF-8 / UTF-16 LE / UTF-16 BE BOM + charset decoding.

#### Deterministic Input / Expected Output Fixtures

| Fixture ID | ZIP Entries & `META-INF/container.xml` Specification | Rootfile Encoding | Expected Result |
| :--- | :--- | :--- | :--- |
| **`FX-1.1`** | `META-INF/container.xml` with `<rootfile full-path="score.xml"/>` (omitted `media-type`) + `score.xml` (`MIN_SCORE_XML`) | UTF-8 (no BOM) | `err == nil`, 1 part, 1 bar, 1 pitched C4 tone, `Validate() == nil` |
| **`FX-1.2`** | `META-INF/container.xml` with `<rootfile full-path="./score.xml"/>` + `score.xml` (`MIN_SCORE_XML`) | UTF-8 (no BOM) | `err == nil`, `./` stripped safely after segment check, 1 pitched C4 tone |
| **`FX-1.3`** | Multi-`<rootfile>`: (1) `application/pdf` (`score.pdf`), (2) `application/vnd.recordare.musicxml` (`nested.mxl`), (3) `application/vnd.recordare.musicxml+xml` (`real.xml`) + matching entries (`score.pdf` = `%PDF-1.4`, `nested.mxl` = `PK\x03\x04`, `real.xml` = `MIN_SCORE_XML`) | UTF-8 (no BOM) | `err == nil`, selects `real.xml` (priority 1), ignores PDF & nested archive |
| **`FX-1.4`** | Multi-`<rootfile>`: (1) `media-type="application/xml"` (`alt.xml`), (2) `media-type=""` (`main.musicxml`). `alt.xml` has part `"Alt"`, `main.musicxml` has part `"Main"` | UTF-8 (no BOM) | `err == nil`, selects `main.musicxml` (priority 2 beats priority 4: `"Main"`) |
| **`FX-1.5`** | Unique `meta-inf/container.xml` (lowercase) with `<rootfile full-path="Music/Score.XML"/>` + `Music/Score.XML` | UTF-8 (no BOM) | `err == nil`, unique case-insensitive `meta-inf/container.xml` accepted |
| **`FX-1.6`** | `META-INF/container.xml` with UTF-8 BOM (`\xEF\xBB\xBF`) + `score.xml` with UTF-8 BOM (`\xEF\xBB\xBF`) + `MIN_SCORE_XML` | UTF-8 + BOM | `err == nil`, BOM stripped on both `container.xml` and rootfile |
| **`FX-1.7`** | `score.xml` prefixed with UTF-16 LE BOM (`\xFF\xFE`) + UTF-16LE encoded `MIN_SCORE_XML` (`encoding="UTF-16"`) | UTF-16 LE + BOM | `err == nil`, decoded to UTF-8, 1 part, 1 bar, 1 pitched C4 tone |
| **`FX-1.8`** | `score.xml` prefixed with UTF-16 BE BOM (`\xFE\xFF`) + UTF-16BE encoded `MIN_SCORE_XML` (`encoding="UTF-16"`) | UTF-16 BE + BOM | `err == nil`, decoded to UTF-8, 1 part, 1 bar, 1 pitched C4 tone |
| **`FX-1.9`** | `score.xml` declared `encoding="ISO-8859-1"` with Latin-1 byte `\xe9` inside `<part-name>Caf\xe9</part-name>` | ISO-8859-1 | `err == nil`, part name decoded as UTF-8 `"Café"` |
| **`FX-1.10`** | `score.xml` declared `encoding="US-ASCII"` containing pure ASCII `MIN_SCORE_XML` | US-ASCII | `err == nil`, 1 part, 1 bar, 1 pitched C4 tone |

#### Boundary & Invariant Violation Cases (Mutant Killers)
- **`FX-1.B1` (Odd-length UTF-16 BOM):** Rootfile bytes `[]byte{0xFF, 0xFE, '<', 0x00, 'x'}` (odd byte count after BOM) -> MUST return `errors.Is(err, score.ErrUnsupportedMusicXML)` (kills unchecked slice truncation/panic).
- **`FX-1.B2` (Unknown charset):** `<?xml version="1.0" encoding="Shift_JIS"?><score-partwise/>` inside `.mxl` -> MUST return `errors.Is(err, score.ErrUnsupportedMusicXML)` (kills permissive fallback decoder).
- **`FX-1.B3` (Non-XML only manifest):** `<rootfiles>` lists only `application/pdf` and `image/png` -> MUST return `errors.Is(err, score.ErrUnsupportedMusicXML)`.
- **`FX-1.B4` (Priority inversion mutant):** If `FX-1.4` selects `"Alt"` instead of `"Main"`, the 4-tier priority mutant is killed.
- **`FX-1.B5` (Empty `media-type` non-standard extension):** `<rootfile full-path="score.dat"/>` (priority 3) with `MIN_SCORE_XML` contents -> `err == nil`.
- **`FX-1.B6` (Exact `container.xml` boundary):** `META-INF/container.xml` padded with XML comments to exactly `65,536 B` (`64 KiB`) -> `err == nil`; padded to `65,537 B` -> `errors.Is(err, score.ErrUnsupportedMusicXML)`.

#### SEiT Verification Oracle Command
```bash
go test -race -count=1 -v -run 'TestMXL(Container|Rootfile|Encoding|BOM)' ./pkg/core/musicxml/...
```

---

### AC-2: Red-Team Negative ZIP Suite (`musicxml-core`)

**Contract:** All 11 crafted attack classes MUST return `errors.Is(err, score.ErrUnsupportedMusicXML)` with **zero panics** and **zero allocations exceeding `32 MiB`**.

#### Deterministic Input / Expected Output Fixtures (All 11 Attack Classes)

| Fixture ID | Attack Class | Deterministic Construction Recipe | Expected Output |
| :--- | :--- | :--- | :--- |
| **`FX-2.1`** | **Zip bomb (`> 200x` or `> 32 MiB`)** | (a) `score.xml` with `33 MiB` of ASCII whitespace compressed with Deflate; (b) `score.xml` with `400 KiB` of repeated `' '` (`> 200x` ratio against compressed bytes `<= 1.5 KiB`) | `errors.Is(err, score.ErrUnsupportedMusicXML)`, zero panic, RSS bounded |
| **`FX-2.2`** | **Bogus `UncompressedSize64`** | Valid ZIP wrapping `MIN_SCORE_XML` with raw local/central header `UncompressedSize64` patched to (a) `0xFFFFFFFF` (`> 32 MiB`), and (b) `100` bytes while actual inflated stream exceeds `maxMXLRootfileBytes` (or `container.xml` exceeds `64 KiB`) | `errors.Is(err, score.ErrUnsupportedMusicXML)` (kills header-only trust mutant) |
| **`FX-2.3`** | **Zip-Slip (`../escape.xml`)** | (a) ZIP entry named `"../escape.xml"`; (b) `<rootfile full-path="../escape.xml"/>`; (c) `"sub/../../escape.xml"` (segment check MUST run before `path.Clean`) | `errors.Is(err, score.ErrUnsupportedMusicXML)` |
| **`FX-2.4`** | **Absolute / backslash / drive / NUL** | Four sub-cases on both entry name and `full-path`: (a) `"/etc/passwd"`, (b) `"META-INF\\container.xml"`, (c) `"C:score.xml"`, (d) `"score\x00.xml"`, plus (e) control char `"score\x07.xml"` | `errors.Is(err, score.ErrUnsupportedMusicXML)` for every sub-case |
| **`FX-2.5`** | **Duplicate / shadowed paths** | (a) Two entries normalizing to `"score.xml"` (`"score.xml"` and `"./score.xml"`); (b) Two entries colliding case-insensitively on `"META-INF/container.xml"` and `"meta-inf/container.xml"` | `errors.Is(err, score.ErrUnsupportedMusicXML)` |
| **`FX-2.6`** | **Entry count overflow (`129` entries)** | Valid `META-INF/container.xml` + `score.xml` + `127` empty dummy entries (`len(zr.File) == 129`) | `errors.Is(err, score.ErrUnsupportedMusicXML)` (control: `128` entries MUST succeed!) |
| **`FX-2.7`** | **Corrupt / truncated / empty / spanned ZIP** | Four sub-cases: (a) empty payload `[]byte{}`, (b) truncated `PK\x03\x04` header (12 bytes), (c) `PK\x05\x06` + 18 zero bytes (empty ZIP), (d) `PK\x07\x08` + 12 zero bytes (spanned ZIP), (e) unrecognized `PK\x01\x02` | `errors.Is(err, score.ErrUnsupportedMusicXML)` for every sub-case |
| **`FX-2.8`** | **Missing `container.xml` or target entry** | (a) ZIP with only `score.xml` (no `META-INF/container.xml`); (b) `container.xml` references `"missing.xml"` absent from archive | `errors.Is(err, score.ErrUnsupportedMusicXML)` |
| **`FX-2.9`** | **Nested `.mxl` payload** | `container.xml` points to `score.xml` whose bytes are actually another valid `.mxl` starting with `PK\x03\x04` (and second sub-case starting with `PK\x05\x06`) | `errors.Is(err, score.ErrUnsupportedMusicXML)` |
| **`FX-2.10`** | **XXE / DTD entity expansion** | `score.xml` containing `<!DOCTYPE score-partwise [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><score-partwise>&xxe;</score-partwise>` | `errors.Is(err, score.ErrUnsupportedMusicXML)`, zero file read |
| **`FX-2.11`** | **Oversized zip / encrypted / symlink** | (a) `16 MiB + 1 B` (`16,777,217 B`) buffer starting with `PK\x03\x04`; (b) entry with general-purpose bit flag `Flags = 0x1` (encrypted); (c) entry with `SetMode(fs.ModeSymlink | 0o777)` | `errors.Is(err, score.ErrUnsupportedMusicXML)` for all three |

#### Boundary & Invariant Violation Cases (Mutant Killers)
- **`FX-2.B1` (Exact entry count ceiling):** Archive with exactly `128` entries (including `META-INF/container.xml` and `score.xml`) -> MUST succeed (`err == nil`).
- **`FX-2.B2` (Real-world high compression floor):** Archive with `1 KiB`-floor basis compression ratio of `40x` (`18.4 KB -> 736 KB`, matching `mozart-k155-mvt1.mxl` at `38.35x`) -> MUST succeed (`err == nil`), killing an overly strict ratio mutant (e.g., `20x`).
- **`FX-2.B3` (Cumulative total decompressed cap):** `container.xml` (`64 KiB`) + `score.xml` (`32 MiB - 64 KiB + 1 B`) -> total exceeds `32 MiB` -> MUST return `errors.Is(err, score.ErrUnsupportedMusicXML)`.
- **`FX-2.B4` (Zip-Slip before `path.Clean`):** Entry `"a/../../b.xml"` fails even though `path.Clean` does not start with `/`; `"a/../score.xml"` also rejected because `".."` segment is forbidden pre-clean.

#### SEiT Verification Oracle Command
```bash
go test -race -count=1 -v -run 'TestMXLSecurity|TestMXLNegative|TestMXLBounds' ./pkg/core/musicxml/...
```

---

### AC-3: Dangling-Span Prevention & Post-Import Reconciliation (`musicxml-core`)

**Contract:** Dynamics before rests defer to the next pitched note on the **same staff** with zero cross-staff leakage on 2-staff parts; unconsumed trailing-bar dynamics and unclosed wedges emit `WarnUnclosedSpan`; `reconcileImportedSpans` prunes any remaining invalid spans before `Score.Validate()`.

#### Deterministic Input / Expected Output Fixtures

| Fixture ID | Synthetic MusicXML Scenario | Expected Output |
| :--- | :--- | :--- |
| **`FX-3.1`** | 1-staff bar: `<direction><dynamics><f/></dynamics></direction>` -> quarter **rest** -> quarter **C4** -> half **D4** | `err == nil`, `Validate() == nil`, `SpanDynamic` anchored to the **C4** pitched note event ID (NOT the rest), zero `WarnUnclosedSpan` |
| **`FX-3.2`** | 2-staff piano part (`<staves>2</staves>`): `<direction><dynamics><p/></dynamics><staff>2</staff></direction>` -> staff 1 quarter **E5** -> staff 2 quarter **rest** -> staff 2 quarter **C3** | `err == nil`, `Validate() == nil`, `SpanDynamic` has `StaffID` of **staff 2** and anchors to **C3**; **staff 1 E5** has ZERO dynamic attached (kills scalar state leak mutant) |
| **`FX-3.3`** | 1-staff bar: `<direction><dynamics><ff/></dynamics></direction>` -> whole **rest** (no subsequent pitched note in measure) | `err == nil`, `Validate() == nil`, zero `SpanDynamic` created, emits `Warning{Code: WarnUnclosedSpan, MeasureNumber: 1, Element: "dynamic"}` |
| **`FX-3.4`** | 2-staff part: wedge `crescendo` starts on staff 1 before a rest, then pitched notes follow on staff 2 and staff 1 in bar 2 with `stop` on staff 1 | Wedge stays scoped to staff 1 across bar boundary, starts on staff 1's first pitched note, stops on staff 1's pitched note; zero cross-staff leak |
| **`FX-3.5`** | Unclosed wedge `diminuendo` started on pitched note in final measure with no `stop` before end-of-part | `err == nil`, `Validate() == nil`, unclosed wedge dropped, emits `Warning{Code: WarnUnclosedSpan, Element: "wedge"}` |
| **`FX-3.6`** | Reconciled invalid spans (synthesized or crafted XML triggering): duplicate `(StaffID, StartEventID)` dynamic, overlapping hairpins on same staff, reversed/unpitched slur, and dangling tie continuation | `err == nil`, `Validate() == nil`, offending spans pruned, surviving tie continuation has lyrics stripped, each dropped span appends `WarnUnclosedSpan` with `Element: string(sp.Kind)` |

#### Boundary & Invariant Violation Cases (Mutant Killers)
- **`FX-3.B1` (Rest-clobbers-lastEmittedID mutant):** Bar has pitched `C4` -> wedge `start` -> `rest` -> wedge `stop` -> `D4`. Wait: `rest` MUST NOT overwrite `lastEmittedIDByStaff[sIdx]` or consume `pendingWedgeStopByStaff[sIdx]`. Resulting `SpanHairpin` endpoints MUST both be pitched notes on that staff and pass `Validate()`.
- **`FX-3.B2` (Deterministic warning ordering):** Run import twice on a score producing multiple `WarnUnclosedSpan` warnings across parts/measures; warning slice order MUST be byte-identical across runs (sorted via `sortWarnings`).
- **`FX-3.B3` (No over-suppression of Slice 2–8 warnings):** Score containing `<grace/>` or `<repeat/>` still emits `WarnUnsupportedElement` alongside valid span reconciliation.

#### SEiT Verification Oracle Command
```bash
go test -race -count=1 -v -run 'Test.*Span|TestReconcile|TestDynamicBeforeRest|TestCrossStaff' ./pkg/core/musicxml/...
```

---

### AC-4: Corpus `.mxl` End-to-End Suite (`musicxml-core` + `cmd/jiwa-cli`)

**Contract:** Every `.mxl` file below MUST pass `import-xml -> validate -> compile-playback -> export-xml -> re-import` via `jiwa-cli` with exact part count, exact bar count, `>= 98%` pitched tone retention, and `>= 1` playback event.

#### Pinned Corpus Fixtures (from `testdata/corpus/manifest.json`)

| Fixture ID | Corpus ID | Path | Bytes | SHA-256 |
| :--- | :--- | :--- | ---: | :--- |
| **`FX-4.1`** | `bach-bwv1.6` | `testdata/corpus/choral/bach-bwv1.6.mxl` | `7,187` | `54915cba7b1dd0e2a10e973d2365c0342e1ed3616ca28b5e54fd6c5c2c20c6d4` |
| **`FX-4.2`** | `chorale-with-parallels` | `testdata/corpus/choral/chorale-with-parallels.mxl` | `2,058` | `e09dd15f83d9dcdeda64413753f4f1f8c63c29526afabeb8f715f1526ce064f6` |
| **`FX-4.3`** | `monteverdi-madrigal-3-1` | `testdata/corpus/choral/monteverdi-madrigal-3-1.mxl` | `23,408` | `d4f7bb23242f3a0992d56ab56c4baf803cbd431cadc6af40ef04ace2337af94a` |
| **`FX-4.4`** | `mozart-k155-mvt1` | `testdata/corpus/chamber/mozart-k155-mvt1.mxl` | `18,428` | `5cf25b53e4cea60bcd7e7a7f32f8226c7b43b4bf25550bd782d21ac10c056941` |
| **`FX-4.5`** | `mozart-k458-mvt2` | `testdata/corpus/chamber/mozart-k458-mvt2.mxl` | `8,935` | `e9fe6f5487a287aa25112914e285adbd0e15af231e8795695b72365ee4c2adac` |
| **`FX-4.6`** | `schumann-op41no1-mvt2` | `testdata/corpus/chamber/schumann-op41no1-mvt2.mxl` | `14,163` | `24729d8380f43fdc5f53a44af49dd0d5f23f1b76958fa0f0ac53d31165cce1a2` |
| **`FX-4.7`** | `verdi-la-donna-e-mobile` | `testdata/corpus/ensemble/verdi-la-donna-e-mobile.mxl` | `7,842` | `5e7ebb833c29d4ac7f194e0b0f6f3437d413532882b601cfdd1be5224158b026` |
| **`FX-4.8`** | `joplin-maple-leaf-rag` | `testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl` | `21,974` | `5fe979be991095d18bb9ee3394bf70d26237e37903ab7e751ee32e30b8e6460a` |

#### Expected Output Assertions (Per Score)
1. `jiwa-cli import-xml <path>`: exit `0`, JSON `ok == true`, `len(parts) >= 1`, `len(measureMap) >= 1`, `tones >= 1`.
2. `jiwa-cli validate -`: exit `0`, JSON `ok == true`.
3. `jiwa-cli compile-playback -`: exit `0`, `len(events) >= 1`.
4. `jiwa-cli export-xml -`: exit `0`, stdout contains `<score-partwise`.
5. `jiwa-cli import-xml -` (re-import of exported XML): exit `0`, `ok == true`, `rt_parts == orig_parts`, `rt_bars == orig_bars`, `rt_tones * 100 >= orig_tones * 98`.

#### Boundary / Scope Cases
- **`FX-4.B1` (Binary stdin pipe):** `cat testdata/corpus/choral/bach-bwv1.6.mxl | jiwa-cli import-xml -` produces identical JSON to file-path invocation (zero UTF-8 mangling on stdin).
- **`FX-4.B2` (Deferred Slice 2 scores remain un-masked):** `weber-concertino-clarinet.mxl`, `handel-lascia-chio-pianga.mxl`, and `schumann-dichterliebe-no2.xml` are NOT suppressed via hacks in `NormalizeGaps`.

#### SEiT Verification Oracle Command
```bash
go build -o /tmp/jiwa-cli-qa ./cmd/jiwa-cli && python3 - <<'PY'
import json, subprocess
scores = [
  "testdata/corpus/choral/bach-bwv1.6.mxl",
  "testdata/corpus/choral/chorale-with-parallels.mxl",
  "testdata/corpus/choral/monteverdi-madrigal-3-1.mxl",
  "testdata/corpus/chamber/mozart-k155-mvt1.mxl",
  "testdata/corpus/chamber/mozart-k458-mvt2.mxl",
  "testdata/corpus/chamber/schumann-op41no1-mvt2.mxl",
  "testdata/corpus/ensemble/verdi-la-donna-e-mobile.mxl",
  "testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl",
]
def tones(s):
  n = 0
  for p in s.get("parts") or []:
    for st in p.get("staves") or []:
      for m in st.get("measures") or []:
        for v in m.get("voices") or []:
          for e in v.get("events") or []:
            if e.get("kind") in ("note", "chord"):
              ps = e.get("pitches") or []
              n += len(ps) if ps else (1 if e.get("pitch") else 0)
  return n
for p in scores:
  imp = json.loads(subprocess.check_output(["/tmp/jiwa-cli-qa", "import-xml", p]))
  assert imp["ok"], p
  s = imp["score"]
  sb = json.dumps(s).encode()
  assert json.loads(subprocess.check_output(["/tmp/jiwa-cli-qa", "validate", "-"], input=sb))["ok"], p
  pb = json.loads(subprocess.check_output(["/tmp/jiwa-cli-qa", "compile-playback", "-"], input=sb))
  assert len(pb["events"]) >= 1, p
  xml = subprocess.check_output(["/tmp/jiwa-cli-qa", "export-xml", "-"], input=sb)
  assert b"<score-partwise" in xml, p
  rt = json.loads(subprocess.check_output(["/tmp/jiwa-cli-qa", "import-xml", "-"], input=xml))
  assert rt["ok"] and len(rt["score"]["parts"]) == len(s["parts"]) and len(rt["score"]["measureMap"]) == len(s["measureMap"])
  assert tones(rt["score"]) * 100 >= tones(s) * 98, (p, tones(rt["score"]), tones(s))
  print("OK", p, len(s["parts"]), len(s["measureMap"]), tones(s))
PY
rm -f /tmp/jiwa-cli-qa
```

---

### AC-5: Core Purity, Rational Invariants & Frozen Files (`musicxml-core`)

**Contract:** `pkg/core/musicxml` uses Go stdlib only (`INV-MUSICXML-PURE`), zero `float32`/`float64` (`INV-RATIONAL-BEATS-MUSICXML`), `XMLCodec <= 2` methods, `go test -race -count=1 ./...` and `bizwf ontology check` pass, and zero frozen files are modified.

#### Deterministic Checks & Expected Output

| Fixture ID | Check | Expected Output |
| :--- | :--- | :--- |
| **`FX-5.1`** | Race-enabled Go test suite | `go test -race -count=1 ./...` exits `0` |
| **`FX-5.2`** | Ontology check | `bizwf ontology check` exits `0` with zero invariant violations |
| **`FX-5.3`** | Frozen-file immutability | `git diff --name-only` contains zero matches for `docs/ontology.cue`, `testdata/corpus/`, `scripts/goal-corpus-oracle.sh`, `scripts/goal-verify.sh`, `pkg/core/score/span.go` |
| **`FX-5.4`** | No floats in `pkg/core/musicxml` | AST/grep scan finds zero `float32`/`float64` tokens in non-test `.go` files under `pkg/core/musicxml` |

#### SEiT Verification Oracle Command
```bash
go test -race -count=1 ./... && bizwf ontology check && \
  test -z "$(git diff --name-only -- docs/ontology.cue testdata/corpus scripts/goal-corpus-oracle.sh scripts/goal-verify.sh pkg/core/score/span.go)" && \
  ! grep -rnE '\bfloat(32|64)\b' --include='*.go' --exclude='*_test.go' pkg/core/musicxml/
```

---

### AC-6: WASM Binary Transport & OOM Guard (`wasm-bridge`)

**Contract:** `__jiwaCore.importMusicXml` accepts both `string` and `Uint8Array`, validates `byteLength` (`1..32 MiB`) **before** allocating Go memory, copies raw bytes via `js.CopyBytesToGo`, and rejects invalid/oversized payloads with `ErrUnsupportedMusicXML` without trapping WASM or poisoning subsequent calls.

#### Deterministic Input / Expected Output Fixtures

| Fixture ID | Input to `importMusicXml(arg)` | Expected Result |
| :--- | :--- | :--- |
| **`FX-6.1`** | `Uint8Array` of `bach-bwv1.6.mxl` (`7,187 B`, containing bytes `>= 0x80` and `0x00`) | JSON `{ ok: true, score: ... }`, zero byte corruption |
| **`FX-6.2`** | `string` containing `MIN_SCORE_XML` (backward compatibility) | JSON `{ ok: true, score: ... }`, 1 part, 1 bar, 1 C4 tone |
| **`FX-6.3`** | Empty `new Uint8Array(0)` | JSON `{ ok: false, error: ... }` matching `ErrUnsupportedMusicXML`, WASM still alive |
| **`FX-6.4`** | Oversized `Uint8Array` (`byteLength = 32 * 1024 * 1024 + 1` = `33,554,433 B`) | JSON `{ ok: false, error: ... }` matching `ErrUnsupportedMusicXML`, rejected before Go slice allocation (no OOM trap) |
| **`FX-6.5`** | Invalid argument types: `null`, `undefined`, `42`, `{}` | JSON `{ ok: false, error: ... }` matching `ErrUnsupportedMusicXML`, no panic |
| **`FX-6.6`** | Corrupt bytes `new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00, 0xfe])` immediately followed by `FX-6.1` | First call returns `ok: false` (`ErrUnsupportedMusicXML`); second call returns `ok: true` with exact `bach-bwv1.6` score (proves no poisoned global state) |
| **`FX-6.7`** | `string` with `length > 32 MiB` | Rejected with `ErrUnsupportedMusicXML` before `.String()` copy |

#### SEiT Verification Oracle Command
```bash
go test -race -count=1 ./cmd/jiwa-wasm/... && (cd web && npx vitest run src/core-client/__tests__/gate2Parity.test.ts)
```

---

### AC-7: CLI-WASM `.mxl` Byte Parity & Payload Budget (`wasm-bridge`)

**Contract:** `gzip -9 web/public/jiwa-core.wasm` is strictly `< 2,621,440 B` (`2.5 MB`). `gate2Parity.test.ts` (preserving the `60_000ms` `beforeAll` hook timeout) asserts byte-identical parity between native `jiwa-cli` and `WasmScoreCoreClient.importMusicXml(Uint8Array)` on `bach-bwv1.6.mxl` and `mozart-k155-mvt1.mxl`.

#### Deterministic Fixtures & Assertions

| Fixture ID | Check | Expected Output |
| :--- | :--- | :--- |
| **`FX-7.1`** | `gzip -9 -c web/public/jiwa-core.wasm \| wc -c` | Strictly `< 2621440` bytes (`2.5 MB`) |
| **`FX-7.2`** | Binary parity on `bach-bwv1.6.mxl` (`7,187 B`) | Byte-identical `score`, `warnings`, `exportJson`, `compilePlayback`, `lint`, `exportMusicXml`, `encodeRehearsalLink` between CLI and WASM |
| **`FX-7.3`** | Binary parity on `mozart-k155-mvt1.mxl` (`18,428 B`) | Byte-identical `score`, `warnings`, `exportJson`, `compilePlayback`, `lint`, `exportMusicXml`, `encodeRehearsalLink` between CLI and WASM |
| **`FX-7.4`** | Timeout guard check | `beforeAll` timeout in `web/src/core-client/__tests__/gate2Parity.test.ts` remains `>= 60_000` |

#### SEiT Verification Oracle Command
```bash
test "$(gzip -9 -c web/public/jiwa-core.wasm | wc -c)" -lt 2621440 && \
  (cd web && npx vitest run src/core-client/__tests__/gate2Parity.test.ts)
```

---

### AC-8: ISP-Safe Binary File Picker (`web-editor-import`)

**Contract:** `web/src/editor/domain/ports.ts` keeps **exactly `15` interfaces** and **`<= 4` methods per interface**. `BrowserFileAdapter.pickBinaryFile` returns raw `{ name, size, bytes: Uint8Array }`, resolves `null` on cancel/focus fallback, and rejects `0 B` or oversized files before calling `file.arrayBuffer()`.

#### Deterministic Fixtures & Assertions

| Fixture ID | Scenario | Expected Output |
| :--- | :--- | :--- |
| **`FX-8.1`** | Static port audit (`valueObjects.test.ts` + `domainPurity.test.ts`) | `15` interfaces, every interface `<= 4` methods, `editorSession.ts < 500` LOC |
| **`FX-8.2`** | Valid binary file containing `[0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]` named `test.mxl` (`size: 6`) | `pickBinaryFile` resolves `{ name: "test.mxl", size: 6, bytes }` where `Array.from(bytes)` equals `[0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]` (zero `U+FFFD` replacement) |
| **`FX-8.3`** | Dialog cancel (`cancel` event dispatched on `<input type="file">`) | Resolves `null` cleanly (no hanging Promise) |
| **`FX-8.4`** | Browser without `cancel` event (`window.focus` fires with empty `input.files`) | Resolves `null` after `300ms` fallback (no hanging Promise) |
| **`FX-8.5`** | Empty file (`size: 0`, `empty.mxl`) | Rejects with typed error BEFORE `file.arrayBuffer()` is called (spy call count == `0`) |
| **`FX-8.6`** | Oversized `.mxl` (`size: 16 * 1024 * 1024 + 1`) & oversized `.musicxml` (`size: 32 * 1024 * 1024 + 1`) | Rejects with typed error BEFORE `file.arrayBuffer()` is called (spy call count == `0`) |
| **`FX-8.7`** | Invalid UTF-8 bytes passed through `PickAndLoadJson` | `TextDecoder("utf-8", { fatal: true })` throws -> dispatches `DispatchFailed` |

#### SEiT Verification Oracle Command
```bash
(cd web && npx vitest run src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/adapters/__tests__/browserFileAdapter.test.ts)
```

---

### AC-9: Fatal Error Banner vs. Non-Fatal Warning Banner Split (`web-editor-import`)

**Contract:** `ImportErrorBannerView` (`data-testid="import-error-banner"`, `role="alert"`) renders **only** `snap.errorBanner`. `ImportWarningBannerView` (`data-testid="import-warning-banner"`, `role="status"`) renders **only** `snap.warnings`. `DismissError` and `DismissWarnings` are independent.

#### Deterministic State Transitions & Assertions

| Fixture ID | Initial State / Action Sequence | Expected DOM & Session State |
| :--- | :--- | :--- |
| **`FX-9.1`** | `errorBanner: null`, `warnings: []` | Both `import-error-banner` and `import-warning-banner` are hidden |
| **`FX-9.2`** | `errorBanner: null`, `warnings: [w1, w2]` (valid `.mxl` with warnings) | `import-error-banner` is **hidden**; `import-warning-banner` (`role="status"`) is **visible** containing `"2"` and `w1.message` |
| **`FX-9.3`** | `errorBanner: "Unsupported MusicXML"`, `warnings: []` | `import-error-banner` (`role="alert"`) is **visible** with message; `import-warning-banner` is **hidden** |
| **`FX-9.4`** | Both `errorBanner` and `warnings` non-empty -> dispatch `{ type: "DismissError" }` | `errorBanner` becomes `null`, `overflowActive` becomes `false`; `warnings` **remains intact** |
| **`FX-9.5`** | Both `errorBanner` and `warnings` non-empty -> dispatch `{ type: "DismissWarnings" }` (or click `data-testid="dismiss-warnings-btn"`) | `warnings` becomes `[]`; `errorBanner` **remains intact** |
| **`FX-9.6`** | Prior `errorBanner` active -> `DispatchSucceeded` (`origin: "load"`, `warnings: [w1]`) | `errorBanner` cleared to `null`; `warnings` replaced with `[w1]` |
| **`FX-9.7`** | Prior `warnings: [w1]` -> `BootSucceeded` | `warnings` cleared to `[]` |
| **`FX-9.8`** | `engraver.render()` throws `EngraverError` | Caught in `EditorShell.executeRender`, surfaced in `errorBanner` (no uncaught `pageerror`) |

#### SEiT Verification Oracle Command
```bash
(cd web && npx vitest run src/editor/)
```

---

### AC-10: Local Offline `.mxl` E2E (`web/e2e/ac21-mxl-import.spec.ts`)

**Contract:** End-to-end Chromium tests verify real file chooser upload for `bach-bwv1.6.mxl`, `mozart-k155-mvt1.mxl` (menu AND empty-state button), and negative corrupt/empty/oversized `.mxl` files, with `< 4,000 ms` render latency and zero uncaught console/page errors.

#### Deterministic Scenarios & Assertions

| Fixture ID | E2E User Action | Expected Browser State |
| :--- | :--- | :--- |
| **`FX-10.1`** | Reset to `New: Single Melody` -> click `jiwa ▾` -> `Import .musicxml / .mxl…` (`data-testid="import-musicxml-btn"`) -> upload `testdata/corpus/choral/bach-bwv1.6.mxl` | `>= 20` `.jiwa-page svg g.note` with positive `boundingBox` (`width > 0 && height > 0`) in `< 4,000 ms`; `import-error-banner` hidden; `import-warning-banner` hidden; `0` console/page errors |
| **`FX-10.2`** | Reset to `New: Single Melody` -> click `jiwa ▾` -> `Import .musicxml / .mxl…` -> upload `testdata/corpus/chamber/mozart-k155-mvt1.mxl` | `>= 20` valid `g.note` elements in `< 4,000 ms`; `import-error-banner` hidden; `import-warning-banner` visible; clicking `data-testid="dismiss-warnings-btn"` hides `import-warning-banner`; `0` console/page errors |
| **`FX-10.3`** | From empty state -> click `Import .musicxml / .mxl` (`data-testid="empty-import-musicxml-btn"`) -> upload `testdata/corpus/chamber/mozart-k155-mvt1.mxl` | `>= 20` valid `g.note` elements in `< 4,000 ms`; `import-error-banner` hidden; `import-warning-banner` visible; `0` console/page errors |
| **`FX-10.4`** | With `bach-bwv1.6.mxl` active -> upload (a) corrupt `PK\x03\x04\xff\x00`, (b) `0 B` empty `.mxl`, (c) `16 MiB + 1 B` `.mxl` | `import-error-banner` visible for each; active score's `g.note` elements remain rendered; `0` uncaught `pageerror` or console errors |
| **`FX-10.5`** | Inspect `<input type="file">` `accept` attribute | Includes `.mxl`, `.musicxml`, `.xml`, `application/vnd.recordare.musicxml`, `application/vnd.recordare.musicxml+xml`, `application/xml`, `text/xml` |

#### SEiT Verification Oracle Command
```bash
(cd web && npx playwright test e2e/ac21-mxl-import.spec.ts)
```

---

### AC-11: Cache-Busted WASM Bundle (`wasm-bridge`, `web-editor-import`)

**Contract:** Rebuilt `web/public/jiwa-core.wasm` compiles cleanly, `npm run typecheck && npm test && npm run build` passes with zero errors, and built assets carry updated `?v=<sha256>` cache-busting query parameters matching the built `.wasm` SHA-256 prefix.

#### SEiT Verification Oracle Command
```bash
GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm && \
  (cd web && npm run typecheck && npm test && npm run build) && \
  grep -rnE 'jiwa-core\.wasm\?v=[0-9a-f]{8,}' web/dist/
```

---

### AC-12: Goal Oracle & Live Pages Gate (All Domains)

**Contract:** Both local preview (`JIWA_PAGES_URL=http://127.0.0.1:4173`) and post-deploy live GitHub Pages (`https://edcariadhy.github.io/jiwa/`) pass `./scripts/goal-verify.sh` and `./scripts/goal-corpus-oracle.sh` with `pillar:mxl-web` passing, `BIZWF_ORACLE_METRIC > 4.17%`, and zero console, page, or HTTP `>= 400` errors.

#### Expected Oracle Output
- `goal-verify.sh` stdout contains `VERIFY_GH_PAGES_OK` and exits `0`.
- `goal-corpus-oracle.sh` stdout does **not** contain `[FAIL] pillar:mxl-web`.
- `BIZWF_ORACLE_METRIC` strictly exceeds `4.17` (baseline `1/24` checks).
- Newly unblocked `.mxl` corpus scores (`FX-4.1`–`FX-4.8`) do not appear in `[FAIL] ...` lines (except any legitimately failing Slice 2+ fidelity warnings explicitly outside Slice 1 scope — recorded faithfully in `07-working-tool.md`).

#### SEiT Verification Oracle Commands
```bash
# Pre-merge (local vite preview on 127.0.0.1:4173)
(cd web && npx vite preview --host 127.0.0.1 --port 4173 &)
PREVIEW_PID=$!
sleep 2
JIWA_PAGES_URL=http://127.0.0.1:4173 ./scripts/goal-verify.sh
JIWA_PAGES_URL=http://127.0.0.1:4173 ./scripts/goal-corpus-oracle.sh || true
kill "$PREVIEW_PID"

# Post-deploy (live GitHub Pages)
./scripts/goal-verify.sh
./scripts/goal-corpus-oracle.sh || true
```

*(Note: `goal-corpus-oracle.sh` exits non-zero until all 8 pillars / 90% of corpus scores are complete in later slices; `SEiT` verifies exit `0` on `goal-verify.sh`, `[FAIL] pillar:mxl-web` absent, and `BIZWF_ORACLE_METRIC > 4.17`.)*

---

## 4. Behavioral Mutation-Killing Matrix

| Potential Bug / Mutant | Fixture That Kills It |
| :--- | :--- |
| Trusts `f.UncompressedSize64` header without `io.LimitReader` | `FX-2.2` |
| Runs `path.Clean` before rejecting `".."` segments | `FX-2.3`, `FX-2.4`, `FX-2.B4` |
| Allows `129` entries or blocks `128` entries (off-by-one) | `FX-2.6`, `FX-2.B1` |
| Sets compression ratio too low (breaks `38.35x` Mozart) or omits ratio check | `FX-2.B2`, `FX-2.1` |
| Omits `Uint8Array` `byteLength` check before Go allocation (OOM DoS) | `FX-6.4` |
| Decodes `.mxl` bytes as UTF-8 string anywhere in browser/bridge | `FX-6.1`, `FX-8.2` |
| Consumes `pendingDyn` / `pendingWedgeStart` on rest instead of next pitched note | `FX-3.1` |
| Uses scalar `pendingDyn` shared across both staves of piano part | `FX-3.2`, `FX-3.4` |
| Silently drops unconsumed trailing dynamic / wedge without `WarnUnclosedSpan` | `FX-3.3`, `FX-3.5` |
| Leaves `snap.warnings` rendered inside `import-error-banner` | `FX-9.2`, `FX-10.2` |
| `DismissError` wipes `warnings` or `DismissWarnings` wipes `errorBanner` | `FX-9.4`, `FX-9.5` |
| Calls `file.arrayBuffer()` before rejecting `0 B` / oversized file | `FX-8.5`, `FX-8.6` |
| Unresolved Promise on file-picker cancel | `FX-8.3`, `FX-8.4` |
| Missing `?v=<sha256>` cache-buster on `jiwa-core.wasm` | `FX-11` |
| Corrupt import leaves WASM poisoned or clears active score | `FX-6.6`, `FX-10.4` |

---

## 5. Black-Box Independence Attestation

- **Allowed Inputs Read:**
  - `docs/epics/mxl-container-web-import/02b-epic-prd.md` (human-approved)
  - `testdata/corpus/manifest.json` (frozen corpus manifest)
  - `scripts/goal-corpus-oracle.sh` (frozen oracle specification)
  - `scripts/goal-verify.sh` (frozen verification specification)
  - `AGENTS.md` (repository engineering rules)
- **Forbidden Paths Touched:** **None** (`internal/adapters/*`, `(^|/)src/*`, and SWE implementation files were neither read nor written).
