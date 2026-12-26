#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

CLI="$WORK_DIR/jiwa-cli"
WASM="$WORK_DIR/jiwa-core.wasm"
DIST_DIR="$WORK_DIR/dist"

# Build native CLI once for fast deterministic evaluation.
CLI_BUILD_ERR=""
if ! go build -o "$CLI" ./cmd/jiwa-cli 2>"$WORK_DIR/cli-build.err"; then
  CLI_BUILD_ERR="$(head -n 3 "$WORK_DIR/cli-build.err" | tr '\n' ' ')"
fi

python3 - "$CLI" "$WASM" "$DIST_DIR" "$REPO_ROOT" "$WORK_DIR" "$CLI_BUILD_ERR" <<'EOF'
import glob
import gzip
import json
import os
import re
import shutil
import subprocess
import sys

cli_path, wasm_path, dist_dir, repo_root, work_dir, cli_build_err = sys.argv[1:7]

MANDATORY_PRESETS = [
    "choir-aah", "choir-ooh", "choir-eeh", "choir-hum",
    "grand-piano", "felt-piano", "electric-piano",
    "bowed-strings", "pizzicato-strings",
    "clarinet", "flute", "oboe",
    "french-horn", "pipe-organ",
]

MAX_WASM_GZIP_BYTES = 2_621_440  # 2.5 MB

CHECK_IDS = [
    "check:ast-timbre-schema",
    "check:ast-custom-presets",
    "check:preset-catalog-coverage",
    "check:playback-plan-timbre-compilation",
    "check:musicxml-timbre-roundtrip",
    "check:corpus-zero-regression",
    "check:wasm-build-and-contracts",
    "check:web-typecheck-and-unit-tests",
    "check:web-playback-timbre-dsp",
    "check:web-editor-timbre-controls",
    "check:web-e2e-timbre-controls-playback",
    "check:web-e2e-timbre-custom-preset-persistence",
]

passed_checks = set()
failures = []


def fail(cid: str, reason: str) -> None:
    clean = re.sub(r"\s+", " ", str(reason)).strip()
    if len(clean) > 160:
        clean = clean[:157] + "..."
    failures.append(f"[FAIL] {cid}: {clean}")


def short_err(raw: bytes, fallback: str) -> str:
    txt = raw.decode("utf-8", errors="replace").strip()
    txt = re.sub(r"\s+", " ", txt)
    if not txt:
        txt = fallback
    if len(txt) > 120:
        txt = txt[:117] + "..."
    return txt


def run_cli(args, stdin_bytes=None, timeout=15):
    if cli_build_err:
        return None
    return subprocess.run(
        [cli_path, *args],
        input=stdin_bytes,
        capture_output=True,
        timeout=timeout,
    )


def run_replay(script_obj: dict):
    raw = json.dumps(script_obj).encode("utf-8")
    proc = run_cli(["replay", "-"], stdin_bytes=raw)
    if proc is None:
        return None, f"jiwa-cli build failed: {cli_build_err}"
    if proc.returncode != 0:
        return None, short_err(proc.stderr, f"replay exit {proc.returncode}")
    try:
        return json.loads(proc.stdout), None
    except json.JSONDecodeError as exc:
        return None, f"replay invalid JSON: {exc}"


def validate_score(score_obj: dict):
    raw = json.dumps(score_obj).encode("utf-8")
    proc = run_cli(["validate", "-"], stdin_bytes=raw)
    if proc is None:
        return False, f"jiwa-cli build failed: {cli_build_err}"
    if proc.returncode != 0:
        return False, short_err(proc.stderr, f"validate exit {proc.returncode}")
    return True, None


def compile_playback(score_obj: dict, no_humanize: bool = True):
    raw = json.dumps(score_obj).encode("utf-8")
    args = ["compile-playback"]
    if no_humanize:
        args.append("--no-humanize")
    args.append("-")
    proc = run_cli(args, stdin_bytes=raw)
    if proc is None:
        return None, None, f"jiwa-cli build failed: {cli_build_err}"
    if proc.returncode != 0:
        return None, None, short_err(proc.stderr, f"compile-playback exit {proc.returncode}")
    try:
        return proc.stdout, json.loads(proc.stdout), None
    except json.JSONDecodeError as exc:
        return None, None, f"compile-playback invalid JSON: {exc}"


def find_part_timbre_entry(plan_obj: dict, part_id: str):
    pt = plan_obj.get("partTimbres")
    if isinstance(pt, dict):
        return pt.get(part_id)
    if isinstance(pt, list):
        for item in pt:
            if isinstance(item, dict) and item.get("partId") == part_id:
                return item
    return None


