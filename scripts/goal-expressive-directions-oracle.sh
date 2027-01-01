#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

CLI="$WORK_DIR/jiwa-cli"
WASM="$WORK_DIR/jiwa-core.wasm"

CLI_BUILD_ERR=""
if ! go build -o "$CLI" ./cmd/jiwa-cli 2>"$WORK_DIR/cli-build.err"; then
  CLI_BUILD_ERR="$(head -n 3 "$WORK_DIR/cli-build.err" | tr '\n' ' ')"
fi

python3 - "$CLI" "$WASM" "$REPO_ROOT" "$CLI_BUILD_ERR" <<'EOF'
import glob
import gzip
import json
import os
import re
import shutil
import subprocess
import sys

cli_path, wasm_path, repo_root, cli_build_err = sys.argv[1:5]

MAX_WASM_GZIP_BYTES = 2_621_440  # 2.5 MB
MAX_ENTRY_JS_RAW_BYTES = 163_840  # 160 KB raw
MAX_ENTRY_JS_GZ_BYTES = 61_440    # 60 KB gzipped
EXPECTED_PORTS_INTERFACES = 15

ALL_DYNAMICS = [
    "ppp", "pp", "p", "mp", "mf", "f", "ff", "fff",
    "sfz", "sf", "fz", "fp", "sfp",
]

CHECK_IDS = [
    "check:ast-expanded-dynamics-and-replace",
    "check:ast-directions-and-director-notes",
    "check:playback-sfz-fp-and-pizz-arco",
    "check:musicxml-and-dsl-roundtrip",
    "check:corpus-and-ontology-zero-regression",
    "check:wasm-build-contracts-and-budget",
    "check:engraver-mei-directions-and-hitmap",
    "check:web-playback-midpiece-pizzicato",
    "check:e2e-dynamics-sfz-pizz-and-text-editing",
    "check:e2e-director-notes-arrange-and-rehearse",
    "check:e2e-multi-part-voice-character-editing",
]

passed_checks = set()
failures = []


def fail(cid: str, reason: str) -> None:
    clean = re.sub(r"\s+", " ", str(reason)).strip()
    if len(clean) > 200:
        clean = clean[:197] + "..."
    failures.append(f"FAIL {cid}: {clean}")


def short_err(raw, fallback: str) -> str:
    txt = raw.decode("utf-8", errors="replace") if isinstance(raw, (bytes, bytearray)) else str(raw or "")
    txt = re.sub(r"\s+", " ", txt).strip()
    if not txt:
        txt = fallback
    return txt[:160] + ("..." if len(txt) > 160 else "")


def run(cmd, cwd=repo_root, env=None, stdin_bytes=None, timeout=180):
    return subprocess.run(
        cmd,
        cwd=cwd,
        env=env,
        input=stdin_bytes,
        capture_output=True,
        timeout=timeout,
    )


def run_cli(args, stdin_bytes=None, timeout=20):
    if cli_build_err:
        return None
    return run([cli_path, *args], stdin_bytes=stdin_bytes, timeout=timeout)


def run_replay(script_obj: dict):
    proc = run_cli(["replay", "-"], stdin_bytes=json.dumps(script_obj).encode("utf-8"))
    if proc is None:
        return None, f"jiwa-cli build failed: {cli_build_err}"
    if proc.returncode != 0:
        return None, short_err(proc.stderr, f"replay exit {proc.returncode}")
    try:
        return json.loads(proc.stdout), None
    except json.JSONDecodeError as exc:
        return None, f"replay invalid JSON: {exc}"


def validate_score(score_obj: dict):
    proc = run_cli(["validate", "-"], stdin_bytes=json.dumps(score_obj).encode("utf-8"))
    if proc is None:
        return False, f"jiwa-cli build failed: {cli_build_err}"
    if proc.returncode != 0:
        return False, short_err(proc.stderr, f"validate exit {proc.returncode}")
    return True, None


