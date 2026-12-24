// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import { RehearseDockView } from "../rehearseDockView";

const HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeSatbScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: { title: "Abide", composer: "" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      { partId: "p_s", name: "Soprano", shortName: "S", role: "soprano", staves: [{ staffId: "s_s", clef: "treble", measures: [] }] },
      { partId: "p_a", name: "Alto", shortName: "A", role: "alto", staves: [{ staffId: "s_a", clef: "treble", measures: [] }] },
    ],
    spans: [],
  };
}

describe("RehearseDockView (EUI-6)", () => {
  it("dispatches Spotlight, HardSolo, MissingOne, TempoTrainer, and clamped 2D Stage drag", () => {
    const dispatch = vi.fn();
    const dock = new RehearseDockView({ dispatch });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeSatbScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "TogglePosture" });
    dock.render(session.snapshot());

    expect(dock.root.hidden).toBe(false);

    const altoPill = dock.root.querySelector('button[data-part-id="p_a"]') as HTMLButtonElement;
    altoPill.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "SetSpotlight", partId: "p_a" });

    altoPill.dispatchEvent(new MouseEvent("click", { shiftKey: true, bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({ type: "SetHardSolo", partId: "p_a" });

    const muteAlto = dock.root.querySelector('button[aria-label="Mute Alto"]') as HTMLButtonElement;
    muteAlto.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "ToggleMissingOne", partId: "p_a" });

    const rate75 = dock.root.querySelector('button[data-rate-bps="7500"]') as HTMLButtonElement;
    rate75.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "SetTempoTrainerRate", rateBps: 7500 });

    const stageEl = dock.root.querySelector(".jiwa-stage-2d") as HTMLDivElement;
    vi.spyOn(stageEl, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 140,
      height: 80,
      right: 140,
      bottom: 80,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const nodeS = dock.root.querySelector('.jiwa-stage-node[data-part-id="p_s"]') as HTMLDivElement;
    nodeS.dispatchEvent(new MouseEvent("pointerdown", { clientX: 200, clientY: -10, bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "SetStagePosition",
      partId: "p_s",
      position: { x: 1, y: 0 },
    });
  });
});