def find_float64_in_go(rel_dir: str):
    hits = []
    dir_path = os.path.join(repo_root, rel_dir)
    for path in sorted(glob.glob(os.path.join(dir_path, "*.go"))):
        if path.endswith("_test.go"):
            continue
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            in_block_comment = False
            for lineno, line in enumerate(f, start=1):
                code = line
                # Strip block comments.
                while True:
                    if in_block_comment:
                        end = code.find("*/")
                        if end == -1:
                            code = ""
                            break
                        code = code[end + 2:]
                        in_block_comment = False
                    else:
                        start = code.find("/*")
                        if start == -1:
                            break
                        end = code.find("*/", start + 2)
                        if end == -1:
                            code = code[:start]
                            in_block_comment = True
                            break
                        code = code[:start] + code[end + 2:]
                # Strip line comments.
                sl = code.find("//")
                if sl != -1:
                    code = code[:sl]
                if re.search(r"\bfloat64\b", code):
                    hits.append(f"{rel_dir}/{os.path.basename(path)}:{lineno}")
    return hits


def read_non_test_ts(rel_dir: str):
    base = os.path.join(repo_root, rel_dir)
    chunks = []
    for root, dirs, files in os.walk(base):
        dirs[:] = [d for d in dirs if d != "__tests__" and d != "node_modules"]
        for name in sorted(files):
            if not name.endswith(".ts") or name.endswith(".test.ts") or name.endswith(".spec.ts"):
                continue
            path = os.path.join(root, name)
            with open(path, "r", encoding="utf-8", errors="replace") as f:
                chunks.append(f.read())
    return "\n".join(chunks)


def has_timbre_test_file(rel_dir: str) -> bool:
    base = os.path.join(repo_root, rel_dir)
    for root, _, files in os.walk(base):
        for name in files:
            low = name.lower()
            if "timbre" in low and low.endswith(".test.ts"):
                return True
    return False


# Load canonical demo fixture.
demo_path = os.path.join(repo_root, "web", "src", "editor", "adapters", "demoAbideWithMe.json")
with open(demo_path, "r", encoding="utf-8") as f:
    demo_score = json.load(f)

demo_parts = demo_score.get("parts") or []
p0_id = demo_parts[0]["partId"]
p1_id = demo_parts[1]["partId"] if len(demo_parts) > 1 else p0_id
p3_id = demo_parts[3]["partId"] if len(demo_parts) > 3 else p0_id


# --- Check 1: check:ast-timbre-schema ---
def check_1():
    shape = {
        "brightnessPct": 72,
        "attackMs": 35,
        "releaseMs": 220,
        "vibratoDepthCents": 18,
        "vibratoRateTenthsHz": 55,
        "warmthPct": 60,
        "vowelMorphPct": 80,
    }
    set_cmd = {"type": "SetPartTimbre", "partId": p0_id, "timbre": {"presetId": "choir-ooh", "shape": shape}}
    s_set, err = run_replay({"initialScore": demo_score, "ops": [{"op": "dispatch", "command": set_cmd}]})
    if err:
        return fail("check:ast-timbre-schema", f"SetPartTimbre replay failed: {err}")
    ok, verr = validate_score(s_set)
    if not ok:
        return fail("check:ast-timbre-schema", f"mutated score failed validate: {verr}")
    part0 = s_set["parts"][0]
    t0 = part0.get("timbre") or {}
    if t0.get("presetId") != "choir-ooh" or t0.get("shape", {}).get("brightnessPct") != 72:
        return fail("check:ast-timbre-schema", f"part0 timbre mismatch: {t0}")

    # Undo should clear timbre; redo should restore it.
    s_undo, err = run_replay({
        "initialScore": demo_score,
        "ops": [{"op": "dispatch", "command": set_cmd}, {"op": "undo"}],
    })
    if err:
        return fail("check:ast-timbre-schema", f"undo replay failed: {err}")
    if s_undo["parts"][0].get("timbre") is not None:
        return fail("check:ast-timbre-schema", "undo did not clear part0 timbre")

    s_redo, err = run_replay({
        "initialScore": demo_score,
        "ops": [{"op": "dispatch", "command": set_cmd}, {"op": "undo"}, {"op": "redo"}],
    })
    if err:
        return fail("check:ast-timbre-schema", f"redo replay failed: {err}")
    if (s_redo["parts"][0].get("timbre") or {}).get("presetId") != "choir-ooh":
        return fail("check:ast-timbre-schema", "redo did not restore part0 timbre")

    # Reject unknown presetId and out-of-range integer shaping.
    bad_scores = [
        ("unknown presetId", {"presetId": "not-a-real-timbre"}),
        ("brightnessPct=150", {"presetId": "choir-ooh", "shape": {"brightnessPct": 150}}),
        ("attackMs=-5", {"presetId": "choir-ooh", "shape": {"attackMs": -5}}),
    ]
    for label, bad_timbre in bad_scores:
        bad_s = json.loads(json.dumps(demo_score))
        bad_s["parts"][0]["timbre"] = bad_timbre
        ok_bad, _ = validate_score(bad_s)
        if ok_bad:
            return fail("check:ast-timbre-schema", f"validate erroneously accepted {label}")

    f64_hits = find_float64_in_go("pkg/core/score") + find_float64_in_go("pkg/core/musicxml")
    if f64_hits:
        return fail("check:ast-timbre-schema", f"float64 forbidden in {f64_hits[0]}")

    passed_checks.add("check:ast-timbre-schema")


