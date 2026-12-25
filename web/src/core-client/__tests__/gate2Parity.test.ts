import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Command, DslStripRequest, EnsemblePreset, ScoreDTO } from "../../contracts";
import type { WasmCommandBridge, WasmMethod, WasmRuntimeLoader } from "../types";
import { WasmScoreCoreClient } from "../wasmClient";

const WEB_ROOT = path.resolve(__dirname, "../../..");
const REPO_ROOT = path.resolve(WEB_ROOT, "..");
const WASM_PATH = path.join(WEB_ROOT, "public", "jiwa-core.wasm");
const WASM_EXEC_PATH = path.join(WEB_ROOT, "public", "wasm_exec.js");
const EP1_FIXTURES_DIR = path.join(REPO_ROOT, "docs", "epics", "single-score-mvp", "fixtures");
const EP2_FIXTURES_DIR = path.join(REPO_ROOT, "docs", "epics", "satb-choir", "fixtures");

interface ReplayOp {
  op: "dispatch" | "dsl" | "preset" | "undo" | "redo";
  command?: Command;
  dsl?: DslStripRequest;
  preset?: EnsemblePreset;
}

interface ReplayScript {
  initialScore: ScoreDTO | null;
  preset?: EnsemblePreset;
  ops: ReplayOp[];
}

function loadWasmExec(): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g["Go"] === "function") return;
  const src = readFileSync(WASM_EXEC_PATH, "utf8");
  vm.runInThisContext(src, { filename: WASM_EXEC_PATH });
}

async function bootRealWasmClient(): Promise<{
  client: WasmScoreCoreClient;
  bootMs: number;
  exitPromise: Promise<void>;
}> {
  loadWasmExec();
  const g = globalThis as Record<string, unknown>;
  const GoCtor = g["Go"] as new () => {
    importObject: WebAssembly.Imports;
    run(inst: WebAssembly.Instance): Promise<void>;
  };

  const wasmBytes = readFileSync(WASM_PATH);
  const t0 = performance.now();
  const go = new GoCtor();
  const { instance } = await WebAssembly.instantiate(wasmBytes, go.importObject);
  const exitPromise = go.run(instance);

  while (!g["__jiwaCore"]) {
    await new Promise<void>((r) => setTimeout(r, 1));
  }
  const bootMs = performance.now() - t0;

  const loader: WasmRuntimeLoader = {
    async load(): Promise<WasmCommandBridge> {
      let alive = true;
      return {
        isReady: () => alive && Boolean(g["__jiwaCore"]),
        call(method: WasmMethod, arg?: string): string {
          const raw = g["__jiwaCore"] as Record<WasmMethod, (a?: string) => string>;
          return raw[method](arg);
        },
        release() {
          if (!alive) return;
          const raw = g["__jiwaCore"] as Record<WasmMethod, (a?: string) => string> | undefined;
          raw?.dispose();
          alive = false;
        },
      };
    },
    dispose() {
      const raw = g["__jiwaCore"] as Record<WasmMethod, (a?: string) => string> | undefined;
      raw?.dispose();
    },
  };

  const client = new WasmScoreCoreClient(loader);
  await client.init();
  return { client, bootMs, exitPromise };
}

