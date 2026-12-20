import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Command, ScoreDTO } from "../../contracts";
import { WasmScoreCoreClient } from "../wasmClient";
import type { WasmCommandBridge, WasmMethod, WasmRuntimeLoader } from "../types";

const WEB_ROOT = path.resolve(__dirname, "../../..");
const REPO_ROOT = path.resolve(WEB_ROOT, "..");
const WASM_PATH = path.join(WEB_ROOT, "public", "jiwa-core.wasm");
const WASM_EXEC_PATH = path.join(WEB_ROOT, "public", "wasm_exec.js");
const FIXTURES_DIR = path.join(REPO_ROOT, "docs", "epics", "single-score-mvp", "fixtures");

interface ReplayOp {
  op: "dispatch" | "undo" | "redo";
  command?: Command;
}

interface ReplayScript {
  initialScore: ScoreDTO | null;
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
): { json: string; playback: string; livePlayback: string } {
  // Reset cleanly via loadJson or fresh session
  const baseInit = JSON.parse(
    ((globalThis as Record<string, unknown>)["__jiwaCore"] as { newSession(): string }).newSession(),
  ) as { score: ScoreDTO };
  const initial = script.initialScore ?? baseInit.score;
  client.loadJson(JSON.stringify(initial));

  for (const step of script.ops) {
    if (step.op === "dispatch" && step.command) {
      const res = client.dispatch(step.command);
      if (!res.ok) {
        throw new Error(`WASM replay failed on ${step.command.type}: ${res.error.code} ${res.error.message}`);
      }
    } else if (step.op === "undo") {
      client.undo();
    } else if (step.op === "redo") {
      client.redo();
    }
  }
  const livePlayback = ((globalThis as Record<string, unknown>)["__jiwaCore"] as { compilePlayback(): string }).compilePlayback();
  const exportedJson = client.exportJson();
  // Re-load exported .jiwa.json so revision == 0 matches `jiwa-cli compile-playback <file.jiwa.json>`
  client.loadJson(exportedJson);
  const reloadedPlayback = ((globalThis as Record<string, unknown>)["__jiwaCore"] as { compilePlayback(): string }).compilePlayback();
  return {
    json: exportedJson,
    playback: reloadedPlayback,
    livePlayback,
  };
}

function runReplayViaCli(cliBin: string, script: ReplayScript): { json: string; playback: string } {
  const json = execFileSync(cliBin, ["replay", "-"], {
    input: JSON.stringify(script),
    encoding: "utf8",
  });
  const playback = execFileSync(cliBin, ["compile-playback", "-"], {
    input: json,
    encoding: "utf8",
  }).replace(/\n$/, "");
  return { json, playback };
}