# --- Check 2: check:ast-custom-presets ---
def check_2():
    save_cmd = {
        "type": "SaveCustomTimbre",
        "preset": {
            "id": "velvet-choir",
            "name": "Velvet Choir",
            "basePresetId": "choir-aah",
            "shape": {"brightnessPct": 40, "warmthPct": 85, "vowelMorphPct": 30},
        },
    }
    set_cmd = {"type": "SetPartTimbre", "partId": p0_id, "timbre": {"presetId": "custom:velvet-choir"}}
    del_cmd = {"type": "DeleteCustomTimbre", "id": "velvet-choir"}

    s_saved, err = run_replay({
        "initialScore": demo_score,
        "ops": [{"op": "dispatch", "command": save_cmd}, {"op": "dispatch", "command": set_cmd}],
    })
    if err:
        return fail("check:ast-custom-presets", f"save/set replay failed: {err}")
    ok, verr = validate_score(s_saved)
    if not ok:
        return fail("check:ast-custom-presets", f"saved custom preset failed validate: {verr}")
    if not any(c.get("id") == "velvet-choir" for c in (s_saved.get("customTimbres") or [])):
        return fail("check:ast-custom-presets", "customTimbres missing velvet-choir")
    if (s_saved["parts"][0].get("timbre") or {}).get("presetId") != "custom:velvet-choir":
        return fail("check:ast-custom-presets", "part0 did not reference custom:velvet-choir")

    s_del, err = run_replay({
        "initialScore": demo_score,
        "ops": [
            {"op": "dispatch", "command": save_cmd},
            {"op": "dispatch", "command": set_cmd},
            {"op": "dispatch", "command": del_cmd},
        ],
    })
    if err:
        return fail("check:ast-custom-presets", f"delete replay failed: {err}")
    ok, verr = validate_score(s_del)
    if not ok:
        return fail("check:ast-custom-presets", f"score invalid after DeleteCustomTimbre: {verr}")
    if any(c.get("id") == "velvet-choir" for c in (s_del.get("customTimbres") or [])):
        return fail("check:ast-custom-presets", "velvet-choir still present after delete")
    if (s_del["parts"][0].get("timbre") or {}).get("presetId") == "custom:velvet-choir":
        return fail("check:ast-custom-presets", "dangling ref left on part0 after delete")

    s_undo, err = run_replay({
        "initialScore": demo_score,
        "ops": [
            {"op": "dispatch", "command": save_cmd},
            {"op": "dispatch", "command": set_cmd},
            {"op": "dispatch", "command": del_cmd},
            {"op": "undo"},
        ],
    })
    if err:
        return fail("check:ast-custom-presets", f"undo delete failed: {err}")
    if not any(c.get("id") == "velvet-choir" for c in (s_undo.get("customTimbres") or [])):
        return fail("check:ast-custom-presets", "undo DeleteCustomTimbre did not restore preset")

    dangling = json.loads(json.dumps(demo_score))
    dangling["parts"][0]["timbre"] = {"presetId": "custom:does-not-exist"}
    ok_d, _ = validate_score(dangling)
    if ok_d:
        return fail("check:ast-custom-presets", "validate accepted dangling custom:does-not-exist")

    passed_checks.add("check:ast-custom-presets")


# --- Check 3: check:preset-catalog-coverage ---
def check_3():
    ops = [
        {"op": "dispatch", "command": {"type": "SetPartTimbre", "partId": p0_id, "timbre": {"presetId": pid}}}
        for pid in MANDATORY_PRESETS
    ]
    s_all, err = run_replay({"initialScore": demo_score, "ops": ops})
    if err:
        return fail("check:preset-catalog-coverage", f"catalog replay failed: {err}")
    ok, verr = validate_score(s_all)
    if not ok:
        return fail("check:preset-catalog-coverage", f"catalog validate failed: {verr}")
    # Also ensure every mandatory preset individually validates & compiles cleanly.
    missing = []
    for pid in MANDATORY_PRESETS:
        s_one, oerr = run_replay({
            "initialScore": demo_score,
            "ops": [{"op": "dispatch", "command": {"type": "SetPartTimbre", "partId": p0_id, "timbre": {"presetId": pid}}}],
        })
        if oerr:
            missing.append(pid)
            continue
        ok1, _ = validate_score(s_one)
        _, _, cerr = compile_playback(s_one, no_humanize=True)
        if not ok1 or cerr:
            missing.append(pid)
    if missing:
        return fail("check:preset-catalog-coverage", f"failed presets: {','.join(missing[:6])}")

    passed_checks.add("check:preset-catalog-coverage")