def compile_playback(score_obj: dict):
    proc = run_cli(["compile-playback", "--no-humanize", "-"], stdin_bytes=json.dumps(score_obj).encode("utf-8"))
    if proc is None:
        return None, f"jiwa-cli build failed: {cli_build_err}"
    if proc.returncode != 0:
        return None, short_err(proc.stderr, f"compile-playback exit {proc.returncode}")
    try:
        return json.loads(proc.stdout), None
    except json.JSONDecodeError as exc:
        return None, f"compile-playback invalid JSON: {exc}"


def find_float64_in_go(rel_dir: str):
    hits = []
    for path in sorted(glob.glob(os.path.join(repo_root, rel_dir, "*.go"))):
        if path.endswith("_test.go"):
            continue
        with open(path, encoding="utf-8") as fh:
            for lineno, line in enumerate(fh, 1):
                code = line.split("//", 1)[0]
                if re.search(r"\bfloat64\b", code):
                    hits.append(f"{os.path.relpath(path, repo_root)}:{lineno}")
    return hits


def load_ode_demo():
    path = os.path.join(repo_root, "web", "public", "demos", "ode-to-joy.jiwa.json")
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def first_staff_events(score_obj: dict):
    part = score_obj["parts"][0]
    staff = part["staves"][0]
    events = []
    for m in staff["measures"]:
        for v in m["voices"]:
            for ev in v["events"]:
                if ev["kind"] in ("note", "chord"):
                    events.append((m["measureId"], v["voiceId"], ev["eventId"]))
    return part["partId"], staff["staffId"], events


