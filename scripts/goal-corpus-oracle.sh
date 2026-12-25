#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

CLI="$WORK_DIR/jiwa-cli"
WASM="$WORK_DIR/jiwa-core.wasm"

# Build native CLI once for fast deterministic corpus evaluation.
go build -o "$CLI" ./cmd/jiwa-cli

python3 - "$CLI" "$WASM" "$REPO_ROOT" <<'EOF'
from fractions import Fraction
import glob
import json
import os
import re
import subprocess
import sys

cli_path, wasm_path, repo_root = sys.argv[1], sys.argv[2], sys.argv[3]
manifest_path = os.path.join(repo_root, "testdata", "corpus", "manifest.json")

with open(manifest_path, "r", encoding="utf-8") as f:
    manifest = json.load(f)

scores = manifest["scores"]
total_scores = len(scores)
passed_scores = 0
score_passed_ids = set()
score_metrics = {}
score_warnings_by_id = {}
failures = []

FORBIDDEN_WARNING_CODES = {"WarnChordTruncated", "WarnExtraVoiceDropped"}
FORBIDDEN_UNSUPPORTED_ELEMENTS = {
    "grace", "repeat", "ending", "articulations", "ornaments",
    "fermata", "time-modification", "tuplet", "pedal",
    "octave-shift", "harmony", "metronome",
}


def short_err(raw: bytes, fallback: str) -> str:
    txt = raw.decode("utf-8", errors="replace").strip().replace("\n", " ")
    if not txt:
        txt = fallback
    if len(txt) > 110:
        txt = txt[:107] + "..."
    return txt


def parse_frac(val):
    if isinstance(val, dict) and "num" in val and "den" in val:
        den = int(val["den"])
        return Fraction(int(val["num"]), den) if den else Fraction(0)
    if isinstance(val, str) and "/" in val:
        n, d = val.split("/", 1)
        return Fraction(int(n), int(d))
    return Fraction(0)


def count_pitched_tones(score_obj: dict) -> int:
    total = 0
    for part in score_obj.get("parts") or []:
        for staff in part.get("staves") or []:
            for measure in staff.get("measures") or []:
                for voice in measure.get("voices") or []:
                    for ev in voice.get("events") or []:
                        kind = ev.get("kind")
                        if kind in ("note", "chord"):
                            pitches = ev.get("pitches") or []
                            if pitches:
                                total += len(pitches)
                            elif ev.get("pitch"):
                                total += 1
    return total


def written_duration_sum(score_obj: dict) -> Fraction:
    total = Fraction(0)
    active_ts = (4, 4)
    for idx, mm in enumerate(score_obj.get("measureMap") or []):
        ts = mm.get("timeSignature")
        if isinstance(ts, dict) and ts.get("beats") and ts.get("beatType"):
            active_ts = (int(ts["beats"]), int(ts["beatType"]))
        co = mm.get("capacityOverride")
        if idx == 0 and co is not None:
            total += parse_frac(co)
        else:
            total += Fraction(active_ts[0], active_ts[1])
    return total


def max_simultaneous_on_staff(pb_res: dict) -> int:
    counts = {}
    for ev in pb_res.get("events") or []:
        key = (ev.get("staffId", ""), str(parse_frac(ev.get("startBeat"))))
        counts[key] = counts.get(key, 0) + 1
    return max(counts.values(), default=0)