# --- Check 4 & 5 shared fixture ---
custom_score = None


def build_check4_score():
    return run_replay({
        "initialScore": demo_score,
        "ops": [
            {
                "op": "dispatch",
                "command": {
                    "type": "SetPartTimbre",
                    "partId": p0_id,
                    "timbre": {
                        "presetId": "flute",
                        "shape": {
                            "brightnessPct": 85,
                            "attackMs": 25,
                            "releaseMs": 180,
                            "vibratoDepthCents": 15,
                            "vibratoRateTenthsHz": 52,
                            "warmthPct": 30,
                        },
                    },
                },
            },
            {
                "op": "dispatch",
                "command": {
                    "type": "SetPartTimbre",
                    "partId": p3_id,
                    "timbre": {
                        "presetId": "pizzicato-strings",
                        "shape": {"brightnessPct": 65, "attackMs": 5, "releaseMs": 120},
                    },
                },
            },
        ],
    })


# --- Check 4: check:playback-plan-timbre-compilation ---
def check_4():
    global custom_score
    s_timbre, err = build_check4_score()
    if err:
        return fail("check:playback-plan-timbre-compilation", f"replay failed: {err}")
    custom_score = s_timbre

    raw1, plan1, e1 = compile_playback(s_timbre, no_humanize=True)
    raw2, _, e2 = compile_playback(s_timbre, no_humanize=True)
    if e1 or e2:
        return fail("check:playback-plan-timbre-compilation", f"compile failed: {e1 or e2}")
    if raw1 != raw2:
        return fail("check:playback-plan-timbre-compilation", "non-deterministic compile-playback output")

    pt0 = find_part_timbre_entry(plan1, p0_id)
    pt3 = find_part_timbre_entry(plan1, p3_id)
    if not pt0 or not pt3:
        return fail("check:playback-plan-timbre-compilation", "plan missing partTimbres entries")
    if (
        pt0.get("presetId") != "flute"
        or pt0.get("instrument") != "woodwind"
        or pt0.get("brightnessPct") != 85
        or pt0.get("attackMs") != 25
        or pt0.get("vibratoDepthCents") != 15
    ):
        return fail("check:playback-plan-timbre-compilation", f"unexpected p0 partTimbre: {pt0}")
    if (
        pt3.get("presetId") != "pizzicato-strings"
        or pt3.get("instrument") != "strings"
        or pt3.get("releaseMs") != 120
    ):
        return fail("check:playback-plan-timbre-compilation", f"unexpected p3 partTimbre: {pt3}")

    events = plan1.get("events") or []
    p0_insts = {ev.get("instrument") for ev in events if ev.get("partId") == p0_id}
    p3_insts = {ev.get("instrument") for ev in events if ev.get("partId") == p3_id}
    if p0_insts != {"woodwind"}:
        return fail("check:playback-plan-timbre-compilation", f"p0 event instruments={sorted(str(x) for x in p0_insts)}")
    if p3_insts != {"strings"}:
        return fail("check:playback-plan-timbre-compilation", f"p3 event instruments={sorted(str(x) for x in p3_insts)}")

    passed_checks.add("check:playback-plan-timbre-compilation")


