// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import {
  EngravedScoreHeaderView,
  buildEngravedScoreHeaderModel,
} from "../engravedScoreHeaderView";

const HIST: HistoryMeta = {
  revision: 1,
  cleanRevision: 1,
  isDirty: false,
  canUndo: false,
  canRedo: false,
};

function makeScore(overrides?: { title?: string; composer?: string; bpm?: number }): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: {
      title: overrides?.title ?? "Abide With Me",
      composer: overrides?.composer ?? "William Henry Monk",
    },
    measureMap: [
      {
        measureId: "m1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: -3, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: overrides?.bpm ?? 96 },
      },
    ],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [
          {
            staffId: "s_s",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_s1",
                    events: [{ eventId: "e_s1", kind: "rest", duration: { num: 1, den: 1 } }],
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
}

describe("EngravedScoreHeaderView", () => {
  it("builds arrange vs rehearse header models cleanly", () => {
    const session = EditorSessionFactory.createBooting();
    expect(buildEngravedScoreHeaderModel(session.snapshot())).toBeNull();

    session.applyAction({
      type: "BootSucceeded",
      score: makeScore({ composer: "" }),
      history: HIST,
      diagnostics: [],
    });
    const arrange = buildEngravedScoreHeaderModel(session.snapshot());
    expect(arrange).toEqual({
      title: "Abide With Me",
      displayTitle: "Abide With Me",
      composer: "",
      displayComposer: "Composer",
      showComposer: true,
      bpm: 96,
      editable: true,
    });

    session.applyAction({ type: "TogglePosture" });
    const rehearse = buildEngravedScoreHeaderModel(session.snapshot());
    expect(rehearse).toEqual({
      title: "Abide With Me",
      displayTitle: "Abide With Me",
      composer: "",
      displayComposer: "",
      showComposer: false,
      bpm: 96,
      editable: false,
    });
  });

  it("renders title, composer, SVG tempo glyph and dispatches inline edits in Arrange", () => {
    const dispatch = vi.fn();
    const focusCanvas = vi.fn();
    const view = new EngravedScoreHeaderView({ dispatch, focusCanvas });
    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: makeScore(),
      history: HIST,
      diagnostics: [],
    });
    view.render(session.snapshot());

    const titleEl = view.root.querySelector('[data-testid="score-header-title"]') as HTMLButtonElement;
    const composerEl = view.root.querySelector('[data-testid="score-header-composer"]') as HTMLButtonElement;
    const tempoEl = view.root.querySelector('[data-testid="score-header-tempo"]') as HTMLButtonElement;
    const input = view.root.querySelector('[data-testid="score-header-input"]') as HTMLInputElement;
    const form = view.root.querySelector("form") as HTMLFormElement;

    expect(titleEl.textContent).toBe("Abide With Me");
    expect(composerEl.textContent).toBe("William Henry Monk");
    expect(tempoEl.textContent).toContain("= 96");
    expect(tempoEl.querySelector("svg.jiwa-tempo-glyph")).not.toBeNull();

    // Edit title
    titleEl.click();
    expect(form.hidden).toBe(false);
    input.value = "Evening Hymn";
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(dispatch).toHaveBeenCalledWith({ type: "OpenFocusScope", scope: "InlineTokenEditor" });
    expect(dispatch).toHaveBeenCalledWith({ type: "SetMetadata", title: "Evening Hymn" });
    expect(dispatch).toHaveBeenCalledWith({ type: "CancelFocusScope" });
    expect(focusCanvas).toHaveBeenCalled();

    // Edit tempo (valid)
    dispatch.mockClear();
    tempoEl.click();
    input.value = "108";
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(dispatch).toHaveBeenCalledWith({ type: "SetTempo", bpm: 108 });

    // Edit tempo (out of range ignored)
    dispatch.mockClear();
    tempoEl.click();
    input.value = "999";
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: "SetTempo" }));
  });
});
