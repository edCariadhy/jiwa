import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Command, DslStripRequest, EnsemblePreset, MusicXMLWarning, ScoreDTO } from "../../contracts";
import type { WasmCallArg, WasmCommandBridge, WasmMethod, WasmRuntimeLoader } from "../types";
import { WasmScoreCoreClient } from "../wasmClient";
import { clearGoRuntimeTimeouts, type GoRuntimeTimers } from "../wasmLoader";
import { ValidatedPlaybackPlan } from "../../playback/core/validatedPlan";
import type { PlaybackPlan } from "../../contracts/playback";

const WEB_ROOT = path.resolve(__dirname, "../../..");
const REPO_ROOT = path.resolve(WEB_ROOT, "..");
const WASM_EXEC_PATH = path.join(WEB_ROOT, "public", "wasm_exec.js");
const EP1_FIXTURES_DIR = path.join(REPO_ROOT, "docs", "epics", "single-score-mvp", "fixtures");
const EP2_FIXTURES_DIR = path.join(REPO_ROOT, "docs", "epics", "satb-choir", "fixtures");
const CORPUS_DIR = path.join(REPO_ROOT, "testdata", "corpus");
const MAX_WASM_IMPORT_BYTES = 32 * 1024 * 1024;
const WASM_BOOT_DEADLINE_MS = 5_000;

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

