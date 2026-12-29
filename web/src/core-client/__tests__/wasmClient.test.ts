import { describe, expect, it, vi } from "vitest";
import type {
  Command,
  DispatchResult,
  HistoryMeta,
  PlaybackPlan,
  RehearsalLinkDecodeResult,
  RehearsalLinkEncodeResult,
  ScoreDTO,
} from "../../contracts";
import type { WasmCallArg, WasmCommandBridge, WasmMethod, WasmRuntimeLoader } from "../types";
import { WasmScoreCoreClient } from "../wasmClient";
import { appendVersionQuery, clearGoRuntimeTimeouts } from "../wasmLoader";

declare const __JIWA_WASM_HASH__: string;

const baseScore: ScoreDTO = {
  schemaVersion: "2.0",
  nextId: 15,
  metadata: { title: "", composer: "" },
  measureMap: [
    {
      measureId: "m_1",
      index: 0,
      timeSignature: { beats: 4, beatType: 4 },
      keySignature: { fifths: 0, mode: "major" },
      tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
    },
  ],
  parts: [
    {
      partId: "p_1",
      name: "Melody",
      shortName: "Mel",
      role: "melody",
      staves: [
        {
          staffId: "s_1",
          clef: "treble",
          measures: [
            {
              measureId: "m_1",
              voices: [
                {
                  voiceId: "v_7",
                  events: [{ eventId: "e_11", kind: "rest", duration: { num: 1, den: 1 } }],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  spans: [],
};

function createMockLoader() {
  const calls: Array<{ method: WasmMethod; arg?: WasmCallArg }> = [];
  let ready = true;

  const bridge: WasmCommandBridge = {
    isReady: () => ready,
    release: () => {
      ready = false;
    },
    call: (method: WasmMethod, arg?: WasmCallArg): string => {
      calls.push({ method, arg });
      switch (method) {
        case "newSession":
          return JSON.stringify({
            ok: true,
            score: baseScore,
            history: { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false },
          });
        case "newPreset": {
          const satb: ScoreDTO = {
            ...baseScore,
            nextId: 40,
            parts: [
              { ...baseScore.parts[0]!, partId: "p_1", name: "Soprano", shortName: "S", role: "soprano" },
              { ...baseScore.parts[0]!, partId: "p_2", name: "Alto", shortName: "A", role: "alto" },
            ],
          };
          const res: DispatchResult = {
            ok: true,
            history: { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false },
            affectedMeasureIds: ["m_1"],
            fullScore: satb,
            diagnostics: [],
          };
          return JSON.stringify(res);
        }
        case "dispatch": {
          const parsed = JSON.parse(typeof arg === "string" ? arg : "{}") as Command;
          if (parsed.type === "PutEvent" && parsed.offset.num === 3) {
            const fail: DispatchResult = {
              ok: false,
              error: { code: "ErrBarOverflow", message: "overflow" },
              history: { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false },
            };
            return JSON.stringify(fail);
          }
          const okRes: DispatchResult = {
            ok: true,
            history: { revision: 1, cleanRevision: 0, isDirty: true, canUndo: true, canRedo: false },
            affectedMeasureIds: ["m_1"],
            createdEventId: "e_15",
            diagnostics: [],
            delta: {
              nextId: 16,
              measureOrderChanged: false,
              spansChanged: false,
              updatedMeasures: [
                {
                  measureId: "m_1",
                  meta: baseScore.measureMap[0]!,
                  staffMeasures: [
                    {
                      partId: "p_1",
                      staffId: "s_1",
                      measure: {
                        measureId: "m_1",
                        voices: [
                          {
                            voiceId: "v_7",
                            events: [
                              {
                                eventId: "e_15",
                                kind: "note",
                                duration: { num: 1, den: 4 },
                                pitch: { step: "C", alter: 0, octave: 4 },
                              },
                            ],
                          },
                        ],
                      },
                    },
                  ],
                },
              ],
            },
          };
          return JSON.stringify(okRes);
        }
        case "parseDslAndApply": {
          if (typeof arg === "string" && arg.includes("g4:3")) {
            const fail: DispatchResult = {
              ok: false,
              error: { code: "ErrDslSyntax", message: "invalid duration" },
              dslError: { column: 4, token: "g4:3", message: "invalid duration" },
              history: { revision: 1, cleanRevision: 0, isDirty: true, canUndo: true, canRedo: false },
            };
            return JSON.stringify(fail);
          }
          return JSON.stringify({
            ok: true,
            history: { revision: 2, cleanRevision: 0, isDirty: true, canUndo: true, canRedo: false },
            affectedMeasureIds: ["m_1"],
            diagnostics: [],
          });
        }
        case "lint":
          return JSON.stringify([]);
        case "listRulePacks":
          return JSON.stringify([
            { id: "choral", name: "Choral (SATB)", builtIn: true },
            { id: "strings", name: "Strings", builtIn: true },
            { id: "keyboard", name: "Keyboard", builtIn: true },
            { id: "none", name: "None (Off)", builtIn: true },
          ]);
        case "setRulePack": {
          const req = JSON.parse(typeof arg === "string" ? arg : "{}") as { packId?: string; customJson?: string };
          if (req.packId === "strings") {
            return JSON.stringify({
              ok: true,
              activePack: { id: "strings", name: "Strings", builtIn: true },
              diagnostics: [
                {
                  id: "d_1",
                  code: "TESSITURA_HIGH",
                  severity: "warning",
                  message: "too high",
                  eventIds: ["e_11"],
                  partIds: ["p_1"],
                  measureId: "m_1",
                  rulePackId: "strings",
                },
              ],
            });
          }
          return JSON.stringify({
            ok: false,
            activePack: { id: "choral", name: "Choral (SATB)", builtIn: true },
            diagnostics: [],
            error: { code: "ErrInvalidScore", message: "invalid rule pack JSON" },
          });
        }
        case "markClean": {
          const meta: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: true, canRedo: false };
          return JSON.stringify(meta);
        }
        case "compilePlayback": {
          const plan: PlaybackPlan = {
            scoreRevision: 1,
            tempoBpm: 120,
            totalDurationBeat: { num: 1, den: 1 },
            totalDurationSec: 2.0,
            events: [],
            playheadSpans: [],
            measureSpans: [],
          };
          return JSON.stringify(plan);
        }
        case "encodeRehearsalLink": {
          const res: RehearsalLinkEncodeResult = { ok: true, hash: "#s=1.abc&mode=rehearse&focus=all", charLength: 32 };
          return JSON.stringify(res);
        }
        case "decodeRehearsalLink": {
          const res: RehearsalLinkDecodeResult & { history: HistoryMeta } = {
            ok: true,
            score: baseScore,
            params: { mode: "rehearse", focus: "a" },
            history: { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false },
          };
          return JSON.stringify(res);
        }
        case "importMusicXml":
          if (arg instanceof Uint8Array && arg[0] === 0x50 && arg[4] === 0xde) {
            return JSON.stringify({
              ok: false,
              history: { revision: 1, cleanRevision: 0, isDirty: true, canUndo: true, canRedo: false },
              diagnostics: [],
              error: { code: "ErrUnsupportedMusicXML", message: "corrupt archive" },
            });
          }
          if (arg instanceof Uint8Array && arg[0] === 0x00) {
            return JSON.stringify({
              ok: false,
              error: { code: "ErrUnsupportedMusicXML", message: "wasm bridge disposed" },
            });
          }
          return JSON.stringify({
            ok: true,
            history: { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false },
            affectedMeasureIds: ["m_1"],
            fullScore: baseScore,
            diagnostics: [],
            warnings: [{ code: "WarnUnsupportedElement", message: "ignored grace" }],
          });
        case "exportMusicXml":
          return "<score-partwise/>";
        case "exportJson":
          return JSON.stringify(baseScore, null, 2);
        default:
          return "{}";
      }
    },
  };

  const disposeSpy = vi.fn(() => bridge.release());
  const loader: WasmRuntimeLoader = {
    load: vi.fn(async () => bridge),
    dispose: disposeSpy,
  };

  return { loader, calls, disposeSpy };
}

describe("WasmScoreCoreClient", () => {
  it("serves getScore() and getHistoryMeta() with 0 WASM crossings and handles Epic 2 interop ports", async () => {
    const { loader, calls, disposeSpy } = createMockLoader();
    const client = new WasmScoreCoreClient(loader);
    await client.init();

    const callsAfterInit = calls.length;
    expect(client.getScore().nextId).toBe(15);
    expect(client.getHistoryMeta().isDirty).toBe(false);
    expect(calls.length).toBe(callsAfterInit);

    const bad = client.dispatch({
      type: "PutEvent",
      measureId: "m_1",
      voiceId: "v_7",
      offset: { num: 3, den: 4 },
      kind: "note",
      duration: { num: 1, den: 2 },
      pitchInput: { step: "F" },
    });
    expect(bad.ok).toBe(false);
    expect(client.getScore().nextId).toBe(15);

    const good = client.dispatch({
      type: "PutEvent",
      measureId: "m_1",
      voiceId: "v_7",
      offset: { num: 0, den: 1 },
      kind: "note",
      duration: { num: 1, den: 4 },
      pitchInput: { step: "C" },
    });
    expect(good.ok).toBe(true);
    expect(client.getScore().nextId).toBe(16);

    const badDsl = client.parseDslAndApply({
      input: "g4:3",
      mode: "note",
      staffId: "s_1",
      measureId: "m_1",
      voiceId: "v_7",
      offset: { num: 0, den: 1 },
    });
    expect(badDsl.ok).toBe(false);
    if (!badDsl.ok) {
      expect(badDsl.dslError?.column).toBe(4);
    }

    const preset = client.newPreset("satb-choir");
    expect(preset.ok).toBe(true);
    expect(client.getScore().parts).toHaveLength(2);
    expect(client.lint()).toEqual([]);
    expect(client.exportMusicXml()).toContain("<score-partwise");
    const imp = client.importMusicXml("<score-partwise/>");
    expect(imp.ok).toBe(true);
    expect(imp.warnings).toHaveLength(1);
    const enc = client.encodeRehearsalLink({ mode: "rehearse", focus: "all" });
    expect(enc.ok).toBe(true);
    const dec = client.decodeRehearsalLink("#s=1.abc&mode=rehearse&focus=alto");
    expect(dec.ok).toBe(true);

    const cleaned = client.markClean();
    expect(cleaned.isDirty).toBe(false);

    client.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });

  it("forwards Uint8Array untouched on importMusicXml and preserves state on failure", async () => {
    const { loader, calls } = createMockLoader();
    const client = new WasmScoreCoreClient(loader);
    await client.init();

    // Advance revision so we can verify failed imports never wipe history or active score.
    const edited = client.dispatch({
      type: "PutEvent",
      measureId: "m_1",
      voiceId: "v_7",
      offset: { num: 0, den: 1 },
      kind: "note",
      duration: { num: 1, den: 4 },
      pitchInput: { step: "C" },
    });
    expect(edited.ok).toBe(true);
    const scoreBefore = client.getScore();
    const historyBefore = client.getHistoryMeta();

    const payload = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]);
    const okRes = client.importMusicXml(payload);
    expect(okRes.ok).toBe(true);
    const lastOkArg = calls.at(-1)?.arg;
    expect(lastOkArg).toBe(payload);
    expect(lastOkArg).toBeInstanceOf(Uint8Array);
    expect(Array.from(lastOkArg as Uint8Array)).toEqual([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]);

    // Restore edited state, then exercise failed import with and without history field.
    client.dispatch({
      type: "PutEvent",
      measureId: "m_1",
      voiceId: "v_7",
      offset: { num: 0, den: 1 },
      kind: "note",
      duration: { num: 1, den: 4 },
      pitchInput: { step: "C" },
    });
    const corrupt = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xde, 0xad]);
    const failRes = client.importMusicXml(corrupt);
    expect(failRes.ok).toBe(false);
    if (!failRes.ok) {
      expect(failRes.error.code).toBe("ErrUnsupportedMusicXML");
    }
    expect(client.getScore()).toEqual(scoreBefore);
    expect(client.getHistoryMeta()).toEqual(historyBefore);

    const noHistoryFail = client.importMusicXml(new Uint8Array([0x00]));
    expect(noHistoryFail.ok).toBe(false);
    expect(client.getHistoryMeta()).toEqual(historyBefore);
    expect(client.getScore()).toEqual(scoreBefore);
  });

  it("appends content hash query param for WASM cache busting when non-dev hash is present", () => {
    const versioned = appendVersionQuery("./jiwa-core.wasm", "a1b2c3d4e5f6");
    expect(versioned).toBe("./jiwa-core.wasm?v=a1b2c3d4e5f6");
    expect(versioned).toMatch(/\?v=[0-9a-f]{12}$/);
    expect(appendVersionQuery("./jiwa-core.wasm?foo=1", "a1b2c3d4e5f6")).toBe("./jiwa-core.wasm?foo=1&v=a1b2c3d4e5f6");
    expect(appendVersionQuery("./jiwa-core.wasm", "dev")).toBe("./jiwa-core.wasm");
    expect(appendVersionQuery("./jiwa-core.wasm", undefined)).toBe("./jiwa-core.wasm");
    expect(typeof __JIWA_WASM_HASH__).toBe("string");
    expect(__JIWA_WASM_HASH__).toMatch(/^[0-9a-f]{12}$/);
    expect(appendVersionQuery("./jiwa-core.wasm", __JIWA_WASM_HASH__)).toMatch(
      /^\.\/jiwa-core\.wasm\?v=[0-9a-f]{12}$/,
    );
  });

  it("cancels leaked Go runtime timeouts via clearGoRuntimeTimeouts", async () => {
    let fired = false;
    const timer = setTimeout(() => {
      fired = true;
    }, 10);
    const goStub = {
      exited: true,
      _scheduledTimeouts: new Map([[1, timer]]),
    };
    clearGoRuntimeTimeouts(goStub);
    expect(goStub._scheduledTimeouts.size).toBe(0);
    clearGoRuntimeTimeouts({});
    await new Promise<void>((r) => setTimeout(r, 30));
    expect(fired).toBe(false);
  });

  it("supports listRulePacks and setRulePack (success and fail-closed error) without mutating score or history", async () => {
    const { loader, calls } = createMockLoader();
    const client = new WasmScoreCoreClient(loader);
    await client.init();

    const edited = client.dispatch({
      type: "PutEvent",
      measureId: "m_1",
      voiceId: "v_7",
      offset: { num: 0, den: 1 },
      kind: "note",
      duration: { num: 1, den: 4 },
      pitchInput: { step: "C" },
    });
    expect(edited.ok).toBe(true);
    const scoreBefore = client.getScore();
    const historyBefore = client.getHistoryMeta();

    const packs = client.listRulePacks();
    expect(packs.map((p) => p.id)).toEqual(["choral", "strings", "keyboard", "none"]);
    expect(packs.every((p) => p.builtIn === true)).toBe(true);

    const switched = client.setRulePack({ packId: "strings" });
    expect(switched.ok).toBe(true);
    expect(switched.activePack.id).toBe("strings");
    expect(switched.diagnostics).toHaveLength(1);
    expect(switched.diagnostics[0]?.rulePackId).toBe("strings");
    expect(client.getScore()).toEqual(scoreBefore);
    expect(client.getHistoryMeta()).toEqual(historyBefore);

    const failed = client.setRulePack({ customJson: '{"id":"","ranges":{}}' });
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.error.code).toBe("ErrInvalidScore");
      expect(failed.activePack.id).toBe("choral");
    }
    expect(client.getScore()).toEqual(scoreBefore);
    expect(client.getHistoryMeta()).toEqual(historyBefore);
    expect(calls.some((c) => c.method === "listRulePacks")).toBe(true);
    expect(calls.some((c) => c.method === "setRulePack")).toBe(true);
  });
});