def check_1_ast_expanded_dynamics():
    cid = "check:ast-expanded-dynamics-and-replace"
    for pkg in ("pkg/core/score", "pkg/core/musicxml", "pkg/core/dsl"):
        floats = find_float64_in_go(pkg)
        if floats:
            fail(cid, f"float64 forbidden in {pkg}: {', '.join(floats[:3])}")
            return

    demo = load_ode_demo()
    _, staff_id, events = first_staff_events(demo)
    if len(events) < 14:
        fail(cid, "ode-to-joy demo has fewer than 14 notes")
        return

    # 1. Apply every single one of the 13 canonical dynamics via SetDynamic
    ops = [
        {
            "op": "dispatch",
            "command": {
                "type": "SetDynamic",
                "staffId": staff_id,
                "startEventId": events[i][2],
                "level": lvl,
            },
        }
        for i, lvl in enumerate(ALL_DYNAMICS)
    ]
    # 2. Replace dynamic on event 0 (ppp -> sfz), then undo -> ppp, redo -> sfz, then clear (null)
    ops.extend([
        {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[0][2], "level": "sfz"}},
        {"op": "undo"},
        {"op": "redo"},
        {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[1][2], "level": None}},
    ])
    res, err = run_replay({"initialScore": demo, "ops": ops})
    if err:
        fail(cid, f"SetDynamic replay failed: {err}")
        return
    ok, verr = validate_score(res)
    if not ok:
        fail(cid, f"SetDynamic score failed validate: {verr}")
        return

    dyns = {
        (sp["staffId"], sp["startEventId"]): sp["level"]
        for sp in res.get("spans", [])
        if sp.get("kind") == "dynamic"
    }
    if dyns.get((staff_id, events[0][2])) != "sfz":
        fail(cid, f"expected event 0 dynamic replaced with sfz, got {dyns.get((staff_id, events[0][2]))!r}")
        return
    if (staff_id, events[1][2]) in dyns:
        fail(cid, "expected SetDynamic level=null to clear event 1 dynamic")
        return
    for i in range(2, len(ALL_DYNAMICS)):
        got = dyns.get((staff_id, events[i][2]))
        if got != ALL_DYNAMICS[i]:
            fail(cid, f"expected dynamic {ALL_DYNAMICS[i]!r} on event {i}, got {got!r}")
            return

    # 3. Reject invalid dynamic level
    bad, bad_err = run_replay({
        "initialScore": demo,
        "ops": [{"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[0][2], "level": "ultra-loud"}}],
    })
    if bad_err is None:
        fail(cid, "SetDynamic accepted invalid dynamic level 'ultra-loud'")
        return

    passed_checks.add(cid)


def check_2_ast_directions_and_director_notes():
    cid = "check:ast-directions-and-director-notes"
    demo = load_ode_demo()
    part_id, staff_id, events = first_staff_events(demo)
    m1 = demo["measureMap"][0]["measureId"]
    m2 = demo["measureMap"][1]["measureId"]

    ops = [
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[0][2], "category": "technique", "text": "pizz.", "placement": "above"}},
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[2][2], "category": "expression", "text": "dolce", "placement": "below"}},
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[4][2], "category": "tempo", "text": "rit."}},
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[4][2], "category": "rehearsal", "text": "A"}},
        {"op": "dispatch", "command": {"type": "UpsertDirectorNote", "measureId": m1, "text": "Breathe together before bar 2"}},
        {"op": "dispatch", "command": {"type": "UpsertDirectorNote", "measureId": m2, "partId": part_id, "text": "Soprano watch F# tuning"}},
    ]
    res, err = run_replay({"initialScore": demo, "ops": ops})
    if err:
        fail(cid, f"UpsertDirection/DirectorNote replay failed: {err}")
        return
    ok, verr = validate_score(res)
    if not ok:
        fail(cid, f"directions/notes score failed validate: {verr}")
        return

    dir_spans = [sp for sp in res.get("spans", []) if sp.get("kind") == "direction"]
    if len(dir_spans) < 4:
        fail(cid, f"expected >= 4 direction spans, got {len(dir_spans)}")
        return
    notes = res.get("directorNotes", [])
    if len(notes) != 2:
        fail(cid, f"expected 2 directorNotes, got {len(notes)}")
        return

    # Update direction + director note in-place, then remove one and verify delete-measure pruning
    dir0 = dir_spans[0]["spanId"]
    dn0 = notes[0]["noteId"]
    res2, err2 = run_replay({
        "initialScore": res,
        "ops": [
            {"op": "dispatch", "command": {"type": "UpsertDirection", "spanId": dir0, "staffId": staff_id, "startEventId": events[0][2], "category": "technique", "text": "arco"}},
            {"op": "dispatch", "command": {"type": "UpsertDirectorNote", "noteId": dn0, "measureId": m1, "text": "Updated rehearsal cue"}},
            {"op": "dispatch", "command": {"type": "RemoveDirectorNote", "noteId": dn0}},
            {"op": "undo"},
            {"op": "dispatch", "command": {"type": "DeleteMeasure", "measureId": m2}},
        ],
    })
    if err2:
        fail(cid, f"update/remove/prune replay failed: {err2}")
        return
    ok2, verr2 = validate_score(res2)
    if not ok2:
        fail(cid, f"post-prune score failed validate: {verr2}")
        return

    updated_dir = next((sp for sp in res2.get("spans", []) if sp.get("spanId") == dir0), None)
    if not updated_dir or updated_dir.get("text") != "arco":
        fail(cid, f"expected direction {dir0} updated to 'arco', got {updated_dir!r}")
        return
    remaining_notes = res2.get("directorNotes", [])
    if len(remaining_notes) != 1 or remaining_notes[0].get("text") != "Updated rehearsal cue":
        fail(cid, f"expected 1 remaining updated directorNote after DeleteMeasure(m2), got {remaining_notes!r}")
        return

    # Reject empty text
    _, empty_dir_err = run_replay({
        "initialScore": demo,
        "ops": [{"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[0][2], "category": "expression", "text": "   "}}],
    })
    _, empty_note_err = run_replay({
        "initialScore": demo,
        "ops": [{"op": "dispatch", "command": {"type": "UpsertDirectorNote", "measureId": m1, "text": "   "}}],
    })
    if empty_dir_err is None or empty_note_err is None:
        fail(cid, "expected blank direction/directorNote text to be rejected")
        return

    passed_checks.add(cid)


def check_3_playback_sfz_fp_and_pizz_arco():
    cid = "check:playback-sfz-fp-and-pizz-arco"
    # Build a 2-bar String Quartet score with 8 quarter notes on Violin I
    base, err = run_replay({"preset": "string-quartet", "ops": []})
    if err:
        fail(cid, f"string-quartet preset failed: {err}")
        return
    vln_part = base["parts"][0]
    vln_staff = vln_part["staves"][0]
    m1 = vln_staff["measures"][0]["measureId"]
    v1 = vln_staff["measures"][0]["voices"][0]["voiceId"]
    m2 = vln_staff["measures"][1]["measureId"]
    v2 = vln_staff["measures"][1]["voices"][0]["voiceId"]

    quarter_offsets = [(0, 1), (1, 4), (1, 2), (3, 4)]
    put_ops = []
    for num, den in quarter_offsets:
        put_ops.append({
            "op": "dispatch",
            "command": {
                "type": "PutEvent", "partId": vln_part["partId"], "staffId": vln_staff["staffId"],
                "measureId": m1, "voiceId": v1, "offset": {"num": num, "den": den},
                "kind": "note", "duration": {"num": 1, "den": 4},
                "pitch": {"step": "G", "alter": 0, "octave": 4},
            },
        })
    for num, den in quarter_offsets:
        put_ops.append({
            "op": "dispatch",
            "command": {
                "type": "PutEvent", "partId": vln_part["partId"], "staffId": vln_staff["staffId"],
                "measureId": m2, "voiceId": v2, "offset": {"num": num, "den": den},
                "kind": "note", "duration": {"num": 1, "den": 4},
                "pitch": {"step": "A", "alter": 0, "octave": 4},
            },
        })
    seeded, err = run_replay({"initialScore": base, "ops": put_ops})
    if err:
        fail(cid, f"seeding string notes failed: {err}")
        return
    _, staff_id, events = first_staff_events(seeded)
    if len(events) < 8:
        fail(cid, f"expected 8 violin notes, got {len(events)}")
        return

    # Bar 1: beat0=p (54), beat1=sfz (spike only!), beat2=unchanged (~54), beat3=fp (spike then drop to p)
    # Bar 2: beat0=pizz. (switches timbrePresetId), beat2=arco (restores bowed)
    expr_ops = [
        {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[0][2], "level": "p"}},
        {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[1][2], "level": "sfz"}},
        {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[3][2], "level": "fp"}},
        {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[4][2], "level": "mf"}},
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[4][2], "category": "technique", "text": "pizz."}},
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[6][2], "category": "technique", "text": "arco"}},
    ]
    styled, err = run_replay({"initialScore": seeded, "ops": expr_ops})
    if err:
        fail(cid, f"applying sfz/fp/pizz/arco failed: {err}")
        return
    plan, perr = compile_playback(styled)
    if perr:
        fail(cid, f"compile-playback failed: {perr}")
        return

    by_id = {ev["eventId"]: ev for ev in plan.get("events", []) if ev.get("partId") == vln_part["partId"]}
    try:
        v0 = by_id[events[0][2]]["velocity"]
        v1_vel = by_id[events[1][2]]["velocity"]
        v2_vel = by_id[events[2][2]]["velocity"]
        v3_vel = by_id[events[3][2]]["velocity"]
        ev4 = by_id[events[4][2]]
        ev5 = by_id[events[5][2]]
        ev6 = by_id[events[6][2]]
    except KeyError as exc:
        fail(cid, f"missing compiled TimedEvent {exc}")
        return

    if not (v1_vel >= 110 and v1_vel > v0 + 20 and abs(v2_vel - v0) <= 4):
        fail(cid, f"sfz must spike only anchored event without latching: v0={v0}, sfz={v1_vel}, next={v2_vel}")
        return
    if not (v3_vel >= 100 and v3_vel > v2_vel + 20):
        fail(cid, f"fp must spike anchored event: prev={v2_vel}, fp={v3_vel}")
        return

    # Verify fp settles subsequent note to p when no mf overrides it
    fp_only, _ = run_replay({
        "initialScore": seeded,
        "ops": [
            {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[0][2], "level": "ff"}},
            {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[1][2], "level": "fp"}},
        ],
    })
    fp_plan, fp_err = compile_playback(fp_only)
    if fp_err:
        fail(cid, f"fp settle compile failed: {fp_err}")
        return
    fp_by_id = {ev["eventId"]: ev for ev in fp_plan.get("events", []) if ev.get("partId") == vln_part["partId"]}
    fp_after = fp_by_id[events[2][2]]["velocity"]
    if fp_after > 60:
        fail(cid, f"fp must settle following event to p (~54), got velocity={fp_after}")
        return

    if ev4.get("timbrePresetId") != "pizzicato-strings" or ev5.get("timbrePresetId") != "pizzicato-strings":
        fail(cid, f"pizz. must set timbrePresetId='pizzicato-strings' on ev4/ev5, got {ev4.get('timbrePresetId')!r}/{ev5.get('timbrePresetId')!r}")
        return
    if ev6.get("timbrePresetId") == "pizzicato-strings":
        fail(cid, f"arco must revert ev6 away from pizzicato-strings, got {ev6.get('timbrePresetId')!r}")
        return

    passed_checks.add(cid)