# --- Part A: 16 Corpus Scores (Lossless End-to-End Fidelity) ---
for entry in scores:
    cid = entry["id"]
    path = os.path.join(repo_root, entry["path"])

    # (a) Import
    imp = subprocess.run([cli_path, "import-xml", path], capture_output=True, timeout=15)
    if imp.returncode != 0:
        failures.append(f"[FAIL] {cid} (import): {short_err(imp.stderr, f'exit {imp.returncode}')}")
        continue
    try:
        imp_res = json.loads(imp.stdout)
    except json.JSONDecodeError as exc:
        failures.append(f"[FAIL] {cid} (import): invalid JSON ({exc})")
        continue
    score_obj = imp_res.get("score")
    if not imp_res.get("ok") or not isinstance(score_obj, dict):
        failures.append(f"[FAIL] {cid} (import): ok={imp_res.get('ok')} missing score")
        continue
    parts = score_obj.get("parts") or []
    mmap = score_obj.get("measureMap") or []
    tones = count_pitched_tones(score_obj)
    if len(parts) < 1 or len(mmap) < 1 or tones < 1:
        failures.append(f"[FAIL] {cid} (import): empty score (parts={len(parts)}, bars={len(mmap)}, tones={tones})")
        continue

    warnings = imp_res.get("warnings") or []
    score_warnings_by_id[cid] = warnings
    bad_warn = None
    for w in warnings:
        code = w.get("code", "")
        elem = (w.get("element") or "").lower()
        if code in FORBIDDEN_WARNING_CODES:
            bad_warn = f"{code}({elem})"
            break
        if code == "WarnUnsupportedElement" and elem in FORBIDDEN_UNSUPPORTED_ELEMENTS:
            bad_warn = f"{code}:{elem}"
            break
    if bad_warn:
        failures.append(f"[FAIL] {cid} (fidelity): disallowed warning {bad_warn}")
        continue

    score_bytes = json.dumps(score_obj).encode("utf-8")

    # (b) Validate
    val = subprocess.run([cli_path, "validate", "-"], input=score_bytes, capture_output=True, timeout=15)
    if val.returncode != 0:
        failures.append(f"[FAIL] {cid} (validate): {short_err(val.stderr, f'exit {val.returncode}')}")
        continue
    try:
        val_res = json.loads(val.stdout)
    except json.JSONDecodeError as exc:
        failures.append(f"[FAIL] {cid} (validate): invalid JSON ({exc})")
        continue
    if not val_res.get("ok"):
        failures.append(f"[FAIL] {cid} (validate): ok={val_res.get('ok')}")
        continue

    # (c) Compile playback
    pb = subprocess.run([cli_path, "compile-playback", "-"], input=score_bytes, capture_output=True, timeout=15)
    if pb.returncode != 0:
        failures.append(f"[FAIL] {cid} (playback): {short_err(pb.stderr, f'exit {pb.returncode}')}")
        continue
    try:
        pb_res = json.loads(pb.stdout)
    except json.JSONDecodeError as exc:
        failures.append(f"[FAIL] {cid} (playback): invalid JSON ({exc})")
        continue
    if len(pb_res.get("events") or []) < 1:
        failures.append(f"[FAIL] {cid} (playback): zero playback events")
        continue

    # (d) Export + Round-trip re-import
    exp = subprocess.run([cli_path, "export-xml", "-"], input=score_bytes, capture_output=True, timeout=15)
    if exp.returncode != 0 or b"<score-partwise" not in exp.stdout:
        failures.append(f"[FAIL] {cid} (export): {short_err(exp.stderr, 'missing <score-partwise')}")
        continue
    rt = subprocess.run([cli_path, "import-xml", "-"], input=exp.stdout, capture_output=True, timeout=15)
    if rt.returncode != 0:
        failures.append(f"[FAIL] {cid} (roundtrip): {short_err(rt.stderr, f'exit {rt.returncode}')}")
        continue
    try:
        rt_res = json.loads(rt.stdout)
    except json.JSONDecodeError as exc:
        failures.append(f"[FAIL] {cid} (roundtrip): invalid JSON ({exc})")
        continue
    rt_score = rt_res.get("score") or {}
    rt_tones = count_pitched_tones(rt_score)
    if (
        not rt_res.get("ok")
        or len(rt_score.get("parts") or []) != len(parts)
        or len(rt_score.get("measureMap") or []) != len(mmap)
        or rt_tones * 100 < tones * 98
    ):
        failures.append(
            f"[FAIL] {cid} (roundtrip): parts {len(rt_score.get('parts') or [])}!={len(parts)}, "
            f"bars {len(rt_score.get('measureMap') or [])}!={len(mmap)}, tones {rt_tones}/{tones}"
        )
        continue

    passed_scores += 1
    score_passed_ids.add(cid)
    score_metrics[cid] = {
        "max_simul_staff": max_simultaneous_on_staff(pb_res),
        "total_dur": parse_frac(pb_res.get("totalDurationBeat")),
        "written_dur": written_duration_sum(score_obj),
    }


def read_text(rel: str) -> str:
    full = os.path.join(repo_root, rel)
    try:
        with open(full, "r", encoding="utf-8") as fh:
            return fh.read()
    except OSError:
        return ""


def has_warning_elem(cid: str, codes: set, elems: set) -> bool:
    for w in score_warnings_by_id.get(cid) or []:
        if w.get("code") in codes and ((not elems) or (w.get("element") or "").lower() in elems):
            return True
    return False


# --- Part B: 8 Full-Stack Musical Feature Pillars ---
pages_url = os.environ.get("JIWA_PAGES_URL", "https://edcariadhy.github.io/jiwa/")
mei_src = read_text("web/src/engraver/core/meiSerializer.ts")
eng_val_src = read_text("web/src/engraver/core/validate.ts")
part_go = read_text("pkg/core/score/part.go")
score_go = read_text("pkg/core/score/score.go")
playback_go = read_text("pkg/core/playback/playback.go")