# --- Check 5: check:musicxml-timbre-roundtrip ---
def check_5():
    base = custom_score
    if base is None:
        base, err = build_check4_score()
        if err:
            return fail("check:musicxml-timbre-roundtrip", f"setup replay failed: {err}")

    s_rt, err = run_replay({
        "initialScore": base,
        "ops": [
            {
                "op": "dispatch",
                "command": {
                    "type": "SetPartTimbre",
                    "partId": p1_id,
                    "timbre": {"presetId": "choir-ooh", "shape": {"vowelMorphPct": 85}},
                },
            }
        ],
    })
    if err:
        return fail("check:musicxml-timbre-roundtrip", f"alto replay failed: {err}")

    exp = run_cli(["export-xml", "-"], stdin_bytes=json.dumps(s_rt).encode("utf-8"))
    if exp is None or exp.returncode != 0:
        return fail("check:musicxml-timbre-roundtrip", f"export-xml failed: {short_err(exp.stderr if exp else b'', 'err')}")
    xml_txt = exp.stdout.decode("utf-8", errors="replace")
    for prog in ("74", "54", "46"):
        if f"<midi-program>{prog}</midi-program>" not in xml_txt:
            return fail("check:musicxml-timbre-roundtrip", f"export-xml missing <midi-program>{prog}</midi-program>")

    imp = run_cli(["import-xml", "-"], stdin_bytes=exp.stdout)
    if imp is None or imp.returncode != 0:
        return fail("check:musicxml-timbre-roundtrip", f"re-import failed: {short_err(imp.stderr if imp else b'', 'err')}")
    imp_res = json.loads(imp.stdout)
    for w in imp_res.get("warnings") or []:
        if w.get("code") == "WarnUnsupportedElement":
            return fail("check:musicxml-timbre-roundtrip", f"WarnUnsupportedElement on re-import: {w.get('message', '')}")
    r_parts = (imp_res.get("score") or {}).get("parts") or []
    if len(r_parts) < 4:
        return fail("check:musicxml-timbre-roundtrip", f"expected >=4 parts after re-import, got {len(r_parts)}")
    t0 = r_parts[0].get("timbre") or {}
    t1 = r_parts[1].get("timbre") or {}
    t3 = r_parts[3].get("timbre") or {}
    if t0.get("presetId") != "flute" or (t0.get("shape") or {}).get("brightnessPct") != 85:
        return fail("check:musicxml-timbre-roundtrip", f"p0 round-trip mismatch: {t0}")
    if t1.get("presetId") != "choir-ooh" or (t1.get("shape") or {}).get("vowelMorphPct") != 85:
        return fail("check:musicxml-timbre-roundtrip", f"p1 round-trip mismatch: {t1}")
    if t3.get("presetId") != "pizzicato-strings" or (t3.get("shape") or {}).get("releaseMs") != 120:
        return fail("check:musicxml-timbre-roundtrip", f"p3 round-trip mismatch: {t3}")

    # External MusicXML MIDI program import mapping check (74 -> flute, 5 -> electric-piano).
    minimal_xml = """<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1">
      <part-name>Lead</part-name>
      <score-instrument id="P1-I1"><instrument-name>Flute</instrument-name></score-instrument>
      <midi-instrument id="P1-I1"><midi-channel>1</midi-channel><midi-program>74</midi-program></midi-instrument>
    </score-part>
    <score-part id="P2">
      <part-name>Keys</part-name>
      <score-instrument id="P2-I1"><instrument-name>EP</instrument-name></score-instrument>
      <midi-instrument id="P2-I1"><midi-channel>2</midi-channel><midi-program>5</midi-program></midi-instrument>
    </score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><type>whole</type></note>
    </measure>
  </part>
  <part id="P2">
    <measure number="1">
      <attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
    </measure>
  </part>
</score-partwise>""".encode("utf-8")
    ext_imp = run_cli(["import-xml", "-"], stdin_bytes=minimal_xml)
    if ext_imp is None or ext_imp.returncode != 0:
        return fail("check:musicxml-timbre-roundtrip", "external minimal xml import failed")
    ext_parts = (json.loads(ext_imp.stdout).get("score") or {}).get("parts") or []
    if len(ext_parts) < 2:
        return fail("check:musicxml-timbre-roundtrip", "external minimal xml missing parts")
    ep0 = (ext_parts[0].get("timbre") or {}).get("presetId")
    ep1 = (ext_parts[1].get("timbre") or {}).get("presetId")
    if ep0 != "flute" or ep1 != "electric-piano":
        return fail("check:musicxml-timbre-roundtrip", f"MIDI map mismatch: prog74->{ep0}, prog5->{ep1}")

    passed_checks.add("check:musicxml-timbre-roundtrip")


# --- Check 6: check:corpus-zero-regression ---
def check_6():
    gt = subprocess.run(["go", "test", "-count=1", "./pkg/core/..."], cwd=repo_root, capture_output=True, timeout=60)
    if gt.returncode != 0:
        return fail("check:corpus-zero-regression", f"go test failed: {short_err(gt.stdout + gt.stderr, 'fail')}")

    hb_path = os.path.join(repo_root, "web", "public", "demos", "happy-birthday.jiwa.json")
    with open(hb_path, "r", encoding="utf-8") as f:
        hb = json.load(f)
    ok, verr = validate_score(hb)
    if not ok:
        return fail("check:corpus-zero-regression", f"happy-birthday validate: {verr}")
    _, _, cerr = compile_playback(hb, no_humanize=True)
    if cerr:
        return fail("check:corpus-zero-regression", f"happy-birthday compile: {cerr}")

    corpus_files = [
        "testdata/corpus/choral/bach-bwv1.6.mxl",
        "testdata/corpus/chamber/mozart-k155-mvt1.mxl",
        "testdata/corpus/ensemble/weber-concertino-clarinet.mxl",
        "testdata/corpus/keyboard-vocal/joplin-maple-leaf-rag.mxl",
    ]
    for rel in corpus_files:
        imp = run_cli(["import-xml", os.path.join(repo_root, rel)])
        if imp is None or imp.returncode != 0:
            return fail("check:corpus-zero-regression", f"import failed for {os.path.basename(rel)}")
        sc = json.loads(imp.stdout).get("score")
        ok, verr = validate_score(sc)
        if not ok:
            return fail("check:corpus-zero-regression", f"validate failed for {os.path.basename(rel)}: {verr}")
        _, _, cerr = compile_playback(sc, no_humanize=True)
        if cerr:
            return fail("check:corpus-zero-regression", f"compile failed for {os.path.basename(rel)}: {cerr}")

    passed_checks.add("check:corpus-zero-regression")