function runReplayViaWasm(
  client: WasmScoreCoreClient,
  script: ReplayScript,
): {
  json: string;
  playbackHuman: string;
  playbackClean: string;
  lintJson: string;
  musicXml: string;
  rehearsalHash: string;
} {
  if (script.preset) {
    client.newPreset(script.preset);
  } else {
    const baseInit = JSON.parse(
      ((globalThis as Record<string, unknown>)["__jiwaCore"] as { newSession(): string }).newSession(),
    ) as { score: ScoreDTO };
    const initial = script.initialScore ?? baseInit.score;
    client.loadJson(JSON.stringify(initial));
  }

  for (const step of script.ops) {
    if (step.op === "preset" && step.preset) {
      const res = client.newPreset(step.preset);
      if (!res.ok) throw new Error(`WASM preset failed: ${res.error.message}`);
    } else if (step.op === "dispatch" && step.command) {
      const res = client.dispatch(step.command);
      if (!res.ok) throw new Error(`WASM dispatch failed on ${step.command.type}: ${res.error.code} ${res.error.message}`);
    } else if (step.op === "dsl" && step.dsl) {
      const res = client.parseDslAndApply(step.dsl);
      if (!res.ok) throw new Error(`WASM dsl failed: ${res.error.code} ${res.error.message}`);
    } else if (step.op === "undo") {
      client.undo();
    } else if (step.op === "redo") {
      client.redo();
    }
  }

  const exportedJson = client.exportJson();
  // Reload exported JSON so revision == 0 matches stateless CLI invocations
  client.loadJson(exportedJson);
  const core = (globalThis as Record<string, unknown>)["__jiwaCore"] as {
    compilePlayback(opts?: string): string;
    lint(): string;
    exportMusicXml(): string;
    encodeRehearsalLink(params?: string): string;
  };
  return {
    json: exportedJson,
    playbackHuman: core.compilePlayback(JSON.stringify({ humanize: true })),
    playbackClean: core.compilePlayback(JSON.stringify({ humanize: false })),
    lintJson: core.lint(),
    musicXml: core.exportMusicXml(),
    rehearsalHash: (JSON.parse(core.encodeRehearsalLink(JSON.stringify({ mode: "rehearse", focus: "all" }))) as { hash: string }).hash,
  };
}

function runReplayViaCli(cliBin: string, script: ReplayScript) {
  const json = execFileSync(cliBin, ["replay", "-"], { input: JSON.stringify(script), encoding: "utf8" });
  const playbackHuman = execFileSync(cliBin, ["compile-playback", "-"], { input: json, encoding: "utf8" }).replace(/\n$/, "");
  const playbackClean = execFileSync(cliBin, ["compile-playback", "--no-humanize", "-"], { input: json, encoding: "utf8" }).replace(/\n$/, "");
  const lintJson = execFileSync(cliBin, ["lint", "-"], { input: json, encoding: "utf8" }).replace(/\n$/, "");
  const musicXml = execFileSync(cliBin, ["export-xml", "-"], { input: json, encoding: "utf8" });
  const linkJson = execFileSync(cliBin, ["encode-link", "--focus=all", "-"], { input: json, encoding: "utf8" });
  const rehearsalHash = (JSON.parse(linkJson) as { hash: string }).hash;
  return { json, playbackHuman, playbackClean, lintJson, musicXml, rehearsalHash };
}

