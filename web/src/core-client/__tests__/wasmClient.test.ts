import { describe, expect, it, vi } from "vitest";
import type { Command, DispatchResult, HistoryMeta, PlaybackPlan, ScoreDTO } from "../../contracts";
import type { WasmCommandBridge, WasmMethod, WasmRuntimeLoader } from "../types";
import { WasmScoreCoreClient } from "../wasmClient";

const baseScore: ScoreDTO = {
  schemaVersion: "1.0",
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
};

function createMockLoader() {
  const calls: Array<{ method: WasmMethod; arg?: string }> = [];
  let ready = true;

  const bridge: WasmCommandBridge = {
    isReady: () => ready,
    release: () => {
      ready = false;
    },
    call: (method: WasmMethod, arg?: string): string => {
      calls.push({ method, arg });
      switch (method) {
        case "newSession":
          return JSON.stringify({
            ok: true,
            score: baseScore,
            history: { revision: 0, cleanRevision: 0, isDirty: false, canUndo: false, canRedo: false },
          });
        case "dispatch": {
          const parsed = JSON.parse(arg ?? "{}") as Command;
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
            delta: {
              nextId: 16,
              measureOrderChanged: false,
              updatedMeasures: [
                {
                  measureId: "m_1",
                  meta: baseScore.measureMap[0]!,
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
          };
          return JSON.stringify(okRes);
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
          };
          return JSON.stringify(plan);
        }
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
  it("serves getScore() and getHistoryMeta() with 0 WASM crossings and preserves state on error", async () => {
    const { loader, calls, disposeSpy } = createMockLoader();
    const client = new WasmScoreCoreClient(loader);
    await client.init();

    const callsAfterInit = calls.length;
    expect(client.getScore().nextId).toBe(15);
    expect(client.getHistoryMeta().isDirty).toBe(false);
    expect(calls.length).toBe(callsAfterInit);

    // Rejected dispatch leaves cached score untouched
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

    // Valid dispatch updates cache via delta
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
    expect(client.getHistoryMeta().isDirty).toBe(true);

    // markClean updates historyMeta
    const cleaned = client.markClean();
    expect(cleaned.isDirty).toBe(false);
    expect(client.getHistoryMeta().isDirty).toBe(false);

    // dispose forwards cleanly
    client.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
  });
});