# --- Check 7: check:wasm-build-and-contracts ---
wasm_built = False


def check_7():
    global wasm_built
    wasm_env = os.environ.copy()
    wasm_env["GOOS"] = "js"
    wasm_env["GOARCH"] = "wasm"
    wb = subprocess.run(
        ["go", "build", "-ldflags=-s -w", "-o", wasm_path, "./cmd/jiwa-wasm"],
        cwd=repo_root,
        env=wasm_env,
        capture_output=True,
        timeout=60,
    )
    if wb.returncode != 0:
        return fail("check:wasm-build-and-contracts", f"wasm build failed: {short_err(wb.stderr, 'err')}")
    wasm_built = True

    with open(wasm_path, "rb") as f:
        gz_bytes = len(gzip.compress(f.read(), compresslevel=9))
    if gz_bytes >= MAX_WASM_GZIP_BYTES:
        return fail("check:wasm-build-and-contracts", f"wasm gzip {gz_bytes} >= {MAX_WASM_GZIP_BYTES}")

    contracts_src = read_non_test_ts("web/src/contracts")
    required_symbols = [
        "PartTimbre", "TimbreShape", "CustomTimbrePreset",
        "SetPartTimbre", "SaveCustomTimbre", "DeleteCustomTimbre",
    ]
    missing = [sym for sym in required_symbols if sym not in contracts_src]
    if missing:
        return fail("check:wasm-build-and-contracts", f"contracts missing: {','.join(missing)}")

    passed_checks.add("check:wasm-build-and-contracts")


# --- Check 8: check:web-typecheck-and-unit-tests ---
def check_8():
    # Ensure gitignored web/public/jiwa-core.wasm matches current HEAD before gate2Parity tests run.
    pub_wasm = os.path.join(repo_root, "web", "public", "jiwa-core.wasm")
    if os.path.exists(wasm_path) and os.path.getsize(wasm_path) > 0:
        shutil.copy2(wasm_path, pub_wasm)
    tc = subprocess.run(["npm", "--prefix", "web", "run", "typecheck"], cwd=repo_root, capture_output=True, timeout=60)
    if tc.returncode != 0:
        return fail("check:web-typecheck-and-unit-tests", f"typecheck failed: {short_err(tc.stdout + tc.stderr, 'err')}")
    ut = subprocess.run(["npm", "--prefix", "web", "run", "test"], cwd=repo_root, capture_output=True, timeout=60)
    if ut.returncode != 0:
        return fail("check:web-typecheck-and-unit-tests", f"vitest failed: {short_err(ut.stdout + ut.stderr, 'err')}")
    missing = []
    if not has_timbre_test_file("web/src/playback"):
        missing.append("web/src/playback/*timbre*.test.ts")
    if not has_timbre_test_file("web/src/editor"):
        missing.append("web/src/editor/*timbre*.test.ts")
    if missing:
        return fail("check:web-typecheck-and-unit-tests", f"missing tests: {','.join(missing)}")

    passed_checks.add("check:web-typecheck-and-unit-tests")


# --- Check 9: check:web-playback-timbre-dsp ---
def check_9():
    pb_src = read_non_test_ts("web/src/playback")
    pb_contracts = ""
    pb_c_path = os.path.join(repo_root, "web", "src", "contracts", "playback.ts")
    if os.path.exists(pb_c_path):
        with open(pb_c_path, "r", encoding="utf-8", errors="replace") as f:
            pb_contracts = f.read()

    missing_presets = [p for p in MANDATORY_PRESETS if p not in pb_src]
    if missing_presets:
        return fail("check:web-playback-timbre-dsp", f"missing presets: {','.join(missing_presets[:5])}")

    shape_fields = [
        "brightnessPct", "attackMs", "releaseMs",
        "vibratoDepthCents", "warmthPct", "vowelMorphPct",
    ]
    missing_fields = [fld for fld in shape_fields if fld not in pb_src]
    if missing_fields:
        return fail("check:web-playback-timbre-dsp", f"missing DSP fields: {','.join(missing_fields)}")

    if "partTimbres" not in (pb_contracts + pb_src):
        return fail("check:web-playback-timbre-dsp", "playback contract/engine missing partTimbres")
    if not re.search(r"vibrato|lfo", pb_src, re.IGNORECASE):
        return fail("check:web-playback-timbre-dsp", "missing vibrato/LFO modulation")
    if not re.search(r"formant", pb_src, re.IGNORECASE):
        return fail("check:web-playback-timbre-dsp", "missing formant profiles")

    passed_checks.add("check:web-playback-timbre-dsp")


