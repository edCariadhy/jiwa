import { describe, expect, it, vi } from "vitest";
import type { EngraverPort } from "../../contracts/engraver";
import type { ScoreDTO } from "../../contracts/score";
import { EngraverError, type RawPageGeometry } from "../core/errors";
import type {
  SvgGeometryExtractorPort,
  VerovioRuntimeLoaderPort,
  VerovioToolkitPort,
} from "../core/ports";
import {
  ClefSpec,
  EngraverInputSpec,
  HitMapCoverageSpec,
  Rational,
  SpanIndex,
  createVerovioEngraver,
} from "../index";

function makeMultistaffScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: { title: "Facade Test", composer: "Test" },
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
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [
          {
            staffId: "s_1",
            clef: "treble",
            measures: [
              {
                measureId: "m_1",
                voices: [
                  {
                    voiceId: "v_1",
                    events: [
                      {
                        eventId: "e_1",
                        kind: "note",
                        duration: { num: 1, den: 2 },
                        pitch: { step: "C", alter: 0, octave: 5 },
                      },
                      { eventId: "e_2", kind: "rest", duration: { num: 1, den: 2 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        partId: "p_2",
        name: "Bass",
        shortName: "B",
        role: "bass",
        staves: [
          {
            staffId: "s_2",
            clef: "bass",
            measures: [
              {
                measureId: "m_1",
                voices: [
                  {
                    voiceId: "v_2",
                    events: [
                      {
                        eventId: "e_3",
                        kind: "note",
                        duration: { num: 1, den: 1 },
                        pitch: { step: "C", alter: 0, octave: 3 },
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
    spans: [],
  };
}

function makeFakeDeps() {
  const setOptions = vi.fn();
  const loadData = vi.fn(() => true);
  const getPageCount = vi.fn(() => 1);
  const renderToSVG = vi.fn(() => '<svg viewBox="0 0 920 240"></svg>');

  const toolkit: VerovioToolkitPort = {
    setOptions,
    loadData,
    getPageCount,
    renderToSVG,
  };

  const loadToolkit = vi.fn(async () => toolkit);
  const destroyToolkit = vi.fn();
  const loader: VerovioRuntimeLoaderPort = { loadToolkit, destroyToolkit };

  let failCoverage = false;
  const extractPageGeometry = vi.fn(
    (pageIndex: number, svgMarkup: string, startingSystemIndex: number): RawPageGeometry => ({
      pageIndex,
      viewBox: "0 0 920 240",
      width: 920,
      height: 240,
      svgMarkup,
      systemCount: 1,
      systems: [
        {
          systemIndex: startingSystemIndex,
          bbox: { x: 10, y: 10, width: 300, height: 180 },
          firstMeasureId: "m_1",
          lastMeasureId: "m_1",
        },
      ],
      staves: [
        { staffN: 1, systemIndex: startingSystemIndex, staffTop: 30, staffBottom: 70, leftX: 10, rightX: 310 },
        { staffN: 2, systemIndex: startingSystemIndex, staffTop: 120, staffBottom: 160, leftX: 10, rightX: 310 },
      ],
      measures: [
        {
          measureId: "m_1",
          systemIndex: startingSystemIndex,
          bbox: { x: 10, y: 10, width: 300, height: 180 },
          contentStartX: 50,
          contentEndX: 305,
          mNumBBox: { x: 12, y: 2, width: 12, height: 10 },
          staffTop: 30,
          staffBottom: 160,
        },
      ],
      events: failCoverage
        ? []
        : [
            {
              eventId: "e_1",
              measureId: "m_1",
              staffN: 1,
              layerN: 1,
              systemIndex: startingSystemIndex,
              bbox: { x: 50, y: 30, width: 14, height: 24 },
              anchorX: 57,
              noteheadCenterY: 42,
              staffTop: 30,
              staffBottom: 70,
            },
            {
              eventId: "e_2",
              measureId: "m_1",
              staffN: 1,
              layerN: 1,
              systemIndex: startingSystemIndex,
              bbox: { x: 150, y: 40, width: 12, height: 12 },
              anchorX: 156,
              noteheadCenterY: 46,
              staffTop: 30,
              staffBottom: 70,
            },
            {
              eventId: "e_3",
              measureId: "m_1",
              staffN: 2,
              layerN: 1,
              systemIndex: startingSystemIndex,
              bbox: { x: 50, y: 120, width: 14, height: 24 },
              anchorX: 57,
              noteheadCenterY: 132,
              staffTop: 120,
              staffBottom: 160,
            },
          ],
    })
  );
  const disposeExtractor = vi.fn();
  const geometryExtractor: SvgGeometryExtractorPort = {
    extractPageGeometry,
    dispose: disposeExtractor,
  };

  let ticks = 0;
  const now = () => {
    ticks += 7.5;
    return ticks;
  };

  return {
    loader,
    geometryExtractor,
    setOptions,
    loadData,
    loadToolkit,
    destroyToolkit,
    disposeExtractor,
    extractPageGeometry,
    setFailCoverage: (v: boolean) => {
      failCoverage = v;
    },
    now,
  };
}

describe("VerovioEngraver facade", () => {
  it("exports Epic 2 core value objects and Shared Kernel Rational", () => {
    expect(Rational.QUARTER.den).toBe(4);
    expect(ClefSpec.fromKind("alto").shape).toBe("C");
    expect(SpanIndex).toBeDefined();
    expect(EngraverInputSpec).toBeDefined();
    expect(HitMapCoverageSpec).toBeDefined();
  });

  it("coalesces init(), caches RenderConfig across continuous renders, re-applies on paginated toggle, and disposes cleanly", async () => {
    const deps = makeFakeDeps();
    const engraver: EngraverPort = createVerovioEngraver({
      loader: deps.loader,
      geometryExtractor: deps.geometryExtractor,
      now: deps.now,
    });

    const score = makeMultistaffScore();
    expect(() => engraver.render(score, { pageWidthPx: 920 })).toThrowError(EngraverError);

    await Promise.all([engraver.init(), engraver.init()]);
    expect(deps.loadToolkit).toHaveBeenCalledTimes(1);

    const r1 = engraver.render(score, { pageWidthPx: 920 });
    expect(r1.events.size).toBe(3);
    expect(r1.measures.size).toBe(1);
    expect(r1.staves).toHaveLength(2);
    expect(r1.systems).toHaveLength(1);
    expect(r1.staffNByStaffId.get("s_2")).toBe(2);
    expect(r1.renderDurationMs).toBe(7.5);
    expect(deps.setOptions).toHaveBeenCalledTimes(1);

    // Same continuous options do not re-invoke toolkit.setOptions
    engraver.render(score, { pageWidthPx: 920, scale: 40, layoutMode: "continuous" });
    expect(deps.setOptions).toHaveBeenCalledTimes(1);

    // Toggling layoutMode to paginated re-invokes setOptions with adjustPageHeight: false
    engraver.render(score, { pageWidthPx: 920, scale: 40, layoutMode: "paginated" });
    expect(deps.setOptions).toHaveBeenCalledTimes(2);
    expect(deps.setOptions.mock.calls[1]?.[0]).toMatchObject({
      breaks: "auto",
      condense: "none",
      adjustPageHeight: false,
    });

    // Toggling back to continuous re-invokes setOptions with adjustPageHeight: true
    engraver.render(score, { pageWidthPx: 920, scale: 40, layoutMode: "continuous" });
    expect(deps.setOptions).toHaveBeenCalledTimes(3);
    expect(deps.setOptions.mock.calls[2]?.[0]).toMatchObject({
      breaks: "auto",
      condense: "none",
      adjustPageHeight: true,
    });

    engraver.dispose();
    expect(deps.destroyToolkit).toHaveBeenCalledTimes(1);
    expect(deps.disposeExtractor).toHaveBeenCalledTimes(1);

    try {
      engraver.render(score, { pageWidthPx: 920 });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(EngraverError);
      expect((err as EngraverError).code).toBe("ErrEngraverDisposed");
    }
  });

  it("rolls back cleanly on ErrInvalidScoreInput or ErrHitMapIncomplete without poisoning toolkit", async () => {
    const deps = makeFakeDeps();
    deps.setFailCoverage(true);

    const engraver = createVerovioEngraver({
      loader: deps.loader,
      geometryExtractor: deps.geometryExtractor,
    });
    await engraver.init();

    const valid = makeMultistaffScore();
    const invalid = { ...valid, schemaVersion: "1.0" } as unknown as ScoreDTO;
    expect(() => engraver.render(invalid, { pageWidthPx: 920 })).toThrowError(EngraverError);
    expect(() => engraver.render(valid, { pageWidthPx: 920 })).toThrowError(EngraverError);

    deps.setFailCoverage(false);
    const ok = engraver.render(valid, { pageWidthPx: 920 });
    expect(ok.events.size).toBe(3);
  });

  it("renders a 4-voice chord score through fake ports and returns 1:1 chord HitBoxes without mutating errors", async () => {
    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 30,
      metadata: { title: "4-Voice Chord Facade", composer: "Test" },
      measureMap: [
        {
          measureId: "m_1",
          index: 0,
          timeSignature: { beats: 4, beatType: 4 },
          keySignature: { fifths: 0, mode: "major" },
        },
      ],
      parts: [
        {
          partId: "p_1",
          name: "Piano",
          shortName: "Pno",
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
                      voiceId: "v_1",
                      events: [
                        {
                          eventId: "e_ch1",
                          kind: "chord",
                          duration: { num: 1, den: 1 },
                          pitches: [
                            { step: "C", alter: 0, octave: 4 },
                            { step: "E", alter: 0, octave: 4 },
                            { step: "G", alter: 0, octave: 4 },
                          ],
                        },
                      ],
                    },
                    { voiceId: "v_2", events: [{ eventId: "e_v2", kind: "rest", duration: { num: 1, den: 1 } }] },
                    { voiceId: "v_3", events: [{ eventId: "e_v3", kind: "rest", duration: { num: 1, den: 1 } }] },
                    { voiceId: "v_4", events: [{ eventId: "e_v4", kind: "rest", duration: { num: 1, den: 1 } }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
      spans: [],
    };

    const deps = makeFakeDeps();
    deps.extractPageGeometry.mockImplementation(
      (pageIndex: number, svgMarkup: string, startingSystemIndex: number): RawPageGeometry => ({
        pageIndex,
        viewBox: "0 0 920 240",
        width: 920,
        height: 240,
        svgMarkup,
        systemCount: 1,
        systems: [
          {
            systemIndex: startingSystemIndex,
            bbox: { x: 10, y: 10, width: 300, height: 120 },
            firstMeasureId: "m_1",
            lastMeasureId: "m_1",
          },
        ],
        staves: [{ staffN: 1, systemIndex: startingSystemIndex, staffTop: 30, staffBottom: 70, leftX: 10, rightX: 310 }],
        measures: [
          {
            measureId: "m_1",
            systemIndex: startingSystemIndex,
            bbox: { x: 10, y: 10, width: 300, height: 120 },
            contentStartX: 50,
            contentEndX: 305,
            mNumBBox: { x: 12, y: 2, width: 12, height: 10 },
            staffTop: 30,
            staffBottom: 70,
          },
        ],
        events: [1, 2, 3, 4].map((layerN) => ({
          eventId: layerN === 1 ? "e_ch1" : `e_v${layerN}`,
          measureId: "m_1",
          staffN: 1,
          layerN: layerN as 1 | 2 | 3 | 4,
          systemIndex: startingSystemIndex,
          bbox: { x: 50, y: 30, width: 16, height: 32 },
          anchorX: 58,
          noteheadCenterY: 46,
          staffTop: 30,
          staffBottom: 70,
        })),
      })
    );

    const engraver = createVerovioEngraver({
      loader: deps.loader,
      geometryExtractor: deps.geometryExtractor,
      now: deps.now,
    });
    await engraver.init();
    const rendered = engraver.render(score, { pageWidthPx: 920 });
    expect(rendered.events.size).toBe(4);
    expect(rendered.events.get("e_ch1")?.layerN).toBe(1);
    expect(rendered.events.get("e_v4")?.layerN).toBe(4);
    expect(deps.loadData).toHaveBeenCalledTimes(1);
    expect((deps.loadData.mock.calls[0] as unknown as [string])[0]).toContain('<chord xml:id="e_ch1"');
    engraver.dispose();
  });

  it("renders expressive scores (including <mRest> fermata) with 1:1 hit-map and aborts invalid expressions without poisoning session", async () => {
    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 40,
      metadata: { title: "Expression Facade", composer: "Test" },
      measureMap: [
        {
          measureId: "m_1",
          index: 0,
          timeSignature: { beats: 4, beatType: 4 },
          keySignature: { fifths: 0, mode: "major" },
        },
        { measureId: "m_2", index: 1 },
      ],
      parts: [
        {
          partId: "p_1",
          name: "Clarinet",
          shortName: "Cl",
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
                      voiceId: "v_1",
                      events: [
                        {
                          eventId: "e_expr1",
                          kind: "note",
                          duration: { num: 1, den: 1 },
                          pitch: { step: "C", alter: 0, octave: 5 },
                          articulations: ["staccato", "accent"],
                          fermata: "angled",
                          ornaments: ["trill"],
                        },
                      ],
                    },
                  ],
                },
                {
                  measureId: "m_2",
                  voices: [
                    {
                      voiceId: "v_2",
                      events: [
                        {
                          eventId: "e_mrest",
                          kind: "rest",
                          duration: { num: 1, den: 1 },
                          fermata: "normal",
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
      spans: [],
    };

    const deps = makeFakeDeps();
    deps.extractPageGeometry.mockImplementation(
      (pageIndex: number, svgMarkup: string, startingSystemIndex: number): RawPageGeometry => ({
        pageIndex,
        viewBox: "0 0 920 240",
        width: 920,
        height: 240,
        svgMarkup,
        systemCount: 1,
        systems: [
          {
            systemIndex: startingSystemIndex,
            bbox: { x: 10, y: 10, width: 500, height: 120 },
            firstMeasureId: "m_1",
            lastMeasureId: "m_2",
          },
        ],
        staves: [{ staffN: 1, systemIndex: startingSystemIndex, staffTop: 30, staffBottom: 70, leftX: 10, rightX: 510 }],
        measures: [
          {
            measureId: "m_1",
            systemIndex: startingSystemIndex,
            bbox: { x: 10, y: 10, width: 240, height: 120 },
            contentStartX: 50,
            contentEndX: 245,
            mNumBBox: { x: 12, y: 2, width: 12, height: 10 },
            staffTop: 30,
            staffBottom: 70,
          },
          {
            measureId: "m_2",
            systemIndex: startingSystemIndex,
            bbox: { x: 250, y: 10, width: 240, height: 120 },
            contentStartX: 280,
            contentEndX: 485,
            mNumBBox: { x: 252, y: 2, width: 12, height: 10 },
            staffTop: 30,
            staffBottom: 70,
          },
        ],
        events: [
          {
            eventId: "e_expr1",
            measureId: "m_1",
            staffN: 1,
            layerN: 1,
            systemIndex: startingSystemIndex,
            bbox: { x: 60, y: 30, width: 16, height: 24 },
            anchorX: 68,
            noteheadCenterY: 42,
            staffTop: 30,
            staffBottom: 70,
          },
          {
            eventId: "e_mrest",
            measureId: "m_2",
            staffN: 1,
            layerN: 1,
            systemIndex: startingSystemIndex,
            bbox: { x: 350, y: 40, width: 20, height: 10 },
            anchorX: 360,
            noteheadCenterY: 45,
            staffTop: 30,
            staffBottom: 70,
          },
        ],
      })
    );

    const engraver = createVerovioEngraver({
      loader: deps.loader,
      geometryExtractor: deps.geometryExtractor,
      now: deps.now,
    });
    await engraver.init();

    // Invalid expression DTO (articulation on rest) throws ErrInvalidScoreInput without poisoning session
    const invalidExpr: ScoreDTO = {
      ...score,
      parts: [
        {
          ...score.parts[0]!,
          staves: [
            {
              ...score.parts[0]!.staves[0]!,
              measures: [
                score.parts[0]!.staves[0]!.measures[0]!,
                {
                  measureId: "m_2",
                  voices: [
                    {
                      voiceId: "v_2",
                      events: [
                        {
                          eventId: "e_mrest",
                          kind: "rest",
                          duration: { num: 1, den: 1 },
                          articulations: ["staccato"],
                        } as unknown as ScoreDTO["parts"][0]["staves"][0]["measures"][0]["voices"][0]["events"][0],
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
    try {
      engraver.render(invalidExpr, { pageWidthPx: 920 });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(EngraverError);
      expect((err as EngraverError).code).toBe("ErrInvalidScoreInput");
    }

    // Subsequent valid expressive render succeeds on the warm session
    const rendered = engraver.render(score, { pageWidthPx: 920 });
    expect(rendered.events.size).toBe(2);
    expect(rendered.events.has("fm_e_expr1")).toBe(false);
    expect(rendered.events.has("fm_e_mrest")).toBe(false);
    expect(rendered.events.has("tr_e_expr1")).toBe(false);
    const mei = (deps.loadData.mock.calls[0] as unknown as [string])[0];
    expect(mei).toContain('<artic artic="stacc acc"/>');
    expect(mei).toContain('<fermata xml:id="fm_e_mrest" staff="1" startid="#e_mrest" form="norm" place="above"/>');
    engraver.dispose();
  });

  it("renders grace+tuplet score via fake ports with 1:1 HitMapCoverageSpec, rejects missing/zero-area grace boxes (F-10N1, F-10N2), and keeps session unpoisoned on invalid DTO", async () => {
    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 40,
      metadata: { title: "Grace & Tuplet", composer: "Test" },
      measureMap: [
        { measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" } },
      ],
      parts: [
        {
          partId: "p_1",
          name: "Clarinet",
          shortName: "Cl",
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
                      voiceId: "v_1",
                      events: [
                        {
                          eventId: "e_grace",
                          kind: "note",
                          duration: { num: 0, den: 1 },
                          pitch: { step: "D", alter: 0, octave: 5 },
                          grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 16 } },
                        },
                        {
                          eventId: "e_t1",
                          kind: "note",
                          duration: { num: 1, den: 12 },
                          pitch: { step: "C", alter: 0, octave: 5 },
                          tuplet: { groupId: "g1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
                        },
                        {
                          eventId: "e_t2",
                          kind: "rest",
                          duration: { num: 1, den: 12 },
                          tuplet: { groupId: "g1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
                        },
                        {
                          eventId: "e_t3",
                          kind: "note",
                          duration: { num: 1, den: 12 },
                          pitch: { step: "E", alter: 0, octave: 5 },
                          tuplet: { groupId: "g1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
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
      spans: [],
    };

    const makePage = (
      events: RawPageGeometry["events"],
      pageIndex: number,
      svgMarkup: string,
      startingSystemIndex: number
    ): RawPageGeometry => ({
      pageIndex,
      viewBox: "0 0 920 240",
      width: 920,
      height: 240,
      svgMarkup,
      systemCount: 1,
      systems: [{ systemIndex: startingSystemIndex, bbox: { x: 10, y: 10, width: 500, height: 120 }, firstMeasureId: "m_1", lastMeasureId: "m_1" }],
      staves: [{ staffN: 1, systemIndex: startingSystemIndex, staffTop: 30, staffBottom: 70, leftX: 10, rightX: 510 }],
      measures: [
        {
          measureId: "m_1",
          systemIndex: startingSystemIndex,
          bbox: { x: 10, y: 10, width: 480, height: 120 },
          contentStartX: 50,
          contentEndX: 480,
          mNumBBox: { x: 12, y: 2, width: 12, height: 10 },
          staffTop: 30,
          staffBottom: 70,
        },
      ],
      events,
    });

    const fullEvents = (sIdx: number): RawPageGeometry["events"] => [
      { eventId: "e_grace", measureId: "m_1", staffN: 1, layerN: 1, systemIndex: sIdx, bbox: { x: 55, y: 30, width: 12, height: 22 }, anchorX: 61, noteheadCenterY: 42, staffTop: 30, staffBottom: 70 },
      { eventId: "e_t1", measureId: "m_1", staffN: 1, layerN: 1, systemIndex: sIdx, bbox: { x: 85, y: 30, width: 16, height: 24 }, anchorX: 93, noteheadCenterY: 42, staffTop: 30, staffBottom: 70 },
      { eventId: "e_t2", measureId: "m_1", staffN: 1, layerN: 1, systemIndex: sIdx, bbox: { x: 120, y: 35, width: 12, height: 18 }, anchorX: 126, noteheadCenterY: 44, staffTop: 30, staffBottom: 70 },
      { eventId: "e_t3", measureId: "m_1", staffN: 1, layerN: 1, systemIndex: sIdx, bbox: { x: 155, y: 30, width: 16, height: 24 }, anchorX: 163, noteheadCenterY: 42, staffTop: 30, staffBottom: 70 },
      { eventId: "e_rest", measureId: "m_1", staffN: 1, layerN: 1, systemIndex: sIdx, bbox: { x: 220, y: 40, width: 16, height: 14 }, anchorX: 228, noteheadCenterY: 47, staffTop: 30, staffBottom: 70 },
    ];

    const deps = makeFakeDeps();
    const engraver = createVerovioEngraver({ loader: deps.loader, geometryExtractor: deps.geometryExtractor, now: deps.now });
    await engraver.init();

    // Invalid grace DTO (non-zero metric duration) rejects without poisoning session
    const badGrace: ScoreDTO = {
      ...score,
      parts: [
        {
          ...score.parts[0]!,
          staves: [
            {
              ...score.parts[0]!.staves[0]!,
              measures: [
                {
                  measureId: "m_1",
                  voices: [
                    {
                      voiceId: "v_1",
                      events: [
                        {
                          eventId: "e_grace",
                          kind: "note",
                          duration: { num: 1, den: 16 },
                          pitch: { step: "D", alter: 0, octave: 5 },
                          grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 16 } },
                        },
                        { eventId: "e_rest", kind: "rest", duration: { num: 15, den: 16 } },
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
    expect(() => engraver.render(badGrace, { pageWidthPx: 920 })).toThrowError(EngraverError);

    // F-10N1: Missing grace eventId fails HitMapCoverageSpec
    deps.extractPageGeometry.mockImplementationOnce((p, svg, s) => makePage(fullEvents(s).slice(1), p, svg, s));
    expect(() => engraver.render(score, { pageWidthPx: 920 })).toThrowError(EngraverError);

    // F-10N2: Zero-area bbox on grace note fails HitMapCoverageSpec
    deps.extractPageGeometry.mockImplementationOnce((p, svg, s) => {
      const evs = [...fullEvents(s)];
      evs[0] = { ...evs[0]!, bbox: { x: 55, y: 30, width: 0, height: 22 } };
      return makePage(evs, p, svg, s);
    });
    expect(() => engraver.render(score, { pageWidthPx: 920 })).toThrowError(EngraverError);

    // Valid render succeeds on the same warm session with 1:1 bijection
    deps.extractPageGeometry.mockImplementationOnce((p, svg, s) => makePage(fullEvents(s), p, svg, s));
    const rendered = engraver.render(score, { pageWidthPx: 920 });
    expect(rendered.events.size).toBe(5);
    const mei = (deps.loadData.mock.calls[0] as unknown as [string])[0];
    expect(mei).toContain('grace="acc"');
    expect(mei).toContain('<tuplet num="3" numbase="2" bracket.visible="true" num.visible="true">');
    engraver.dispose();
  });

  it("renders repeat+volta score via fake ports with 1:1 HitMapCoverageSpec, rejects missing event in <ending> (F-10N1, M-21), and keeps session unpoisoned", async () => {
    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 60,
      metadata: { title: "Repeats & Voltas", composer: "Test" },
      measureMap: [
        {
          measureId: "m_1",
          index: 0,
          timeSignature: { beats: 4, beatType: 4 },
          keySignature: { fifths: 0, mode: "major" },
          barlineLeft: "repeat-start",
          barlineRight: "repeat-end",
          volta: { groupId: "vol_1", numbers: [1], openRight: false },
        },
        {
          measureId: "m_2",
          index: 1,
          barlineRight: "final",
          volta: { groupId: "vol_2", numbers: [2], openRight: true },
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
                { measureId: "m_1", voices: [{ voiceId: "v_1", events: [{ eventId: "e_v1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 5 } }] }] },
                { measureId: "m_2", voices: [{ voiceId: "v_2", events: [{ eventId: "e_v2", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "G", alter: 0, octave: 4 } }] }] },
              ],
            },
          ],
        },
      ],
      spans: [],
    };

    const makePage = (
      events: RawPageGeometry["events"],
      pageIndex: number,
      svgMarkup: string,
      startingSystemIndex: number
    ): RawPageGeometry => ({
      pageIndex,
      viewBox: "0 0 920 240",
      width: 920,
      height: 240,
      svgMarkup,
      systemCount: 1,
      systems: [{ systemIndex: startingSystemIndex, bbox: { x: 10, y: 10, width: 500, height: 120 }, firstMeasureId: "m_1", lastMeasureId: "m_2" }],
      staves: [{ staffN: 1, systemIndex: startingSystemIndex, staffTop: 30, staffBottom: 70, leftX: 10, rightX: 510 }],
      measures: [
        { measureId: "m_1", systemIndex: startingSystemIndex, bbox: { x: 10, y: 10, width: 240, height: 120 }, contentStartX: 50, contentEndX: 240, mNumBBox: { x: 12, y: 2, width: 12, height: 10 }, staffTop: 30, staffBottom: 70 },
        { measureId: "m_2", systemIndex: startingSystemIndex, bbox: { x: 250, y: 10, width: 240, height: 120 }, contentStartX: 280, contentEndX: 485, mNumBBox: { x: 252, y: 2, width: 12, height: 10 }, staffTop: 30, staffBottom: 70 },
      ],
      events,
    });

    const fullEvents = (sIdx: number): RawPageGeometry["events"] => [
      { eventId: "e_v1", measureId: "m_1", staffN: 1, layerN: 1, systemIndex: sIdx, bbox: { x: 60, y: 30, width: 16, height: 24 }, anchorX: 68, noteheadCenterY: 42, staffTop: 30, staffBottom: 70 },
      { eventId: "e_v2", measureId: "m_2", staffN: 1, layerN: 1, systemIndex: sIdx, bbox: { x: 290, y: 30, width: 16, height: 24 }, anchorX: 298, noteheadCenterY: 42, staffTop: 30, staffBottom: 70 },
    ];

    const deps = makeFakeDeps();
    const engraver = createVerovioEngraver({ loader: deps.loader, geometryExtractor: deps.geometryExtractor, now: deps.now });
    await engraver.init();

    // Invalid barline/repeatTimes DTO rejects with ErrInvalidScoreInput without poisoning session
    const badRepeat: ScoreDTO = {
      ...score,
      measureMap: [{ ...score.measureMap[0]!, barlineRight: "final", repeatTimes: 4 }, score.measureMap[1]!],
    };
    try {
      engraver.render(badRepeat, { pageWidthPx: 920 });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(EngraverError);
      expect((err as EngraverError).code).toBe("ErrInvalidScoreInput");
    }

    // F-10N1 / M-21: missing event inside <ending> fails HitMapCoverageSpec
    deps.extractPageGeometry.mockImplementationOnce((p, svg, s) => makePage(fullEvents(s).slice(0, 1), p, svg, s));
    expect(() => engraver.render(score, { pageWidthPx: 920 })).toThrowError(EngraverError);

    // Valid repeat+volta score succeeds on warm session with 1:1 bijection
    deps.extractPageGeometry.mockImplementationOnce((p, svg, s) => makePage(fullEvents(s), p, svg, s));
    const rendered = engraver.render(score, { pageWidthPx: 920 });
    expect(rendered.events.size).toBe(2);
    expect(rendered.measures.size).toBe(2);
    const mei = (deps.loadData.mock.calls[0] as unknown as [string])[0];
    expect(mei).toContain('left="rptstart" right="rptend"');
    expect(mei).toContain('<ending n="1." lendsym="angledown" rendsym="angledown">');
    expect(mei).toContain('<ending n="2." lendsym="angledown" rendsym="none">');
    engraver.dispose();
  });
});