def check_4_musicxml_and_dsl_roundtrip():
    cid = "check:musicxml-and-dsl-roundtrip"
    demo = load_ode_demo()
    _, staff_id, events = first_staff_events(demo)
    m1 = demo["measureMap"][0]["measureId"]
    v1 = demo["parts"][0]["staves"][0]["measures"][0]["voices"][0]["voiceId"]

    ops = [
        {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[0][2], "level": "sfz"}},
        {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[1][2], "level": "fp"}},
        {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[2][2], "level": "ppp"}},
        {"op": "dispatch", "command": {"type": "SetDynamic", "staffId": staff_id, "startEventId": events[3][2], "level": "fff"}},
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[0][2], "category": "technique", "text": "pizz."}},
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[1][2], "category": "expression", "text": "dolce"}},
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[2][2], "category": "tempo", "text": "rit."}},
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[2][2], "category": "rehearsal", "text": "A"}},
        {"op": "dispatch", "command": {"type": "UpsertDirection", "staffId": staff_id, "startEventId": events[3][2], "category": "technique", "text": "arco"}},
    ]
    res, err = run_replay({"initialScore": demo, "ops": ops})
    if err:
        fail(cid, f"prepare score for XML roundtrip failed: {err}")
        return

    exp = run_cli(["export-xml", "-"], stdin_bytes=json.dumps(res).encode("utf-8"))
    if exp is None or exp.returncode != 0:
        fail(cid, f"export-xml failed: {short_err(exp.stderr if exp else b'', 'export error')}")
        return

    imp = run_cli(["import-xml", "-"], stdin_bytes=exp.stdout)
    if imp is None or imp.returncode != 0:
        fail(cid, f"import-xml failed: {short_err(imp.stderr if imp else b'', 'import error')}")
        return
    imp_obj = json.loads(imp.stdout)
    imp_score = imp_obj.get("score", imp_obj)
    warns = [w for w in imp_obj.get("warnings", []) if "sfz" in str(w).lower() or "ppp" in str(w).lower() or "fff" in str(w).lower()]
    if warns:
        fail(cid, f"unexpected dynamic downgrade warnings on import: {warns[0]}")
        return

    imp_dyns = {sp.get("level") for sp in imp_score.get("spans", []) if sp.get("kind") == "dynamic"}
    for req_lvl in ("sfz", "fp", "ppp", "fff"):
        if req_lvl not in imp_dyns:
            fail(cid, f"MusicXML roundtrip lost dynamic {req_lvl!r}; got {sorted(imp_dyns)}")
            return

    imp_dirs = {(sp.get("category"), sp.get("text")) for sp in imp_score.get("spans", []) if sp.get("kind") == "direction"}
    for req_dir in (("technique", "pizz."), ("technique", "arco"), ("expression", "dolce"), ("tempo", "rit."), ("rehearsal", "A")):
        if req_dir not in imp_dirs:
            fail(cid, f"MusicXML roundtrip lost direction {req_dir!r}; got {sorted(imp_dirs)}")
            return

    # Mini-DSL @sfz and @ppp
    dsl_res, dsl_err = run_replay({
        "initialScore": demo,
        "ops": [{
            "op": "dsl",
            "dsl": {
                "input": "@sfz G4:4 @ppp A4:4",
                "mode": "note",
                "staffId": staff_id,
                "measureId": m1,
                "voiceId": v1,
                "offset": {"num": 0, "den": 1},
            },
        }],
    })
    if dsl_err:
        fail(cid, f"Mini-DSL @sfz/@ppp failed: {dsl_err}")
        return
    dsl_dyns = {sp.get("level") for sp in dsl_res.get("spans", []) if sp.get("kind") == "dynamic"}
    if not {"sfz", "ppp"}.issubset(dsl_dyns):
        fail(cid, f"Mini-DSL did not emit sfz and ppp dynamics: {sorted(dsl_dyns)}")
        return

    passed_checks.add(cid)


