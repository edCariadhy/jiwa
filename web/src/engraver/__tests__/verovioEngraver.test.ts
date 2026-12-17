import { describe, expect, it, vi } from "vitest";
import type { EngraverPort } from "../../contracts/engraver";
import type { ScoreDTO } from "../../contracts/score";
import { EngraverError, type RawPageGeometry } from "../core/errors";
import type {
  SvgGeometryExtractorPort,
  VerovioRuntimeLoaderPort,
  VerovioToolkitPort,
} from "../core/ports";
import { createVerovioEngraver } from "../index";

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "1.0",
    nextId: 5,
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
                      {
                        eventId: "e_1",
                        kind: "note",
                        duration: { num: 1, den: 2 },
                        pitch: { step: "C", alter: 0, octave: 4 },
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
    ],
  };
}

function makeFakeDeps(overrides?: { dropEventOnNextExtract?: boolean }) {
  const setOptions = vi.fn();
  const loadData = vi.fn(() => true);
  const getPageCount = vi.fn(() => 1);
  const renderToSVG = vi.fn(() => '<svg viewBox="0 0 920 120"></svg>');

  const toolkit: VerovioToolkitPort = {
    setOptions,
    loadData,
    getPageCount,
    renderToSVG,
  };

  const loadToolkit = vi.fn(async () => toolkit);
  const destroyToolkit = vi.fn();
  const loader: VerovioRuntimeLoaderPort = { loadToolkit, destroyToolkit };

  const extractPageGeometry = vi.fn(
    (pageIndex: number, svgMarkup: string, startingSystemIndex: number): RawPageGeometry => ({
      pageIndex,
      viewBox: "0 0 920 120",
      width: 920,
      height: 120,
      svgMarkup,
      systemCount: 1,
      measures: [
        {
          measureId: "m_1",
          systemIndex: startingSystemIndex,
          bbox: { x: 10, y: 10, width: 300, height: 80 },
          contentEndX: 305,
          staffTop: 30,
          staffBottom: 70,
        },
      ],
      events: overrides?.dropEventOnNextExtract
        ? [
            {
              eventId: "e_1",
              measureId: "m_1",
              systemIndex: startingSystemIndex,
              bbox: { x: 50, y: 30, width: 14, height: 24 },
              anchorX: 57,
              staffTop: 30,
              staffBottom: 70,
            },
          ]
        : [
            {
              eventId: "e_1",
              measureId: "m_1",
              systemIndex: startingSystemIndex,
              bbox: { x: 50, y: 30, width: 14, height: 24 },
              anchorX: 57,
              staffTop: 30,
              staffBottom: 70,
            },
            {
              eventId: "e_2",
              measureId: "m_1",
              systemIndex: startingSystemIndex,
              bbox: { x: 150, y: 40, width: 12, height: 12 },
              anchorX: 156,
              staffTop: 30,
              staffBottom: 70,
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
    loadToolkit,
    destroyToolkit,
    disposeExtractor,
    extractPageGeometry,
    now,
  };
}

describe("VerovioEngraver facade", () => {
  it("coalesces concurrent init(), caches RenderConfig options, and measures renderDurationMs", async () => {
    const deps = makeFakeDeps();
    const engraver: EngraverPort = createVerovioEngraver({
      loader: deps.loader,
      geometryExtractor: deps.geometryExtractor,
      now: deps.now,
    });

    const score = makeScore();
    expect(() => engraver.render(score, { pageWidthPx: 920 })).toThrowError(EngraverError);

    await Promise.all([engraver.init(), engraver.init()]);
    expect(deps.loadToolkit).toHaveBeenCalledTimes(1);

    const r1 = engraver.render(score, { pageWidthPx: 920 });
    expect(r1.events.size).toBe(2);
    expect(r1.measures.size).toBe(1);
    expect(r1.renderDurationMs).toBe(7.5);
    expect(deps.setOptions).toHaveBeenCalledTimes(1);

    // Same options do not re-invoke toolkit.setOptions
    engraver.render(score, { pageWidthPx: 920, scale: 40 });
    expect(deps.setOptions).toHaveBeenCalledTimes(1);

    // Changed pageWidthPx re-invokes setOptions
    engraver.render(score, { pageWidthPx: 800, scale: 40 });
    expect(deps.setOptions).toHaveBeenCalledTimes(2);

    engraver.dispose();
    expect(deps.destroyToolkit).toHaveBeenCalledTimes(1);
    expect(deps.disposeExtractor).toHaveBeenCalledTimes(1);

    // Post-dispose render throws ErrEngraverDisposed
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
    let failCoverage = true;
    deps.geometryExtractor.extractPageGeometry = (pageIndex, svgMarkup, startingSystemIndex) => {
      if (failCoverage) {
        return {
          pageIndex,
          viewBox: "0 0 920 120",
          width: 920,
          height: 120,
          svgMarkup,
          systemCount: 1,
          measures: [
            {
              measureId: "m_1",
              systemIndex: startingSystemIndex,
              bbox: { x: 10, y: 10, width: 300, height: 80 },
              contentEndX: 305,
              staffTop: 30,
              staffBottom: 70,
            },
          ],
          events: [],
        };
      }
      return {
        pageIndex,
        viewBox: "0 0 920 120",
        width: 920,
        height: 120,
        svgMarkup,
        systemCount: 1,
        measures: [
          {
            measureId: "m_1",
            systemIndex: startingSystemIndex,
            bbox: { x: 10, y: 10, width: 300, height: 80 },
            contentEndX: 305,
            staffTop: 30,
            staffBottom: 70,
          },
        ],
        events: [
          {
            eventId: "e_1",
            measureId: "m_1",
            systemIndex: startingSystemIndex,
            bbox: { x: 50, y: 30, width: 14, height: 24 },
            anchorX: 57,
            staffTop: 30,
            staffBottom: 70,
          },
          {
            eventId: "e_2",
            measureId: "m_1",
            systemIndex: startingSystemIndex,
            bbox: { x: 150, y: 40, width: 12, height: 12 },
            anchorX: 156,
            staffTop: 30,
            staffBottom: 70,
          },
        ],
      };
    };

    const engraver = createVerovioEngraver({
      loader: deps.loader,
      geometryExtractor: deps.geometryExtractor,
    });
    await engraver.init();

    const valid = makeScore();
    const invalid = { ...valid, schemaVersion: "2.0" } as unknown as ScoreDTO;
    expect(() => engraver.render(invalid, { pageWidthPx: 920 })).toThrowError(EngraverError);
    expect(() => engraver.render(valid, { pageWidthPx: 920 })).toThrowError(EngraverError);

    // Subsequent valid render succeeds cleanly because session rolled back to Ready
    failCoverage = false;
    const ok = engraver.render(valid, { pageWidthPx: 920 });
    expect(ok.events.size).toBe(2);
  });
});
