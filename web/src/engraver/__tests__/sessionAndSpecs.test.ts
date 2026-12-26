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

  it("accepts 4 voices and valid ascending chords, rejects 5 voices / invalid chords / leaked child __p* hit-boxes (F-09N1, F-10N1, M-19)", () => {
    const spec = new EngraverInputSpec();
    const make4VoiceScore = (chordPitches: ScoreDTO["parts"][0]["staves"][0]["measures"][0]["voices"][0]["events"][0] extends infer _ ? Array<{ step: "C" | "D" | "E" | "F" | "G" | "A" | "B"; alter: -2 | -1 | 0 | 1 | 2; octave: number }> : never, voiceCount = 4): ScoreDTO => ({
      schemaVersion: "2.0",
      nextId: 50,
      metadata: { title: "4-Voice Chord", composer: "Test" },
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
                  voices: Array.from({ length: voiceCount }, (_, idx) => ({
                    voiceId: `v_${idx + 1}`,
                    events:
                      idx === 0
                        ? [{ eventId: "e_chord", kind: "chord" as const, duration: { num: 1, den: 1 }, pitches: chordPitches }]
                        : [{ eventId: `e_v${idx + 1}`, kind: "rest" as const, duration: { num: 1, den: 1 } }],
                  })),
                },
              ],
            },
          ],
        },
      ],
      spans: [],
    });

    const valid4 = make4VoiceScore([
      { step: "C", alter: 0, octave: 4 },
      { step: "E", alter: 0, octave: 4 },
      { step: "G", alter: 0, octave: 4 },
      { step: "B", alter: 0, octave: 4 },
    ]);
    expect(spec.isSatisfiedBy(valid4)).toBe(true);

    // Reject 5 voices
    expect(spec.isSatisfiedBy(make4VoiceScore([{ step: "C", alter: 0, octave: 4 }, { step: "E", alter: 0, octave: 4 }], 5))).toBe(false);
    // Reject < 2 pitches
    expect(spec.isSatisfiedBy(make4VoiceScore([{ step: "C", alter: 0, octave: 4 }]))).toBe(false);
    // Reject descending [E4, C4]
    expect(spec.isSatisfiedBy(make4VoiceScore([{ step: "E", alter: 0, octave: 4 }, { step: "C", alter: 0, octave: 4 }]))).toBe(false);
    // Reject identical [C4, C4]
    expect(spec.isSatisfiedBy(make4VoiceScore([{ step: "C", alter: 0, octave: 4 }, { step: "C", alter: 0, octave: 4 }]))).toBe(false);
    // Reject enharmonic duplicate [C#4, Db4]
    expect(spec.isSatisfiedBy(make4VoiceScore([{ step: "C", alter: 1, octave: 4 }, { step: "D", alter: -1, octave: 4 }]))).toBe(false);
    // Reject out-of-range pitch in chord
    expect(spec.isSatisfiedBy(make4VoiceScore([{ step: "A", alter: -1, octave: 0 }, { step: "C", alter: 0, octave: 4 }]))).toBe(false);

    // HitMapCoverageSpec accepts 4-layer geometry
    const fourLayerPages: RawPageGeometry[] = [
      {
        pageIndex: 0,
        viewBox: "0 0 920 200",
        width: 920,
        height: 200,
        svgMarkup: "<svg/>",
        systemCount: 1,
        systems: [{ systemIndex: 0, bbox: { x: 0, y: 0, width: 300, height: 150 }, firstMeasureId: "m_1", lastMeasureId: "m_1" }],
        staves: [{ staffN: 1, systemIndex: 0, staffTop: 40, staffBottom: 80, leftX: 0, rightX: 300 }],
        measures: [
          {
            measureId: "m_1",
            systemIndex: 0,
            bbox: { x: 0, y: 0, width: 300, height: 150 },
            contentStartX: 40,
            contentEndX: 290,
            mNumBBox: { x: 4, y: 4, width: 10, height: 10 },
            staffTop: 40,
            staffBottom: 80,
          },
        ],
        events: [1, 2, 3, 4].map((layerN) => ({
          eventId: layerN === 1 ? "e_chord" : `e_v${layerN}`,
          measureId: "m_1",
          staffN: 1,
          layerN: layerN as 1 | 2 | 3 | 4,
          systemIndex: 0,
          bbox: { x: 50, y: 40, width: 16, height: 32 },
          anchorX: 58,
          noteheadCenterY: 56,
          staffTop: 40,
          staffBottom: 80,
        })),
      },
    ];
    const rendered = buildRenderedScore(valid4, fourLayerPages, 2.0);
    expect(rendered.events.size).toBe(4);
    expect(rendered.events.get("e_v3")?.layerN).toBe(3);
    expect(rendered.events.get("e_v4")?.layerN).toBe(4);

    // Reject leaked child __p0 ID (M-19)
    const leakedEvents = new Map(rendered.events);
    leakedEvents.set("e_chord__p0", { ...rendered.events.get("e_chord")!, eventId: "e_chord__p0" });
    expect(validateHitMapCoverage(valid4, { ...rendered, events: leakedEvents }).length).toBeGreaterThan(0);
  });

  it("validates expression parity and rejects control-event ID collisions with measureId, eventId, or spanId (F-09N1, F-09N3)", () => {
    const spec = new EngraverInputSpec();
    const makeExprScore = (
      events: ScoreDTO["parts"][0]["staves"][0]["measures"][0]["voices"][0]["events"],
      overrides?: { measureId?: string; spans?: ScoreDTO["spans"] }
    ): ScoreDTO => {
      const mId = overrides?.measureId ?? "m_1";
      return {
        schemaVersion: "2.0",
        nextId: 60,
        metadata: { title: "Expression Parity", composer: "Test" },
        measureMap: [
          {
            measureId: mId,
            index: 0,
            timeSignature: { beats: 4, beatType: 4 },
            keySignature: { fifths: 0, mode: "major" },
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
                measures: [{ measureId: mId, voices: [{ voiceId: "v_1", events }] }],
              },
            ],
          },
        ],
        spans: overrides?.spans ?? [],
      };
    };

    const validExpr = makeExprScore([
      {
        eventId: "e1",
        kind: "note",
        duration: { num: 1, den: 2 },
        pitch: { step: "C", alter: 0, octave: 4 },
        articulations: ["staccato", "tenuto"],
        fermata: "normal",
        ornaments: ["trill", "mordent"],
      },
      { eventId: "r1", kind: "rest", duration: { num: 1, den: 2 }, fermata: "square" },
    ]);
    expect(spec.isSatisfiedBy(validExpr)).toBe(true);

    // Reject unsorted articulations
    expect(
      spec.isSatisfiedBy(
        makeExprScore([
          {
            eventId: "e1",
            kind: "note",
            duration: { num: 1, den: 1 },
            pitch: { step: "C", alter: 0, octave: 4 },
            articulations: ["tenuto", "staccato"],
          },
        ])
      )
    ).toBe(false);

    // Reject rest with ornament
    expect(
      spec.isSatisfiedBy(
        makeExprScore([
          {
            eventId: "r1",
            kind: "rest",
            duration: { num: 1, den: 1 },
            ornaments: ["turn"],
          } as unknown as ScoreDTO["parts"][0]["staves"][0]["measures"][0]["voices"][0]["events"][0],
        ])
      )
    ).toBe(false);

    // Reject collision with eventId (fm_e1)
    const collideEvent = makeExprScore([
      {
        eventId: "e1",
        kind: "note",
        duration: { num: 1, den: 2 },
        pitch: { step: "C", alter: 0, octave: 4 },
        fermata: "normal",
      },
      { eventId: "fm_e1", kind: "rest", duration: { num: 1, den: 2 } },
    ]);
    expect(spec.failureReasons(collideEvent).join(" ")).toContain("fm_e1");

    // Reject collision with measureId (tr_e1)
    const collideMeasure = makeExprScore(
      [
        {
          eventId: "e1",
          kind: "note",
          duration: { num: 1, den: 1 },
          pitch: { step: "C", alter: 0, octave: 4 },
          ornaments: ["trill"],
        },
      ],
      { measureId: "tr_e1" }
    );
    expect(spec.failureReasons(collideMeasure).join(" ")).toContain("tr_e1");

    // Reject collision with spanId (mo_e1)
    const collideSpan = makeExprScore(
      [
        {
          eventId: "e1",
          kind: "note",
          duration: { num: 1, den: 1 },
          pitch: { step: "C", alter: 0, octave: 4 },
          ornaments: ["mordent"],
        },
      ],
      {
        spans: [
          { spanId: "mo_e1", kind: "dynamic", staffId: "s_1", startEventId: "e1", level: "mf" },
        ],
      }
    );
    expect(spec.failureReasons(collideSpan).join(" ")).toContain("mo_e1");
  });

  it("validates grace/tuplet invariants end-to-end, rejects SpanTie on grace, and allows all 3 grace-slur shapes", () => {
    const spec = new EngraverInputSpec();
    const baseScore = (
      events: ScoreDTO["parts"][0]["staves"][0]["measures"][0]["voices"][0]["events"],
      spans: ScoreDTO["spans"] = []
    ): ScoreDTO => ({
      schemaVersion: "2.0",
      nextId: 50,
      metadata: { title: "Grace & Tuplet", composer: "Test" },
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
          name: "Clarinet",
          shortName: "Cl",
          role: "melody",
          staves: [{ staffId: "s_1", clef: "treble", measures: [{ measureId: "m_1", voices: [{ voiceId: "v_1", events }] }] }],
        },
      ],
      spans,
    });

    const events: ScoreDTO["parts"][0]["staves"][0]["measures"][0]["voices"][0]["events"] = [
      {
        eventId: "g1",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "D", alter: 0, octave: 5 },
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 16 } },
      },
      {
        eventId: "g2",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "E", alter: 0, octave: 5 },
        grace: { kind: "appoggiatura", displayDuration: { num: 1, den: 16 } },
      },
      { eventId: "n1", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "C", alter: 0, octave: 5 } },
      {
        eventId: "t1",
        kind: "note",
        duration: { num: 1, den: 12 },
        pitch: { step: "D", alter: 0, octave: 5 },
        tuplet: { groupId: "tup_1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
      },
      {
        eventId: "t2",
        kind: "rest",
        duration: { num: 1, den: 12 },
        tuplet: { groupId: "tup_1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
      },
      {
        eventId: "t3",
        kind: "note",
        duration: { num: 1, den: 12 },
        pitch: { step: "E", alter: 0, octave: 5 },
        tuplet: { groupId: "tup_1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
      },
      { eventId: "r_end", kind: "rest", duration: { num: 1, den: 2 } },
      {
        eventId: "g_trail",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "F", alter: 0, octave: 5 },
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
      },
    ];

    // All 3 grace-slur topologies accepted (grace-to-main, grace-to-grace, main-to-trailing-grace)
    const validWithSlurs = baseScore(events, [
      { spanId: "sl_g2m", kind: "slur", staffId: "s_1", voiceSlot: 0, startEventId: "g2", endEventId: "n1" },
      { spanId: "sl_g2g", kind: "slur", staffId: "s_1", voiceSlot: 0, startEventId: "g1", endEventId: "g2" },
      { spanId: "sl_m2g", kind: "slur", staffId: "s_1", voiceSlot: 0, startEventId: "t3", endEventId: "g_trail" },
    ]);
    expect(spec.failureReasons(validWithSlurs)).toEqual([]);

    // Tie targeting grace event rejected (start or end)
    const tieFromGrace = baseScore(events, [
      { spanId: "ti_1", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "g1", endEventId: "n1" },
    ]);
    expect(spec.failureReasons(tieFromGrace).join(" ")).toContain("cannot target a grace event");

    const tieToGrace = baseScore(events, [
      { spanId: "ti_2", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "t3", endEventId: "g_trail" },
    ]);
    expect(spec.failureReasons(tieToGrace).join(" ")).toContain("cannot target a grace event");

    // Non-contiguous tuplet groupId rejected end-to-end
    const nonContig = baseScore([
      events[3]!,
      { eventId: "mid", kind: "rest", duration: { num: 3, den: 4 } },
      events[4]!,
      events[5]!,
    ]);
    expect(spec.failureReasons(nonContig).join(" ")).toContain("Non-contiguous tuplet groupId tup_1");
  });

  it("wires RepeatVoltaSpec.validateMeasureMap into EngraverInputSpec end-to-end (F-09N1, M-19, M-20)", () => {
    const spec = new EngraverInputSpec();
    const base = validMultistaffScore();

    const validRepeats: ScoreDTO = {
      ...base,
      measureMap: [
        {
          ...base.measureMap[0]!,
          barlineLeft: "repeat-start",
          barlineRight: "repeat-end",
          repeatTimes: 3,
          volta: { groupId: "v1", numbers: [1], openRight: false },
        },
      ],
    };
    expect(spec.isSatisfiedBy(validRepeats)).toBe(true);

    const invalidBarline: ScoreDTO = {
      ...base,
      measureMap: [{ ...base.measureMap[0]!, barlineLeft: "final" }],
    };
    expect(spec.failureReasons(invalidBarline).join(" ")).toContain("barlineLeft");

    const invalidRepeatTimes: ScoreDTO = {
      ...base,
      measureMap: [{ ...base.measureMap[0]!, barlineRight: "double", repeatTimes: 3 }],
    };
    expect(spec.failureReasons(invalidRepeatTimes).join(" ")).toContain("repeatTimes");
  });

  it("validates 12 PartRoles, piano === 2 staves, organ 1..2 staves, and part.transpose (EMP2 / FIX-AC8-01..02)", () => {
    const spec = new EngraverInputSpec();
    const base = validMultistaffScore();
    const makeSinglePart = (
      role: ScoreDTO["parts"][number]["role"],
      staffCount: number,
      transpose?: ScoreDTO["parts"][number]["transpose"]
    ): ScoreDTO => ({
      ...base,
      parts: [
        {
          partId: "p_x",
          name: "Test",
          shortName: "T",
          role,
          ...(transpose !== undefined ? { transpose } : {}),
          staves: Array.from({ length: staffCount }, (_, i) => ({
            staffId: `s_x_${i}`,
            clef: i === 0 ? "treble" : "bass",
            measures: [
              {
                measureId: "m_1",
                voices: [
                  {
                    voiceId: `v_x_${i}`,
                    events: [{ eventId: `e_x_${i}`, kind: "rest", duration: { num: 1, den: 1 } }],
                  },
                ],
              },
            ],
          })),
        },
      ],
    });

    for (const role of ["violin", "viola", "cello", "clarinet", "horn", "organ"] as const) {
      expect(spec.isSatisfiedBy(makeSinglePart(role, 1))).toBe(true);
    }
    expect(spec.isSatisfiedBy(makeSinglePart("organ", 2))).toBe(true);
    expect(spec.failureReasons(makeSinglePart("organ", 3)).join(" ")).toContain("Organ");
    expect(spec.failureReasons(makeSinglePart("piano", 1)).join(" ")).toContain("Piano");
    expect(spec.failureReasons(makeSinglePart("kazoo" as never, 1)).join(" ")).toContain("Invalid part role");
    expect(spec.isSatisfiedBy(makeSinglePart("clarinet", 1, { diatonic: -1, chromatic: -2 }))).toBe(true);
    expect(
      spec.failureReasons(makeSinglePart("clarinet", 1, { diatonic: 0, chromatic: 0, octaveChange: 0 })).join(" ")
    ).toContain("zero");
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