def check_5_corpus_and_ontology():
    cid = "check:corpus-and-ontology-zero-regression"
    t = run(["go", "test", "-race", "-count=1", "./pkg/core/..."])
    if t.returncode != 0:
        fail(cid, f"go test ./pkg/core/... failed: {short_err(t.stderr or t.stdout, 'test failure')}")
        return

    if shutil.which("bizwf"):
        ont = run(["bizwf", "ontology", "check", "--repo", repo_root])
        if ont.returncode != 0:
            fail(cid, f"bizwf ontology check failed: {short_err(ont.stderr or ont.stdout, 'ontology violation')}")
            return

    corpus_dir = os.path.join(repo_root, "testdata", "corpus")
    for fname in ("bach-bwv1.6.mxl", "mozart-k155-mvt1.mxl", "weber-concertino-clarinet.mxl"):
        fpath = os.path.join(corpus_dir, fname)
        if not os.path.isfile(fpath):
            continue
        imp = run_cli(["import-xml", fpath], timeout=30)
        if imp is None or imp.returncode != 0:
            fail(cid, f"corpus import failed for {fname}")
            return
        imp_obj = json.loads(imp.stdout)
        sc = imp_obj.get("score", imp_obj)
        ok, verr = validate_score(sc)
        if not ok:
            fail(cid, f"corpus validate failed for {fname}: {verr}")
            return
        _, perr = compile_playback(sc)
        if perr:
            fail(cid, f"corpus playback failed for {fname}: {perr}")
            return

    passed_checks.add(cid)


