import { readFileSync } from "node:fs";
import { createServer as createHttpServer, type Server } from "node:http";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { build as esbuild } from "esbuild";
import type {
  ClefKind,
  DynamicLevel,
  EventDTO,
  LyricDTO,
  MeasureDTO,
  MeasureMetaDTO,
  PartDTO,
  PartRole,
  Pitch,
  PitchStep,
  ScoreDTO,
  SpanDTO,
} from "../../contracts/score";

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(THIS_DIR, "../../..");
const SATB_FIXTURES_DIR = resolve(WEB_ROOT, "../docs/epics/satb-choir/fixtures");

function parsePitchToken(token: string, alterOverride?: number): Pitch {
  const m = /^([A-G])([b#]?)(-?\d+)$/.exec(token);
  if (!m) throw new Error(`Invalid pitch token: ${token}`);
  const step = m[1]! as PitchStep;
  const acc = m[2]!;
  const octave = Number(m[3]!);
  const alter = alterOverride !== undefined ? alterOverride : acc === "b" ? -1 : acc === "#" ? 1 : 0;
  return { step, alter: alter as Pitch["alter"], octave };
}

function buildAbideWithMeScore(): { score: ScoreDTO; tenorBar4ContId: string } {
  const raw = JSON.parse(
    readFileSync(resolve(SATB_FIXTURES_DIR, "abide-with-me-satb.fixture.json"), "utf8")
  ) as {
    setup: {
      title: string;
      composer: string;
      keySignature: { fifths: number; mode: "major" | "minor" };
      timeSignature: { beats: number; beatType: number };
      tempo: { beatUnit: { num: number; den: number }; bpm: number };
      parts: Array<{ id: string; name: string; shortName: string; role: PartRole; clef: ClefKind }>;
    };
    bars: Array<{
      bar: number;
      dynamics?: Array<{ beat: { num: number; den: number }; mark: DynamicLevel }>;
      lyrics?: Array<{
        offset: { num: number; den: number };
        text: string;
        syllabic: "single" | "begin" | "middle" | "end";
      }>;
      voices: Record<
        string,
        Array<{
          kind: "note" | "rest";
          pitch?: string;
          alter?: number;
          offset: { num: number; den: number };
          duration: { num: number; den: number };
          slur?: "start" | "end";
          tieStart?: boolean;
          tieStop?: boolean;
        }>
      >;
    }>;
  };

  let id = 1;
  const mint = (prefix: string) => `${prefix}_${id++}`;
  const measureMap: MeasureMetaDTO[] = raw.bars.map((bar, i) => ({
    measureId: `m_${bar.bar}`,
    index: i,
    ...(i === 0
      ? {
          timeSignature: raw.setup.timeSignature,
          keySignature: raw.setup.keySignature,
          tempo: raw.setup.tempo,
        }
      : {}),
  }));

  const spans: SpanDTO[] = [];
  let tenorBar4ContId = "";

  const parts: PartDTO[] = raw.setup.parts.map((partSpec) => {
    const partId = `p_${partSpec.id}`;
    const staffId = `s_${partSpec.id}`;
    let openSlurStartId: string | null = null;
    let openTieStartId: string | null = null;

    const measures: MeasureDTO[] = raw.bars.map((bar, barIdx) => {
      const measureId = measureMap[barIdx]!.measureId;
      const barEvents = bar.voices[partSpec.id]!;
      const events: EventDTO[] = barEvents.map((ev, evIdx) => {
        const eventId = `e_${partSpec.id}_${bar.bar}_${evIdx}`;
        if (ev.kind === "rest") {
          return { eventId, kind: "rest", duration: ev.duration };
        }
        const pitch = parsePitchToken(ev.pitch!, ev.alter);
        if (partSpec.id === "tenor" && bar.bar === 4 && evIdx === 1) {
          tenorBar4ContId = eventId;
        }
        if (ev.slur === "start") {
          openSlurStartId = eventId;
        } else if (ev.slur === "end" && openSlurStartId) {
          spans.push({
            spanId: mint("sl"),
            kind: "slur",
            staffId,
            voiceSlot: 0,
            startEventId: openSlurStartId,
            endEventId: eventId,
          });
          openSlurStartId = null;
        }
        if (ev.tieStart) {
          openTieStartId = eventId;
        } else if (ev.tieStop && openTieStartId) {
          spans.push({
            spanId: mint("t"),
            kind: "tie",
            staffId,
            voiceSlot: 0,
            startEventId: openTieStartId,
            endEventId: eventId,
          });
          openTieStartId = null;
        }

        const matchedLyric = bar.lyrics?.find(
          (l) => l.offset.num === ev.offset.num && l.offset.den === ev.offset.den
        );
        const lyrics: LyricDTO[] | undefined = matchedLyric
          ? [{ verse: 1, text: matchedLyric.text, syllabic: matchedLyric.syllabic }]
          : undefined;
        return {
          eventId,
          kind: "note",
          duration: ev.duration,
          pitch,
          ...(lyrics ? { lyrics } : {}),
        };
      });

      if (partSpec.id === "soprano" && bar.dynamics) {
        for (const dyn of bar.dynamics) {
          spans.push({
            spanId: mint("dyn"),
            kind: "dynamic",
            staffId,
            startEventId: events[0]!.eventId,
            level: dyn.mark,
          });
        }
      }

      return { measureId, voices: [{ voiceId: `v_${partSpec.id}_${bar.bar}`, events }] };
    });

    if (partSpec.id === "soprano") {
      spans.push(
        { spanId: mint("hp"), kind: "hairpin", staffId, startEventId: "e_soprano_2_1", endEventId: "e_soprano_3_0", direction: "cresc" },
        { spanId: mint("hp"), kind: "hairpin", staffId, startEventId: "e_soprano_5_1", endEventId: "e_soprano_6_0", direction: "cresc" },
        { spanId: mint("hp"), kind: "hairpin", staffId, startEventId: "e_soprano_7_2", endEventId: "e_soprano_8_0", direction: "cresc" }
      );
    }

    return {
      partId,
      name: partSpec.name,
      shortName: partSpec.shortName,
      role: partSpec.role,
      staves: [{ staffId, clef: partSpec.clef, measures }],
    };
  });

  return {
    score: {
      schemaVersion: "2.0",
      nextId: id,
      metadata: { title: raw.setup.title, composer: raw.setup.composer },
      measureMap,
      parts,
      spans,
    },
    tenorBar4ContId,
  };
}

function buildSatbPlusPianoScore(): ScoreDTO {
  const { score: abide } = buildAbideWithMeScore();
  let id = 900;
  const mint = (p: string) => `${p}_${id++}`;

  const rhMeasures: MeasureDTO[] = abide.measureMap.map((m, i) => ({
    measureId: m.measureId,
    voices: [
      {
        voiceId: mint("v"),
        events: [
          { eventId: mint("e"), kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "G", alter: 0, octave: 4 } },
          { eventId: mint("e"), kind: "note", duration: { num: 1, den: 2 }, pitch: { step: i % 2 === 0 ? "F" : "A", alter: 0, octave: 4 } },
        ],
      },
      {
        voiceId: mint("v"),
        events: [
          { eventId: mint("e"), kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "E", alter: -1, octave: 4 } },
          { eventId: mint("e"), kind: "rest", duration: { num: 1, den: 2 } },
        ],
      },
    ],
  }));

  const lhMeasures: MeasureDTO[] = abide.measureMap.map((m, i) => ({
    measureId: m.measureId,
    voices: [
      {
        voiceId: mint("v"),
        events:
          i === 7
            ? [{ eventId: mint("e"), kind: "rest", duration: { num: 1, den: 1 } }]
            : [{ eventId: mint("e"), kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "E", alter: -1, octave: 3 } }],
      },
    ],
  }));

  const pianoPart: PartDTO = {
    partId: "p_piano",
    name: "Piano",
    shortName: "Pno",
    role: "piano",
    staves: [
      { staffId: "s_piano_rh", clef: "treble", measures: rhMeasures },
      { staffId: "s_piano_lh", clef: "bass", measures: lhMeasures },
    ],
  };

  return {
    ...abide,
    nextId: id,
    metadata: { title: "Abide With Me + Piano", composer: "W. H. Monk" },
    parts: [...abide.parts, pianoPart],
  };
}

function build32BarSatbStressScore(): ScoreDTO {
  const { score: abide } = buildAbideWithMeScore();
  const measureMap: MeasureMetaDTO[] = [];
  const totalBars = 32;
  for (let i = 0; i < totalBars; i++) {
    const template = abide.measureMap[i % 8]!;
    measureMap.push({
      measureId: `m_stress_${i + 1}`,
      index: i,
      ...(i === 0 ? { timeSignature: template.timeSignature, keySignature: template.keySignature, tempo: template.tempo } : {}),
    });
  }

  let id = 1;
  const parts: PartDTO[] = abide.parts.map((part) => {
    const staff = part.staves[0]!;
    const measures: MeasureDTO[] = Array.from({ length: totalBars }, (_, i) => {
      const src = staff.measures[i % 8]!;
      return {
        measureId: measureMap[i]!.measureId,
        voices: src.voices.map((v) => ({
          voiceId: `v_stress_${id++}`,
          events: v.events.map((ev) => ({ ...ev, eventId: `e_stress_${id++}` })),
        })),
      };
    });
    return { ...part, staves: [{ ...staff, measures }] };
  });

  return {
    schemaVersion: "2.0",
    nextId: id,
    metadata: { title: "32-Bar SATB Stress", composer: "Gate1" },
    measureMap,
    parts,
    spans: [],
  };
}

