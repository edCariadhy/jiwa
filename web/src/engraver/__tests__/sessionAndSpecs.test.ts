import { describe, expect, it } from "vitest";
import type { ScoreDTO } from "../../contracts/score";
import { EngraverError, type RawPageGeometry } from "../core/errors";
import { buildRenderedScore } from "../core/hitMapNormalizer";
import type { VerovioToolkitPort } from "../core/ports";
import { RenderConfig } from "../core/renderConfig";
import { EngravingSession } from "../core/session";
import { EngraverInputSpec, HitMapCoverageSpec, validateEngraverInput, validateHitMapCoverage } from "../core/validate";

function validMultistaffScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "SATB Slice", composer: "Test" },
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
                      { eventId: "e_1", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "C", alter: 0, octave: 4 } },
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
                      { eventId: "e_3", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "A", alter: 0, octave: 0 } },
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

function fakeToolkit(): VerovioToolkitPort {
  return {
    setOptions: () => {},
    loadData: () => true,
    getPageCount: () => 1,
    renderToSVG: () => "<svg/>",
  };
}

describe("EngraverInputSpec & HitMapCoverageSpec", () => {
  it("validates v2.0 multistaff scores including A0..C8 bounds and rejects out-of-range pitches or duplicate IDs", () => {
    const score = validMultistaffScore();
    const spec = new EngraverInputSpec();
    expect(spec.isSatisfiedBy(score)).toBe(true);
    expect(validateEngraverInput(score)).toEqual([]);

    // Reject Ab0 (MIDI 20 < 21)
    const tooLow: ScoreDTO = {
      ...score,
      parts: [
        score.parts[0]!,
        {
          ...score.parts[1]!,
          staves: [
            {
              ...score.parts[1]!.staves[0]!,
              measures: [
                {
                  measureId: "m_1",
                  voices: [
                    {
                      voiceId: "v_2",
                      events: [
                        { eventId: "e_3", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "A", alter: -1, octave: 0 } },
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
    expect(spec.isSatisfiedBy(tooLow)).toBe(false);
    expect(spec.failureReasons(tooLow).join(" ")).toContain("A0..C8");

    // Reject C#8 (MIDI 109 > 108)
    const tooHigh: ScoreDTO = {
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
                        { eventId: "e_1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 1, octave: 8 } },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        score.parts[1]!,
      ],
    };
    expect(spec.isSatisfiedBy(tooHigh)).toBe(false);

    // Reject duplicate eventId
    const dupEventScore: ScoreDTO = {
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
                        { eventId: "e_1", kind: "rest", duration: { num: 1, den: 2 } },
                        { eventId: "e_1", kind: "rest", duration: { num: 1, den: 2 } },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        score.parts[1]!,
      ],
    };
    expect(validateEngraverInput(dupEventScore).length).toBeGreaterThan(0);
  });

  it("normalizes multistaff RawPageGeometry into RenderedScore and enforces 100% HitMapCoverageSpec", () => {
    const score = validMultistaffScore();
    const goodPages: RawPageGeometry[] = [
      {
        pageIndex: 0,
        viewBox: "0 0 920 320",
        width: 920,
        height: 320,
        svgMarkup: '<svg viewBox="0 0 920 320"></svg>',
        systemCount: 1,
        systems: [
          {
            systemIndex: 0,
            bbox: { x: 10, y: 20, width: 300, height: 220 },
            firstMeasureId: "m_1",
            lastMeasureId: "m_1",
          },
        ],
        staves: [
          { staffN: 1, systemIndex: 0, staffTop: 40, staffBottom: 80, leftX: 10, rightX: 310 },
          { staffN: 2, systemIndex: 0, staffTop: 160, staffBottom: 200, leftX: 10, rightX: 310 },
        ],
        measures: [
          {
            measureId: "m_1",
            systemIndex: 0,
            bbox: { x: 10, y: 20, width: 300, height: 220 },
            contentStartX: 50,
            contentEndX: 305,
            mNumBBox: { x: 12, y: 8, width: 12, height: 10 },
            staffTop: 40,
            staffBottom: 200,
          },
        ],
        events: [
          {
            eventId: "e_1",
            measureId: "m_1",
            staffN: 1,
            layerN: 1,
            systemIndex: 0,
            bbox: { x: 50, y: 40, width: 14, height: 24 },
            anchorX: 57,
            noteheadCenterY: 52,
            staffTop: 40,
            staffBottom: 80,
          },
          {
            eventId: "e_2",
            measureId: "m_1",
            staffN: 1,
            layerN: 1,
            systemIndex: 0,
            bbox: { x: 150, y: 50, width: 12, height: 10 },
            anchorX: 156,
            noteheadCenterY: 55,
            staffTop: 40,
            staffBottom: 80,
          },
          {
            eventId: "e_3",
            measureId: "m_1",
            staffN: 2,
            layerN: 1,
            systemIndex: 0,
            bbox: { x: 50, y: 160, width: 14, height: 24 },
            anchorX: 57,
            noteheadCenterY: 172,
            staffTop: 160,
            staffBottom: 200,
          },
        ],
      },
    ];

    const rendered = buildRenderedScore(score, goodPages, 4.2);
    expect(rendered.events.size).toBe(3);
    expect(rendered.events.get("e_3")?.partId).toBe("p_2");
    expect(rendered.events.get("e_3")?.staffId).toBe("s_2");
    expect(rendered.events.get("e_3")?.voiceId).toBe("v_2");
    expect(rendered.events.get("e_3")?.noteheadCenterY).toBe(172);
    expect(rendered.measures.get("m_1")?.measureNumber).toBe(1);
    expect(rendered.staves).toHaveLength(2);
    expect(rendered.systems).toHaveLength(1);
    expect(rendered.staffNByStaffId.get("s_1")).toBe(1);
    expect(rendered.staffNByStaffId.get("s_2")).toBe(2);
    expect(new HitMapCoverageSpec().isSatisfiedBy({ score, rendered })).toBe(true);
    expect(validateHitMapCoverage(score, rendered)).toEqual([]);

    // Non-monotonic anchorX fails HitMapCoverageSpec
    const badAnchorPages: RawPageGeometry[] = [
      {
        ...goodPages[0]!,
        events: [
          goodPages[0]!.events[0]!,
          { ...goodPages[0]!.events[1]!, anchorX: 50 },
          goodPages[0]!.events[2]!,
        ],
      },
    ];
    expect(() => buildRenderedScore(score, badAnchorPages, 4.2)).toThrowError(EngraverError);

    // Missing mNumBBox on non-pickup bar fails HitMapCoverageSpec
    const missingMNumPages: RawPageGeometry[] = [
      {
        ...goodPages[0]!,
        measures: [{ ...goodPages[0]!.measures[0]!, mNumBBox: null }],
      },
    ];
    expect(() => buildRenderedScore(score, missingMNumPages, 4.2)).toThrowError(EngraverError);

    // Condensed/dropped staff on system fails HitMapCoverageSpec
    const droppedStaffPages: RawPageGeometry[] = [
      {
        ...goodPages[0]!,
        staves: [goodPages[0]!.staves[0]!],
      },
    ];
    expect(() => buildRenderedScore(score, droppedStaffPages, 4.2)).toThrowError(EngraverError);
  });
});

describe("EngravingSession State Machine", () => {
  it("enforces lifecycle states, coalesces init(), and invalidates cachedConfig on layoutMode toggle", async () => {
    const session = new EngravingSession();
    expect(session.getState()).toBe("Uninitialized");
    expect(() => session.beginRender()).toThrowError(EngraverError);

    let loadCalls = 0;
    const loader = async () => {
      loadCalls += 1;
      return fakeToolkit();
    };

    await Promise.all([session.beginInit(loader), session.beginInit(loader)]);
    expect(loadCalls).toBe(1);
    expect(session.getState()).toBe("Ready");

    await session.beginInit(loader);
    expect(loadCalls).toBe(1);

    const cfgContinuous = RenderConfig.fromOptions({ pageWidthPx: 920, layoutMode: "continuous" });
    const cfgPaginated = RenderConfig.fromOptions({ pageWidthPx: 920, layoutMode: "paginated" });

    expect(session.shouldUpdateOptions(cfgContinuous)).toBe(true);
    session.beginRender();
    expect(session.getState()).toBe("Rendering");

    session.abortRender();
    expect(session.getState()).toBe("Ready");
    expect(session.shouldUpdateOptions(cfgContinuous)).toBe(true);

    session.beginRender();
    session.completeRender(cfgContinuous);
    expect(session.getState()).toBe("Ready");
    expect(session.shouldUpdateOptions(cfgContinuous)).toBe(false);
    expect(session.shouldUpdateOptions(cfgPaginated)).toBe(true);

    let destroyed = 0;
    session.dispose(() => {
      destroyed += 1;
    });
    expect(session.getState()).toBe("Disposed");
    expect(destroyed).toBe(1);

    session.dispose(() => {
      destroyed += 1;
    });
    expect(destroyed).toBe(1);

    expect(() => session.beginRender()).toThrowError(EngraverError);
    await expect(session.beginInit(loader)).rejects.toThrowError(EngraverError);
  });

  it("recovers cleanly from InitFailed on retry", async () => {
    const session = new EngravingSession();
    await expect(
      session.beginInit(async () => {
        throw new Error("WASM fetch failed");
      })
    ).rejects.toThrowError(EngraverError);
    expect(session.getState()).toBe("InitFailed");

    await session.beginInit(async () => fakeToolkit());
    expect(session.getState()).toBe("Ready");
  });
});