def check_6_wasm_contracts_and_budget():
    cid = "check:wasm-build-contracts-and-budget"
    env = dict(os.environ, GOOS="js", GOARCH="wasm")
    w = run(["go", "build", "-ldflags=-s -w", "-o", wasm_path, "./cmd/jiwa-wasm"], env=env)
    if w.returncode != 0:
        fail(cid, f"wasm build failed: {short_err(w.stderr, 'wasm error')}")
        return
    with open(wasm_path, "rb") as fh:
        gz_len = len(gzip.compress(fh.read(), compresslevel=9))
    if gz_len > MAX_WASM_GZIP_BYTES:
        fail(cid, f"wasm gzip size {gz_len} exceeds {MAX_WASM_GZIP_BYTES}")
        return
    pub_wasm = os.path.join(repo_root, "web", "public", "jiwa-core.wasm")
    if os.path.isdir(os.path.dirname(pub_wasm)):
        shutil.copy2(wasm_path, pub_wasm)

    contracts_text = ""
    for path in glob.glob(os.path.join(repo_root, "web", "src", "contracts", "*.ts")):
        with open(path, encoding="utf-8") as fh:
            contracts_text += fh.read() + "\n"
    for token in ('"sfz"', "SetDynamic", "UpsertDirection", "UpsertDirectorNote", "RemoveDirectorNote", "DirectorNoteDTO"):
        if token not in contracts_text:
            fail(cid, f"web/src/contracts missing required contract token {token}")
            return

    ports_path = os.path.join(repo_root, "web", "src", "editor", "domain", "ports.ts")
    with open(ports_path, encoding="utf-8") as fh:
        iface_count = sum(1 for line in fh if line.startswith("export interface "))
    if iface_count != EXPECTED_PORTS_INTERFACES:
        fail(cid, f"ports.ts ISP gate: expected {EXPECTED_PORTS_INTERFACES} export interfaces, got {iface_count}")
        return

    bld = run(["npm", "--prefix", "web", "run", "build"])
    if bld.returncode != 0:
        fail(cid, f"web build failed: {short_err(bld.stderr or bld.stdout, 'vite build failed')}")
        return
    assets_dir = os.path.join(repo_root, "web", "dist", "assets")
    js_files = sorted(f for f in os.listdir(assets_dir) if f.endswith(".js")) if os.path.isdir(assets_dir) else []
    entry = [f for f in js_files if f.startswith("index-")]
    if not entry or len(js_files) < 4:
        fail(cid, f"expected index-*.js and >= 4 chunks, got {len(js_files)}")
        return
    with open(os.path.join(assets_dir, entry[0]), "rb") as fh:
        raw_js = fh.read()
    gz_js = len(gzip.compress(raw_js, compresslevel=9))
    if len(raw_js) > MAX_ENTRY_JS_RAW_BYTES or gz_js > MAX_ENTRY_JS_GZ_BYTES:
        fail(cid, f"entry chunk {entry[0]} exceeds budget: {len(raw_js)} B raw / {gz_js} B gz")
        return

    passed_checks.add(cid)