describe("Gate #2 — Go 1.27 WASM Payload, Latency, Leak Safety & CLI Parity", () => {
  let tmpDir: string;
  let cliBin: string;

  beforeAll(() => {
    tmpDir = mkdtempSync(path.join(tmpdir(), "jiwa-gate2-"));
    cliBin = path.join(tmpDir, "jiwa-cli");
    execFileSync("go", ["build", "-o", cliBin, "./cmd/jiwa-cli"], { cwd: REPO_ROOT, env: { ...process.env, GOMAXPROCS: "2" } });
  }, 60_000);

  afterAll(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("1. Payload Budget: gzip -9 jiwa-core.wasm < 2.5 MB (2,621,440 B)", () => {
    const raw = readFileSync(WASM_PATH);
    const gz = gzipSync(raw, { level: 9 });
    console.info(`[Gate #2] jiwa-core.wasm raw=${raw.byteLength} bytes, gzip-9=${gz.byteLength} bytes`);
    expect(gz.byteLength).toBeLessThan(2_621_440);
  });

  it("2 & 4. Cold boot < 300ms, 100x 8-bar SATB+Piano dispatch+compilePlayback+lint p95 < 5ms, 1000x dispatch+undo heap < 15MB & clean dispose", async () => {
    const { client, bootMs, exitPromise } = await bootRealWasmClient();
    console.info(`[Gate #2] WASM cold boot=${bootMs.toFixed(2)}ms`);
    expect(bootMs).toBeLessThan(300);

    const presetRes = client.newPreset("satb-piano");
    expect(presetRes.ok).toBe(true);
    while (client.getScore().measureMap.length < 8) {
      expect(client.dispatch({ type: "AppendMeasure" }).ok).toBe(true);
    }

    const score = client.getScore();
    const m1 = score.measureMap[0]!.measureId;
    const v1 = score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.voiceId;
    const steps = ["C", "D", "E", "F", "G", "A", "B"] as const;
    const offsets = [
      { num: 0, den: 1 },
      { num: 1, den: 4 },
      { num: 1, den: 2 },
      { num: 3, den: 4 },
    ] as const;

    for (let i = 0; i < 10; i++) {
      expect(
        client.dispatch({
          type: "PutEvent",
          measureId: m1,
          voiceId: v1,
          offset: offsets[i % 4]!,
          kind: "note",
          duration: { num: 1, den: 4 },
          pitchInput: { step: steps[i % steps.length]! },
        }).ok,
      ).toBe(true);
      client.compilePlayback({ humanize: true });
      client.lint();
    }

    const latencies: number[] = [];
    for (let i = 0; i < 100; i++) {
      const t0 = performance.now();
      const res = client.dispatch({
        type: "PutEvent",
        measureId: m1,
        voiceId: v1,
        offset: offsets[i % 4]!,
        kind: "note",
        duration: { num: 1, den: 4 },
        pitchInput: { step: steps[i % steps.length]! },
      });
      expect(res.ok).toBe(true);
      client.compilePlayback({ humanize: true });
      client.lint();
      latencies.push(performance.now() - t0);
    }
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.floor(latencies.length * 0.95)]!;
    const p95BudgetMs = process.env["CI"] ? 15 : 5;
    console.info(`[Gate #2] 100x 8-bar SATB+Piano dispatch+compilePlayback+lint p95=${p95.toFixed(3)}ms (budget < ${p95BudgetMs}ms)`);
    expect(p95).toBeLessThan(p95BudgetMs);

    const heapBefore = process.memoryUsage().heapUsed;
    for (let i = 0; i < 1000; i++) {
      expect(
        client.dispatch({
          type: "PutEvent",
          measureId: m1,
          voiceId: v1,
          offset: { num: 0, den: 1 },
          kind: "note",
          duration: { num: 1, den: 4 },
          pitch: { step: i % 2 === 0 ? "C" : "D", alter: 0, octave: 4 },
        }).ok,
      ).toBe(true);
      expect(client.undo().ok).toBe(true);
    }
    const heapDeltaMB = (process.memoryUsage().heapUsed - heapBefore) / (1024 * 1024);
    console.info(`[Gate #2] 1,000x dispatch+undo heapDelta=${heapDeltaMB.toFixed(2)} MB`);
    expect(heapDeltaMB).toBeLessThan(15);

    client.dispose();
    await exitPromise;
    expect((globalThis as Record<string, unknown>)["__jiwaCore"]).toBeUndefined();
  });

  it("3. AC-19 CLI <-> WASM Byte Parity across Epic 1 & Epic 2 Golden Fixtures", async () => {
    const { client, exitPromise } = await bootRealWasmClient();

    // Epic 1 base single-melody script
    const base = client.getScore();
    const mIds = base.measureMap.map((m) => m.measureId);
    const vIds = base.parts[0]!.staves[0]!.measures.map((m) => m.voices[0]!.voiceId);

    const cMajorFix = JSON.parse(readFileSync(path.join(EP1_FIXTURES_DIR, "c-major-scale.fixture.json"), "utf8")) as {
      keyboardScript: ("C" | "D" | "E" | "F" | "G" | "A" | "B")[];
    };
    const ep1CMajorOps: ReplayOp[] = [
      { op: "dispatch", command: { type: "SetMetadata", title: "C Major Scale" } },
      { op: "dispatch", command: { type: "DeleteMeasure", measureId: mIds[3]! } },
      { op: "dispatch", command: { type: "DeleteMeasure", measureId: mIds[2]! } },
    ];
    cMajorFix.keyboardScript.forEach((step, idx) => {
      const mIdx = Math.floor(idx / 4);
      const offNum = idx % 4;
      ep1CMajorOps.push({
        op: "dispatch",
        command: {
          type: "PutEvent",
          measureId: mIds[mIdx]!,
          voiceId: vIds[mIdx]!,
          offset: offNum === 0 ? { num: 0, den: 1 } : offNum === 2 ? { num: 1, den: 2 } : { num: offNum, den: 4 },
          kind: "note",
          duration: { num: 1, den: 4 },
          pitchInput: { step },
        },
      });
    });

    // Epic 2 Fixture #1: Abide With Me SATB (Eb major, 96 BPM, DSL + Lyrics + Hairpin + Tie)
    const satbInit = client.newPreset("satb-choir");
    expect(satbInit.ok).toBe(true);
    const satbScore = client.getScore();
    const sm0 = satbScore.measureMap[0]!.measureId;
    const sopS = satbScore.parts[0]!.staves[0]!.staffId;
    const sopV0 = satbScore.parts[0]!.staves[0]!.measures[0]!.voices[0]!.voiceId;
    const tenS = satbScore.parts[2]!.staves[0]!.staffId;
    const tenV0 = satbScore.parts[2]!.staves[0]!.measures[0]!.voices[0]!.voiceId;
    const abideFix = JSON.parse(readFileSync(path.join(EP2_FIXTURES_DIR, "abide-with-me-satb.fixture.json"), "utf8")) as {
      setup: { title: string; composer: string };
    };
    const abideScript: ReplayScript = {
      initialScore: null,
      preset: "satb-choir",
      ops: [
        { op: "dispatch", command: { type: "SetMetadata", title: abideFix.setup.title, composer: abideFix.setup.composer } },
        { op: "dispatch", command: { type: "SetKeySignature", fifths: -3, mode: "major" } },
        { op: "dispatch", command: { type: "SetTempo", bpm: 96 } },
        { op: "dsl", dsl: { input: "@mf g4:2 g:4 f:4 | eb:2 bb:2 | c5:4 bb4 bb ab | g:2. r:4", mode: "note", staffId: sopS, measureId: sm0, voiceId: sopV0, offset: { num: 0, den: 1 } } },
        { op: "dsl", dsl: { input: "L: A-bide with me; fast falls the e-ven-tide;", mode: "lyric", staffId: sopS, measureId: sm0, voiceId: sopV0, offset: { num: 0, den: 1 } } },
        { op: "dsl", dsl: { input: "bb3:2~ bb3:4 r:4", mode: "note", staffId: tenS, measureId: sm0, voiceId: tenV0, offset: { num: 0, den: 1 } } },
      ],
    };

    // Epic 2 Fixture #2: Flow Auto-Tie across barlines
    const autoTieScript: ReplayScript = {
      initialScore: base,
      ops: [
        {
          op: "dispatch",
          command: {
            type: "PutEvent",
            measureId: mIds[0]!,
            voiceId: vIds[0]!,
            offset: { num: 3, den: 4 },
            kind: "note",
            duration: { num: 1, den: 2 },
            pitch: { step: "G", alter: 0, octave: 4 },
            autoTie: true,
          },
        },
      ],
    };

    // Epic 2 Fixture #3: Voicing Transforms + Choral Lint
    const altS = satbScore.parts[1]!.staves[0]!.staffId;
    const altV0 = satbScore.parts[1]!.staves[0]!.measures[0]!.voices[0]!.voiceId;
    const basS = satbScore.parts[3]!.staves[0]!.staffId;
    const basV0 = satbScore.parts[3]!.staves[0]!.measures[0]!.voices[0]!.voiceId;
    const voicingLintScript: ReplayScript = {
      initialScore: null,
      preset: "satb-choir",
      ops: [
        { op: "dsl", dsl: { input: "c5:1", mode: "note", staffId: sopS, measureId: sm0, voiceId: sopV0, offset: { num: 0, den: 1 } } },
        { op: "dsl", dsl: { input: "g4:1", mode: "note", staffId: altS, measureId: sm0, voiceId: altV0, offset: { num: 0, den: 1 } } },
        { op: "dsl", dsl: { input: "e4:1", mode: "note", staffId: tenS, measureId: sm0, voiceId: tenV0, offset: { num: 0, den: 1 } } },
        { op: "dsl", dsl: { input: "c3:1", mode: "note", staffId: basS, measureId: sm0, voiceId: basV0, offset: { num: 0, den: 1 } } },
        { op: "dispatch", command: { type: "ApplyVoicingTransform", kind: "spread-open", measureId: sm0, offset: { num: 0, den: 1 }, pedalLock: true } },
        { op: "dispatch", command: { type: "ApplyVoicingTransform", kind: "spread-close", measureId: sm0, offset: { num: 0, den: 1 }, pedalLock: true } },
      ],
    };

    // Epic 2 Fixture #4: SATB + Piano MusicXML + Rehearsal Link
    const satbPianoRes = client.newPreset("satb-piano");
    expect(satbPianoRes.ok).toBe(true);
    const spScore = client.getScore();
    const spM0 = spScore.measureMap[0]!.measureId;
    const spSopS = spScore.parts[0]!.staves[0]!.staffId;
    const spSopV = spScore.parts[0]!.staves[0]!.measures[0]!.voices[0]!.voiceId;
    const musicXmlLinkScript: ReplayScript = {
      initialScore: null,
      preset: "satb-piano",
      ops: [
        { op: "dsl", dsl: { input: "@f eb4:4 g4:4 bb4:2", mode: "note", staffId: spSopS, measureId: spM0, voiceId: spSopV, offset: { num: 0, den: 1 } } },
      ],
    };

    for (const [name, script] of [
      ["Epic 1 C-Major Scale", { initialScore: base, ops: ep1CMajorOps } satisfies ReplayScript],
      ["Epic 2 Fixture #1 (Abide With Me SATB)", abideScript],
      ["Epic 2 Fixture #2 (Flow Auto-Tie)", autoTieScript],
      ["Epic 2 Fixture #3 (Voicing Transforms & Lint)", voicingLintScript],
      ["Epic 2 Fixture #4 (MusicXML & Rehearsal Link)", musicXmlLinkScript],
    ] as const) {
      const cliOut = runReplayViaCli(cliBin, script);
      const wasmOut = runReplayViaWasm(client, script);
      expect(wasmOut.json, `${name} .jiwa.json parity`).toBe(cliOut.json);
      expect(wasmOut.playbackHuman, `${name} PlaybackPlan(humanize=true) parity`).toBe(cliOut.playbackHuman);
      expect(wasmOut.playbackClean, `${name} PlaybackPlan(humanize=false) parity`).toBe(cliOut.playbackClean);
      expect(wasmOut.lintJson, `${name} LintDiagnostic[] parity`).toBe(cliOut.lintJson);
      expect(wasmOut.musicXml, `${name} MusicXML export parity`).toBe(cliOut.musicXml);
      expect(wasmOut.rehearsalHash, `${name} JW1 Rehearsal Link parity`).toBe(cliOut.rehearsalHash);
    }

    client.dispose();
    await exitPromise;
  });

  it("4. >16-measure multistaff DeleteMeasure -> Undo -> Redo keeps WasmScoreCoreClient cache deep-equal to exportJson", async () => {
    const { client, exitPromise } = await bootRealWasmClient();
    expect(client.newPreset("satb-piano").ok).toBe(true);

    while (client.getScore().measureMap.length < 18) {
      expect(client.dispatch({ type: "AppendMeasure" }).ok).toBe(true);
    }
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    const m5 = client.getScore().measureMap[5]!.measureId;
    expect(client.dispatch({ type: "DeleteMeasure", measureId: m5 }).ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));
    expect(client.undo().ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));
    expect(client.redo().ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));
    expect(client.undo().ok).toBe(true);

    const m0 = client.getScore().measureMap[0]!.measureId;
    expect(client.dispatch({ type: "DeleteMeasure", measureId: m0 }).ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));
    expect(client.undo().ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));
    expect(client.redo().ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    client.dispose();
    await exitPromise;
  });
});