function buildAll5ClefsAndNonDyadicPickupScore(): ScoreDTO {
  const clefs: Array<{ role: PartRole; name: string; shortName: string; clef: ClefKind; pitch: Pitch }> = [
    { role: "soprano", name: "Soprano", shortName: "S", clef: "treble", pitch: { step: "G", alter: 0, octave: 4 } },
    { role: "alto", name: "Alto", shortName: "A", clef: "alto", pitch: { step: "C", alter: 0, octave: 4 } },
    { role: "tenor", name: "Tenor", shortName: "T", clef: "tenor", pitch: { step: "A", alter: 0, octave: 3 } },
    { role: "tenor", name: "Tenor8", shortName: "T8", clef: "treble-8vb", pitch: { step: "G", alter: 0, octave: 3 } },
    { role: "bass", name: "Bass", shortName: "B", clef: "bass", pitch: { step: "C", alter: 0, octave: 3 } },
  ];

  let id = 1;
  const mint = (p: string) => `${p}_${id++}`;
  const measureMap: MeasureMetaDTO[] = [
    {
      measureId: "m_p0",
      index: 0,
      timeSignature: { beats: 5, beatType: 10 },
      capacityOverride: { num: 1, den: 10 },
      keySignature: { fifths: 0, mode: "major" },
      tempo: { beatUnit: { num: 1, den: 10 }, bpm: 120 },
    },
    { measureId: "m_p1", index: 1 },
  ];

  const parts: PartDTO[] = clefs.map((spec, idx) => ({
    partId: `p_c_${idx}`,
    name: spec.name,
    shortName: spec.shortName,
    role: spec.role,
    staves: [
      {
        staffId: `s_c_${idx}`,
        clef: spec.clef,
        measures: [
          {
            measureId: "m_p0",
            voices: [
              {
                voiceId: mint("v"),
                events: [{ eventId: mint("e"), kind: "note", duration: { num: 1, den: 10 }, pitch: spec.pitch }],
              },
            ],
          },
          {
            measureId: "m_p1",
            voices: [
              {
                voiceId: mint("v"),
                events: [
                  { eventId: mint("e"), kind: "note", duration: { num: 1, den: 10 }, pitch: spec.pitch },
                  { eventId: mint("e"), kind: "note", duration: { num: 2, den: 5 }, pitch: spec.pitch },
                ],
              },
            ],
          },
        ],
      },
    ],
  }));

  return {
    schemaVersion: "2.0",
    nextId: id,
    metadata: { title: "5 Clefs + 5/10 Pickup", composer: "Gate1" },
    measureMap,
    parts,
    spans: [],
  };
}