def check_7_engraver_and_unit_tests():
    cid = "check:engraver-mei-directions-and-hitmap"
    engraver_src = ""
    for path in glob.glob(os.path.join(repo_root, "web", "src", "engraver", "**", "*.ts"), recursive=True):
        if "__tests__" in path:
            continue
        with open(path, encoding="utf-8") as fh:
            engraver_src += fh.read() + "\n"
    for token in ("<dir ", "<tempo ", "<reh "):
        if token not in engraver_src:
            fail(cid, f"web/src/engraver missing MEI serialization for {token.strip()}")
            return

    tc = run(["npm", "--prefix", "web", "run", "typecheck"])
    if tc.returncode != 0:
        fail(cid, f"typecheck failed: {short_err(tc.stderr or tc.stdout, 'tsc error')}")
        return
    ut = run(["npm", "--prefix", "web", "run", "test"])
    if ut.returncode != 0:
        fail(cid, f"vitest failed: {short_err(ut.stderr or ut.stdout, 'vitest error')}")
        return

    passed_checks.add(cid)


def check_8_web_playback_pizzicato():
    cid = "check:web-playback-midpiece-pizzicato"
    pb_src = ""
    for path in glob.glob(os.path.join(repo_root, "web", "src", "playback", "**", "*.ts"), recursive=True):
        if "__tests__" in path or path.endswith(".test.ts"):
            continue
        with open(path, encoding="utf-8") as fh:
            pb_src += fh.read() + "\n"
    contracts_pb = ""
    pb_contract_path = os.path.join(repo_root, "web", "src", "contracts", "playback.ts")
    if os.path.isfile(pb_contract_path):
        with open(pb_contract_path, encoding="utf-8") as fh:
            contracts_pb = fh.read()

    if "timbrePresetId" not in contracts_pb:
        fail(cid, "web/src/contracts/playback.ts TimedEvent missing timbrePresetId override field")
        return
    if "timbrePresetId" not in pb_src:
        fail(cid, "web/src/playback/ does not consume per-event timbrePresetId overrides")
        return

    passed_checks.add(cid)