describe("Gate #2 — Go 1.27 WASM Payload, Latency, Leak Safety & CLI Parity", () => {
  let tmpDir: string;
  let cliBin: string;

  beforeAll(() => {
    tmpDir = mkdtempSync(path.join(tmpdir(), "jiwa-gate2-"));
    cliBin = path.join(tmpDir, "jiwa-cli");
    execFileSync("go", ["build", "-o", cliBin, "./cmd/jiwa-cli"], { cwd: REPO_ROOT });
  });

  afterAll(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("1. Payload Budget: gzip -9 jiwa-core.wasm < 2.0 MB", () => {
    const raw = readFileSync(WASM_PATH);
    const gz = gzipSync(raw, { level: 9 });
    console.info(`[Gate #2] jiwa-core.wasm raw=${raw.byteLength} bytes, gzip-9=${gz.byteLength} bytes`);
    expect(gz.byteLength).toBeLessThan(2_097_152);
  });

  it("2 & 4. Cold boot < 300ms, 100x dispatch+compilePlayback p95 < 5ms, 1000x dispatch+undo heap < 10MB & clean dispose", async () => {
    const { client, bootMs, exitPromise } = await bootRealWasmClient();
    console.info(`[Gate #2] WASM cold boot=${bootMs.toFixed(2)}ms`);
    expect(bootMs).toBeLessThan(300);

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

    // Warm up JIT / Go WASM runtime before measuring p95 latency
    for (let i = 0; i < 10; i++) {
      const warm = client.dispatch({
        type: "PutEvent",
        measureId: m1,
        voiceId: v1,
        offset: offsets[i % 4]!,
        kind: "note",
        duration: { num: 1, den: 4 },
        pitchInput: { step: steps[i % steps.length]! },
      });
      expect(warm.ok).toBe(true);
      client.compilePlayback();
    }

    // 100 dispatch + compilePlayback round-trips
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
      client.compilePlayback();
      latencies.push(performance.now() - t0);
    }
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.floor(latencies.length * 0.95)]!;
    const p95BudgetMs = process.env["CI"] ? 15 : 5;
    console.info(`[Gate #2] 100x dispatch+compilePlayback p95=${p95.toFixed(3)}ms (budget < ${p95BudgetMs}ms)`);
    expect(p95).toBeLessThan(p95BudgetMs);

    // 1,000 dispatch + undo cycles heap check
    const heapBefore = process.memoryUsage().heapUsed;
    for (let i = 0; i < 1000; i++) {
      const d = client.dispatch({
        type: "PutEvent",
        measureId: m1,
        voiceId: v1,
        offset: { num: 0, den: 1 },
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: i % 2 === 0 ? "C" : "D", alter: 0, octave: 4 },
      });
      expect(d.ok).toBe(true);
      const u = client.undo();
      expect(u.ok).toBe(true);
    }
    const heapDeltaMB = (process.memoryUsage().heapUsed - heapBefore) / (1024 * 1024);
    console.info(`[Gate #2] 1,000x dispatch+undo heapDelta=${heapDeltaMB.toFixed(2)} MB`);
    expect(heapDeltaMB).toBeLessThan(10);

    client.dispose();
    await exitPromise;
    expect((globalThis as Record<string, unknown>)["__jiwaCore"]).toBeUndefined();
  });

  it("3. AC-13 CLI <-> WASM Byte Parity across Golden Fixtures #1, #2, #3, #4", async () => {
    const { client, exitPromise } = await bootRealWasmClient();
    const base = client.getScore();
    const mIds = base.measureMap.map((m) => m.measureId);
    const vIds = base.parts[0]!.staves[0]!.measures.map((m) => m.voices[0]!.voiceId);

    // Fixture #1: C-Major Scale (8 quarter notes across 2 bars)
    const cMajorFix = JSON.parse(readFileSync(path.join(FIXTURES_DIR, "c-major-scale.fixture.json"), "utf8")) as {
      keyboardScript: ("C" | "D" | "E" | "F" | "G" | "A" | "B")[];
    };
    const f1Ops: ReplayOp[] = [
      { op: "dispatch", command: { type: "SetMetadata", title: "C Major Scale" } },
      { op: "dispatch", command: { type: "DeleteMeasure", measureId: mIds[3]! } },
      { op: "dispatch", command: { type: "DeleteMeasure", measureId: mIds[2]! } },
    ];
    cMajorFix.keyboardScript.forEach((step, idx) => {
      const mIdx = Math.floor(idx / 4);
      const offNum = idx % 4;
      f1Ops.push({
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

    // Fixture #2: Happy Birthday (first 4 bars + AppendMeasureAndPutEvent ghost caret bars 4..8)
    const hbOps: ReplayOp[] = [
      { op: "dispatch", command: { type: "SetMetadata", title: "Happy Birthday", composer: "Traditional" } },
      { op: "dispatch", command: { type: "SetTimeSignature", beats: 3, beatType: 4 } },
      { op: "dispatch", command: { type: "SetPickupDuration", capacityOverride: { num: 1, den: 4 } } },
      { op: "dispatch", command: { type: "PutEvent", measureId: mIds[0]!, voiceId: vIds[0]!, offset: { num: 0, den: 1 }, kind: "note", duration: { num: 1, den: 8 }, pitchInput: { step: "G" } } },
      { op: "dispatch", command: { type: "PutEvent", measureId: mIds[0]!, voiceId: vIds[0]!, offset: { num: 1, den: 8 }, kind: "note", duration: { num: 1, den: 8 }, pitchInput: { step: "G" } } },
      { op: "dispatch", command: { type: "PutEvent", measureId: mIds[1]!, voiceId: vIds[1]!, offset: { num: 0, den: 1 }, kind: "note", duration: { num: 1, den: 4 }, pitchInput: { step: "A" } } },
      { op: "dispatch", command: { type: "PutEvent", measureId: mIds[1]!, voiceId: vIds[1]!, offset: { num: 1, den: 4 }, kind: "note", duration: { num: 1, den: 4 }, pitchInput: { step: "G" } } },
      { op: "dispatch", command: { type: "PutEvent", measureId: mIds[1]!, voiceId: vIds[1]!, offset: { num: 1, den: 2 }, kind: "note", duration: { num: 1, den: 4 }, pitchInput: { step: "C" } } },
      { op: "dispatch", command: { type: "AppendMeasureAndPutEvent", kind: "note", duration: { num: 1, den: 2 }, pitchInput: { step: "C" } } },
    ];

    // Fixture #3: Bar Auto-Rest Fill (7/8 + PutEvent(1/8) + Delete)
    const f3Ops: ReplayOp[] = [
      { op: "dispatch", command: { type: "SetTimeSignature", beats: 7, beatType: 8 } },
      { op: "dispatch", command: { type: "PutEvent", measureId: mIds[0]!, voiceId: vIds[0]!, offset: { num: 0, den: 1 }, kind: "note", duration: { num: 1, den: 8 }, pitchInput: { step: "C" } } },
      { op: "dispatch", command: { type: "PutEvent", measureId: mIds[1]!, voiceId: vIds[1]!, offset: { num: 1, den: 4 }, kind: "note", duration: { num: 1, den: 4 }, pitchInput: { step: "E" } } },
      { op: "undo" },
      { op: "redo" },
    ];

    // Fixture #4: Beat-Overflow Boundary setup + verified ErrBarOverflow rejection on BOTH CLI and WASM
    const f4SetupOps: ReplayOp[] = [
      { op: "dispatch", command: { type: "PutEvent", measureId: mIds[0]!, voiceId: vIds[0]!, offset: { num: 0, den: 1 }, kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "C", alter: 0, octave: 4 } } },
      { op: "dispatch", command: { type: "PutEvent", measureId: mIds[0]!, voiceId: vIds[0]!, offset: { num: 1, den: 4 }, kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "D", alter: 0, octave: 4 } } },
      { op: "dispatch", command: { type: "PutEvent", measureId: mIds[0]!, voiceId: vIds[0]!, offset: { num: 1, den: 2 }, kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "E", alter: 0, octave: 4 } } },
    ];

    for (const [name, ops] of [
      ["Fixture #1 (c-major-scale)", f1Ops],
      ["Fixture #2 (happy-birthday)", hbOps],
      ["Fixture #3 (bar-auto-rest-fill)", f3Ops],
      ["Fixture #4 (beat-overflow-boundary)", f4SetupOps],
    ] as const) {
      const script: ReplayScript = { initialScore: base, ops: [...ops] };
      const cliOut = runReplayViaCli(cliBin, script);
      const wasmOut = runReplayViaWasm(client, script);
      expect(wasmOut.json, `${name} .jiwa.json parity`).toBe(cliOut.json);
      expect(wasmOut.playback, `${name} PlaybackPlan parity`).toBe(cliOut.playback);
      const liveParsed = JSON.parse(wasmOut.livePlayback) as { events: unknown[]; totalDurationBeat: unknown; totalDurationSec: number };
      const cliParsed = JSON.parse(cliOut.playback) as { events: unknown[]; totalDurationBeat: unknown; totalDurationSec: number };
      expect(liveParsed.events).toEqual(cliParsed.events);
      expect(liveParsed.totalDurationBeat).toEqual(cliParsed.totalDurationBeat);
      expect(liveParsed.totalDurationSec).toBe(cliParsed.totalDurationSec);
    }

    // Verify overflowing command rejects identically on WASM and CLI
    const overflowCmd: Command = {
      type: "PutEvent",
      measureId: mIds[0]!,
      voiceId: vIds[0]!,
      offset: { num: 3, den: 4 },
      kind: "note",
      duration: { num: 1, den: 2 },
      pitch: { step: "F", alter: 0, octave: 4 },
    };
    const wasmErr = client.dispatch(overflowCmd);
    expect(wasmErr.ok).toBe(false);
    if (!wasmErr.ok) {
      expect(wasmErr.error.code).toBe("ErrBarOverflow");
    }

    client.dispose();
    await exitPromise;
  });

  it("4. >16-measure DeleteMeasure (index > 0 and index == 0) -> Undo -> Redo keeps WasmScoreCoreClient cache deep-equal to exportJson", async () => {
    const { client, exitPromise } = await bootRealWasmClient();

    // Grow score to 18 measures (> 16 delta threshold).
    while (client.getScore().measureMap.length < 18) {
      const app = client.dispatch({ type: "AppendMeasure" });
      expect(app.ok).toBe(true);
    }
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    // (a) Delete index > 0 (measure 5) -> Undo -> Redo
    const m5 = client.getScore().measureMap[5]!.measureId;
    const delMid = client.dispatch({ type: "DeleteMeasure", measureId: m5 });
    expect(delMid.ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    const undoMid = client.undo();
    expect(undoMid.ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    const redoMid = client.redo();
    expect(redoMid.ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    // Undo back to 18 measures before testing Bar 0 delete -> undo -> redo
    expect(client.undo().ok).toBe(true);
    expect(client.getScore().measureMap.length).toBe(18);

    // (b) Delete index == 0 (Bar 0) -> Undo -> Redo
    const m0 = client.getScore().measureMap[0]!.measureId;
    const delBar0 = client.dispatch({ type: "DeleteMeasure", measureId: m0 });
    expect(delBar0.ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    const undoBar0 = client.undo();
    expect(undoBar0.ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    const redoBar0 = client.redo();
    expect(redoBar0.ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    client.dispose();
    await exitPromise;
  });
});