function buildFourVoiceChordPartialTieScore(): ScoreDTO {
  const c4: Pitch = { step: "C", alter: 0, octave: 4 };
  const e4: Pitch = { step: "E", alter: 0, octave: 4 };
  const g4: Pitch = { step: "G", alter: 0, octave: 4 };
  const b4: Pitch = { step: "B", alter: 0, octave: 4 };
  const a4: Pitch = { step: "A", alter: 0, octave: 4 };
  const c5: Pitch = { step: "C", alter: 0, octave: 5 };
  const fSharp4: Pitch = { step: "F", alter: 1, octave: 4 };
  const fNat5: Pitch = { step: "F", alter: 0, octave: 5 };

  return {
    schemaVersion: "2.0",
    nextId: 100,
    metadata: { title: "4-Voice Chord + Partial Tie", composer: "Gate1" },
    measureMap: [
      {
        measureId: "m_ch_1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 100 },
      },
      { measureId: "m_ch_2", index: 1 },
    ],
    parts: [
      {
        partId: "p_ch",
        name: "Ensemble",
        shortName: "Ens",
        role: "melody",
        staves: [
          {
            staffId: "s_ch",
            clef: "treble",
            measures: [
              {
                measureId: "m_ch_1",
                voices: [
                  {
                    voiceId: "v_ch_1_1",
                    events: [
                      {
                        eventId: "e_12",
                        kind: "chord",
                        duration: { num: 1, den: 2 },
                        pitches: [c4, e4, g4, b4],
                        lyrics: [{ verse: 1, text: "Hal", syllabic: "single" }],
                      },
                      { eventId: "e_b1", kind: "chord", duration: { num: 1, den: 8 }, pitches: [c4, e4] },
                      { eventId: "e_b2", kind: "note", duration: { num: 1, den: 8 }, pitch: g4 },
                      { eventId: "e_r1", kind: "rest", duration: { num: 1, den: 4 } },
                    ],
                  },
                  {
                    voiceId: "v_ch_1_2",
                    events: [
                      { eventId: "e_acc_ch", kind: "chord", duration: { num: 1, den: 2 }, pitches: [fSharp4, fNat5] },
                      { eventId: "e_r2", kind: "rest", duration: { num: 1, den: 2 } },
                    ],
                  },
                  {
                    voiceId: "v_ch_1_3",
                    events: [{ eventId: "e_l3", kind: "note", duration: { num: 1, den: 1 }, pitch: c5 }],
                  },
                  {
                    voiceId: "v_ch_1_4",
                    events: [{ eventId: "e_l4", kind: "rest", duration: { num: 1, den: 1 } }],
                  },
                ],
              },
              {
                measureId: "m_ch_2",
                voices: [
                  {
                    voiceId: "v_ch_2_1",
                    events: [
                      {
                        eventId: "e_13",
                        kind: "chord",
                        duration: { num: 1, den: 2 },
                        pitches: [c4, e4, a4, c5],
                        lyrics: [{ verse: 1, text: "le", syllabic: "single" }],
                      },
                      { eventId: "e_m2_r1", kind: "rest", duration: { num: 1, den: 2 } },
                    ],
                  },
                  {
                    voiceId: "v_ch_2_2",
                    events: [{ eventId: "e_m2_r2", kind: "rest", duration: { num: 1, den: 1 } }],
                  },
                  {
                    voiceId: "v_ch_2_3",
                    events: [{ eventId: "e_m2_r3", kind: "rest", duration: { num: 1, den: 1 } }],
                  },
                  {
                    voiceId: "v_ch_2_4",
                    events: [{ eventId: "e_m2_l4", kind: "note", duration: { num: 1, den: 1 }, pitch: c4 }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    spans: [
      { spanId: "t_c4", kind: "tie", staffId: "s_ch", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13", tiePitch: c4 },
      { spanId: "t_e4", kind: "tie", staffId: "s_ch", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13", tiePitch: e4 },
      { spanId: "sl_ch", kind: "slur", staffId: "s_ch", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13" },
    ],
  };
}

function buildGoldenExpressionScore(): ScoreDTO {
  const c4: Pitch = { step: "C", alter: 0, octave: 4 };
  const d4: Pitch = { step: "D", alter: 0, octave: 4 };
  const e4: Pitch = { step: "E", alter: 0, octave: 4 };
  const f4: Pitch = { step: "F", alter: 0, octave: 4 };
  const g4: Pitch = { step: "G", alter: 0, octave: 4 };
  const a4: Pitch = { step: "A", alter: 0, octave: 4 };

  return {
    schemaVersion: "2.0",
    nextId: 100,
    metadata: { title: "Golden Expression Fixture", composer: "Test" },
    measureMap: [
      {
        measureId: "m_ex_1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
      },
      { measureId: "m_ex_2", index: 1 },
      { measureId: "m_ex_3", index: 2 },
    ],
    parts: [
      {
        partId: "p_ex_1",
        name: "Clarinet",
        shortName: "Cl",
        role: "melody",
        staves: [
          {
            staffId: "s_ex_1",
            clef: "treble",
            measures: [
              {
                measureId: "m_ex_1",
                voices: [
                  {
                    voiceId: "v_ex_1_1",
                    events: [
                      { eventId: "ex_n_stacc", kind: "note", duration: { num: 1, den: 4 }, pitch: c4, articulations: ["staccato"] },
                      { eventId: "ex_n_acc", kind: "note", duration: { num: 1, den: 4 }, pitch: d4, articulations: ["accent"] },
                      { eventId: "ex_n_marc", kind: "note", duration: { num: 1, den: 4 }, pitch: e4, articulations: ["marcato"] },
                      { eventId: "ex_n_ten", kind: "note", duration: { num: 1, den: 4 }, pitch: f4, articulations: ["tenuto"] },
                    ],
                  },
                ],
              },
              {
                measureId: "m_ex_2",
                voices: [
                  {
                    voiceId: "v_ex_1_2",
                    events: [
                      {
                        eventId: "ex_n_stack",
                        kind: "note",
                        duration: { num: 1, den: 4 },
                        pitch: g4,
                        articulations: ["staccato", "accent", "marcato", "tenuto"],
                        lyrics: [{ verse: 1, text: "La", syllabic: "single" }],
                        fermata: "normal",
                        ornaments: ["trill"],
                      },
                      {
                        eventId: "ex_c_stack",
                        kind: "chord",
                        duration: { num: 1, den: 4 },
                        pitches: [c4, e4, g4],
                        articulations: ["staccato", "accent", "marcato", "tenuto"],
                        lyrics: [{ verse: 1, text: "Sol", syllabic: "single" }],
                        fermata: "angled",
                        ornaments: ["turn"],
                      },
                      {
                        eventId: "ex_n_mord",
                        kind: "note",
                        duration: { num: 1, den: 4 },
                        pitch: a4,
                        fermata: "square",
                        ornaments: ["mordent"],
                      },
                      {
                        eventId: "ex_r_q",
                        kind: "rest",
                        duration: { num: 1, den: 4 },
                        fermata: "normal",
                      },
                    ],
                  },
                ],
              },
              {
                measureId: "m_ex_3",
                voices: [
                  {
                    voiceId: "v_ex_1_3",
                    events: [
                      {
                        eventId: "ex_mrest_cl",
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
      {
        partId: "p_ex_2",
        name: "Piano",
        shortName: "Pno",
        role: "melody",
        staves: [
          {
            staffId: "s_ex_2",
            clef: "bass",
            measures: [
              {
                measureId: "m_ex_1",
                voices: [
                  {
                    voiceId: "v_ex_2_1",
                    events: [{ eventId: "ex_pno_m1", kind: "rest", duration: { num: 1, den: 1 } }],
                  },
                ],
              },
              {
                measureId: "m_ex_2",
                voices: [
                  {
                    voiceId: "v_ex_2_2",
                    events: [{ eventId: "ex_pno_m2", kind: "rest", duration: { num: 1, den: 1 } }],
                  },
                ],
              },
              {
                measureId: "m_ex_3",
                voices: [
                  {
                    voiceId: "v_ex_2_3",
                    events: [
                      { eventId: "ex_pno_r_fm", kind: "rest", duration: { num: 1, den: 4 }, fermata: "normal" },
                      { eventId: "ex_pno_r_tail", kind: "rest", duration: { num: 3, den: 4 } },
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

function buildGoldenGraceTupletScore(): ScoreDTO {
  const tupletNote = (
    eventId: string,
    groupId: string,
    actualNotes: number,
    normalNotes: number,
    wDen: number,
    dNum: number,
    dDen: number,
    step: "C" | "D" | "E" | "F" | "G" | "A" | "B" = "D"
  ) => ({
    eventId,
    kind: "note" as const,
    duration: { num: dNum, den: dDen },
    pitch: { step, alter: 0 as const, octave: 5 },
    tuplet: {
      groupId,
      actualNotes,
      normalNotes,
      writtenDuration: { num: 1, den: wDen },
    },
  });
  const steps = ["C", "D", "E", "F", "G", "A", "B"] as const;

  return {
    schemaVersion: "2.0",
    nextId: 500,
    metadata: { title: "Golden Grace & Tuplet", composer: "Test" },
    measureMap: [
      {
        measureId: "m_gt_1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
      },
      { measureId: "m_gt_2", index: 1 },
      { measureId: "m_gt_3", index: 2 },
      { measureId: "m_gt_4", index: 3 },
      { measureId: "m_gt_5", index: 4 },
    ],
    parts: [
      {
        partId: "p_gt_1",
        name: "Clarinet",
        shortName: "Cl",
        role: "melody",
        staves: [
          {
            staffId: "s_gt_1",
            clef: "treble",
            measures: [
              {
                measureId: "m_gt_1",
                voices: [
                  {
                    voiceId: "v_gt_1_1",
                    events: [
                      {
                        eventId: "gt_g_acc",
                        kind: "note",
                        duration: { num: 0, den: 1 },
                        pitch: { step: "E", alter: 0, octave: 5 },
                        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 64 } },
                      },
                      {
                        eventId: "gt_m1",
                        kind: "note",
                        duration: { num: 1, den: 4 },
                        pitch: { step: "F", alter: 1, octave: 4 },
                      },
                      {
                        eventId: "gt_g_unacc",
                        kind: "note",
                        duration: { num: 0, den: 1 },
                        pitch: { step: "G", alter: 0, octave: 5 },
                        grace: { kind: "appoggiatura", displayDuration: { num: 1, den: 8 } },
                      },
                      {
                        eventId: "gt_m2",
                        kind: "note",
                        duration: { num: 1, den: 4 },
                        pitch: { step: "E", alter: 0, octave: 5 },
                      },
                      {
                        eventId: "gt_gb1",
                        kind: "note",
                        duration: { num: 0, den: 1 },
                        pitch: { step: "F", alter: 0, octave: 5 },
                        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 16 } },
                      },
                      {
                        eventId: "gt_gb2",
                        kind: "note",
                        duration: { num: 0, den: 1 },
                        pitch: { step: "E", alter: 0, octave: 5 },
                        grace: { kind: "appoggiatura", displayDuration: { num: 1, den: 16 } },
                      },
                      {
                        eventId: "gt_m3",
                        kind: "note",
                        duration: { num: 1, den: 4 },
                        pitch: { step: "D", alter: 0, octave: 5 },
                      },
                      {
                        eventId: "gt_gc",
                        kind: "chord",
                        duration: { num: 0, den: 1 },
                        pitches: [
                          { step: "C", alter: 0, octave: 5 },
                          { step: "E", alter: 0, octave: 5 },
                        ],
                        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
                      },
                      { eventId: "gt_r1", kind: "rest", duration: { num: 1, den: 4 } },
                      {
                        eventId: "gt_trail",
                        kind: "note",
                        duration: { num: 0, den: 1 },
                        pitch: { step: "C", alter: 0, octave: 5 },
                        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
                      },
                    ],
                  },
                  {
                    voiceId: "v_gt_1_2",
                    events: [
                      {
                        eventId: "gt_v2_gf",
                        kind: "note",
                        duration: { num: 0, den: 1 },
                        pitch: { step: "F", alter: 1, octave: 4 },
                        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
                      },
                      { eventId: "gt_v2_r", kind: "rest", duration: { num: 1, den: 1 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m_gt_2",
                voices: [
                  {
                    voiceId: "v_gt_2",
                    events: [
                      tupletNote("gt_tb1", "grp_b", 3, 2, 8, 1, 12, "C"),
                      tupletNote("gt_tb2", "grp_b", 3, 2, 8, 1, 12, "D"),
                      tupletNote("gt_tb3", "grp_b", 3, 2, 8, 1, 12, "E"),
                      tupletNote("gt_tq1", "grp_q", 3, 2, 4, 1, 6, "F"),
                      tupletNote("gt_tq2", "grp_q", 3, 2, 4, 1, 6, "G"),
                      tupletNote("gt_tq3", "grp_q", 3, 2, 4, 1, 6, "A"),
                      tupletNote("gt_tr1", "grp_r", 3, 2, 8, 1, 12, "G"),
                      {
                        eventId: "gt_tr_rest",
                        kind: "rest",
                        duration: { num: 1, den: 12 },
                        tuplet: {
                          groupId: "grp_r",
                          actualNotes: 3,
                          normalNotes: 2,
                          writtenDuration: { num: 1, den: 8 },
                        },
                      },
                      tupletNote("gt_tr3", "grp_r", 3, 2, 8, 1, 12, "F"),
                    ],
                  },
                ],
              },
              {
                measureId: "m_gt_3",
                voices: [
                  {
                    voiceId: "v_gt_3",
                    events: [
                      ...Array.from({ length: 9 }, (_, i) =>
                        tupletNote(`gt_9_${i}`, "grp_9", 9, 6, 16, 1, 24, steps[i % steps.length]!)
                      ),
                      { eventId: "gt_r_m3a", kind: "rest", duration: { num: 1, den: 2 } },
                      { eventId: "gt_r_m3b", kind: "rest", duration: { num: 1, den: 8 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m_gt_4",
                voices: [
                  {
                    voiceId: "v_gt_4",
                    events: [
                      ...Array.from({ length: 11 }, (_, i) =>
                        tupletNote(`gt_11_${i}`, "grp_11", 11, 12, 32, 3, 88, steps[i % steps.length]!)
                      ),
                      { eventId: "gt_r_m4a", kind: "rest", duration: { num: 1, den: 2 } },
                      { eventId: "gt_r_m4b", kind: "rest", duration: { num: 1, den: 8 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m_gt_5",
                voices: [
                  {
                    voiceId: "v_gt_5",
                    events: [
                      ...Array.from({ length: 13 }, (_, i) =>
                        tupletNote(`gt_13_${i}`, "grp_13", 13, 12, 32, 3, 104, steps[i % steps.length]!)
                      ),
                      { eventId: "gt_r_m5a", kind: "rest", duration: { num: 1, den: 2 } },
                      { eventId: "gt_r_m5b", kind: "rest", duration: { num: 1, den: 8 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    spans: [
      { spanId: "gt_sl_g2m", kind: "slur", staffId: "s_gt_1", voiceSlot: 0, startEventId: "gt_g_acc", endEventId: "gt_m1" },
      { spanId: "gt_sl_g2g", kind: "slur", staffId: "s_gt_1", voiceSlot: 0, startEventId: "gt_gb1", endEventId: "gt_gb2" },
      { spanId: "gt_sl_m2g", kind: "slur", staffId: "s_gt_1", voiceSlot: 0, startEventId: "gt_m3", endEventId: "gt_trail" },
    ],
  };
}

function buildGoldenRepeatsVoltasScore(): ScoreDTO {
  const note = (
    id: string,
    num: number,
    den: number,
    step: Pitch["step"],
    alter: Pitch["alter"],
    octave: number
  ): EventDTO => ({
    eventId: id,
    kind: "note",
    duration: { num, den },
    pitch: { step, alter, octave },
  });

  const measureMap: MeasureMetaDTO[] = [
    // Plain lead-in bar before left="rptstart" triggers Verovio's empty <g class="barLine"></g> (joplin m_1/m_18)
    {
      measureId: "m_rv_0",
      index: 0,
      timeSignature: { beats: 4, beatType: 4 },
      keySignature: { fifths: 0, mode: "major" },
    },
    {
      measureId: "m_rv_1",
      index: 1,
      barlineLeft: "repeat-start",
    },
    { measureId: "m_rv_2", index: 2, barlineRight: "repeat-end" },
    { measureId: "m_rv_3", index: 3, barlineLeft: "repeat-start", barlineRight: "repeat-both" },
    { measureId: "m_rv_4", index: 4, barlineLeft: "double", barlineRight: "double" },
    // Opening bar of 2-bar closed 1st ending changes key -> <scoreDef> BEFORE <ending>
    {
      measureId: "m_rv_5",
      index: 5,
      keySignature: { fifths: 1, mode: "major" },
      volta: { groupId: "rv_v1", numbers: [1], openRight: false },
    },
    // Second bar inside 2-bar 1st ending changes key & meter -> <scoreDef> INSIDE <ending>
    {
      measureId: "m_rv_6",
      index: 6,
      timeSignature: { beats: 3, beatType: 4 },
      keySignature: { fifths: 2, mode: "major" },
      barlineRight: "repeat-end",
      volta: { groupId: "rv_v1", numbers: [1], openRight: false },
    },
    // Open discontinue 2nd ending
    {
      measureId: "m_rv_7",
      index: 7,
      volta: { groupId: "rv_v2", numbers: [2], openRight: true },
    },
    // Custom text label ending + final barline
    {
      measureId: "m_rv_8",
      index: 8,
      barlineRight: "final",
      volta: { groupId: "rv_v3", numbers: [1, 2], text: "1., 2.", openRight: false },
    },
  ];

  const barEvents: EventDTO[][] = [
    [note("rv_e0", 1, 1, "B", 0, 4)],
    [note("rv_e1a", 1, 2, "C", 0, 5), note("rv_e1b", 1, 2, "D", 0, 5)],
    [note("rv_e2", 1, 1, "E", 0, 5)],
    [note("rv_e3", 1, 1, "F", 0, 5)],
    [note("rv_e4", 1, 1, "G", 0, 5)],
    [note("rv_e5", 1, 1, "F", 1, 5)],
    [note("rv_e6", 3, 4, "C", 1, 5)],
    [note("rv_e7", 3, 4, "D", 0, 5)],
    [note("rv_e8", 3, 4, "G", 0, 4)],
  ];

  return {
    schemaVersion: "2.0",
    nextId: 200,
    metadata: { title: "Golden Repeats & Voltas", composer: "Gate 1" },
    measureMap,
    parts: [
      {
        partId: "p_rv_1",
        name: "Melody",
        shortName: "Mel",
        role: "melody",
        staves: [
          {
            staffId: "s_rv_1",
            clef: "treble",
            measures: measureMap.map((m, i) => ({
              measureId: m.measureId,
              voices: [{ voiceId: `v_rv_${i + 1}`, events: barEvents[i]! }],
            })),
          },
        ],
      },
    ],
    spans: [],
  };
}

function buildWeberClarinetPianoScore(): ScoreDTO {
  const note = (
    eventId: string,
    num: number,
    den: number,
    step: PitchStep,
    alter: Pitch["alter"],
    octave: number
  ): EventDTO => ({ eventId, kind: "note", duration: { num, den }, pitch: { step, alter, octave } });

  const measureMap: MeasureMetaDTO[] = [
    {
      measureId: "m_wb_1",
      index: 0,
      timeSignature: { beats: 4, beatType: 4 },
      keySignature: { fifths: -3, mode: "major" },
      tempo: { beatUnit: { num: 1, den: 4 }, bpm: 100 },
    },
    { measureId: "m_wb_2", index: 1 },
  ];

  return {
    schemaVersion: "2.0",
    nextId: 300,
    metadata: { title: "Weber Clarinet Concertino (Fixture)", composer: "Weber" },
    measureMap,
    parts: [
      {
        partId: "p_wb_cl",
        name: "Bb Clarinet",
        shortName: "Cl",
        role: "clarinet",
        transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 },
        staves: [
          {
            staffId: "s_wb_cl",
            clef: "treble",
            measures: [
              {
                measureId: "m_wb_1",
                voices: [{ voiceId: "v_wb_cl_1", events: [note("wb_cl_1", 1, 2, "E", 0, 4), note("wb_cl_2", 1, 2, "B", -1, 4)] }],
              },
              {
                measureId: "m_wb_2",
                voices: [{ voiceId: "v_wb_cl_2", events: [note("wb_cl_3", 1, 1, "A", 0, 4)] }],
              },
            ],
          },
        ],
      },
      {
        partId: "p_wb_pno",
        name: "Piano",
        shortName: "Pno",
        role: "piano",
        staves: [
          {
            staffId: "s_wb_rh",
            clef: "treble",
            measures: [
              { measureId: "m_wb_1", voices: [{ voiceId: "v_wb_rh_1", events: [note("wb_rh_1", 1, 1, "E", -1, 4)] }] },
              { measureId: "m_wb_2", voices: [{ voiceId: "v_wb_rh_2", events: [note("wb_rh_2", 1, 1, "G", 0, 4)] }] },
            ],
          },
          {
            staffId: "s_wb_lh",
            clef: "bass",
            measures: [
              { measureId: "m_wb_1", voices: [{ voiceId: "v_wb_lh_1", events: [note("wb_lh_1", 1, 1, "E", -1, 3)] }] },
              { measureId: "m_wb_2", voices: [{ voiceId: "v_wb_lh_2", events: [note("wb_lh_2", 1, 1, "B", -1, 2)] }] },
            ],
          },
        ],
      },
    ],
    spans: [],
  };
}

function buildMixedKeyChangeCancellationScore(): ScoreDTO {
  const note = (
    eventId: string,
    step: PitchStep,
    alter: Pitch["alter"],
    octave: number
  ): EventDTO => ({ eventId, kind: "note", duration: { num: 1, den: 1 }, pitch: { step, alter, octave } });

  const measureMap: MeasureMetaDTO[] = [
    {
      measureId: "m_mx_1",
      index: 0,
      timeSignature: { beats: 4, beatType: 4 },
      keySignature: { fifths: -3, mode: "major" },
    },
    {
      measureId: "m_mx_2",
      index: 1,
      keySignature: { fifths: -2, mode: "major" },
    },
  ];

  return {
    schemaVersion: "2.0",
    nextId: 350,
    metadata: { title: "Mixed Mid-Score Key Change 1f->0", composer: "Gate 1" },
    measureMap,
    parts: [
      {
        partId: "p_mx_cl",
        name: "Bb Clarinet",
        shortName: "Cl",
        role: "clarinet",
        transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 },
        staves: [
          {
            staffId: "s_mx_cl",
            clef: "treble",
            measures: [
              { measureId: "m_mx_1", voices: [{ voiceId: "v_mx_cl_1", events: [note("mx_cl_1", "C", 0, 5)] }] },
              { measureId: "m_mx_2", voices: [{ voiceId: "v_mx_cl_2", events: [note("mx_cl_2", "B", 0, 4)] }] },
            ],
          },
        ],
      },
      {
        partId: "p_mx_pno",
        name: "Piano",
        shortName: "Pno",
        role: "piano",
        staves: [
          {
            staffId: "s_mx_rh",
            clef: "treble",
            measures: [
              { measureId: "m_mx_1", voices: [{ voiceId: "v_mx_rh_1", events: [note("mx_rh_1", "E", -1, 4)] }] },
              { measureId: "m_mx_2", voices: [{ voiceId: "v_mx_rh_2", events: [note("mx_rh_2", "D", 0, 4)] }] },
            ],
          },
          {
            staffId: "s_mx_lh",
            clef: "bass",
            measures: [
              { measureId: "m_mx_1", voices: [{ voiceId: "v_mx_lh_1", events: [note("mx_lh_1", "E", -1, 3)] }] },
              { measureId: "m_mx_2", voices: [{ voiceId: "v_mx_lh_2", events: [note("mx_lh_2", "B", -1, 2)] }] },
            ],
          },
        ],
      },
    ],
    spans: [],
  };
}

function buildMozartQuartetFixture(): ScoreDTO {
  const specs: Array<{ id: string; name: string; short: string; role: PartRole; clef: ClefKind; step: PitchStep; oct: number }> = [
    { id: "vn1", name: "Violin I", short: "Vn I", role: "violin", clef: "treble", step: "D", oct: 5 },
    { id: "vn2", name: "Violin II", short: "Vn II", role: "violin", clef: "treble", step: "F", oct: 4 },
    { id: "va", name: "Viola", short: "Va", role: "viola", clef: "alto", step: "A", oct: 3 },
    { id: "vc", name: "Cello", short: "Vc", role: "cello", clef: "bass", step: "D", oct: 3 },
  ];
  return {
    schemaVersion: "2.0",
    nextId: 400,
    metadata: { title: "Mozart K.155 (Fixture)", composer: "Mozart" },
    measureMap: [
      {
        measureId: "m_q_1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 2, mode: "major" },
      },
    ],
    parts: specs.map((s) => ({
      partId: `p_q_${s.id}`,
      name: s.name,
      shortName: s.short,
      role: s.role,
      staves: [
        {
          staffId: `s_q_${s.id}`,
          clef: s.clef,
          measures: [
            {
              measureId: "m_q_1",
              voices: [
                {
                  voiceId: `v_q_${s.id}`,
                  events: [{ eventId: `e_q_${s.id}`, kind: "note", duration: { num: 1, den: 1 }, pitch: { step: s.step, alter: s.step === "F" ? 1 : 0, octave: s.oct } }],
                },
              ],
            },
          ],
        },
      ],
    })),
    spans: [],
  };
}

function buildCorelliTrioFixture(): ScoreDTO {
  const specs: Array<{ id: string; name: string; short: string; role: PartRole; clef: ClefKind; step: PitchStep; oct: number }> = [
    { id: "vn1", name: "Violin I", short: "Vn I", role: "violin", clef: "treble", step: "F", oct: 5 },
    { id: "vn2", name: "Violin II", short: "Vn II", role: "violin", clef: "treble", step: "A", oct: 4 },
    { id: "org", name: "Organ", short: "Org", role: "organ", clef: "bass", step: "F", oct: 3 },
  ];
  return {
    schemaVersion: "2.0",
    nextId: 450,
    metadata: { title: "Corelli Op.3 No.1 Grave (Fixture)", composer: "Corelli" },
    measureMap: [
      {
        measureId: "m_c_1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: -1, mode: "major" },
      },
    ],
    parts: specs.map((s) => ({
      partId: `p_c_${s.id}`,
      name: s.name,
      shortName: s.short,
      role: s.role,
      staves: [
        {
          staffId: `s_c_${s.id}`,
          clef: s.clef,
          measures: [
            {
              measureId: "m_c_1",
              voices: [
                {
                  voiceId: `v_c_${s.id}`,
                  events: [{ eventId: `e_c_${s.id}`, kind: "note", duration: { num: 1, den: 1 }, pitch: { step: s.step, alter: 0, octave: s.oct } }],
                },
              ],
            },
          ],
        },
      ],
    })),
    spans: [],
  };
}

function buildExpressiveDirectionsScore(): ScoreDTO {
  const mkQuarter = (eventId: string, step: PitchStep, octave: number): EventDTO => ({
    eventId,
    kind: "note",
    duration: { num: 1, den: 4 },
    pitch: { step, alter: 0, octave },
  });
  const mkBar = (measureId: string, voiceId: string, events: readonly EventDTO[]): MeasureDTO => ({
    measureId,
    voices: [{ voiceId, events }],
  });
  const qBar = (mIdx: number, prefix: string, step: PitchStep, octave: number): MeasureDTO =>
    mkBar(`m_dir_${mIdx}`, `v_dir_${prefix}_${mIdx}`, [
      mkQuarter(`e_dir_${prefix}_${mIdx}_0`, step, octave),
      mkQuarter(`e_dir_${prefix}_${mIdx}_1`, step, octave),
      mkQuarter(`e_dir_${prefix}_${mIdx}_2`, step, octave),
      mkQuarter(`e_dir_${prefix}_${mIdx}_3`, step, octave),
    ]);

  const allDynamics: readonly DynamicLevel[] = [
    "ppp", "pp", "p", "mp", "mf", "f", "ff", "fff",
    "sfz", "sf", "fz", "fp", "sfp",
  ];
  const dynamicTargets: Array<{ staffId: string; eventId: string }> = [
    { staffId: "s_dir_v1", eventId: "e_dir_v1_1_0" },
    { staffId: "s_dir_v1", eventId: "e_dir_v1_1_2" },
    { staffId: "s_dir_v1", eventId: "e_dir_v1_2_0" },
    { staffId: "s_dir_v1", eventId: "e_dir_v1_2_2" },
    { staffId: "s_dir_v1", eventId: "e_dir_v1_3_0" },
    { staffId: "s_dir_v1", eventId: "e_dir_v1_3_2" },
    { staffId: "s_dir_v1", eventId: "e_dir_v1_4_0" },
    { staffId: "s_dir_v1", eventId: "e_dir_v1_4_2" },
    { staffId: "s_dir_v2", eventId: "e_dir_v2_1_0" },
    { staffId: "s_dir_v2", eventId: "e_dir_v2_2_0" },
    { staffId: "s_dir_v2", eventId: "e_dir_v2_3_0" },
    { staffId: "s_dir_va", eventId: "e_dir_va_2_0" },
    { staffId: "s_dir_vc", eventId: "e_dir_vc_2_0" },
  ];

  const spans: SpanDTO[] = [
    ...allDynamics.map((level, idx) => ({
      spanId: `sp-dyn-${idx}`,
      kind: "dynamic" as const,
      staffId: dynamicTargets[idx]!.staffId,
      startEventId: dynamicTargets[idx]!.eventId,
      level,
    })),
    { spanId: "sp-tech-pizz", kind: "direction", staffId: "s_dir_v1", startEventId: "e_dir_v1_1_0", category: "technique", text: "pizz." },
    { spanId: "sp-expr-dolce", kind: "direction", staffId: "s_dir_v1", startEventId: "e_dir_v1_1_0", category: "expression", text: "dolce" },
    { spanId: "sp-reh-a", kind: "direction", staffId: "s_dir_v1", startEventId: "e_dir_v1_1_0", category: "rehearsal", text: "A" },
    { spanId: "sp-tech-arco", kind: "direction", staffId: "s_dir_v1", startEventId: "e_dir_v1_2_0", category: "technique", text: "arco" },
    { spanId: "sp-tempo-rit", kind: "direction", staffId: "s_dir_v1", startEventId: "e_dir_v1_2_2", category: "tempo", text: "rit." },
    { spanId: "sp-reh-b", kind: "direction", staffId: "s_dir_v1", startEventId: "e_dir_v1_3_2", category: "rehearsal", text: "B" },
  ];

  return {
    schemaVersion: "2.0",
    nextId: 600,
    metadata: { title: "Expressive Directions Quartet", composer: "Sari" },
    measureMap: [
      {
        measureId: "m_dir_1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 108 },
      },
      { measureId: "m_dir_2", index: 1 },
      { measureId: "m_dir_3", index: 2 },
      { measureId: "m_dir_4", index: 3 },
    ],
    parts: [
      {
        partId: "p_dir_v1",
        name: "Violin I",
        shortName: "Vln I",
        role: "violin",
        staves: [
          {
            staffId: "s_dir_v1",
            clef: "treble",
            measures: [qBar(1, "v1", "C", 5), qBar(2, "v1", "D", 5), qBar(3, "v1", "E", 5), qBar(4, "v1", "C", 5)],
          },
        ],
      },
      {
        partId: "p_dir_v2",
        name: "Violin II",
        shortName: "Vln II",
        role: "violin",
        staves: [
          {
            staffId: "s_dir_v2",
            clef: "treble",
            measures: [
              qBar(1, "v2", "G", 4),
              qBar(2, "v2", "A", 4),
              qBar(3, "v2", "G", 4),
              mkBar("m_dir_4", "v_dir_v2_4", [{ eventId: "e_dir_v2_4_mrest", kind: "rest", duration: { num: 1, den: 1 } }]),
            ],
          },
        ],
      },
      {
        partId: "p_dir_va",
        name: "Viola",
        shortName: "Vla",
        role: "viola",
        staves: [
          {
            staffId: "s_dir_va",
            clef: "alto",
            measures: [
              mkBar("m_dir_1", "v_dir_va_1", [{ eventId: "e_dir_va_1_mrest", kind: "rest", duration: { num: 1, den: 1 } }]),
              qBar(2, "va", "C", 4),
              mkBar("m_dir_3", "v_dir_va_3", [{ eventId: "e_dir_va_3_mrest", kind: "rest", duration: { num: 1, den: 1 } }]),
              mkBar("m_dir_4", "v_dir_va_4", [{ eventId: "e_dir_va_4_mrest", kind: "rest", duration: { num: 1, den: 1 } }]),
            ],
          },
        ],
      },
      {
        partId: "p_dir_vc",
        name: "Cello",
        shortName: "Vc",
        role: "cello",
        staves: [
          {
            staffId: "s_dir_vc",
            clef: "bass",
            measures: [
              mkBar("m_dir_1", "v_dir_vc_1", [{ eventId: "e_dir_vc_1_mrest", kind: "rest", duration: { num: 1, den: 1 } }]),
              qBar(2, "vc", "C", 3),
              mkBar("m_dir_3", "v_dir_vc_3", [{ eventId: "e_dir_vc_3_mrest", kind: "rest", duration: { num: 1, den: 1 } }]),
              mkBar("m_dir_4", "v_dir_vc_4", [{ eventId: "e_dir_vc_4_mrest", kind: "rest", duration: { num: 1, den: 1 } }]),
            ],
          },
        ],
      },
    ],
    spans,
  };
}

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[idx]!;
}

let httpServer: Server;
let baseUrl: string;
let bundledEngraverJs = "";

const MIME_TYPES: Record<string, string> = {
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".html": "text/html; charset=utf-8",
};

test.beforeAll(async () => {
  const result = await esbuild({
    entryPoints: [resolve(WEB_ROOT, "src/engraver/index.ts")],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    write: false,
  });
  bundledEngraverJs = result.outputFiles[0]!.text;

  httpServer = createHttpServer((req, res) => {
    const reqPath = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    if (reqPath === "/gate1.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><title>Gate 1 Multistaff Verovio Harness</title></head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import { createVerovioEngraver } from "/engraver.js";
      window.__createVerovioEngraver = createVerovioEngraver;
    </script>
  </body>
</html>`);
      return;
    }
    if (reqPath === "/engraver.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(bundledEngraverJs);
      return;
    }
    if (reqPath.startsWith("/vendor/verovio/")) {
      const rel = reqPath.slice("/vendor/verovio/".length);
      if (rel.includes("..")) {
        res.writeHead(403);
        res.end();
        return;
      }
      const filePath = resolve(WEB_ROOT, "public/vendor/verovio", rel);
      const data = readFileSync(filePath);
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[extname(filePath)] ?? "application/octet-stream",
      });
      res.end(data);
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });

  await new Promise<void>((resolveListen) => {
    httpServer.listen(0, "127.0.0.1", () => resolveListen());
  });
  const addr = httpServer.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind ephemeral HTTP server for Gate #1");
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolveClose) => httpServer?.close(() => resolveClose()));
});

test("Gate #1: Multistaff Verovio 4.5.1 Continuous Flow, Latency SLAs, 100% Hit-Map, CSS Spotlight attrs, and 0-Leak Lifecycle", async ({
  page,
}) => {
  test.setTimeout(90_000);

  const externalUrls: string[] = [];
  const runtimeErrors: string[] = [];
  const runtimeWarnings: string[] = [];

  await page.route("**/*", async (route) => {
    const reqUrl = route.request().url();
    const parsed = new URL(reqUrl);
    if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
      externalUrls.push(reqUrl);
      await route.abort();
      return;
    }
    await route.continue();
  });

  page.on("pageerror", (err) => runtimeErrors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      runtimeErrors.push(`console.error: ${msg.text()}`);
    } else if (msg.type() === "warning") {
      runtimeWarnings.push(`console.warn: ${msg.text()}`);
    }
  });

  await page.goto(`${baseUrl}/gate1.html`, { waitUntil: "networkidle" });
  await page.waitForFunction(
    () => typeof (window as unknown as { __createVerovioEngraver?: unknown }).__createVerovioEngraver === "function"
  );

  const { score: abideScore, tenorBar4ContId } = buildAbideWithMeScore();
  const satbPianoScore = buildSatbPlusPianoScore();
  const stress32Score = build32BarSatbStressScore();
  const fiveClefScore = buildAll5ClefsAndNonDyadicPickupScore();
  const fourVoiceChordScore = buildFourVoiceChordPartialTieScore();
  const expressionScore = buildGoldenExpressionScore();
  const graceTupletScore = buildGoldenGraceTupletScore();
  const repeatsVoltasScore = buildGoldenRepeatsVoltasScore();
  const weberScore = buildWeberClarinetPianoScore();
  const mixedKeyChangeScore = buildMixedKeyChangeCancellationScore();
  const mozartQuartetScore = buildMozartQuartetFixture();
  const corelliTrioScore = buildCorelliTrioFixture();
  const expressiveDirScore = buildExpressiveDirectionsScore();

  const report = await page.evaluate(
    async ({
      abideScore,
      tenorBar4ContId,
      satbPianoScore,
      stress32Score,
      fiveClefScore,
      fourVoiceChordScore,
      expressionScore,
      graceTupletScore,
      repeatsVoltasScore,
      weberScore,
      mixedKeyChangeScore,
      mozartQuartetScore,
      corelliTrioScore,
      expressiveDirScore,
    }) => {
      const factory = (window as unknown as {
        __createVerovioEngraver: () => {
          init(): Promise<void>;
          render(
            s: ScoreDTO,
            o: { pageWidthPx: number; scale?: number; layoutMode?: "continuous" | "paginated" }
          ): {
            pages: Array<{ pageIndex: number; viewBox: string; width: number; height: number; svgMarkup: string }>;
            events: Map<
              string,
              {
                eventId: string;
                partId: string;
                staffId: string;
                voiceId: string;
                measureId: string;
                staffN: number;
                layerN: 1 | 2 | 3 | 4;
                pageIndex: number;
                systemIndex: number;
                bbox: { x: number; y: number; width: number; height: number };
                anchorX: number;
                noteheadCenterY: number;
                staffTop: number;
                staffBottom: number;
              }
            >;
            measures: Map<
              string,
              {
                measureId: string;
                measureNumber: number;
                pageIndex: number;
                systemIndex: number;
                bbox: { x: number; y: number; width: number; height: number };
                contentStartX: number;
                contentEndX: number;
                mNumBBox: { x: number; y: number; width: number; height: number } | null;
                staffTop: number;
                staffBottom: number;
              }
            >;
            staves: Array<{ staffN: number; systemIndex: number }>;
            systems: Array<{ systemIndex: number; pageIndex: number; firstMeasureId: string; lastMeasureId: string }>;
            staffNByStaffId: Map<string, number>;
            renderDurationMs: number;
          };
          dispose(): void;
        };
      }).__createVerovioEngraver;

      const engraver = factory();
      await engraver.init();

      function verifyRendered(score: ScoreDTO, layoutMode: "continuous" | "paginated" = "continuous") {
        const res = engraver.render(score, { pageWidthPx: 920, scale: 40, layoutMode });
        let totalStaffCount = 0;
        for (const p of score.parts) totalStaffCount += p.staves.length;

        if (res.staves.length !== res.systems.length * totalStaffCount) {
          throw new Error(
            `Condensed/missing staves: staves=${res.staves.length}, expected=${res.systems.length * totalStaffCount}`
          );
        }
        if (res.staffNByStaffId.size !== totalStaffCount) {
          throw new Error(`staffNByStaffId mismatch`);
        }

        const hasPickup = score.measureMap[0]?.capacityOverride !== undefined;
        for (let i = 0; i < score.measureMap.length; i++) {
          const meta = score.measureMap[i]!;
          const mBox = res.measures.get(meta.measureId);
          if (!mBox || !(mBox.bbox.width > 0) || !(mBox.staffTop < mBox.staffBottom)) {
            throw new Error(`Invalid measure box ${meta.measureId}`);
          }
          const isPickup = i === 0 && hasPickup;
          if (!isPickup && (!mBox.mNumBBox || !(mBox.mNumBBox.width > 0))) {
            throw new Error(`Missing mNumBBox on numbered bar ${meta.measureId}`);
          }
        }

        let expectedEvents = 0;
        for (const p of score.parts) {
          for (const st of p.staves) {
            for (const m of st.measures) {
              for (const v of m.voices) {
                let prevAnchor = -Infinity;
                for (const ev of v.events) {
                  expectedEvents += 1;
                  const eBox = res.events.get(ev.eventId);
                  if (!eBox || !Number.isFinite(eBox.noteheadCenterY) || !(eBox.anchorX > prevAnchor)) {
                    throw new Error(`Invalid or non-monotonic event ${ev.eventId}`);
                  }
                  prevAnchor = eBox.anchorX;
                }
              }
            }
          }
        }
        if (res.events.size !== expectedEvents) {
          throw new Error(`Event coverage mismatch ${res.events.size} !== ${expectedEvents}`);
        }
        return res;
      }

      // Fixture 1: Abide With Me 8-bar SATB
      const abideRes = verifyRendered(abideScore, "continuous");
      const abideSvg = abideRes.pages.map((p) => p.svgMarkup).join("\n");
      const abideHasSpotlightAttrs =
        abideSvg.includes('data-n="1"') &&
        abideSvg.includes('data-n="4"') &&
        abideSvg.includes('data-staff="1"');
      const tenorContEvent = abideRes.events.get(tenorBar4ContId)!;

      // Fixture 2: 8-bar SATB + Piano (6 staves, 2-layer RH)
      const satbPianoContinuous = verifyRendered(satbPianoScore, "continuous");
      const satbPianoTimings: number[] = [];
      for (let i = 0; i < 50; i++) {
        satbPianoTimings.push(
          engraver.render(satbPianoScore, { pageWidthPx: 920, scale: 40, layoutMode: "continuous" }).renderDurationMs
        );
      }
      const satbPianoPaginated = verifyRendered(satbPianoScore, "paginated");
      const satbPianoBackToCont = verifyRendered(satbPianoScore, "continuous");

      // Fixture 3: 32-bar SATB stress
      const stress32Res = verifyRendered(stress32Score, "continuous");
      const stress32Timings: number[] = [];
      for (let i = 0; i < 30; i++) {
        stress32Timings.push(
          engraver.render(stress32Score, { pageWidthPx: 920, scale: 40, layoutMode: "continuous" }).renderDurationMs
        );
      }

      // Fixture 4: All 5 clefs + 5/10 non-dyadic + pickup Bar 0
      const fiveClefRes = verifyRendered(fiveClefScore, "continuous");
      const pickupMNumBBox = fiveClefRes.measures.get("m_p0")?.mNumBBox ?? null;

      // Fixture 5: 4-voice + 4-tone chord + partial ties + [F#4, F♮5] + lyrics + beamed chord
      const chordRes = verifyRendered(fourVoiceChordScore, "continuous");
      const chordSvg = chordRes.pages.map((p) => p.svgMarkup).join("\n");
      const parser = new DOMParser();
      const chordDoc = parser.parseFromString(chordSvg, "image/svg+xml");
      const chordEls = Array.from(chordDoc.querySelectorAll("g.chord"));
      const nestedChordNotes = chordDoc.querySelectorAll("g.chord g.note").length;
      const tieEls = Array.from(chordDoc.querySelectorAll("g.tie"));
      const tiePathsCount = tieEls.filter((el) => el.querySelector("path") !== null).length;
      const chordLayers = Array.from(new Set(Array.from(chordRes.events.values()).map((e) => e.layerN))).sort();
      const leakedChildIds = Array.from(chordRes.events.keys()).filter((id) => id.includes("__p"));
      const chordBox = chordRes.events.get("e_12");
      const chordBoxValid =
        chordBox !== undefined &&
        chordBox.bbox.width > 0 &&
        chordBox.bbox.height > 0 &&
        Number.isFinite(chordBox.anchorX) &&
        Number.isFinite(chordBox.noteheadCenterY);
      const beamCountInChord = chordDoc.querySelectorAll("g.beam").length;

      // Fixture 6: Golden Expression Fixture (articulations, stacked+lyrics, fermatas incl. <mRest>, trill/turn/mordent)
      const exprRes = verifyRendered(expressionScore, "continuous");
      const exprSvg = exprRes.pages.map((p) => p.svgMarkup).join("\n");
      const exprHost = document.createElement("div");
      exprHost.style.position = "fixed";
      exprHost.style.left = "-100000px";
      exprHost.style.visibility = "hidden";
      exprHost.innerHTML = exprSvg;
      document.body.appendChild(exprHost);
      const countVisibleGlyphs = (selector: string): number => {
        const els = Array.from(exprHost.querySelectorAll(selector));
        let valid = 0;
        for (const el of els) {
          const hasGlyph = el.querySelector("use, path") !== null;
          const box = (el as unknown as SVGGraphicsElement).getBBox();
          if (hasGlyph && box.width > 0 && box.height > 0) {
            valid += 1;
          }
        }
        return valid;
      };
      const exprArticVisible = countVisibleGlyphs("g.artic");
      const exprFermataVisible = countVisibleGlyphs("g.fermata");
      const exprTrillVisible = countVisibleGlyphs("g.trill");
      const exprTurnVisible = countVisibleGlyphs("g.turn");
      const exprMordentVisible = countVisibleGlyphs("g.mordent");
      exprHost.remove();
      const exprPollutedKeys = Array.from(exprRes.events.keys()).filter((id) =>
        /^(fm_|tr_|tu_|mo_)/.test(id)
      );

      // Fixture 7: Golden Grace Notes & Tuplets Fixture (AC-9, AC-10, F-09N4, F-10A, M-19..M-21)
      const gtRes = verifyRendered(graceTupletScore, "continuous");
      const gtSvg = gtRes.pages.map((p) => p.svgMarkup).join("\n");
      const gtHost = document.createElement("div");
      gtHost.style.position = "fixed";
      gtHost.style.left = "-100000px";
      gtHost.style.visibility = "hidden";
      gtHost.innerHTML = gtSvg;
      document.body.appendChild(gtHost);
      const countPositiveBBox = (selector: string): number => {
        const els = Array.from(gtHost.querySelectorAll(selector));
        let valid = 0;
        for (const el of els) {
          const box = (el as unknown as SVGGraphicsElement).getBBox();
          if (box.width > 0 && box.height > 0) valid += 1;
        }
        return valid;
      };
      const gtTupletVisible = countPositiveBBox("g.tuplet");
      const gtTupletNumVisible = countPositiveBBox("g.tupletNum");
      const gtGraceSlurCount = gtHost.querySelectorAll("g.slur").length;
      const gtAccNoteBox = gtHost.querySelector("#gt_g_acc")
        ? (gtHost.querySelector("#gt_g_acc") as unknown as SVGGraphicsElement).getBBox()
        : null;
      const gtGraceChordEl = gtHost.querySelector("#gt_gc");
      const gtMainFSharpEl = gtHost.querySelector("#gt_m1");
      const gtCrossVoiceAccidOnGrace = gtHost.querySelector("#gt_v2_gf g.accid use, #gt_v2_gf g.accid path") !== null;
      const gtMainFSharpHasAccid = gtMainFSharpEl?.querySelector("g.accid use, g.accid path") !== null;
      gtHost.remove();
      const gtAnchorLeadingOk = gtRes.events.get("gt_g_acc")!.anchorX < gtRes.events.get("gt_m1")!.anchorX;
      const gtAnchorTrailingOk = gtRes.events.get("gt_m3")!.anchorX < gtRes.events.get("gt_trail")!.anchorX;
      const gtPollutedKeys = Array.from(gtRes.events.keys()).filter((id) => id.includes("__p"));

      // Fixture 8: Golden Repeats & Voltas Fixture (AC-9, AC-10, F-09C, F-10A, F-10N1, F-10N2, M-19..M-21)
      const rvRes = verifyRendered(repeatsVoltasScore, "continuous");
      const rvSvg = rvRes.pages.map((p) => p.svgMarkup).join("\n");
      const rvHost = document.createElement("div");
      rvHost.style.position = "fixed";
      rvHost.style.left = "-100000px";
      rvHost.style.visibility = "hidden";
      rvHost.innerHTML = rvSvg;
      document.body.appendChild(rvHost);
      const countRvPositive = (selector: string): number => {
        const els = Array.from(rvHost.querySelectorAll(selector));
        let valid = 0;
        for (const el of els) {
          const box = (el as unknown as SVGGraphicsElement).getBBox();
          if (box.width > 0 && box.height > 0) valid += 1;
        }
        return valid;
      };
      const rvVoltaBracketVisible = countRvPositive("g.voltaBracket");
      const rvBarLineTotal = rvHost.querySelectorAll("g.barLine").length;
      const rvBarLineVisible = countRvPositive("g.barLine");
      const rvBarLineCountByMeasure = Array.from(rvHost.querySelectorAll("g.measure")).map((m) => ({
        id: m.id,
        barLines: m.querySelectorAll("g.barLine").length,
      }));
      const rvKeySigCount = rvHost.querySelectorAll("g.keySig").length;
      const rvMeterSigCount = rvHost.querySelectorAll("g.meterSig").length;
      const rvEndingEventBoxesOk = ["rv_e5", "rv_e6", "rv_e7", "rv_e8"].every((id) => {
        const ev = rvRes.events.get(id);
        return ev !== undefined && ev.bbox.width > 0 && ev.bbox.height > 0;
      });
      const rvMeasureContentBoundsOk = Array.from(rvRes.measures.values()).every(
        (m) => m.contentStartX <= m.contentEndX
      );
      rvHost.remove();

      // Fixture 9..12 (EMP4 / FIX-AC9-01..04): Weber, Mixed 1f->0 cancellation, Mozart K.155, Corelli Organ+Violins
      const inspectSvgMetrics = (svgMarkup: string) => {
        const host = document.createElement("div");
        host.style.position = "fixed";
        host.style.left = "-100000px";
        host.style.visibility = "hidden";
        host.innerHTML = svgMarkup;
        document.body.appendChild(host);
        const keySigCount = host.querySelectorAll("g.keySig").length;
        const grpSymCount = host.querySelectorAll("g.grpSym").length;
        const mxBar2ClKeySigGlyphs = Array.from(
          host.querySelectorAll('#m_mx_2 g.staff[data-n="1"] g.keySig use, #m_mx_2 g.staff[data-n="1"] g.keySig path')
        ).length;
        host.remove();
        return { keySigCount, grpSymCount, mxBar2ClKeySigGlyphs };
      };

      const weberRes = verifyRendered(weberScore, "continuous");
      const weberStats = inspectSvgMetrics(weberRes.pages.map((p) => p.svgMarkup).join("\n"));

      const mixedRes = verifyRendered(mixedKeyChangeScore, "continuous");
      const mixedStats = inspectSvgMetrics(mixedRes.pages.map((p) => p.svgMarkup).join("\n"));

      const mozartRes = verifyRendered(mozartQuartetScore, "continuous");
      const mozartStats = inspectSvgMetrics(mozartRes.pages.map((p) => p.svgMarkup).join("\n"));

      const corelliRes = verifyRendered(corelliTrioScore, "continuous");
      const corelliStats = inspectSvgMetrics(corelliRes.pages.map((p) => p.svgMarkup).join("\n"));

      // Fixture 13 (AC-7): Expressive dynamics (13) & score directions (4 categories)
      const dirRes = verifyRendered(expressiveDirScore, "continuous");
      const dirHost = document.createElement("div");
      dirHost.style.position = "fixed";
      dirHost.style.left = "-100000px";
      dirHost.style.visibility = "hidden";
      dirHost.innerHTML = dirRes.pages.map((p) => p.svgMarkup).join("\n");
      document.body.appendChild(dirHost);
      const countDirPositive = (selector: string): number => {
        let valid = 0;
        for (const el of Array.from(dirHost.querySelectorAll(selector))) {
          const box = (el as unknown as SVGGraphicsElement).getBBox();
          if (box.width > 0 && box.height > 0) valid += 1;
        }
        return valid;
      };
      const dirDynamVisible = countDirPositive("g.dynam");
      const dirDirVisible = countDirPositive("g.dir");
      const dirTempoVisible = countDirPositive("g.tempo");
      const dirRehVisible = countDirPositive("g.reh");
      const dirDolceItalic = Array.from(dirHost.querySelectorAll("g.dir tspan")).some(
        (el) =>
          (el.textContent ?? "").includes("dolce") &&
          (el.getAttribute("font-style") === "italic" || getComputedStyle(el).fontStyle === "italic")
      );
      dirHost.remove();
      const dirLeakedSpanIds = Array.from(dirRes.events.keys()).filter((id) => id.startsWith("sp-"));

      engraver.dispose();

      // Lifecycle check: 10 sequential init -> render -> dispose cycles
      for (let c = 0; c < 10; c++) {
        const temp = factory();
        await temp.init();
        temp.render(abideScore, { pageWidthPx: 920, scale: 40, layoutMode: "continuous" });
        temp.dispose();
      }
      const leakedHosts = document.querySelectorAll("[data-jiwa-engraver-host]").length;

      return {
        abideEvents: abideRes.events.size,
        abideMeasures: abideRes.measures.size,
        abideHasSpotlightAttrs,
        tenorContNoteheadYFinite: Number.isFinite(tenorContEvent.noteheadCenterY),
        satbPianoSystems: satbPianoContinuous.systems.length,
        satbPianoStaves: satbPianoContinuous.staves.length,
        satbPianoPagesPaginated: satbPianoPaginated.pages.length,
        satbPianoBackContSystems: satbPianoBackToCont.systems.length,
        satbPianoTimings,
        stress32Events: stress32Res.events.size,
        stress32Timings,
        fiveClefEvents: fiveClefRes.events.size,
        pickupMNumBBox,
        chordEventsCount: chordRes.events.size,
        chordDomCount: chordEls.length,
        nestedChordNotes,
        tieCount: tieEls.length,
        tiePathsCount,
        chordLayers,
        leakedChildIds,
        chordBoxValid,
        beamCountInChord,
        exprEventsCount: exprRes.events.size,
        exprArticVisible,
        exprFermataVisible,
        exprTrillVisible,
        exprTurnVisible,
        exprMordentVisible,
        exprPollutedKeys,
        gtEventsCount: gtRes.events.size,
        gtTupletVisible,
        gtTupletNumVisible,
        gtGraceSlurCount,
        gtGraceNoteVisible: gtAccNoteBox !== null && gtAccNoteBox.width > 0 && gtAccNoteBox.height > 0,
        gtGraceChordPresent: gtGraceChordEl !== null,
        gtCrossVoiceAccidOnGrace,
        gtMainFSharpHasAccid,
        gtAnchorLeadingOk,
        gtAnchorTrailingOk,
        gtPollutedKeys,
        rvEventsCount: rvRes.events.size,
        rvMeasuresCount: rvRes.measures.size,
        rvVoltaBracketVisible,
        rvBarLineTotal,
        rvBarLineVisible,
        rvBarLineCountByMeasure,
        rvKeySigCount,
        rvMeterSigCount,
        rvEndingEventBoxesOk,
        rvMeasureContentBoundsOk,
        weberEvents: weberRes.events.size,
        weberKeySigs: weberStats.keySigCount,
        weberGrpSyms: weberStats.grpSymCount,
        mixedEvents: mixedRes.events.size,
        mxBar2ClKeySigGlyphs: mixedStats.mxBar2ClKeySigGlyphs,
        mozartEvents: mozartRes.events.size,
        mozartStaves: mozartRes.staves.length,
        mozartGrpSyms: mozartStats.grpSymCount,
        corelliEvents: corelliRes.events.size,
        corelliStaves: corelliRes.staves.length,
        corelliGrpSyms: corelliStats.grpSymCount,
        dirDynamVisible,
        dirDirVisible,
        dirTempoVisible,
        dirRehVisible,
        dirDolceItalic,
        dirLeakedSpanIds,
        leakedHosts,
      };
    },
    {
      abideScore,
      tenorBar4ContId,
      satbPianoScore,
      stress32Score,
      fiveClefScore,
      fourVoiceChordScore,
      expressionScore,
      graceTupletScore,
      repeatsVoltasScore,
      weberScore,
      mixedKeyChangeScore,
      mozartQuartetScore,
      corelliTrioScore,
      expressiveDirScore,
    }
  );

  expect(externalUrls).toEqual([]);
  expect(runtimeErrors).toEqual([]);
  expect(runtimeWarnings).toEqual([]);

  const satbPianoP95 = p95(report.satbPianoTimings);
  const stress32P95 = p95(report.stress32Timings);
  console.log(
    `[Gate #1 Multistaff Metrics] satbPianoP95=${satbPianoP95.toFixed(2)}ms stress32P95=${stress32P95.toFixed(2)}ms satbPianoSystems=${report.satbPianoSystems} satbPianoStaves=${report.satbPianoStaves} paginatedPages=${report.satbPianoPagesPaginated} rvVolta=${report.rvVoltaBracketVisible} rvBarLine=${report.rvBarLineVisible} rvByBar=${JSON.stringify(report.rvBarLineCountByMeasure)}`
  );

  expect(report.abideMeasures).toBe(8);
  expect(report.abideEvents).toBeGreaterThan(80);
  expect(report.abideHasSpotlightAttrs).toBe(true);
  expect(report.tenorContNoteheadYFinite).toBe(true);

  expect(report.satbPianoSystems).toBeGreaterThanOrEqual(2);
  expect(report.satbPianoStaves).toBe(report.satbPianoSystems * 6);
  expect(report.satbPianoPagesPaginated).toBeGreaterThanOrEqual(1);
  expect(report.satbPianoBackContSystems).toBe(report.satbPianoSystems);
  expect(satbPianoP95).toBeLessThan(80);

  expect(report.stress32Events).toBeGreaterThan(300);
  expect(stress32P95).toBeLessThan(180);

  expect(report.fiveClefEvents).toBe(15);
  expect(report.pickupMNumBBox).toBeNull();
  expect(report.chordEventsCount).toBe(13);
  expect(report.chordDomCount).toBe(4);
  expect(report.nestedChordNotes).toBe(12);
  expect(report.tieCount).toBe(2);
  expect(report.tiePathsCount).toBe(2);
  expect(report.chordLayers).toEqual([1, 2, 3, 4]);
  expect(report.leakedChildIds).toEqual([]);
  expect(report.chordBoxValid).toBe(true);
  expect(report.beamCountInChord).toBeGreaterThanOrEqual(1);
  expect(report.exprEventsCount).toBe(13);
  expect(report.exprArticVisible).toBeGreaterThanOrEqual(6);
  expect(report.exprFermataVisible).toBe(6);
  expect(report.exprTrillVisible).toBe(1);
  expect(report.exprTurnVisible).toBe(1);
  expect(report.exprMordentVisible).toBe(1);
  expect(report.exprPollutedKeys).toEqual([]);
  expect(report.gtEventsCount).toBe(60);
  expect(report.gtTupletVisible).toBe(6);
  expect(report.gtTupletNumVisible).toBe(6);
  expect(report.gtGraceSlurCount).toBe(3);
  expect(report.gtGraceNoteVisible).toBe(true);
  expect(report.gtGraceChordPresent).toBe(true);
  expect(report.gtCrossVoiceAccidOnGrace).toBe(true);
  expect(report.gtMainFSharpHasAccid).toBe(false);
  expect(report.gtAnchorLeadingOk).toBe(true);
  expect(report.gtAnchorTrailingOk).toBe(true);
  expect(report.gtPollutedKeys).toEqual([]);
  expect(report.rvEventsCount).toBe(10);
  expect(report.rvMeasuresCount).toBe(9);
  expect(report.rvVoltaBracketVisible).toBe(3);
  expect(report.rvBarLineTotal).toBe(11);
  expect(report.rvBarLineVisible).toBe(7);
  expect(report.rvBarLineCountByMeasure.find((m) => m.id === "m_rv_3")?.barLines).toBe(1);
  expect(report.rvKeySigCount).toBeGreaterThanOrEqual(3);
  expect(report.rvMeterSigCount).toBeGreaterThanOrEqual(2);
  expect(report.rvEndingEventBoxesOk).toBe(true);
  expect(report.rvMeasureContentBoundsOk).toBe(true);
  expect(report.weberEvents).toBe(7);
  expect(report.weberKeySigs).toBeGreaterThanOrEqual(3);
  expect(report.weberGrpSyms).toBeGreaterThanOrEqual(1);
  expect(report.mixedEvents).toBe(6);
  expect(report.mxBar2ClKeySigGlyphs).toBe(1);
  expect(report.mozartEvents).toBe(4);
  expect(report.mozartStaves).toBe(4);
  expect(report.mozartGrpSyms).toBeGreaterThanOrEqual(1);
  expect(report.corelliEvents).toBe(3);
  expect(report.corelliStaves).toBe(3);
  expect(report.corelliGrpSyms).toBe(1);
  expect(report.dirDynamVisible).toBeGreaterThanOrEqual(13);
  expect(report.dirDirVisible).toBeGreaterThanOrEqual(3);
  expect(report.dirTempoVisible).toBeGreaterThanOrEqual(1);
  expect(report.dirRehVisible).toBeGreaterThanOrEqual(2);
  expect(report.dirDolceItalic).toBe(true);
  expect(report.dirLeakedSpanIds).toEqual([]);
  expect(report.leakedHosts).toBe(0);
});
