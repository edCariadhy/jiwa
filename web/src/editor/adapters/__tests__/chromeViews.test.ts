// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../../domain/editorSession";
import { ChoralLinterRailView } from "../choralLinterRailView";
import { ChromeHeaderView } from "../chromeHeaderView";
import { CommandPaletteView } from "../commandPaletteView";
import { CursorMicroHudView } from "../cursorMicroHudView";
import { EmptyPresetView, type HeroAuditionState } from "../emptyPresetView";
import { ImportErrorBannerView } from "../importErrorBannerView";
import { ImportWarningBannerView } from "../importWarningBannerView";
import { MiniDslStripView } from "../miniDslStripView";
import { OnCanvasTokenView } from "../onCanvasTokenView";
import { ShortcutModalView } from "../shortcutModalView";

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

  it("separates fatal error banner from dismissible warning banner and exposes .mxl import selectors (FX-9.1–FX-9.3)", () => {
    const dispatch = vi.fn();
    const errBanner = new ImportErrorBannerView(dispatch);
    const warnBanner = new ImportWarningBannerView(dispatch);
    const header = new ChromeHeaderView({ dispatch, focusCanvas: vi.fn() });
    const empty = new EmptyPresetView(dispatch);

    expect(errBanner.root.dataset.testid).toBe("import-error-banner");
    expect(errBanner.root.getAttribute("role")).toBe("alert");
    expect(warnBanner.root.dataset.testid).toBe("import-warning-banner");
    expect(warnBanner.root.getAttribute("role")).toBe("status");
    expect(warnBanner.root.getAttribute("aria-live")).toBe("polite");

    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: HIST, diagnostics: [] });

    // FX-9.1: clean state -> both hidden
    errBanner.render(session.snapshot());
    warnBanner.render(session.snapshot());
    expect(errBanner.root.hidden).toBe(true);
    expect(warnBanner.root.hidden).toBe(true);

    // FX-9.2: warnings only -> error hidden, warning visible
    const w1 = { code: "WarnUnclosedSpan" as const, measureNumber: 1, element: "dynamic", message: "Deferred dynamic" };
    const w2 = { code: "WarnUnclosedSpan" as const, measureNumber: 2, element: "wedge", message: "Unclosed wedge" };
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "load",
      score,
      history: HIST,
      diagnostics: [],
      warnings: [w1, w2],
    });
    errBanner.render(session.snapshot());
    warnBanner.render(session.snapshot());
    expect(errBanner.root.hidden).toBe(true);
    expect(warnBanner.root.hidden).toBe(false);
    expect(warnBanner.root.textContent).toContain("2");
    expect(warnBanner.root.textContent).toContain("Deferred dynamic");

    const dismissWarnBtn = warnBanner.root.querySelector('[data-testid="dismiss-warnings-btn"]') as HTMLButtonElement;
    dismissWarnBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "DismissWarnings" });

    // FX-9.3: fatal error only -> error visible, warning hidden
    session.applyAction({ type: "DismissWarnings" });
    session.applyAction({
      type: "DispatchFailed",
      error: { code: "ErrUnsupportedMusicXML", message: "Unsupported MusicXML" },
    });
    errBanner.render(session.snapshot());
    warnBanner.render(session.snapshot());
    expect(errBanner.root.hidden).toBe(false);
    expect(errBanner.root.textContent).toContain("Unsupported MusicXML");
    expect(warnBanner.root.hidden).toBe(true);

    // Entry-point copy & testids
    const menuImportBtn = header.root.querySelector('[data-testid="import-musicxml-btn"]') as HTMLButtonElement;
    expect(menuImportBtn.textContent).toBe("Import .musicxml / .mxl…");
    const emptyImportBtn = empty.root.querySelector('[data-testid="empty-import-musicxml-btn"]') as HTMLButtonElement;
    expect(emptyImportBtn.textContent).toBe("Import .musicxml / .mxl");
  });

  it("F-12A/C: renders Chord Entry (Q), V2/4, Select (chord · N) in Micro-HUD and new chord/voice items in Cmd+K", () => {
    const dispatch = vi.fn();
    const hud = new CursorMicroHudView();
    const palette = new CommandPaletteView(dispatch);
    const base = makeScore();
    const fourVoiceChord: ScoreDTO = {
      ...base,
      parts: [
        {
          ...base.parts[0]!,
          staves: [
            {
              ...base.parts[0]!.staves[0]!,
              measures: [
                {
                  measureId: "m1",
                  voices: [0, 1, 2, 3].map((slot) => ({
                    voiceId: `v${slot}`,
                    events:
                      slot === 0
                        ? [
                            {
                              eventId: "e_ch1",
                              kind: "chord" as const,
                              duration: { num: 1, den: 1 },
                              pitches: [
                                { step: "C", alter: 0, octave: 4 },
                                { step: "E", alter: 0, octave: 4 },
                                { step: "G", alter: 0, octave: 4 },
                              ],
                            },
                          ]
                        : [{ eventId: `e_r${slot}`, kind: "rest" as const, duration: { num: 1, den: 1 } }],
                  })),
                },
              ],
            },
          ],
        },
      ],
    };

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: fourVoiceChord, history: HIST, diagnostics: [] });
    session.applyAction({ type: "CycleVoiceSlot" });
    session.applyAction({ type: "ToggleSameStaffChordMode" });
    hud.render(session.snapshot());
    expect(hud.root.textContent).toContain("V2/4");
    expect(hud.root.textContent).toContain("Chord Entry (Q)");

    session.applyAction({ type: "PointerClickEvent", eventId: "e_ch1" });
    session.applyAction({ type: "CancelOrNavigate" });
    hud.render(session.snapshot());
    expect(hud.root.textContent).toContain("Select (chord · 3)");

    palette.focus();
    const text = palette.root.textContent ?? "";
    expect(text).toContain("Toggle Chord Mode (Same-Staff)");
    expect(text).toContain("Add Chord Tone: +3rd");
    expect(text).toContain("Add Chord Tone: +5th");
    expect(text).toContain("Add Chord Tone: +Octave");
    expect(text).toContain("Remove Top Chord Tone");
    expect(text).toContain("Add Voice to Staff (up to 4)");
    expect(text).toContain("Remove Active Voice (V2–V4)");
    expect(text).toContain("Switch to Voice 1");
    expect(text).toContain("Switch to Voice 4");
  });

  it("F-12B/F-12C/F-12N4: exposes all 8 expression palette/shortcut items, renders Micro-HUD badges, and preserves header cap", () => {
    const dispatch = vi.fn();
    const header = new ChromeHeaderView({ dispatch, focusCanvas: vi.fn() });
    expect(header.root.querySelectorAll(".jiwa-header-control").length).toBeLessThanOrEqual(6);

    const palette = new CommandPaletteView(dispatch);
    palette.focus();
    const expectedLabels = [
      "Toggle Staccato",
      "Toggle Accent",
      "Toggle Marcato",
      "Toggle Tenuto",
      "Toggle Fermata",
      "Toggle Trill",
      "Toggle Turn",
      "Toggle Mordent",
    ];
    for (const label of expectedLabels) {
      expect(palette.root.textContent).toContain(label);
    }
    const turnBtn = Array.from(palette.root.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Toggle Turn"),
    ) as HTMLButtonElement;
    turnBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "ToggleOrnament", ornament: "turn" });

    const shortcuts = new ShortcutModalView(dispatch);
    for (const token of ["Shift+S", "Shift+U", "Shift+T", "H", "Shift+R", "Shift+O"]) {
      expect(shortcuts.root.textContent).toContain(token);
    }

    const hud = new CursorMicroHudView();
    const exprScore: ScoreDTO = {
      ...makeScore(),
      parts: [
        {
          ...makeScore().parts[0]!,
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
                      events: [
                        {
                          eventId: "e_expr",
                          kind: "note",
                          duration: { num: 1, den: 4 },
                          pitch: { step: "C", alter: 0, octave: 4 },
                          articulations: ["staccato", "accent"],
                          fermata: "normal",
                          ornaments: ["trill"],
                        },
                        { eventId: "e_rest", kind: "rest", duration: { num: 3, den: 4 } },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: exprScore, history: HIST, diagnostics: [] });
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "edit",
      score: exprScore,
      history: { ...HIST, revision: 2, isDirty: true },
      diagnostics: [],
      createdEventId: "e_expr",
    });
    hud.render(session.snapshot());
    expect(hud.root.textContent).toContain("stacc, acc, fermata, trill");

    // Selecting clean rest clears badges.
    session.applyAction({ type: "PointerClickEvent", eventId: "e_rest" });
    hud.render(session.snapshot());
    expect(hud.root.textContent).not.toContain("stacc");
    expect(hud.root.textContent).not.toContain("fermata");
  });

  it("F-12A/F-12C: exposes all 5 grace/tuplet palette & shortcut entries and renders grace/tuplet Micro-HUD badges", () => {
    const dispatch = vi.fn();
    const header = new ChromeHeaderView({ dispatch, focusCanvas: vi.fn() });
    expect(header.root.querySelectorAll(".jiwa-header-control").length).toBeLessThanOrEqual(6);

    const palette = new CommandPaletteView(dispatch);
    palette.focus();
    const expectedLabels = [
      "Insert Acciaccatura (Slashed Grace)",
      "Insert Appoggiatura (Unslashed Grace)",
      "Toggle Grace Slash",
      "Apply Triplet (3:2)",
      "Remove Tuplet",
    ];
    for (const label of expectedLabels) {
      expect(palette.root.textContent).toContain(label);
    }
    const tripletBtn = Array.from(palette.root.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Apply Triplet (3:2)"),
    ) as HTMLButtonElement;
    tripletBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 });

    const shortcuts = new ShortcutModalView(dispatch);
    expect(shortcuts.root.textContent).toContain("/ / P / Shift+N");
    expect(shortcuts.root.textContent).toContain("Y / Shift+Y");

    const hud = new CursorMicroHudView();
    const score: ScoreDTO = {
      ...makeScore(),
      parts: [
        {
          ...makeScore().parts[0]!,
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
                      events: [
                        {
                          eventId: "e_acc",
                          kind: "note",
                          duration: { num: 0, den: 1 },
                          pitch: { step: "D", alter: 0, octave: 4 },
                          grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
                        },
                        {
                          eventId: "e_app",
                          kind: "note",
                          duration: { num: 0, den: 1 },
                          pitch: { step: "E", alter: 0, octave: 4 },
                          grace: { kind: "appoggiatura", displayDuration: { num: 1, den: 8 } },
                        },
                        {
                          eventId: "e_tup",
                          kind: "note",
                          duration: { num: 1, den: 12 },
                          pitch: { step: "C", alter: 0, octave: 4 },
                          tuplet: { groupId: "t1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score, history: HIST, diagnostics: [] });

    session.applyAction({ type: "PointerClickEvent", eventId: "e_acc" });
    hud.render(session.snapshot());
    expect(hud.root.textContent).toContain("grace:acc");

    session.applyAction({ type: "PointerClickEvent", eventId: "e_app" });
    hud.render(session.snapshot());
    expect(hud.root.textContent).toContain("grace:unacc");

    session.applyAction({ type: "PointerClickEvent", eventId: "e_tup" });
    hud.render(session.snapshot());
    expect(hud.root.textContent).toContain("tuplet 3:2");
  });

  it("F-12A/F-12B/F-12C: exposes all 10 repeat/volta/barline palette items, shortcut rows, and Micro-HUD badges", () => {
    const dispatch = vi.fn();
    const header = new ChromeHeaderView({ dispatch, focusCanvas: vi.fn() });
    expect(header.root.querySelectorAll(".jiwa-header-control").length).toBeLessThanOrEqual(6);

    const palette = new CommandPaletteView(dispatch);
    palette.focus();
    const expectedLabels = [
      "Toggle Repeat Start (|:)",
      "Toggle Repeat End (:|)",
      "Cycle Volta Ending (1. / 2. / Clear)",
      "Set 1st Ending (1.)",
      "Set 2nd Ending (2. Open)",
      "Clear Volta Ending",
      "Cycle Barline (Regular / || / |])",
      "Set Double Barline (||)",
      "Set Final Barline (|])",
      "Reset Regular Barline",
    ];
    for (const label of expectedLabels) {
      expect(palette.root.textContent).toContain(label);
    }
    const finalBtn = Array.from(palette.root.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Set Final Barline (|])"),
    ) as HTMLButtonElement;
    finalBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "SetBarline", barlineRight: "final" });

    const shortcuts = new ShortcutModalView(dispatch);
    expect(shortcuts.root.textContent).toContain("{ / }");
    expect(shortcuts.root.textContent).toContain("; / ' / Shift+L");

    const hud = new CursorMicroHudView();
    const barScore: ScoreDTO = {
      ...makeScore(),
      measureMap: [
        {
          measureId: "m1",
          index: 0,
          timeSignature: { beats: 4, beatType: 4 },
          barlineLeft: "repeat-start",
          barlineRight: "repeat-end",
          volta: { groupId: "g1", numbers: [1], openRight: false },
        },
      ],
    };
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: barScore, history: HIST, diagnostics: [] });
    hud.render(session.snapshot());
    expect(hud.root.textContent).toContain("|:");
    expect(hud.root.textContent).toContain(":|");
    expect(hud.root.textContent).toContain("1.");
  });

  it("Slice 6: appends chamber presets, part instrument/transposition <select> controls after clefSelect, Cmd+K actions & Micro-HUD transposition badge", () => {
    const dispatch = vi.fn();
    const focusCanvas = vi.fn();
    const header = new ChromeHeaderView({ dispatch, focusCanvas });
    const empty = new EmptyPresetView(dispatch);
    const tokenView = new OnCanvasTokenView({ dispatch, focusCanvas });
    const palette = new CommandPaletteView(dispatch);
    const hud = new CursorMicroHudView();

    // Header keeps <= 6 groups and preserves "jiwa ▾" & "New: Single Melody" before new presets.
    expect(header.root.querySelectorAll(".jiwa-header-control").length).toBeLessThanOrEqual(6);
    const menuLabels = Array.from(header.root.querySelectorAll(".jiwa-dropdown-menu button")).map((b) => b.textContent);
    const smIdx = menuLabels.indexOf("New: Single Melody");
    expect(smIdx).toBeGreaterThanOrEqual(0);
    expect(menuLabels[smIdx + 1]).toBe("New: String Quartet");
    expect(menuLabels[smIdx + 2]).toBe("New: Clarinet + Piano");

    const emptyLabels = Array.from(empty.root.querySelectorAll('[data-testid="studio-home-templates"] button')).map((b) => b.textContent);
    expect(emptyLabels).toEqual([
      "SATB Choir",
      "SSAATTBB 8-Part",
      "SATB + Piano",
      "Single Melody",
      "String Quartet",
      "Clarinet + Piano",
    ]);
    expect(empty.root.querySelector('[data-testid="studio-home-import"] [data-testid="empty-import-musicxml-btn"]')).not.toBeNull();
    expect(empty.root.querySelector('[data-testid="studio-home-import"] [data-testid="empty-import-json-btn"]')).not.toBeNull();
    expect(empty.root.querySelector('[data-testid="studio-home-agent"] [data-testid="hero-connect-agent-btn"]')).not.toBeNull();

    // Token bar preserves button.jiwa-token-chip indices 0..5 intact.
    const chipButtons = Array.from(tokenView.root.querySelectorAll("button.jiwa-token-chip"));
    expect(chipButtons).toHaveLength(6);

    const session = EditorSessionFactory.createBooting();
    const concertScore = makeScore();
    session.applyAction({ type: "BootSucceeded", score: concertScore, history: HIST, diagnostics: [] });
    tokenView.render(session.snapshot());
    hud.render(session.snapshot());
    const concertHudText = hud.root.textContent ?? "";
    expect(concertHudText).not.toContain("in Bb");
    expect(concertHudText).not.toContain("in Custom");

    const instSelect = tokenView.root.querySelector('[data-testid="part-instrument-select"]') as HTMLSelectElement;
    const trSelect = tokenView.root.querySelector('[data-testid="part-transposition-select"]') as HTMLSelectElement;
    expect(instSelect.options).toHaveLength(12);
    expect(trSelect.options).toHaveLength(6);
    instSelect.value = "clarinet";
    instSelect.dispatchEvent(new Event("change"));
    expect(dispatch).toHaveBeenCalledWith({ type: "SetPartInstrument", partId: "p_s", role: "clarinet" });
    expect(focusCanvas).toHaveBeenCalled();

    trSelect.value = "bb";
    trSelect.dispatchEvent(new Event("change"));
    expect(dispatch).toHaveBeenCalledWith({
      type: "SetPartTransposition",
      partId: "p_s",
      transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 },
    });

    // Dynamic Custom option & Micro-HUD badge on non-preset transposition.
    const customScore: ScoreDTO = {
      ...concertScore,
      parts: [{ ...concertScore.parts[0]!, role: "clarinet", transpose: { diatonic: -3, chromatic: -5, octaveChange: 0 } }],
    };
    session.applyAction({ type: "BootSucceeded", score: customScore, history: HIST, diagnostics: [] });
    tokenView.render(session.snapshot());
    hud.render(session.snapshot());
    expect(trSelect.value).toBe("custom:-3:-5:0");
    expect(trSelect.querySelector('option[data-custom="true"]')?.textContent).toBe("Custom (-5)");
    expect(hud.root.textContent).toContain("in Custom (-5)");

    // Returning to Concert C removes temporary custom option.
    session.applyAction({ type: "BootSucceeded", score: concertScore, history: HIST, diagnostics: [] });
    tokenView.render(session.snapshot());
    expect(trSelect.querySelector('option[data-custom="true"]')).toBeNull();
    expect(trSelect.value).toBe("concert");

    // Cmd+K exposes presets, 12 roles, and 6 transposition presets.
    palette.focus();
    const palText = palette.root.textContent ?? "";
    expect(palText).toContain("New: String Quartet");
    expect(palText).toContain("New: Clarinet + Piano");
    expect(palText).toContain("Set Part Instrument: Clarinet");
    expect(palText).toContain("Set Part Instrument: Violin");
    expect(palText).toContain("Transpose Part: Bb (-2)");
    expect(palText).toContain("Transpose Part: Concert C (0)");
  });

  it("Wave 2: detoxes Rehearse header copy, mounts 3 mood dots in help, exposes SSAATTBB menu, and renders 60/40 hero testids", () => {
    const dispatch = vi.fn();
    const focusCanvas = vi.fn();
    const onSelectMood = vi.fn();
    const header = new ChromeHeaderView({
      dispatch,
      focusCanvas,
      initialMood: "lilac",
      onSelectMood,
    });

    // Strictly <= 6 control groups, transport & share have strictly 1 button each
    expect(header.root.querySelectorAll(".jiwa-header-control").length).toBeLessThanOrEqual(6);
    expect(header.root.querySelectorAll('[data-control-group="transport"] button')).toHaveLength(1);
    expect(header.root.querySelectorAll('[data-control-group="share"] button')).toHaveLength(1);

    const shareBtn = header.root.querySelector('[data-testid="share-trigger"]') as HTMLButtonElement;
    expect(shareBtn.textContent).toBe("Share");

    const moodIndigo = header.root.querySelector('[data-control-group="help"] [data-testid="mood-btn-indigo"]') as HTMLButtonElement;
    const moodLilac = header.root.querySelector('[data-control-group="help"] [data-testid="mood-btn-lilac"]') as HTMLButtonElement;
    const moodPop = header.root.querySelector('[data-control-group="help"] [data-testid="mood-btn-pop"]') as HTMLButtonElement;
    expect(moodLilac.getAttribute("aria-pressed")).toBe("true");
    expect(moodIndigo.getAttribute("aria-pressed")).toBe("false");
    moodPop.click();
    expect(onSelectMood).toHaveBeenCalledWith("pop");
    expect(moodPop.getAttribute("aria-pressed")).toBe("true");
    expect(moodLilac.getAttribute("aria-pressed")).toBe("false");

    // Menu includes Studio Home first in Open & Import and preserves 4 sections & SSAATTBB right after SATB Choir
    expect(header.root.querySelectorAll(".jiwa-dropdown-section-label")).toHaveLength(4);
    const menuButtons = Array.from(header.root.querySelectorAll(".jiwa-dropdown-menu button"));
    const menuLabels = menuButtons.map((b) => b.textContent);
    expect(menuLabels[menuLabels.indexOf("New: SATB Choir") + 1]).toBe("New: SSAATTBB Divisi (8-Part)");
    const studioHomeMenuBtn = header.root.querySelector('[data-testid="studio-home-menu-btn"]') as HTMLButtonElement;
    expect(studioHomeMenuBtn.textContent).toBe("Studio Home");
    expect(menuLabels[menuLabels.indexOf("Studio Home") + 1]).toBe("Load Demo: Ode to Joy");
    focusCanvas.mockClear();
    studioHomeMenuBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "ReturnToStudioHomeRequested" });
    expect(focusCanvas).not.toHaveBeenCalled();

    // Rehearse posture hides Cmd+K and uses "Edit copy" instead of "Fork to Arrange"
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    header.render(session.snapshot());

    const paletteBtn = header.root.querySelector(".jiwa-palette-btn") as HTMLButtonElement;
    expect(paletteBtn.hidden).toBe(true);
    expect(header.root.textContent).not.toContain("Share #s=");
    expect(header.root.textContent).not.toContain("Fork to Arrange");
    expect(header.root.textContent).toContain("Edit copy");

    // Arrange posture shows Cmd+K again
    session.applyAction({ type: "SetPosture", posture: "arrange" });
    header.render(session.snapshot());
    expect(paletteBtn.hidden).toBe(false);

    // Shortcut legend reflects 1-9 Rehearse digit range
    const shortcuts = new ShortcutModalView(dispatch);
    expect(shortcuts.root.textContent).toContain("1–9 / Shift+1–9 / M / 0");

    // Studio Home testids and real 16-bar audition callbacks
    let listener: ((state: HeroAuditionState) => void) | undefined;
    const togglePlay = vi.fn();
    const stop = vi.fn();
    const toggleVoice = vi.fn();
    const subscribe = vi.fn((cb: (state: HeroAuditionState) => void) => {
      listener = cb;
      cb({ playing: false, loading: false, spotlight: null });
      return () => { listener = undefined; };
    });
    const hero = new EmptyPresetView(dispatch, { togglePlay, toggleVoice, stop, subscribe });
    const emit = (state: HeroAuditionState) => { listener?.(state); };
    expect(hero.root.dataset.testid).toBe("studio-home");
    expect(hero.root.classList.contains("jiwa-empty-picker")).toBe(true);
    expect(hero.root.querySelector(".jiwa-hero-title")?.textContent).toBe(
      "Choral & ensemble notation, alive in your browser.",
    );
    expect(hero.root.querySelector(".jiwa-hero-subtitle")?.textContent).toContain("musicians");
    expect(hero.root.querySelector(".jiwa-hero-subtitle")?.textContent).toContain("MCP");
    expect(hero.root.querySelector(".jiwa-hero-eyebrow")).toBeNull();
    expect(hero.root.querySelector('[data-testid="hero-preview-card"]')).not.toBeNull();
    expect(hero.root.querySelector('[data-testid="hero-waveform"]')).not.toBeNull();
    expect(hero.root.querySelector('[data-testid="hero-audio-viz"]')).not.toBeNull();

    const getStartedBtn = hero.root.querySelector('[data-testid="hero-get-started-btn"]') as HTMLButtonElement;
    expect(getStartedBtn.textContent).toBe("Get Started");
    getStartedBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "SelectPreset", preset: "satb-choir" });

    const openDemoBtn = hero.root.querySelector('[data-testid="hero-open-score-btn"]') as HTMLButtonElement;
    expect(openDemoBtn.textContent).toBe("Try Ode to Joy");
    openDemoBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "LoadDemoRequested" });

    expect(hero.root.querySelector(".jiwa-hero-preview-title")?.textContent).toBe("Ode to Joy");
    expect(hero.root.querySelector(".jiwa-hero-preview-meta")?.textContent).toBe("16 bars · SATB · D Major");
    expect(hero.root.textContent).toContain("Ludwig van Beethoven");
    expect(hero.root.textContent).not.toMatch(/Abide With Me|W\. H\. Monk/i);
    expect(header.root.textContent).toContain("Load Demo: Ode to Joy");
    expect(header.root.textContent).not.toMatch(/Abide With Me/i);

    const checkPalette = new CommandPaletteView(dispatch);
    checkPalette.focus();
    expect(checkPalette.root.textContent).toContain("Studio Home");
    expect(checkPalette.root.textContent).toContain("Load Demo: Ode to Joy (SATB)");
    expect(checkPalette.root.textContent).not.toMatch(/Abide With Me/i);

    const heroPlay = hero.root.querySelector('[data-testid="hero-play-btn"]') as HTMLButtonElement;
    expect(heroPlay.textContent).toBe("▶ Audition");
    heroPlay.click();
    expect(togglePlay).toHaveBeenCalledTimes(1);
    emit({ playing: true, loading: false, spotlight: "soprano" });
    expect(heroPlay.getAttribute("aria-pressed")).toBe("true");
    expect(heroPlay.textContent).toBe("■ Stop");

    const sopranoBtn = hero.root.querySelector('[data-testid="hero-audition-soprano"]') as HTMLButtonElement;
    expect(sopranoBtn.getAttribute("aria-pressed")).toBe("true");
    sopranoBtn.click();
    expect(toggleVoice).toHaveBeenCalledWith("soprano");

    emit({ playing: false, loading: false, spotlight: null });
    expect(heroPlay.getAttribute("aria-pressed")).toBe("false");
    expect(sopranoBtn.getAttribute("aria-pressed")).toBe("false");

    const connectAgentBtn = hero.root.querySelector('[data-testid="hero-connect-agent-btn"]') as HTMLButtonElement;
    connectAgentBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "OpenAgentBridge", initialTab: "mcp" });

    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
    hero.render(session.snapshot());
    expect(hero.root.hidden).toBe(true);
    expect(stop).toHaveBeenCalled();
  });

  it("Wave 2 (RD4): share-trigger toggles share-sheet popover and syncs ARIA state without adding header buttons", () => {
    const dispatch = vi.fn();
    const header = new ChromeHeaderView({ dispatch, focusCanvas: vi.fn() });
    expect(header.root.querySelectorAll(".jiwa-header-control").length).toBeLessThanOrEqual(6);
    expect(header.root.querySelectorAll('[data-control-group="share"] button')).toHaveLength(1);

    const shareBtn = header.root.querySelector('[data-testid="share-trigger"]') as HTMLButtonElement;
    expect(shareBtn.getAttribute("aria-controls")).toBe("jiwa-share-sheet");
    expect(shareBtn.getAttribute("aria-expanded")).toBe("false");
    expect(shareBtn.getAttribute("aria-pressed")).toBe("false");

    shareBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "ToggleActivePopover", popover: "share-sheet" });

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
    session.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" });
    header.render(session.snapshot());
    expect(shareBtn.getAttribute("aria-expanded")).toBe("true");
    expect(shareBtn.getAttribute("aria-pressed")).toBe("true");
    expect(shareBtn.classList.contains("is-active")).toBe(true);

    session.applyAction({ type: "CloseActivePopover" });
    header.render(session.snapshot());
    expect(shareBtn.getAttribute("aria-expanded")).toBe("false");
    expect(shareBtn.getAttribute("aria-pressed")).toBe("false");
    expect(shareBtn.classList.contains("is-active")).toBe(false);
  });

  it("F-AC9-DOM/F-AC9-FOCUS/F-AC9-REHEARSE: renders persistent rule-pack controls, preserves textarea focus across hover/ticks, dispatches JumpToDiagnostic, and clears to 0 children in Rehearse", () => {
    const dispatch = vi.fn();
    const rail = new ChoralLinterRailView({ dispatch });
    document.body.appendChild(rail.root);

    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: makeScore(),
      history: HIST,
      diagnostics: [
        {
          id: "d1",
          code: "TESSITURA_HIGH",
          severity: "warning",
          message: "Too high",
          eventIds: ["e_s1"],
          partIds: ["p_s"],
          measureId: "m1",
          rulePackId: "choral",
        },
      ],
    });
    rail.render(session.snapshot());

    const select = rail.root.querySelector('[data-testid="rule-pack-select"]') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      "choral",
      "strings",
      "keyboard",
      "none",
      "custom",
    ]);
    expect(select.value).toBe("choral");

    const itemBtn = rail.root.querySelector('[data-testid="linter-item"]') as HTMLButtonElement;
    expect(itemBtn.tagName).toBe("BUTTON");
    expect(itemBtn.dataset.lintCode).toBe("TESSITURA_HIGH");
    expect(itemBtn.dataset.eventId).toBe("e_s1");
    itemBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "JumpToDiagnostic", eventId: "e_s1" });

    // Open custom drawer and verify textarea focus + value survive hover & playhead ticks
    session.applyAction({ type: "OpenCustomRulePackDrawer" });
    session.applyAction({ type: "UpdateCustomRulePackDraft", draft: '{"id":"custom-1","ranges":{}}' });
    rail.render(session.snapshot());

    const drawer = rail.root.querySelector('[data-testid="rule-pack-custom-drawer"]') as HTMLElement;
    const textarea = rail.root.querySelector('[data-testid="rule-pack-custom-json"]') as HTMLTextAreaElement;
    expect(drawer.hidden).toBe(false);
    textarea.focus();
    expect(document.activeElement).toBe(textarea);

    session.applyAction({ type: "PointerHoverEvent", eventId: "e_s1" });
    rail.render(session.snapshot());
    session.applyAction({
      type: "PlayheadTick",
      frame: {
        timeSec: 0.25,
        effectiveRateBps: 10000,
        activeMeasureId: "m1",
        activeEventIdsByStaff: { s_s: "e_s1" },
        progressInMeasure: 0.25,
        activeEventId: "e_s1",
        progressInEvent: 0.25,
      },
    });
    rail.render(session.snapshot());
    expect(document.activeElement).toBe(textarea);
    expect(textarea.value).toBe('{"id":"custom-1","ranges":{}}');

    // Rehearse posture removes all child nodes
    session.applyAction({ type: "TogglePosture" });
    rail.render(session.snapshot());
    expect(rail.root.hidden).toBe(true);
    expect(rail.root.children.length).toBe(0);

    // Returning to Arrange re-mounts controls cleanly
    session.applyAction({ type: "TogglePosture" });
    rail.render(session.snapshot());
    expect(rail.root.hidden).toBe(false);
    expect(rail.root.querySelector('[data-testid="rule-pack-select"]')).not.toBeNull();
    rail.root.remove();
  });

  it("mounts Arrange-only agent-bridge-btn in Group 5 (<= 6 groups) and gates Cmd+K entry", () => {
    const dispatch = vi.fn();
    const header = new ChromeHeaderView({ dispatch, focusCanvas: vi.fn() });
    const palette = new CommandPaletteView(dispatch);
    const session = EditorSessionFactory.createBooting();

    // Still strictly 6 top-level control groups and 1 transport button
    expect(header.root.querySelectorAll(".jiwa-header-control").length).toBe(6);
    expect(header.root.querySelectorAll('[data-control-group="transport"] button').length).toBe(1);
    const group5 = header.root.querySelector('[data-control-group="palette"]') as HTMLElement;
    const agentBtn = group5.querySelector('[data-testid="agent-bridge-btn"]') as HTMLButtonElement;
    expect(agentBtn).not.toBeNull();
    expect(agentBtn.hidden).toBe(true);

    // Arrange with loaded unlocked score shows button and palette entry
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
    header.render(session.snapshot());
    palette.render(session.snapshot());
    palette.focus();
    expect(agentBtn.hidden).toBe(false);
    expect(palette.root.textContent).toContain("Open BYO-Agent Bridge");

    agentBtn.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "OpenAgentBridge" });

    // Rehearse posture hides button and filters out Cmd+K entry
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    header.render(session.snapshot());
    palette.render(session.snapshot());
    palette.focus();
    expect(agentBtn.hidden).toBe(true);
    expect(palette.root.textContent).not.toContain("Open BYO-Agent Bridge");
  });

  it("Wave 2 (AC-10/M-10.1–M-10.5): groups File Menu, Command Palette, and Shortcut Modal while keeping header & token bar intact", () => {
    const dispatch = vi.fn();
    const header = new ChromeHeaderView({ dispatch, focusCanvas: vi.fn() });
    const palette = new CommandPaletteView(dispatch);
    const shortcuts = new ShortcutModalView(dispatch);
    const tokenView = new OnCanvasTokenView({ dispatch, focusCanvas: vi.fn() });

    // M-10.1: exact 6 header control groups
    expect(header.root.querySelectorAll(".jiwa-header-control")).toHaveLength(6);

    // M-10.2: 4 non-button section labels in File Menu
    const fileLabels = Array.from(header.root.querySelectorAll(".jiwa-dropdown-menu .jiwa-dropdown-section-label"));
    expect(fileLabels.map((el) => el.textContent)).toEqual([
      "New Score",
      "Open & Import",
      "Export",
      "View & History",
    ]);
    expect(fileLabels.every((el) => el.tagName !== "BUTTON" && el.getAttribute("role") === "presentation")).toBe(true);

    // M-10.3: Command Palette renders 6 categories, hides empty headings on query, and Enter clicks first button
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
    palette.render(session.snapshot());
    palette.focus();
    expect(palette.root.querySelectorAll(".jiwa-palette-group-heading").length).toBe(6);

    const input = palette.root.querySelector("input") as HTMLInputElement;
    input.value = "fermata";
    input.dispatchEvent(new Event("input"));
    const headings = Array.from(palette.root.querySelectorAll(".jiwa-palette-group-heading")).map((h) => h.textContent);
    expect(headings).toEqual(["Expression & Rhythm"]);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({ type: "ToggleFermata" });

    // M-10.4: Shortcut modal groups all 25 rows under 4 headings
    const sections = Array.from(shortcuts.root.querySelectorAll("section.jiwa-shortcut-section"));
    expect(sections).toHaveLength(4);
    expect(sections.map((s) => s.querySelector(".jiwa-shortcut-section-title")?.textContent)).toEqual([
      "Notes & Rhythm",
      "Voices, Chords & Voicing",
      "Expression, Lyrics & Bars",
      "Navigation, Rehearse & Transport",
    ]);
    const totalRows = sections.reduce((sum, s) => sum + s.querySelectorAll("code").length, 0);
    expect(totalRows).toBe(25);

    // M-10.5: token bar untouched at 6 buttons and 3 selects
    expect(tokenView.root.querySelectorAll("button.jiwa-token-chip")).toHaveLength(6);
    expect(tokenView.root.querySelectorAll("select.jiwa-token-chip")).toHaveLength(3);
  });

  it("HVFS-01: de-boxes hero eyebrow, renders 1->4 SATB voice-flow SVG, syncs audition state & handles pointer/keyboard lane toggles", () => {
    const dispatch = vi.fn();
    const standalone = new EmptyPresetView(dispatch);
    expect(standalone.root.querySelector(".jiwa-hero-eyebrow")).toBeNull();
    const standaloneSvg = standalone.root.querySelector('[data-testid="hero-voice-flow-svg"]') as SVGSVGElement;
    expect(standaloneSvg).not.toBeNull();
    expect(standaloneSvg.getAttribute("data-playing")).toBe("false");
    expect(standaloneSvg.hasAttribute("data-spotlight")).toBe(false);
    // Safe no-op click with 1-arg constructor
    standaloneSvg.querySelector('.jiwa-flow-staff[data-voice="soprano"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    let listener: ((state: HeroAuditionState) => void) | undefined;
    const togglePlay = vi.fn();
    const toggleVoice = vi.fn();
    const stop = vi.fn();
    const subscribe = vi.fn((cb: (state: HeroAuditionState) => void) => {
      listener = cb;
      cb({ playing: false, loading: false, spotlight: null });
      return () => { listener = undefined; };
    });

    const view = new EmptyPresetView(dispatch, { togglePlay, toggleVoice, stop, subscribe });
    const vizCanvas = view.root.querySelector('[data-testid="hero-audio-viz"]') as HTMLCanvasElement;
    expect(vizCanvas).not.toBeNull();
    expect(vizCanvas.parentElement?.classList.contains("jiwa-hero-stage-canvas")).toBe(true);
    const svg = view.root.querySelector('[data-testid="hero-voice-flow-svg"]') as SVGSVGElement;
    expect(svg).not.toBeNull();
    expect(svg.parentElement).toBe(vizCanvas.parentElement);
    expect(svg.getAttribute("data-playing")).toBe("false");

    const conduits = Array.from(svg.querySelectorAll(".jiwa-flow-conduit"));
    expect(conduits).toHaveLength(4);
    for (const c of conduits) {
      expect(c.getAttribute("d") ?? "").toMatch(/M\s*[\d.]+\s+[\d.]+\s+C\s*/);
      expect(c.getAttribute("vector-effect")).toBe("non-scaling-stroke");
    }

    const pulses = svg.querySelectorAll(".jiwa-flow-pulse");
    expect(pulses).toHaveLength(4);

    const staves = Array.from(svg.querySelectorAll(".jiwa-flow-staff"));
    expect(staves.map((s) => s.getAttribute("data-voice"))).toEqual(["soprano", "alto", "tenor", "bass"]);
    expect(svg.querySelector(".jiwa-flow-playhead")).not.toBeNull();
    expect(svg.querySelectorAll(".jiwa-flow-ripple")).toHaveLength(32);
    expect(svg.querySelector(".jiwa-flow-hub")).not.toBeNull();

    listener?.({ playing: true, loading: false, spotlight: "soprano" });
    expect(svg.getAttribute("data-playing")).toBe("true");
    expect(svg.getAttribute("data-spotlight")).toBe("soprano");
    expect(svg.querySelector('.jiwa-flow-staff[data-voice="soprano"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(svg.querySelector('.jiwa-flow-staff[data-voice="alto"]')?.getAttribute("aria-pressed")).toBe("false");

    listener?.({ playing: false, loading: false, spotlight: null });
    expect(svg.getAttribute("data-playing")).toBe("false");
    expect(svg.hasAttribute("data-spotlight")).toBe(false);
    expect(svg.querySelector('.jiwa-flow-staff[data-voice="soprano"]')?.getAttribute("aria-pressed")).toBe("false");

    svg.querySelector('.jiwa-flow-staff[data-voice="tenor"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(toggleVoice).toHaveBeenCalledWith("tenor");

    svg.querySelector('.jiwa-flow-staff[data-voice="bass"]')?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    expect(toggleVoice).toHaveBeenCalledWith("bass");

    svg.querySelector('.jiwa-flow-conduit[data-voice="alto"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(toggleVoice).toHaveBeenCalledWith("alto");
  });

  it("ELUI-05 (AC-5/6/8): hides lens controls in default header, exposes both under View & History menu, and keeps Cmd+K posture-agnostic", () => {
    const dispatch = vi.fn();
    const focusCanvas = vi.fn();
    const header = new ChromeHeaderView({ dispatch, focusCanvas });
    const palette = new CommandPaletteView(dispatch);
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
    header.render(session.snapshot());

    // Exact 6 control groups, 4 dropdown section labels, menu starts hidden
    expect(header.root.querySelectorAll(".jiwa-header-control")).toHaveLength(6);
    expect(header.root.querySelectorAll(".jiwa-dropdown-section-label")).toHaveLength(4);
    const menu = header.root.querySelector(".jiwa-dropdown-menu") as HTMLDivElement;
    expect(menu.hidden).toBe(true);

    // Zero visible /notasi|angka/i nodes inside header outside hidden dropdown menu
    const headerNonMenuNodes = Array.from(header.root.querySelectorAll("*")).filter(
      (el) => !menu.contains(el) && el !== menu,
    );
    const visibleLensMatches = headerNonMenuNodes.filter((el) => {
      if (el.children.length > 0) return false;
      const text = `${el.textContent ?? ""} ${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("title") ?? ""}`;
      return /notasi|angka/i.test(text);
    });
    expect(visibleLensMatches).toHaveLength(0);

    // Both lens buttons live inside the "View & History" section
    const viewHeading = Array.from(menu.querySelectorAll(".jiwa-dropdown-section-label")).find(
      (h) => h.textContent === "View & History",
    )!;
    const nodesAfterView = [];
    for (let el = viewHeading.nextElementSibling; el && !el.classList.contains("jiwa-dropdown-section-label"); el = el.nextElementSibling) {
      nodesAfterView.push(el);
    }
    const naBtn = menu.querySelector('[data-testid="lens-notasi-angka-menu-btn"]') as HTMLButtonElement;
    const wBtn = menu.querySelector('[data-testid="lens-western-menu-btn"]') as HTMLButtonElement;
    expect(nodesAfterView).toContain(naBtn);
    expect(nodesAfterView).toContain(wBtn);

    menu.hidden = false;
    naBtn.click();
    expect(menu.hidden).toBe(true);
    expect(focusCanvas).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: "SetNotationLens", lens: "notasi-angka" });

    dispatch.mockClear();
    focusCanvas.mockClear();
    menu.hidden = false;
    wBtn.click();
    expect(menu.hidden).toBe(true);
    expect(focusCanvas).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: "SetNotationLens", lens: "western" });

    // CommandPaletteView works safely if focus() is called before render(snap)
    dispatch.mockClear();
    palette.focus();
    expect(palette.root.querySelectorAll(".jiwa-palette-group-heading")).toHaveLength(6);
    expect(palette.root.textContent).toContain("Notation Lens: Notasi Angka");
    expect(palette.root.textContent).toContain("Notation Lens: Western Staff");

    // Available in Arrange, Rehearse, and read-only #s= links
    const postures = [
      session.snapshot(),
      (() => {
        const s = EditorSessionFactory.createBooting();
        s.applyAction({ type: "BootSucceeded", score: makeScore(), history: HIST, diagnostics: [] });
        s.applyAction({ type: "SetPosture", posture: "rehearse" });
        return s.snapshot();
      })(),
      (() => {
        const s = EditorSessionFactory.createBooting();
        s.applyAction({
          type: "BootSucceeded",
          score: makeScore(),
          history: HIST,
          diagnostics: [],
          linkParams: { mode: "rehearse", focus: "all" },
        });
        return s.snapshot();
      })(),
    ];
    for (const snap of postures) {
      dispatch.mockClear();
      palette.render(snap);
      palette.focus();
      const buttons = Array.from(palette.root.querySelectorAll("button"));
      const palNa = buttons.find((b) => b.textContent?.includes("Notation Lens: Notasi Angka")) as HTMLButtonElement;
      const palW = buttons.find((b) => b.textContent?.includes("Notation Lens: Western Staff")) as HTMLButtonElement;
      expect(palNa).toBeDefined();
      expect(palW).toBeDefined();
      expect(palNa.getAttribute("aria-pressed")).toBe("false");
      expect(palW.getAttribute("aria-pressed")).toBe("true");
      palNa.click();
      expect(dispatch).toHaveBeenNthCalledWith(1, { type: "CancelFocusScope" });
      expect(dispatch).toHaveBeenNthCalledWith(2, { type: "SetNotationLens", lens: "notasi-angka" });
    }
  });
});
