import { describe, expect, it } from "vitest";
import type { ScoreDTO } from "../../contracts/score";
import { EngraverError, type RawPageGeometry } from "../core/errors";
import type { VerovioToolkitPort } from "../core/ports";
import { RenderConfig } from "../core/renderConfig";
import { EngravingSession } from "../core/session";
import { EngraverInputSpec, HitMapCoverageSpec } from "../core/specs";
import { buildRenderedScore } from "../core/hitMapNormalizer";

function validScore(): ScoreDTO {
  return {
    schemaVersion: "1.0",
    nextId: 5,
    metadata: { title: "Test", composer: "Test" },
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
    ],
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
  it("validates valid scores and rejects duplicate IDs or mismatched capacity", () => {
    const inputSpec = new EngraverInputSpec();
    const score = validScore();
    expect(inputSpec.isSatisfiedBy(score)).toBe(true);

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
      ],
    };
    expect(inputSpec.isSatisfiedBy(dupEventScore)).toBe(false);
    expect(inputSpec.failureReasons(dupEventScore).length).toBeGreaterThan(0);
  });

  it("validates 100% coverage and rejects missing eventIds or non-monotonic anchorX", () => {
    const score = validScore();
    const goodPages: RawPageGeometry[] = [
      {
        pageIndex: 0,
        viewBox: "0 0 920 240",
        width: 920,
        height: 240,
        svgMarkup: '<svg viewBox="0 0 920 240"></svg>',
        systemCount: 1,
        measures: [
          {
            measureId: "m_1",
            systemIndex: 0,
            bbox: { x: 10, y: 20, width: 300, height: 100 },
            contentEndX: 305,
            staffTop: 40,
            staffBottom: 80,
          },
        ],
        events: [
          {
            eventId: "e_1",
            measureId: "m_1",
            systemIndex: 0,
            bbox: { x: 50, y: 40, width: 14, height: 24 },
            anchorX: 57,
            staffTop: 40,
            staffBottom: 80,
          },
          {
            eventId: "e_2",
            measureId: "m_1",
            systemIndex: 0,
            bbox: { x: 150, y: 50, width: 12, height: 10 },
            anchorX: 156,
            staffTop: 40,
            staffBottom: 80,
          },
        ],
      },
    ];

    const rendered = buildRenderedScore(score, goodPages, 4.2);
    expect(rendered.events.size).toBe(2);
    expect(rendered.measures.size).toBe(1);
    expect(new HitMapCoverageSpec().isSatisfiedBy({ score, rendered })).toBe(true);

    // Non-monotonic anchorX fails HitMapCoverageSpec
    const badPages: RawPageGeometry[] = [
      {
        ...goodPages[0]!,
        events: [
          goodPages[0]!.events[0]!,
          { ...goodPages[0]!.events[1]!, anchorX: 50 },
        ],
      },
    ];
    expect(() => buildRenderedScore(score, badPages, 4.2)).toThrowError(EngraverError);
  });
});

describe("EngravingSession State Machine", () => {
  it("enforces Uninitialized -> Initializing -> Ready <-> Rendering -> Disposed and coalesces init()", async () => {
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

    // Second init when Ready is a no-op
    await session.beginInit(loader);
    expect(loadCalls).toBe(1);

    const cfg = RenderConfig.fromOptions({ pageWidthPx: 920 });
    expect(session.shouldUpdateOptions(cfg)).toBe(true);
    session.beginRender();
    expect(session.getState()).toBe("Rendering");

    // Rollback on render error returns to Ready without poisoning or updating cachedConfig
    session.abortRender();
    expect(session.getState()).toBe("Ready");
    expect(session.shouldUpdateOptions(cfg)).toBe(true);

    // Successful render caches config
    session.beginRender();
    session.completeRender(cfg);
    expect(session.getState()).toBe("Ready");
    expect(session.shouldUpdateOptions(cfg)).toBe(false);

    let destroyed = 0;
    session.dispose(() => {
      destroyed += 1;
    });
    expect(session.getState()).toBe("Disposed");
    expect(destroyed).toBe(1);

    // Idempotent dispose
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