def check_9_and_10_e2e():
    c9 = "check:e2e-dynamics-sfz-pizz-and-text-editing"
    c10 = "check:e2e-director-notes-arrange-and-rehearse"
    spec_path = os.path.join(repo_root, "web", "e2e", "expressive-directions-and-director-notes.spec.ts")
    if not os.path.isfile(spec_path):
        fail(c9, "missing web/e2e/expressive-directions-and-director-notes.spec.ts")
        fail(c10, "missing web/e2e/expressive-directions-and-director-notes.spec.ts")
        return

    with open(spec_path, encoding="utf-8") as fh:
        spec_src = fh.read()
    req_hooks_9 = ("dyn-sfz", "dyn-clear", "tech-pizz", "direction-editor-popover", "direction-text-input")
    req_hooks_10 = ("director-note-editor", "director-note-input", "director-note-badge", "director-notes-toggle-btn")
    missing9 = [h for h in req_hooks_9 if h not in spec_src]
    missing10 = [h for h in req_hooks_10 if h not in spec_src]
    if missing9:
        fail(c9, f"e2e spec missing required hooks: {', '.join(missing9)}")
    if missing10:
        fail(c10, f"e2e spec missing required hooks: {', '.join(missing10)}")
    if missing9 and missing10:
        return

    pw = run(
        ["npx", "playwright", "test", "e2e/expressive-directions-and-director-notes.spec.ts", "--reporter=list"],
        cwd=os.path.join(repo_root, "web"),
        timeout=180,
    )
    if pw.returncode != 0:
        err = short_err(pw.stderr or pw.stdout, "playwright failed")
        if not missing9:
            fail(c9, f"playwright e2e failed: {err}")
        if not missing10:
            fail(c10, f"playwright e2e failed: {err}")
        return

    if not missing9:
        passed_checks.add(c9)
    if not missing10:
        passed_checks.add(c10)


def check_11_multi_part_voice_character():
    cid = "check:e2e-multi-part-voice-character-editing"
    panel_path = os.path.join(repo_root, "web", "src", "editor", "adapters", "timbrePanelView.ts")
    policy_path = os.path.join(repo_root, "web", "src", "editor", "domain", "timbrePolicy.ts")
    with open(panel_path, encoding="utf-8") as fh:
        panel_src = fh.read()
    with open(policy_path, encoding="utf-8") as fh:
        policy_src = fh.read()

    for tok in ("timbre-part-chip", "timbre-group-all", "timbre-mixed-badge"):
        if tok not in panel_src:
            fail(cid, f"timbrePanelView.ts missing multi-part UI hook {tok!r}")
            return
    if "BatchCommand" not in policy_src:
        fail(cid, "timbrePolicy.ts must synthesize atomic BatchCommand for multi-part timbre edits")
        return

    spec_path = os.path.join(repo_root, "web", "e2e", "multi-part-timbre-edit.spec.ts")
    if not os.path.isfile(spec_path):
        fail(cid, "missing web/e2e/multi-part-timbre-edit.spec.ts")
        return

    with open(spec_path, encoding="utf-8") as fh:
        spec_src = fh.read()
    for hook in ("timbre-part-chip", "timbre-group-all", "timbre-preset-select", "timbre-slider-brightness"):
        if hook not in spec_src:
            fail(cid, f"multi-part-timbre-edit.spec.ts missing required hook {hook!r}")
            return

    pw = run(
        ["npx", "playwright", "test", "e2e/multi-part-timbre-edit.spec.ts", "--reporter=list"],
        cwd=os.path.join(repo_root, "web"),
        timeout=180,
    )
    if pw.returncode != 0:
        fail(cid, f"playwright multi-part timbre e2e failed: {short_err(pw.stderr or pw.stdout, 'playwright failed')}")
        return

    passed_checks.add(cid)


check_1_ast_expanded_dynamics()
check_2_ast_directions_and_director_notes()
check_3_playback_sfz_fp_and_pizz_arco()
check_4_musicxml_and_dsl_roundtrip()
check_5_corpus_and_ontology()
check_6_wasm_contracts_and_budget()
check_7_engraver_and_unit_tests()
check_8_web_playback_pizzicato()
check_9_and_10_e2e()
check_11_multi_part_voice_character()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"EXPRESSIVE_DIRECTIONS_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")
for line in failures:
    print(line)

sys.exit(0 if threshold_ok else 1)
EOF