cmd_go = "\n".join(
    read_text(os.path.relpath(p, repo_root))
    for p in sorted(glob.glob(os.path.join(repo_root, "pkg/core/score/command*.go")))
)
editor_ts_files = []
for root_dir, _, fnames in os.walk(os.path.join(repo_root, "web/src/editor")):
    if "__tests__" in root_dir:
        continue
    for fn in fnames:
        if fn.endswith(".ts") and not fn.endswith(".test.ts"):
            editor_ts_files.append(os.path.relpath(os.path.join(root_dir, fn), repo_root))
editor_ts = "\n".join(read_text(p) for p in sorted(editor_ts_files))

wasm_env = os.environ.copy()
wasm_env["GOOS"] = "js"
wasm_env["GOARCH"] = "wasm"
wasm_build = subprocess.run(
    ["go", "build", "-o", wasm_path, "./cmd/jiwa-wasm"],
    cwd=repo_root,
    env=wasm_env,
    capture_output=True,
    timeout=60,
)

# Live GitHub Pages .mxl upload + SVG engraving check via headless Playwright Chromium.
pw_script = r"""
import { createRequire } from "node:module";
import path from "node:path";

const [repoRoot, pagesUrl] = process.argv.slice(-2);
const files = [
  { id: "bach-bwv1.6.mxl", rel: "testdata/corpus/choral/bach-bwv1.6.mxl" },
  { id: "mozart-k155-mvt1.mxl", rel: "testdata/corpus/chamber/mozart-k155-mvt1.mxl" },
];
const req = createRequire(path.join(repoRoot, "web", "package.json"));
const { chromium } = req("@playwright/test");

const sep = pagesUrl.includes("?") ? "&" : "?";
const targetUrl = `${pagesUrl}${sep}audio=synth&preset=single-melody&_cb=${Date.now()}`;

const browser = await chromium.launch({ headless: true });
const failures = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const runtimeErrs = [];
  page.on("dialog", (d) => { void d.accept(); });
  page.on("pageerror", (err) => runtimeErrs.push(`pageerror:${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") runtimeErrs.push(`console:${msg.text()}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 400) runtimeErrs.push(`http-${res.status()}:${res.url()}`);
  });

  await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 20_000 });
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 20_000 });
  await page.locator(".jiwa-sheet").waitFor({ state: "visible", timeout: 20_000 });

  for (const f of files) {
    // Reset to empty Single Melody so pre-existing demo notes cannot mask a failed import.
    await page.getByRole("button", { name: "jiwa ▾" }).click();
    await page.locator(".jiwa-dropdown-menu button", { hasText: "New: Single Melody" }).click();
    await page.locator(".jiwa-sheet").waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(250);

    const beforeErrCount = runtimeErrs.length;
    await page.getByRole("button", { name: "jiwa ▾" }).click();
    const importBtn = page.locator(".jiwa-dropdown-menu button").filter({ hasText: /import.*(musicxml|mxl)/i }).first();
    const chooserPromise = page.waitForEvent("filechooser", { timeout: 5_000 });
    await importBtn.click();
    const chooser = await chooserPromise;
    await chooser.setFiles(path.join(repoRoot, f.rel));

    // Poll up to 4s for either error banner or >=20 engraved SVG notes.
    let imported = false;
    let errText = "";
    const deadline = Date.now() + 4_000;
    while (Date.now() < deadline) {
      const banner = page.getByTestId("import-error-banner");
      if (await banner.isVisible().catch(() => false)) {
        errText = ((await banner.innerText().catch(() => "")) || "import error").replace(/\s+/g, " ").trim().slice(0, 80);
        break;
      }
      const n = await page.locator(".jiwa-page svg g.note").count();
      if (n >= 20) {
        const bbox = await page.locator(".jiwa-page svg g.note").first().boundingBox();
        if (bbox && bbox.width > 0 && bbox.height > 0) {
          imported = true;
          break;
        }
      }
      await page.waitForTimeout(200);
    }

    if (!imported) {
      failures.push(`gh-pages ${f.id}: ${errText || "expected >=20 engraved SVG notes"}`);
      continue;
    }
    const newErrs = runtimeErrs.slice(beforeErrCount);
    if (newErrs.length > 0) {
      failures.push(`gh-pages ${f.id}: ${newErrs[0].slice(0, 80)}`);
    }
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify({ ok: failures.length === 0, failures }));
"""

