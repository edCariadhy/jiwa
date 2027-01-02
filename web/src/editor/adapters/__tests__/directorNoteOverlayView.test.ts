// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { HistoryMeta, RenderedScore, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import { DirectorNoteOverlayView, DirectorNotePageProjection } from "../directorNoteOverlayView";

const HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeScore(text = "Breathe before cadence"): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: { title: "Director Note Fixture", composer: "Test" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } },
      { measureId: "m2", index: 1, timeSignature: { beats: 4, beatType: 4 } },
    ],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [{ staffId: "s_s", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_s1", events: [{ eventId: "e_s1", kind: "rest", duration: { num: 1, den: 1 } }] }] }, { measureId: "m2", voices: [{ voiceId: "v_s2", events: [{ eventId: "e_s2", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
      },
    ],
    spans: [],
    directorNotes: [{ noteId: "dn_1", measureId: "m2", text }],
  };
}

function makeRendered(): RenderedScore {
  return {
    pages: [{ pageIndex: 0, viewBox: "0 0 1000 400", width: 1000, height: 400, svgMarkup: "<svg></svg>" }],
    events: new Map(),
    measures: new Map([
      ["m2", { measureId: "m2", measureNumber: 2, pageIndex: 0, systemIndex: 0, bbox: { x: 250, y: 40, width: 200, height: 100 }, contentStartX: 260, contentEndX: 450, mNumBBox: { x: 250, y: 20, width: 24, height: 16 }, staffTop: 40, staffBottom: 140 }],
    ]),
    staves: [],
    systems: [],
    staffNByStaffId: new Map([["s_s", 1]]),
    renderDurationMs: 1,
  };
}

describe("DirectorNoteOverlayView", () => {
  it("projects top-right coordinates, caches 60fps signatures, and enforces Arrange edit vs Rehearse read-only airgap", () => {
    const score = makeScore();
    const rendered = makeRendered();
    const projected = DirectorNotePageProjection.projectPage(0, "0 0 1000 400", rendered, score.directorNotes ?? [], null);
    expect(projected).toHaveLength(1);
    expect(projected[0]?.leftPct).toBeCloseTo(45, 2);
    expect(projected[0]?.topPct).toBeCloseTo(5, 2);

    const dispatch = vi.fn();
    const view = new DirectorNoteOverlayView({ dispatch });
    const pageEl = document.createElement("div");
    view.attachPage(0, pageEl);
    document.body.append(pageEl, view.editorHost);

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score, history: HIST, diagnostics: [] });
    view.render(session.snapshot(), rendered);

    const badgeBefore = pageEl.querySelector('[data-testid="director-note-badge"]') as HTMLButtonElement;
    expect(badgeBefore.tagName).toBe("BUTTON");
    expect(badgeBefore.textContent).toBe("Breathe before cadence");

    // 30 PlayheadTicks preserve exact badge DOM node identity
    for (let i = 1; i <= 30; i++) {
      session.applyAction({
        type: "PlayheadTick",
        frame: { timeSec: i * 0.05, effectiveRateBps: 10000, activeMeasureId: "m2", activeEventIdsByStaff: {}, progressInMeasure: 0.3, activeEventId: null, progressInEvent: 0 },
      });
      view.render(session.snapshot(), rendered);
    }
    expect(pageEl.querySelector('[data-testid="director-note-badge"]')).toBe(badgeBefore);

    // Click badge dispatches OpenDirectorNoteEditor
    badgeBefore.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "OpenDirectorNoteEditor", measureId: "m2", noteId: "dn_1" });

    // Open Arrange editor + focus fence
    session.applyAction({ type: "OpenDirectorNoteEditor", measureId: "m2", noteId: "dn_1" });
    view.focusEditor();
    view.render(session.snapshot(), rendered);
    const input = view.editorHost.querySelector('[data-testid="director-note-input"]') as HTMLTextAreaElement;
    expect(document.activeElement).toBe(input);
    const delBtn = view.editorHost.querySelector('[data-testid="director-note-delete-btn"]') as HTMLButtonElement;
    expect(delBtn.disabled).toBe(false);
    input.value = "Hold breath";
    (view.editorHost.querySelector("form") as HTMLFormElement).dispatchEvent(new Event("submit", { cancelable: true }));
    expect(dispatch).toHaveBeenCalledWith({ type: "SaveDirectorNoteEditor", text: "Hold breath" });

    // Switch to Rehearse -> 0 Arrange edit DOM nodes, read-only <span role="note">
    dispatch.mockClear();
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    view.render(session.snapshot(), rendered);
    expect(view.editorHost.children.length).toBe(0);
    expect(document.querySelectorAll('[data-testid="director-note-editor"], [data-testid="director-note-input"], [data-testid="director-note-save-btn"], [data-testid="director-note-delete-btn"]')).toHaveLength(0);
    const roBadge = pageEl.querySelector('[data-testid="director-note-badge"]') as HTMLElement;
    expect(roBadge.tagName).toBe("SPAN");
    expect(roBadge.getAttribute("role")).toBe("note");
    roBadge.click();
    expect(dispatch).not.toHaveBeenCalled();

    // Hiding in Rehearse clears all badges
    session.applyAction({ type: "ToggleDirectorNotesInRehearse", visible: false });
    view.render(session.snapshot(), rendered);
    expect(pageEl.querySelectorAll('[data-testid="director-note-badge"]')).toHaveLength(0);

    pageEl.remove();
    view.editorHost.remove();
  });

  it("escapes XSS payloads in both Arrange and Rehearse and has zero HTML-injection sinks or lazy imports", () => {
    const src = readFileSync(resolve(__dirname, "../directorNoteOverlayView.ts"), "utf8");
    expect(src).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|directionEditorPopoverView/);

    const xss = '<img src=x onerror="window.__xss=1">';
    const view = new DirectorNoteOverlayView({ dispatch: vi.fn() });
    const pageEl = document.createElement("div");
    view.attachPage(0, pageEl);
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(xss), history: HIST, diagnostics: [] });
    view.render(session.snapshot(), makeRendered());
    expect(pageEl.querySelector('[data-testid="director-note-badge"]')?.textContent).toBe(xss);
    expect(pageEl.querySelectorAll("img")).toHaveLength(0);

    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    view.render(session.snapshot(), makeRendered());
    expect(pageEl.querySelector('[data-testid="director-note-badge"]')?.textContent).toBe(xss);
    expect(pageEl.querySelectorAll("img")).toHaveLength(0);
    expect((window as { __xss?: unknown }).__xss).toBeUndefined();
  });
});