# --- Check 10: check:web-editor-timbre-controls ---
def check_10():
    ed_src = read_non_test_ts("web/src/editor")
    missing_cmds = [c for c in ("SetPartTimbre", "SaveCustomTimbre", "DeleteCustomTimbre") if c not in ed_src]
    if missing_cmds:
        return fail("check:web-editor-timbre-controls", f"missing command dispatch: {','.join(missing_cmds)}")

    hooks = [
        "timbre-trigger", "timbre-panel", "timbre-preset-select",
        "timbre-slider-brightness", "timbre-slider-attack", "timbre-slider-release",
        "timbre-slider-vibrato-depth", "timbre-slider-warmth", "timbre-slider-vowel-morph",
        "timbre-reset-btn", "timbre-save-custom-name", "timbre-save-custom-btn",
    ]
    missing_hooks = [h for h in hooks if h not in ed_src]
    if missing_hooks:
        return fail("check:web-editor-timbre-controls", f"missing testids: {','.join(missing_hooks[:4])}")

    if "localStorage" not in ed_src:
        return fail("check:web-editor-timbre-controls", "missing localStorage custom preset persistence")

    passed_checks.add("check:web-editor-timbre-controls")


# --- Checks 11 & 12: Playwright E2E against fresh temp Vite bundle ---
def check_11_and_12():
    if not wasm_built:
        fail("check:web-e2e-timbre-controls-playback", "skipped: WASM build failed")
        fail("check:web-e2e-timbre-custom-preset-persistence", "skipped: WASM build failed")
        return

    vb = subprocess.run(
        ["npx", "vite", "build", "--outDir", dist_dir, "--emptyOutDir"],
        cwd=os.path.join(repo_root, "web"),
        capture_output=True,
        timeout=60,
    )
    if vb.returncode != 0:
        err = short_err(vb.stdout + vb.stderr, f"vite exit {vb.returncode}")
        fail("check:web-e2e-timbre-controls-playback", f"vite build failed: {err}")
        fail("check:web-e2e-timbre-custom-preset-persistence", f"vite build failed: {err}")
        return

    shutil.copy2(wasm_path, os.path.join(dist_dir, "jiwa-core.wasm"))

    pw_script = r"""
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const [repoRoot, distDir] = process.argv.slice(-2);
const req = createRequire(path.join(repoRoot, "web", "package.json"));
const { chromium } = req("@playwright/test");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

const server = http.createServer((request, response) => {
  const urlPath = (request.url || "/").split("?")[0];
  let rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const resolved = path.resolve(distDir, rel);
  if (!resolved.startsWith(path.resolve(distDir))) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }
  const target = fs.existsSync(resolved) && fs.statSync(resolved).isFile()
    ? resolved
    : path.join(distDir, "index.html");
  const ext = path.extname(target).toLowerCase();
  response.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(target).pipe(response);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/?audio=synth`;

const result = {
  c11Ok: false,
  c11Err: "",
  c12Ok: false,
  c12Err: "",
};

const browser = await chromium.launch({ headless: true });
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

  async function loadDemoAndOpenTimbre() {
    await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 15_000 });
    await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 10_000 });
    const demoBtn = page.getByRole("button", { name: "Abide With Me (Demo)" });
    const sheet = page.locator(".jiwa-sheet");
    await Promise.race([
      demoBtn.waitFor({ state: "visible", timeout: 10_000 }),
      sheet.waitFor({ state: "visible", timeout: 10_000 }),
    ]);
    if (await demoBtn.isVisible().catch(() => false)) {
      await demoBtn.click();
    }
    await sheet.waitFor({ state: "visible", timeout: 10_000 });
    await page.locator(".jiwa-page svg g.note").first().waitFor({ state: "visible", timeout: 10_000 });
    const noteCount = await page.locator(".jiwa-page svg g.note").count();
    if (noteCount < 20) throw new Error(`expected >=20 SVG notes, got ${noteCount}`);
    const bbox = await page.locator(".jiwa-page svg g.note").first().boundingBox();
    if (!bbox || bbox.width <= 0 || bbox.height <= 0) throw new Error("invalid first note bbox");

    const trigger = page.getByTestId("timbre-trigger");
    if (!(await trigger.isVisible().catch(() => false))) {
      const rehearseBtn = page.getByRole("button", { name: /rehearse/i }).first();
      if (await rehearseBtn.isVisible().catch(() => false)) {
        await rehearseBtn.click();
      }
    }
    await trigger.waitFor({ state: "visible", timeout: 3_000 });
    const panel = page.getByTestId("timbre-panel");
    if (!(await panel.isVisible().catch(() => false))) {
      await trigger.click();
    }
    await panel.waitFor({ state: "visible", timeout: 3_000 });
  }

  // Check 11: timbre controls + playback + undo
  try {
    await loadDemoAndOpenTimbre();
    const sel = page.getByTestId("timbre-preset-select");
    await sel.waitFor({ state: "visible", timeout: 3_000 });
    const beforeVal = await sel.inputValue();
    await sel.selectOption("flute");
    if ((await sel.inputValue()) !== "flute") throw new Error("preset did not switch to flute");

    const bright = page.getByTestId("timbre-slider-brightness");
    await bright.fill("85");
    await bright.dispatchEvent("input");
    await bright.dispatchEvent("change");

    const vib = page.getByTestId("timbre-slider-vibrato-depth");
    await vib.fill("15");
    await vib.dispatchEvent("input");
    await vib.dispatchEvent("change");

    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(250);
    await page.keyboard.press("Space");

    // Undo should revert preset from flute (may require undoing slider changes too, press up to 4 times).
    let reverted = false;
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Control+z");
      await page.waitForTimeout(100);
      if ((await sel.inputValue()) === beforeVal) {
        reverted = true;
        break;
      }
    }
    if (!reverted) throw new Error(`undo did not revert preset to ${beforeVal}`);
    if (runtimeErrs.length > 0) throw new Error(runtimeErrs[0]);
    result.c11Ok = true;
  } catch (err) {
    result.c11Err = String(err && err.message ? err.message : err);
  }

  // Check 12: save custom preset + reload persistence
  try {
    const errStart = runtimeErrs.length;
    const panel = page.getByTestId("timbre-panel");
    if (!(await panel.isVisible().catch(() => false))) {
      await loadDemoAndOpenTimbre();
    }
    await page.getByTestId("timbre-save-custom-name").fill("Warm Rehearsal");
    await page.getByTestId("timbre-save-custom-btn").click();
    await page.waitForTimeout(200);

    const sel = page.getByTestId("timbre-preset-select");
    const optVal = await sel.evaluate((el) => {
      const opts = Array.from(el.options);
      const hit = opts.find((o) => o.value === "custom:warm-rehearsal" || o.text.includes("Warm Rehearsal"));
      return hit ? hit.value : "";
    });
    if (!optVal) throw new Error("saved preset Warm Rehearsal not found in select");
    await sel.selectOption(optVal);

    await loadDemoAndOpenTimbre();
    const selAfter = page.getByTestId("timbre-preset-select");
    const persisted = await selAfter.evaluate((el) =>
      Array.from(el.options).some((o) => o.value === "custom:warm-rehearsal" || o.text.includes("Warm Rehearsal"))
    );
    if (!persisted) throw new Error("Warm Rehearsal did not persist across reload");
    const newErrs = runtimeErrs.slice(errStart);
    if (newErrs.length > 0) throw new Error(newErrs[0]);
    result.c12Ok = true;
  } catch (err) {
    result.c12Err = String(err && err.message ? err.message : err);
  }
} finally {
  await browser.close();
  server.close();
}

console.log(JSON.stringify(result));
"""
    pw = subprocess.run(
        ["node", "--input-type=module", "-e", pw_script, "--", repo_root, dist_dir],
        capture_output=True,
        timeout=45,
    )
    if pw.returncode != 0:
        err = short_err(pw.stderr, f"playwright exit {pw.returncode}")
        fail("check:web-e2e-timbre-controls-playback", err)
        fail("check:web-e2e-timbre-custom-preset-persistence", err)
        return
    try:
        res = json.loads(pw.stdout.decode("utf-8", errors="replace").strip().splitlines()[-1])
    except Exception as exc:
        fail("check:web-e2e-timbre-controls-playback", f"invalid playwright JSON: {exc}")
        fail("check:web-e2e-timbre-custom-preset-persistence", f"invalid playwright JSON: {exc}")
        return

    if res.get("c11Ok"):
        passed_checks.add("check:web-e2e-timbre-controls-playback")
    else:
        fail("check:web-e2e-timbre-controls-playback", res.get("c11Err") or "failed")

    if res.get("c12Ok"):
        passed_checks.add("check:web-e2e-timbre-custom-preset-persistence")
    else:
        fail("check:web-e2e-timbre-custom-preset-persistence", res.get("c12Err") or "failed")


check_1()
check_2()
check_3()
check_4()
check_5()
check_6()
check_7()
check_8()
check_9()
check_10()
check_11_and_12()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

# Emit metric first so truncation at bizwf's 4 KB excerpt cap never hides it.
print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"TIMBRE_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")

buf = ""
for line in failures:
    if len(buf) + len(line) + 1 > 3400:
        print(f"... ({len(failures)} total failures; truncated)")
        break
    print(line)
    buf += line + "\n"

sys.exit(0 if threshold_ok else 1)
EOF