pw_run = subprocess.run(
    ["node", "--input-type=module", "-e", pw_script, "--", repo_root, pages_url],
    capture_output=True,
    timeout=35,
)

pillar_failures = []
passed_pillars = 0

# Pillar 1: mxl-web (verified against live GitHub Pages)
p1_errs = []
if wasm_build.returncode != 0:
    p1_errs.append("wasm build failed")
if pw_run.returncode != 0:
    p1_errs.append(f"gh-pages playwright failed: {short_err(pw_run.stderr, f'exit {pw_run.returncode}')}")
else:
    try:
        pw_res = json.loads(pw_run.stdout.decode("utf-8", errors="replace").strip().splitlines()[-1])
        if not pw_res.get("ok"):
            p1_errs.extend(pw_res.get("failures") or ["gh-pages .mxl check failed"])
    except Exception as exc:
        p1_errs.append(f"invalid playwright result ({exc})")
if p1_errs:
    pillar_failures.append(f"[FAIL] pillar:mxl-web: {', '.join(p1_errs)}")
else:
    passed_pillars += 1

# Pillar 2: chords
chord_ids = ["joplin-maple-leaf-rag", "mozart-k155-mvt1", "schumann-dichterliebe-no2"]
p2_errs = []
if not all(cid in score_passed_ids for cid in chord_ids):
    missing = [cid for cid in chord_ids if cid not in score_passed_ids]
    p2_errs.append(f"unpassed={','.join(missing)}")
if any(has_warning_elem(cid, {"WarnChordTruncated"}, set()) for cid in chord_ids):
    p2_errs.append("WarnChordTruncated")
if not any(score_metrics.get(cid, {}).get("max_simul_staff", 0) >= 3 for cid in chord_ids):
    p2_errs.append("no >=3 simultaneous playback pitches on a staff")
if "<chord" not in mei_src:
    p2_errs.append("meiSerializer.ts missing <chord")
if p2_errs:
    pillar_failures.append(f"[FAIL] pillar:chords: {', '.join(p2_errs)}")
else:
    passed_pillars += 1

# Pillar 3: multi-voice
mv_ids = [
    "weber-concertino-clarinet", "handel-lascia-chio-pianga",
    "verdi-la-donna-e-mobile", "schumann-dichterliebe-no2", "joplin-maple-leaf-rag",
]
p3_errs = []
if not all(cid in score_passed_ids for cid in mv_ids):
    missing = [cid for cid in mv_ids if cid not in score_passed_ids]
    p3_errs.append(f"unpassed={','.join(missing)}")
if any(has_warning_elem(cid, {"WarnExtraVoiceDropped"}, set()) for cid in mv_ids):
    p3_errs.append("WarnExtraVoiceDropped")
if re.search(r"len\(m\.Voices\)\s*>\s*2\b", part_go):
    p3_errs.append("part.go still caps voices at 2")
if re.search(r"\.voices\.length\s*>\s*2\b", eng_val_src):
    p3_errs.append("engraver validate.ts still caps voices at 2")
if p3_errs:
    pillar_failures.append(f"[FAIL] pillar:multi-voice: {', '.join(p3_errs)}")
else:
    passed_pillars += 1

# Pillar 4: articulations-fermata-ornaments
p4_errs = []
if passed_scores == 0:
    p4_errs.append("no corpus scores passed")
if any(has_warning_elem(e["id"], {"WarnUnsupportedElement"}, {"articulations", "fermata", "ornaments"}) for e in scores):
    p4_errs.append("unsupported artic/fermata/ornament warnings")
if "<artic" not in mei_src:
    p4_errs.append("mei missing <artic")
if "<fermata" not in mei_src:
    p4_errs.append("mei missing <fermata")
if not re.search(r"<(trill|mordent|turn|ornam)", mei_src):
    p4_errs.append("mei missing ornament tag")
if p4_errs:
    pillar_failures.append(f"[FAIL] pillar:articulations-fermata-ornaments: {', '.join(p4_errs)}")
else:
    passed_pillars += 1

# Pillar 5: grace-notes
grace_ids = [
    "mozart-k155-mvt1", "schumann-op41no1-mvt2", "weber-concertino-clarinet",
    "schumann-dichterliebe-no2", "joplin-maple-leaf-rag",
]
p5_errs = []
if not all(cid in score_passed_ids for cid in grace_ids):
    missing = [cid for cid in grace_ids if cid not in score_passed_ids]
    p5_errs.append(f"unpassed={','.join(missing)}")
if any(has_warning_elem(cid, {"WarnUnsupportedElement"}, {"grace"}) for cid in grace_ids):
    p5_errs.append("grace warning emitted")
