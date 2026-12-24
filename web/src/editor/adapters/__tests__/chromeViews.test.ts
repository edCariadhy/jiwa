// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import { ChoralLinterRailView } from "../choralLinterRailView";
import { ChromeHeaderView } from "../chromeHeaderView";
import { CommandPaletteView } from "../commandPaletteView";
import { MiniDslStripView } from "../miniDslStripView";
import { OnCanvasTokenView } from "../onCanvasTokenView";

const HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: { title: "Abide With Me", composer: "W. H. Monk" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [{ staffId: "s_s", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_s1", events: [{ eventId: "e_s1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
      },
    ],
    spans: [],
  };
}

describe("Chrome Detox & Arrange Views (EUI-5)", () => {
  it("renders 36px ChromeHeaderView with <= 6 top-level control groups and restores Canvas focus", () => {
    const dispatch = vi.fn();
    const focusCanvas = vi.fn();
    const header = new ChromeHeaderView({ dispatch, focusCanvas });
    expect(header.root.querySelectorAll(".jiwa-header-control").length).toBeLessThanOrEqual(6);

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
    header.render(session.snapshot());

    const playBtn = header.root.querySelector('[data-control-group="transport"] button') as HTMLButtonElement;
    playBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "PlayToggle" });
    expect(focusCanvas).toHaveBeenCalled();
  });

  it("toggles Note <-> Lyric on Tab and shows inline syntax error without closing MiniDslStripView", () => {
    const dispatch = vi.fn();
    const strip = new MiniDslStripView({ dispatch });
    document.body.appendChild(strip.root);
    strip.focus("note");

    const input = strip.root.querySelector("input")!;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(strip.root.textContent).toContain("Lyric");

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "OpenFocusScope", scope: "MiniDslStrip", stripMode: "note" });
    session.applyAction({
      type: "DispatchFailed",
      error: { code: "ErrDslSyntax", message: "Bad token" },
      dslError: { column: 4, token: "xyz", message: "Bad token" },
    });
    strip.render(session.snapshot());
    expect(strip.root.hidden).toBe(false);
    expect(strip.root.querySelector(".jiwa-dsl-error")?.textContent).toContain("Col 4 (xyz): Bad token");
  });

  it("hides ChoralLinterRailView completely (0 visible nodes) in Rehearse posture and traps CommandPalette Esc", () => {
    const dispatch = vi.fn();
    const rail = new ChoralLinterRailView();
    const palette = new CommandPaletteView(dispatch);
    const tokenView = new OnCanvasTokenView({ dispatch, focusCanvas: vi.fn() });

    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: makeScore(),
      history: HIST,
      diagnostics: [{ id: "d1", code: "TESSITURA_HIGH", severity: "warning", message: "High", eventIds: ["e_s1"], partIds: ["p_s"], measureId: "m1" }],
    });
    rail.render(session.snapshot());
    expect(rail.root.hidden).toBe(false);
    expect(rail.root.querySelectorAll(".jiwa-linter-item").length).toBe(1);

    session.applyAction({ type: "TogglePosture" });
    rail.render(session.snapshot());
    tokenView.render(session.snapshot());
    expect(rail.root.hidden).toBe(true);
    expect(rail.root.children.length).toBe(0);
    expect(tokenView.root.hidden).toBe(true);

    palette.focus();
    const palInput = palette.root.querySelector("input")!;
    palInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({ type: "CancelFocusScope" });
  });
});