async function bootRealWasmClient(wasmBytes: Uint8Array<ArrayBuffer>): Promise<{
  client: WasmScoreCoreClient;
  bootMs: number;
  exitPromise: Promise<void>;
  pendingTimeouts(): number;
}> {
  loadWasmExec();
  const g = globalThis as Record<string, unknown>;
  const GoCtor = g["Go"] as new () => GoRuntimeTimers & {
    importObject: WebAssembly.Imports;
    run(inst: WebAssembly.Instance): Promise<void>;
  };

  const t0 = performance.now();
  const go = new GoCtor();
  const { instance } = await WebAssembly.instantiate(wasmBytes, go.importObject);
  const exitPromise = go.run(instance).finally(() => {
    clearGoRuntimeTimeouts(go);
  });

  const deadline = performance.now() + WASM_BOOT_DEADLINE_MS;
  while (!g["__jiwaCore"]) {
    if (performance.now() >= deadline) {
      clearGoRuntimeTimeouts(go);
      throw new Error(`WASM runtime did not register __jiwaCore within ${WASM_BOOT_DEADLINE_MS}ms`);
    }
    await new Promise<void>((r) => setTimeout(r, 1));
  }
  const bootMs = performance.now() - t0;

  const loader: WasmRuntimeLoader = {
    async load(): Promise<WasmCommandBridge> {
      let alive = true;
      return {
        isReady: () => alive && Boolean(g["__jiwaCore"]),
        call(method: WasmMethod, arg?: WasmCallArg): string {
          const raw = g["__jiwaCore"] as Record<WasmMethod, (a?: WasmCallArg) => string>;
          return raw[method](arg);
        },
        release() {
          if (!alive) return;
          const raw = g["__jiwaCore"] as Record<WasmMethod, (a?: WasmCallArg) => string> | undefined;
          raw?.dispose();
          if (go.exited) clearGoRuntimeTimeouts(go);
          alive = false;
        },
      };
    },
    dispose() {
      const raw = g["__jiwaCore"] as Record<WasmMethod, (a?: WasmCallArg) => string> | undefined;
      raw?.dispose();
      if (go.exited) clearGoRuntimeTimeouts(go);
    },
  };

  const client = new WasmScoreCoreClient(loader);
  await client.init();
  return {
    client,
    bootMs,
    exitPromise,
    pendingTimeouts: () => go._scheduledTimeouts?.size ?? 0,
  };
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

const CLI_MAX_BUFFER = 64 * 1024 * 1024;
const CLI_ENV = { ...process.env, GOMAXPROCS: "1" };

function runEncodeLinkViaCli(cliBin: string, json: string): { ok: true; hash: string } | { ok: false; code: string; message: string } {
  try {
    const out = execFileSync(cliBin, ["encode-link", "--focus=all", "-"], {
      input: json,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
      maxBuffer: CLI_MAX_BUFFER,
      env: CLI_ENV,
    });
    const parsed = JSON.parse(out) as { ok: true; hash: string };
    return { ok: true, hash: parsed.hash };
  } catch (err) {
    const stderr = (err as { stderr?: string | Buffer }).stderr?.toString() ?? "";
    const parsed = JSON.parse(stderr) as { code: string; message: string };
    return { ok: false, code: parsed.code, message: parsed.message };
  }
}

function runMxlImportViaCli(cliBin: string, mxlPath: string) {
  const importOut = execFileSync(cliBin, ["import-xml", mxlPath], { encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV });
  const importRes = JSON.parse(importOut) as { ok: boolean; score: ScoreDTO; warnings?: MusicXMLWarning[] };
  expect(importRes.ok).toBe(true);
  const script: ReplayScript = { initialScore: importRes.score, ops: [] };
  const json = execFileSync(cliBin, ["replay", "-"], { input: JSON.stringify(script), encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV });
  const playbackHuman = execFileSync(cliBin, ["compile-playback", "-"], { input: json, encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV }).replace(/\n$/, "");
  const playbackClean = execFileSync(cliBin, ["compile-playback", "--no-humanize", "-"], { input: json, encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV }).replace(/\n$/, "");
  const lintJson = execFileSync(cliBin, ["lint", "-"], { input: json, encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV }).replace(/\n$/, "");
  const musicXml = execFileSync(cliBin, ["export-xml", "-"], { input: json, encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV });
  const linkOutcome = runEncodeLinkViaCli(cliBin, json);
  return {
    warnings: importRes.warnings ?? [],
    json,
    playbackHuman,
    playbackClean,
    lintJson,
    musicXml,
    linkOutcome,
  };
}

function runReplayViaCli(cliBin: string, script: ReplayScript) {
  const json = execFileSync(cliBin, ["replay", "-"], { input: JSON.stringify(script), encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV });
  const playbackHuman = execFileSync(cliBin, ["compile-playback", "-"], { input: json, encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV }).replace(/\n$/, "");
  const playbackClean = execFileSync(cliBin, ["compile-playback", "--no-humanize", "-"], { input: json, encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV }).replace(/\n$/, "");
  const lintJson = execFileSync(cliBin, ["lint", "-"], { input: json, encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV }).replace(/\n$/, "");
  const musicXml = execFileSync(cliBin, ["export-xml", "-"], { input: json, encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV });
  const linkJson = execFileSync(cliBin, ["encode-link", "--focus=all", "-"], { input: json, encoding: "utf8", maxBuffer: CLI_MAX_BUFFER, env: CLI_ENV });
  const rehearsalHash = (JSON.parse(linkJson) as { hash: string }).hash;
  return { json, playbackHuman, playbackClean, lintJson, musicXml, rehearsalHash };
}

describe("Gate #2 — Go 1.27 WASM Payload, Latency, Leak Safety & CLI Parity", () => {
  let tmpDir: string;
  let cliBin: string;
  let wasmBytes: Uint8Array<ArrayBuffer>;

  beforeAll(() => {
    tmpDir = mkdtempSync(path.join(tmpdir(), "jiwa-gate2-"));
    cliBin = path.join(tmpDir, "jiwa-cli");
    const wasmBin = path.join(tmpDir, "jiwa-core.wasm");
    const buildEnv = { ...process.env, GOMAXPROCS: "2" };
    execFileSync("go", ["build", "-o", cliBin, "./cmd/jiwa-cli"], { cwd: REPO_ROOT, env: buildEnv });
    execFileSync("go", ["build", "-ldflags=-s -w", "-o", wasmBin, "./cmd/jiwa-wasm"], {
      cwd: REPO_ROOT,
      env: { ...buildEnv, GOOS: "js", GOARCH: "wasm" },
    });
    const raw = readFileSync(wasmBin);
    wasmBytes = new Uint8Array(new ArrayBuffer(raw.byteLength));
    wasmBytes.set(raw);
  }, 120_000);

  afterAll(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("1. Payload Budget: gzip -9 jiwa-core.wasm < 2.5 MB (2,621,440 B)", () => {
    const gz = gzipSync(wasmBytes, { level: 9 });
    console.info(`[Gate #2] jiwa-core.wasm raw=${wasmBytes.byteLength} bytes, gzip-9=${gz.byteLength} bytes`);
    expect(gz.byteLength).toBeLessThan(2_621_440);
  });

  it("2 & 4. Cold boot < 300ms, 100x 8-bar SATB+Piano dispatch+compilePlayback+lint p95 < 15ms, 1000x dispatch+undo heap < 15MB & clean dispose", async () => {
    let bestBootMs = Number.POSITIVE_INFINITY;
    for (let attempt = 0; attempt < 3; attempt++) {
      const cold = await bootRealWasmClient(wasmBytes);
      try {
        bestBootMs = Math.min(bestBootMs, cold.bootMs);
      } finally {
        cold.client.dispose();
        await cold.exitPromise;
      }
      if (bestBootMs < 300) break;
    }
    console.info(`[Gate #2] WASM cold boot=${bestBootMs.toFixed(2)}ms (best of up to 3)`);
    expect(bestBootMs).toBeLessThan(300);

    const { client, exitPromise } = await bootRealWasmClient(wasmBytes);
    try {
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
      const p95BudgetMs = 15;
      console.info(`[Gate #2] 100x 8-bar SATB+Piano dispatch+compilePlayback+lint p95=${p95.toFixed(3)}ms (budget < ${p95BudgetMs}ms)`);
      expect(p95).toBeLessThan(p95BudgetMs);

      for (let i = 0; i < 200; i++) {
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
    } finally {
      client.dispose();
      await exitPromise;
    }
    expect((globalThis as Record<string, unknown>)["__jiwaCore"]).toBeUndefined();
  }, 30_000);

  it("3. AC-19 CLI <-> WASM Byte Parity across Epic 1 & Epic 2 Golden Fixtures", async () => {
    const { client, exitPromise } = await bootRealWasmClient(wasmBytes);
    try {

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

    // Epic 3 Fixture #5: *Chord*Command + 4-voice + RemoveVoice + partial tie + Undo/Redo
    client.newPreset("single-melody");
    const cBase = client.getScore();
    const cm0 = cBase.measureMap[0]!.measureId;
    const cm1 = cBase.measureMap[1]!.measureId;
    const cs0 = cBase.parts[0]!.staves[0]!.staffId;
    const cv0 = cBase.parts[0]!.staves[0]!.measures[0]!.voices[0]!.voiceId;
    const cv1 = cBase.parts[0]!.staves[0]!.measures[1]!.voices[0]!.voiceId;
    expect(
      client.dispatch({
        type: "PutChord",
        partId: cBase.parts[0]!.partId,
        staffId: cs0,
        measureId: cm0,
        voiceId: cv0,
        offset: { num: 0, den: 1 },
        duration: { num: 1, den: 1 },
        pitches: [
          { step: "C", alter: 0, octave: 4 },
          { step: "E", alter: 0, octave: 4 },
          { step: "G", alter: 0, octave: 4 },
        ],
      }).ok,
    ).toBe(true);
    const chEv1 = client.getScore().parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!.eventId;
    expect(
      client.dispatch({
        type: "PutChord",
        partId: cBase.parts[0]!.partId,
        staffId: cs0,
        measureId: cm1,
        voiceId: cv1,
        offset: { num: 0, den: 1 },
        duration: { num: 1, den: 1 },
        pitches: [
          { step: "C", alter: 0, octave: 4 },
          { step: "E", alter: 0, octave: 4 },
          { step: "A", alter: 0, octave: 4 },
        ],
      }).ok,
    ).toBe(true);
    const chEv2 = client.getScore().parts[0]!.staves[0]!.measures[1]!.voices[0]!.events[0]!.eventId;
    expect(client.dispatch({ type: "AddVoice", staffId: cs0, measureId: cm0 }).ok).toBe(true);
    expect(client.dispatch({ type: "AddVoice", staffId: cs0, measureId: cm0 }).ok).toBe(true);
    expect(client.dispatch({ type: "AddVoice", staffId: cs0, measureId: cm0 }).ok).toBe(true);
    const cv2 = client.getScore().parts[0]!.staves[0]!.measures[0]!.voices[2]!.voiceId;
    const chordSeedScore = client.getScore();
    const chordParityScript: ReplayScript = {
      initialScore: chordSeedScore,
      ops: [
        { op: "dispatch", command: { type: "AddChordTone", measureId: cm0, voiceId: cv0, eventId: chEv1, pitch: { step: "B", alter: 0, octave: 4 } } },
        { op: "dispatch", command: { type: "RemoveChordTone", measureId: cm0, voiceId: cv0, eventId: chEv1, pitch: { step: "B", alter: 0, octave: 4 } } },
        { op: "dispatch", command: { type: "SetChordPitches", measureId: cm0, voiceId: cv0, eventId: chEv1, pitches: [{ step: "G", alter: 0, octave: 4 }, { step: "C", alter: 0, octave: 4 }, { step: "E", alter: 0, octave: 4 }] } },
        { op: "dispatch", command: { type: "AddSpan", span: { kind: "tie", staffId: cs0, voiceSlot: 0, startEventId: chEv1, endEventId: chEv2, tiePitch: { step: "E", alter: 0, octave: 4 } } } },
        { op: "dispatch", command: { type: "RemoveVoice", staffId: cs0, measureId: cm0, voiceId: cv2 } },
        { op: "undo" },
        { op: "redo" },
      ],
    };

    // Slice 3 Fixture #6: Articulations, Fermatas (note/chord/rest/clear), Ornaments, BatchCommand & Undo/Redo
    client.newPreset("single-melody");
    const eBase = client.getScore();
    const em0 = eBase.measureMap[0]!.measureId;
    const es0 = eBase.parts[0]!.staves[0]!.staffId;
    const ev0 = eBase.parts[0]!.staves[0]!.measures[0]!.voices[0]!.voiceId;
    expect(
      client.dispatch({
        type: "PutEvent",
        partId: eBase.parts[0]!.partId,
        staffId: es0,
        measureId: em0,
        voiceId: ev0,
        offset: { num: 0, den: 1 },
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 4 },
      }).ok,
    ).toBe(true);
    expect(
      client.dispatch({
        type: "PutChord",
        partId: eBase.parts[0]!.partId,
        staffId: es0,
        measureId: em0,
        voiceId: ev0,
        offset: { num: 1, den: 4 },
        duration: { num: 1, den: 4 },
        pitches: [
          { step: "D", alter: 0, octave: 4 },
          { step: "F", alter: 0, octave: 4 },
          { step: "A", alter: 0, octave: 4 },
        ],
      }).ok,
    ).toBe(true);
    const exprSeedScore = client.getScore();
    const exprEvents = exprSeedScore.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
    const eNoteId = exprEvents[0]!.eventId;
    const eChordId = exprEvents[1]!.eventId;
    const eRestId = exprEvents[2]!.eventId;
    const exprParityScript: ReplayScript = {
      initialScore: exprSeedScore,
      ops: [
        { op: "dispatch", command: { type: "ToggleArticulation", measureId: em0, voiceId: ev0, eventId: eNoteId, articulation: "staccato" } },
        { op: "dispatch", command: { type: "ToggleArticulation", measureId: em0, voiceId: ev0, eventId: eNoteId, articulation: "accent" } },
        { op: "dispatch", command: { type: "ToggleArticulation", measureId: em0, voiceId: ev0, eventId: eChordId, articulation: "marcato" } },
        { op: "dispatch", command: { type: "ToggleArticulation", measureId: em0, voiceId: ev0, eventId: eChordId, articulation: "tenuto" } },
        { op: "dispatch", command: { type: "SetFermata", measureId: em0, voiceId: ev0, eventId: eNoteId, fermata: "normal" } },
        { op: "dispatch", command: { type: "SetFermata", measureId: em0, voiceId: ev0, eventId: eChordId, fermata: "angled" } },
        { op: "dispatch", command: { type: "SetFermata", measureId: em0, voiceId: ev0, eventId: eRestId, fermata: "square" } },
        { op: "dispatch", command: { type: "SetFermata", measureId: em0, voiceId: ev0, eventId: eRestId, fermata: null } },
        { op: "dispatch", command: { type: "ToggleOrnament", measureId: em0, voiceId: ev0, eventId: eNoteId, ornament: "trill" } },
        { op: "dispatch", command: { type: "ToggleOrnament", measureId: em0, voiceId: ev0, eventId: eChordId, ornament: "turn" } },
        { op: "dispatch", command: { type: "ToggleOrnament", measureId: em0, voiceId: ev0, eventId: eChordId, ornament: "mordent" } },
        {
          op: "dispatch",
          command: {
            type: "BatchCommand",
            label: "Toggle staccato",
            commands: [
              { type: "ToggleArticulation", measureId: em0, voiceId: ev0, eventId: eNoteId, articulation: "staccato" },
              { type: "ToggleArticulation", measureId: em0, voiceId: ev0, eventId: eChordId, articulation: "staccato" },
            ],
          },
        },
        { op: "undo" },
        { op: "redo" },
      ],
    };

    // Slice 4 Fixture #7: Grace notes (acciaccatura, appoggiatura, Nachschlag), ToggleGraceSlash, ApplyTuplet (3:2), DeleteEvent inside tuplet, RemoveTuplet & Undo/Redo
    client.newPreset("single-melody");
    const gBase = client.getScore();
    const gm0 = gBase.measureMap[0]!.measureId;
    const gs0 = gBase.parts[0]!.staves[0]!.staffId;
    const gp0 = gBase.parts[0]!.partId;
    const gv0 = gBase.parts[0]!.staves[0]!.measures[0]!.voices[0]!.voiceId;
    expect(
      client.dispatch({
        type: "PutEvent",
        partId: gp0,
        staffId: gs0,
        measureId: gm0,
        voiceId: gv0,
        offset: { num: 0, den: 1 },
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 4 },
      }).ok,
    ).toBe(true);
    expect(
      client.dispatch({
        type: "PutEvent",
        partId: gp0,
        staffId: gs0,
        measureId: gm0,
        voiceId: gv0,
        offset: { num: 1, den: 4 },
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "E", alter: 0, octave: 4 },
      }).ok,
    ).toBe(true);
    const graceSeedNote0 = client.getScore().parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!.eventId;
    const graceSeedNote1 = client.getScore().parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[1]!.eventId;
    const accRes = client.dispatch({
      type: "InsertGraceNote",
      partId: gp0,
      staffId: gs0,
      measureId: gm0,
      voiceId: gv0,
      targetEventId: graceSeedNote0,
      kind: "acciaccatura",
      displayDuration: { num: 1, den: 8 },
      pitch: { step: "D", alter: 0, octave: 4 },
    });
    expect(accRes.ok).toBe(true);
    const accEvId = accRes.ok ? (accRes.createdEventId ?? "") : "";
    const tupRes = client.dispatch({
      type: "ApplyTuplet",
      measureId: gm0,
      voiceId: gv0,
      eventId: graceSeedNote1,
      actualNotes: 3,
      normalNotes: 2,
    });
    expect(tupRes.ok).toBe(true);
    const tupScore = client.getScore();
    const tupEvents = tupScore.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
    const firstTupletEv = tupEvents.find((e) => e.tuplet !== undefined)!;
    const tupletGroupId = firstTupletEv.tuplet!.groupId;
    const graceParityScript: ReplayScript = {
      initialScore: tupScore,
      ops: [
        { op: "dispatch", command: { type: "ToggleGraceSlash", measureId: gm0, voiceId: gv0, eventId: accEvId } },
        { op: "dispatch", command: { type: "InsertGraceNote", partId: gp0, staffId: gs0, measureId: gm0, voiceId: gv0, targetEventId: graceSeedNote0, kind: "appoggiatura", displayDuration: { num: 1, den: 8 }, pitch: { step: "B", alter: 0, octave: 3 } } },
        { op: "dispatch", command: { type: "InsertGraceNote", partId: gp0, staffId: gs0, measureId: gm0, voiceId: gv0, kind: "acciaccatura", displayDuration: { num: 1, den: 8 }, pitch: { step: "G", alter: 0, octave: 4 } } },
        { op: "dispatch", command: { type: "DeleteEvent", measureId: gm0, voiceId: gv0, eventId: firstTupletEv.eventId } },
        { op: "dispatch", command: { type: "RemoveTuplet", measureId: gm0, voiceId: gv0, groupId: tupletGroupId } },
        { op: "undo" },
        { op: "redo" },
      ],
    };

    // Slice 5 Fixture #8: Repeats, Voltas & Barlines + AppendMeasure inside multi-bar volta + Undo/Redo
    client.newPreset("single-melody");
    const rSeedScore = client.getScore();
    const rm0 = rSeedScore.measureMap[0]!.measureId;
    const rm1 = rSeedScore.measureMap[1]!.measureId;
    const rm2 = rSeedScore.measureMap[2]!.measureId;
    const rm3 = rSeedScore.measureMap[3]!.measureId;
    const repeatParityScript: ReplayScript = {
      initialScore: rSeedScore,
      ops: [
        { op: "dispatch", command: { type: "SetBarline", measureId: rm3, barlineRight: "final" } },
        { op: "dispatch", command: { type: "ToggleRepeat", measureId: rm0, side: "start" } },
        { op: "dispatch", command: { type: "ToggleRepeat", measureId: rm1, side: "end", times: 3 } },
        { op: "dispatch", command: { type: "ToggleRepeat", measureId: rm1, side: "end" } },
        { op: "dispatch", command: { type: "ToggleRepeat", measureId: rm1, side: "end", times: 3 } },
        { op: "dispatch", command: { type: "SetVolta", measureIds: [rm1, rm2], numbers: [1], text: "1.", openRight: false } },
        { op: "dispatch", command: { type: "AppendMeasure", afterMeasureId: rm1 } },
        { op: "dispatch", command: { type: "SetVolta", measureIds: [rm3], numbers: [2], text: "2.", openRight: true } },
        { op: "dispatch", command: { type: "ClearVolta", measureId: rm1, wholeGroup: false } },
        { op: "dispatch", command: { type: "ClearVolta", measureId: rm2, wholeGroup: true } },
        { op: "undo" },
        { op: "redo" },
      ],
    };

    // Slice 6 Fixture #9: Ensemble presets, SetPartInstrument, SetPartTransposition, AddPart with transpose & Undo/Redo
    client.newPreset("string-quartet");
    const sqSeedScore = client.getScore();
    const sqParityScript: ReplayScript = {
      initialScore: sqSeedScore,
      ops: [
        { op: "dispatch", command: { type: "SetPartInstrument", partId: sqSeedScore.parts[0]!.partId, role: "clarinet", name: "Clarinet in Bb", shortName: "Cl." } },
        { op: "dispatch", command: { type: "SetPartTransposition", partId: sqSeedScore.parts[0]!.partId, transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 } } },
        { op: "dispatch", command: { type: "SetPartTransposition", partId: sqSeedScore.parts[0]!.partId, transpose: { diatonic: -4, chromatic: -7, octaveChange: 0 } } },
        { op: "dispatch", command: { type: "SetPartTransposition", partId: sqSeedScore.parts[0]!.partId, transpose: null } },
        { op: "undo" },
        { op: "redo" },
        { op: "dispatch", command: { type: "AddPart", role: "horn", name: "Horn in F", shortName: "Hn.", clefs: ["treble"], transpose: { diatonic: -4, chromatic: -7, octaveChange: 0 } } },
      ],
    };

    client.newPreset("clarinet-piano");
    const cpSeedScore = client.getScore();
    const cpParityScript: ReplayScript = {
      initialScore: cpSeedScore,
      ops: [
        { op: "dispatch", command: { type: "SetPartInstrument", partId: cpSeedScore.parts[0]!.partId, role: "piano" } },
        { op: "undo" },
        { op: "redo" },
        { op: "dispatch", command: { type: "SetPartInstrument", partId: cpSeedScore.parts[1]!.partId, role: "organ" } },
        { op: "dispatch", command: { type: "SetPartTransposition", partId: cpSeedScore.parts[0]!.partId, transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 } } },
      ],
    };

    for (const [name, script] of [
      ["Epic 1 C-Major Scale", { initialScore: base, ops: ep1CMajorOps } satisfies ReplayScript],
      ["Epic 2 Fixture #1 (Abide With Me SATB)", abideScript],
      ["Epic 2 Fixture #2 (Flow Auto-Tie)", autoTieScript],
      ["Epic 2 Fixture #3 (Voicing Transforms & Lint)", voicingLintScript],
      ["Epic 2 Fixture #4 (MusicXML & Rehearsal Link)", musicXmlLinkScript],
      ["Epic 3 Fixture #5 (Chords, 4-Voice & Partial Tie)", chordParityScript],
      ["Slice 3 Fixture #6 (Articulations, Fermatas & Ornaments)", exprParityScript],
      ["Slice 4 Fixture #7 (Grace Notes & Tuplets)", graceParityScript],
      ["Slice 5 Fixture #8 (Repeats, Voltas & Barlines)", repeatParityScript],
      ["Slice 6 Fixture #9a (String Quartet Ensemble & Transposition)", sqParityScript],
      ["Slice 6 Fixture #9b (Clarinet + Piano Instrument Promotion)", cpParityScript],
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
    } finally {
      client.dispose();
      await exitPromise;
    }
  }, 60_000);

  it("4. >16-measure multistaff DeleteMeasure -> Undo -> Redo keeps WasmScoreCoreClient cache deep-equal to exportJson", async () => {
    const { client, exitPromise } = await bootRealWasmClient(wasmBytes);
    try {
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

    // Slice 5 delta-cache parity on SetBarline / ToggleRepeat / SetVolta / ClearVolta / Undo / Redo
    client.newPreset("single-melody");
    const rm0 = client.getScore().measureMap[0]!.measureId;
    const rm1 = client.getScore().measureMap[1]!.measureId;
    const rm2 = client.getScore().measureMap[2]!.measureId;
    for (const cmd of [
      { type: "SetBarline", measureId: rm2, barlineRight: "double" },
      { type: "ToggleRepeat", measureId: rm0, side: "start" },
      { type: "ToggleRepeat", measureId: rm1, side: "end", times: 3 },
      { type: "SetVolta", measureIds: [rm1], numbers: [1], text: "1.", openRight: false },
      { type: "ClearVolta", measureId: rm1, wholeGroup: true },
    ] satisfies Command[]) {
      expect(client.dispatch(cmd).ok).toBe(true);
      expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));
    }
    expect(client.undo().ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));
    expect(client.redo().ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    // Slice 6 FullScore/delta-cache parity on ensemble presets, SetPartInstrument, SetPartTransposition, AddPart with transpose
    expect(client.newPreset("clarinet-piano").ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));
    const cpP0 = client.getScore().parts[0]!.partId;
    for (const cmd of [
      { type: "SetPartInstrument", partId: cpP0, role: "piano" },
      { type: "SetPartTransposition", partId: cpP0, transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 } },
      { type: "SetPartTransposition", partId: cpP0, transpose: null },
      { type: "AddPart", role: "horn", name: "Horn in F", shortName: "Hn.", clefs: ["treble"], transpose: { diatonic: -4, chromatic: -7, octaveChange: 0 } },
    ] satisfies Command[]) {
      expect(client.dispatch(cmd).ok).toBe(true);
      expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));
    }
    expect(client.undo().ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));
    expect(client.redo().ok).toBe(true);
    expect(client.getScore()).toEqual(JSON.parse(client.exportJson()));

    // JW1 rehearsal hash parity for 5-col Concert C and 6-col transposed clarinet-piano
    const rawCore = (globalThis as Record<string, unknown>)["__jiwaCore"] as {
      encodeRehearsalLink(params?: string): string;
    };
    client.newPreset("single-melody");
    const cHash = (JSON.parse(rawCore.encodeRehearsalLink(JSON.stringify({ mode: "rehearse", focus: "all" }))) as { ok: true; hash: string }).hash;
    const cliCHash = runEncodeLinkViaCli(cliBin, client.exportJson());
    expect(cliCHash).toEqual({ ok: true, hash: cHash });

    client.newPreset("clarinet-piano");
    const tHash = (JSON.parse(rawCore.encodeRehearsalLink(JSON.stringify({ mode: "rehearse", focus: "all" }))) as { ok: true; hash: string }).hash;
    const cliTHash = runEncodeLinkViaCli(cliBin, client.exportJson());
    expect(cliTHash).toEqual({ ok: true, hash: tHash });
    } finally {
      client.dispose();
      await exitPromise;
    }
  }, 30_000);

  it("5. AC-6 binary Uint8Array, string compat, OOM guards, invalid JS args & non-poisoning recovery", async () => {
    const { client, exitPromise, pendingTimeouts } = await bootRealWasmClient(wasmBytes);
    try {
    const rawBridge = (globalThis as Record<string, unknown>)["__jiwaCore"] as {
      importMusicXml(arg?: unknown): string;
    };

    // FX-6.1: Valid Uint8Array .mxl import
    const bachBytes = new Uint8Array(readFileSync(path.join(CORPUS_DIR, "choral", "bach-bwv1.6.mxl")));
    expect(bachBytes.byteLength).toBe(7187);
    const bachRes = client.importMusicXml(bachBytes);
    expect(bachRes.ok).toBe(true);
    expect(client.getScore().parts.length).toBeGreaterThanOrEqual(4);
    const bachJson = client.exportJson();

    // FX-6.2: Backward-compatible minimal MusicXML string import
    const minimalXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list>
  <part id="P1"><measure number="1">
    <attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>
  </measure></part>
</score-partwise>`;
    const strRes = client.importMusicXml(minimalXml);
    expect(strRes.ok).toBe(true);
    expect(client.getScore().parts).toHaveLength(1);
    expect(client.getScore().measureMap).toHaveLength(1);
    const firstEv = client.getScore().parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!;
    expect(firstEv.kind).toBe("note");
    if (firstEv.kind === "note") {
      expect(firstEv.pitch).toEqual({ step: "C", alter: 0, octave: 4 });
    }

    // Snapshot active score & history to prove all subsequent rejections preserve session state.
    const edited = client.dispatch({
      type: "SetMetadata",
      title: "Sentinel",
    });
    expect(edited.ok).toBe(true);
    const sentinelJson = client.exportJson();
    const sentinelHistory = client.getHistoryMeta();

    // FX-6.3: Empty Uint8Array(0)
    const emptyRes = client.importMusicXml(new Uint8Array(0));
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) {
      expect(emptyRes.error.code).toBe("ErrUnsupportedMusicXML");
      expect(emptyRes.history).toEqual(sentinelHistory);
    }

    // FX-6.4: Oversized Uint8Array (> 32 MiB)
    const oversizedBytes = new Uint8Array(MAX_WASM_IMPORT_BYTES + 1);
    const bigRes = client.importMusicXml(oversizedBytes);
    expect(bigRes.ok).toBe(false);
    if (!bigRes.ok) {
      expect(bigRes.error.code).toBe("ErrUnsupportedMusicXML");
      expect(bigRes.history).toEqual(sentinelHistory);
    }

    // FX-6.5: Invalid raw JS argument types (null, undefined, 42, {})
    for (const badArg of [null, undefined, 42, {}]) {
      const parsed = JSON.parse(rawBridge.importMusicXml(badArg)) as {
        ok: boolean;
        error?: { code: string };
        history?: unknown;
      };
      expect(parsed.ok).toBe(false);
      expect(parsed.error?.code).toBe("ErrUnsupportedMusicXML");
      expect(parsed.history).toEqual(sentinelHistory);
    }

    // FX-6.7: Oversized JS string (> 32 MiB chars)
    const oversizedStr = "x".repeat(MAX_WASM_IMPORT_BYTES + 1);
    const bigStrRes = client.importMusicXml(oversizedStr);
    expect(bigStrRes.ok).toBe(false);
    if (!bigStrRes.ok) {
      expect(bigStrRes.error.code).toBe("ErrUnsupportedMusicXML");
      expect(bigStrRes.history).toEqual(sentinelHistory);
    }

    // FX-6.6: Corrupt bytes preserve state, then immediate valid Bach .mxl succeeds cleanly.
    const corruptRes = client.importMusicXml(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00, 0xfe]));
    expect(corruptRes.ok).toBe(false);
    if (!corruptRes.ok) {
      expect(corruptRes.error.code).toBe("ErrUnsupportedMusicXML");
      expect(corruptRes.history).toEqual(sentinelHistory);
    }
    expect(client.exportJson()).toBe(sentinelJson);
    expect(client.getHistoryMeta()).toEqual(sentinelHistory);

    const recovered = client.importMusicXml(bachBytes);
    expect(recovered.ok).toBe(true);
    expect(client.exportJson()).toBe(bachJson);
    } finally {
      client.dispose();
      await exitPromise;
    }
    expect(pendingTimeouts()).toBe(0);
  }, 30_000);

  it("6. AC-7/F-11C CLI <-> WASM byte parity on bach, mozart, joplin, and weber .mxl corpus scores", async () => {
    const { client, exitPromise, pendingTimeouts } = await bootRealWasmClient(wasmBytes);
    try {
    const core = (globalThis as Record<string, unknown>)["__jiwaCore"] as {
      compilePlayback(opts?: string): string;
      lint(): string;
      exportMusicXml(): string;
      encodeRehearsalLink(params?: string): string;
    };

    const repeatedStepExpectations: Record<string, number> = {
      "ensemble/verdi-la-donna-e-mobile.mxl": 70,
      "chamber/mozart-k458-mvt2.mxl": 122,
      "chamber/haydn-op74no1-mvt3.mxl": 208,
      "chamber/schumann-op41no1-mvt2.mxl": 103,
      "keyboard-vocal/joplin-maple-leaf-rag.mxl": 145,
    };

    for (const relPath of [
      "choral/bach-bwv1.6.mxl",
      "choral/bach-bwv10.7.mxl",
      "chamber/mozart-k155-mvt1.mxl",
      "chamber/corelli-op3no1-grave.xml",
      "keyboard-vocal/joplin-maple-leaf-rag.mxl",
      "ensemble/weber-concertino-clarinet.mxl",
      "ensemble/handel-lascia-chio-pianga.mxl",
      "keyboard-vocal/schumann-dichterliebe-no2.xml",
      "chamber/haydn-op74no1-mvt3.mxl",
      "ensemble/verdi-la-donna-e-mobile.mxl",
      "chamber/mozart-k458-mvt2.mxl",
      "chamber/schumann-op41no1-mvt2.mxl",
    ] as const) {
      const mxlPath = path.join(CORPUS_DIR, relPath);
      const cliOut = runMxlImportViaCli(cliBin, mxlPath);

      const mxlBytes = new Uint8Array(readFileSync(mxlPath));
      const wasmRes = client.importMusicXml(mxlBytes);
      expect(wasmRes.ok, `${relPath} WASM import ok`).toBe(true);
      if (!wasmRes.ok) continue;

      expect(wasmRes.warnings ?? [], `${relPath} warnings parity`).toEqual(cliOut.warnings);
      const expectedSteps = repeatedStepExpectations[relPath];
      for (const w of wasmRes.warnings ?? []) {
        expect(w.code, `${relPath} forbidden warning`).not.toBe("WarnChordTruncated");
        expect(w.code, `${relPath} forbidden warning`).not.toBe("WarnExtraVoiceDropped");
        const wText = `${w.code} ${w.element} ${w.message}`;
        expect(wText, `${relPath} forbidden grace/tuplet warning`).not.toMatch(/grace|tuplet|time-modification/i);
        if (expectedSteps !== undefined) {
          expect(wText, `${relPath} forbidden repeat/ending warning`).not.toMatch(/repeat|ending|volta/i);
        }
        if (relPath === "choral/bach-bwv10.7.mxl" || relPath === "ensemble/weber-concertino-clarinet.mxl") {
          expect(w.element, `${relPath} forbidden expression warning`).not.toMatch(/articulation|fermata|ornament/i);
        }
        if (relPath === "ensemble/weber-concertino-clarinet.mxl") {
          expect(w.code, `${relPath} forbidden transposition warning`).not.toBe("WarnTranspositionApplied");
        }
      }
      if (relPath === "ensemble/weber-concertino-clarinet.mxl") {
        const wScore = client.getScore();
        expect(wScore.measureMap[0]?.keySignature?.fifths).toBe(-3);
        expect(wScore.parts[0]?.role).toBe("clarinet");
        expect(wScore.parts[0]?.transpose).toEqual({ diatonic: -1, chromatic: -2 });
      }
      if (relPath === "chamber/mozart-k155-mvt1.mxl") {
        expect(client.getScore().parts.map((p) => p.role)).toEqual(["violin", "violin", "viola", "cello"]);
      }
      if (relPath === "chamber/corelli-op3no1-grave.xml") {
        expect(client.getScore().parts.map((p) => p.role)).toEqual(["violin", "violin", "organ"]);
      }
      const wasmJson = client.exportJson();
      expect(wasmJson, `${relPath} .jiwa.json parity`).toBe(cliOut.json);
      const wasmPlaybackHuman = core.compilePlayback(JSON.stringify({ humanize: true }));
      const wasmPlaybackClean = core.compilePlayback(JSON.stringify({ humanize: false }));
      expect(wasmPlaybackHuman, `${relPath} humanized playback parity`).toBe(cliOut.playbackHuman);
      expect(wasmPlaybackClean, `${relPath} clean playback parity`).toBe(cliOut.playbackClean);
      const parsedPlan = JSON.parse(wasmPlaybackClean) as PlaybackPlan;
      const validated = ValidatedPlaybackPlan.fromDTO(parsedPlan);
      if (expectedSteps !== undefined) {
        expect(validated.measureSpans.length, `${relPath} unrolled measureSpans`).toBe(expectedSteps);
        const midSec = validated.totalDurationSec * 0.5;
        expect(() => validated.resolveFrameAt(midSec, 10000), `${relPath} resolveFrameAt`).not.toThrow();
        expect(() => validated.resolveLoopWindow({ startMeasureIndex: 0, endMeasureIndex: expectedSteps - 1 }), `${relPath} resolveLoopWindow`).not.toThrow();
      }
      expect(core.lint(), `${relPath} lint parity`).toBe(cliOut.lintJson);
      expect(core.exportMusicXml(), `${relPath} exportMusicXml parity`).toBe(cliOut.musicXml);

      const wasmLink = JSON.parse(core.encodeRehearsalLink(JSON.stringify({ mode: "rehearse", focus: "all" }))) as
        | { ok: true; hash: string }
        | { ok: false; error: { code: string; message: string } };
      if (cliOut.linkOutcome.ok) {
        expect(wasmLink, `${relPath} encodeRehearsalLink ok parity`).toMatchObject({ ok: true, hash: cliOut.linkOutcome.hash });
      } else {
        expect(wasmLink.ok, `${relPath} encodeRehearsalLink error ok`).toBe(false);
        if (!wasmLink.ok) {
          expect(wasmLink.error.code, `${relPath} encodeRehearsalLink error code`).toBe(cliOut.linkOutcome.code);
          expect(wasmLink.error.message, `${relPath} encodeRehearsalLink error message`).toBe(cliOut.linkOutcome.message);
        }
      }
    }
    } finally {
      client.dispose();
      await exitPromise;
    }
    expect(pendingTimeouts()).toBe(0);
  }, 60_000);
});