if "grace=" not in mei_src:
    p5_errs.append("mei missing grace=")
if p5_errs:
    pillar_failures.append(f"[FAIL] pillar:grace-notes: {', '.join(p5_errs)}")
else:
    passed_pillars += 1

# Pillar 6: repeats-voltas
rep_ids = [
    "mozart-k155-mvt1", "mozart-k458-mvt2", "haydn-op74no1-mvt3",
    "handel-lascia-chio-pianga", "joplin-maple-leaf-rag",
]
p6_errs = []
if not all(cid in score_passed_ids for cid in rep_ids):
    missing = [cid for cid in rep_ids if cid not in score_passed_ids]
    p6_errs.append(f"unpassed={','.join(missing)}")
if any(has_warning_elem(cid, {"WarnUnsupportedElement"}, {"repeat", "ending"}) for cid in rep_ids):
    p6_errs.append("repeat/ending warning emitted")
if not any(
    score_metrics.get(cid, {}).get("total_dur", Fraction(0)) > score_metrics.get(cid, {}).get("written_dur", Fraction(0))
    for cid in rep_ids
):
    p6_errs.append("no unrolled repeat playback duration > written")
if "rptstart" not in mei_src or "rptend" not in mei_src or "<ending" not in mei_src:
    p6_errs.append("mei missing rptstart/rptend/<ending")
if p6_errs:
    pillar_failures.append(f"[FAIL] pillar:repeats-voltas: {', '.join(p6_errs)}")
else:
    passed_pillars += 1

# Pillar 7: ensemble-instruments-transposition
ens_ids = ["weber-concertino-clarinet", "mozart-k155-mvt1", "corelli-op3no1-grave"]
p7_errs = []
if not all(cid in score_passed_ids for cid in ens_ids):
    missing = [cid for cid in ens_ids if cid not in score_passed_ids]
    p7_errs.append(f"unpassed={','.join(missing)}")
part_roles = set(re.findall(r"\bRole[A-Z]\w*\s+PartRole\s*=", score_go))
inst_kinds = set(re.findall(r"\bInstrument[A-Z]\w*\s+InstrumentKind\s*=", playback_go))
if len(part_roles) < 9:
    p7_errs.append(f"PartRole count={len(part_roles)} (<9)")
if len(inst_kinds) < 4:
    p7_errs.append(f"InstrumentKind count={len(inst_kinds)} (<4)")
if p7_errs:
    pillar_failures.append(f"[FAIL] pillar:ensemble-instruments-transposition: {', '.join(p7_errs)}")
else:
    passed_pillars += 1

# Pillar 8: editor-commands
cmd_structs = "\n".join(re.findall(r"type\s+(\w*Command)\s+struct", cmd_go))
families = {
    "chord": r"Chord",
    "artic-ferm-orn": r"Articulation|Fermata|Ornament",
    "grace": r"Grace",
    "repeat-volta": r"Repeat|Volta|Barline",
    "ensemble-inst-transp": r"Ensemble|Instrument|Transpose",
}
cmd_hits = [name for name, pat in families.items() if re.search(pat, cmd_structs)]
ed_hits = [name for name, pat in families.items() if re.search(pat, editor_ts)]
p8_errs = []
if len(cmd_hits) < 4:
    p8_errs.append(f"cmd families {len(cmd_hits)}/5 ({','.join(cmd_hits) or 'none'})")
if len(ed_hits) < 3:
    p8_errs.append(f"web editor families {len(ed_hits)}/5 ({','.join(ed_hits) or 'none'})")
if p8_errs:
    pillar_failures.append(f"[FAIL] pillar:editor-commands: {', '.join(p8_errs)}")
else:
    passed_pillars += 1

total_pillars = 8
total_checks = total_scores + total_pillars
metric = round((passed_scores + passed_pillars) * 100.0 / total_checks, 2)
threshold_ok = (passed_scores * 100 >= total_scores * 90) and (passed_pillars == total_pillars)

# Emit metric first so truncation at bizwf's 4 KB excerpt cap never hides it.
print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"CORPUS_SUMMARY: scores={passed_scores}/{total_scores} pillars={passed_pillars}/{total_pillars} threshold_ok={threshold_ok}")

out_lines = pillar_failures + failures
buf = ""
for line in out_lines:
    if len(buf) + len(line) + 1 > 3400:
        print(f"... ({len(out_lines)} total failures; truncated)")
        break
    print(line)
    buf += line + "\n"

sys.exit(0 if threshold_ok else 1)
EOF
