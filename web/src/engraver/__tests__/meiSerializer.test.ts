import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  ClefKind,
  DirectionCategory,
  DirectionPlacement,
  DynamicLevel,
  EventDTO,
  LyricDTO,
  MeasureDTO,
  MeasureMetaDTO,
  PartRole,
  Pitch,
  PitchStep,
  ScoreDTO,
  SpanDTO,
} from "../../contracts/score";
import { EngraverError } from "../core/errors";
import { MeiSerializer } from "../core/meiSerializer";
import { validateEngraverInput } from "../core/validate";

function buildSingleMelodyScore(
  title: string,
  fifths: number,
  beats: number,
  beatType: number,
  measuresSpec: Array<{
    capacityOverride?: { num: number; den: number };
    events: Array<{
      kind: "note" | "rest";
      duration: { num: number; den: number };
      pitch?: Pitch | null;
      lyrics?: readonly LyricDTO[];
    }>;
  }>,
  spans: readonly SpanDTO[] = []
): ScoreDTO {
  let id = 1;
  const mint = (prefix: string) => `${prefix}_${id++}`;
  const measureMap: MeasureMetaDTO[] = [];
  const measures: MeasureDTO[] = [];

  for (let i = 0; i < measuresSpec.length; i++) {
    const spec = measuresSpec[i]!;
    const measureId = mint("m");
    const voiceId = mint("v");
    const meta: MeasureMetaDTO =
      i === 0
        ? {
            measureId,
            index: i,
            timeSignature: { beats, beatType },
            keySignature: { fifths, mode: "major" },
            tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
            ...(spec.capacityOverride ? { capacityOverride: spec.capacityOverride } : {}),
          }
        : { measureId, index: i };

    const events: EventDTO[] = spec.events.map((ev) => {
      const eventId = mint("e");
      if (ev.kind === "note") {
        return {
          eventId,
          kind: "note",
          duration: ev.duration,
          pitch: ev.pitch!,
          ...(ev.lyrics ? { lyrics: ev.lyrics } : {}),
        };
      }
      return {
        eventId,
        kind: "rest",
        duration: ev.duration,
      };
    });

    measureMap.push(meta);
    measures.push({ measureId, voices: [{ voiceId, events }] });
  }

  return {
    schemaVersion: "2.0",
    nextId: id,
    metadata: { title, composer: "Test" },
    measureMap,
    parts: [
      {
        partId: "p_1",
        name: "Melody",
        shortName: "Mel",
        role: "melody",
        staves: [{ staffId: "s_1", clef: "treble", measures }],
      },
    ],
    spans,
  };
}

function parsePitchToken(token: string, alterOverride?: number): Pitch {
  const m = /^([A-G])([b#]?)(-?\d+)$/.exec(token);
  if (!m) throw new Error(`Bad pitch token: ${token}`);
  const step = m[1]! as PitchStep;
  const acc = m[2]!;
  const octave = Number(m[3]!);
  const alter = alterOverride !== undefined ? alterOverride : acc === "b" ? -1 : acc === "#" ? 1 : 0;
  return { step, alter: alter as Pitch["alter"], octave };
}

function buildAbideWithMeScore(): {
  score: ScoreDTO;
  tenorBar4ContId: string;
  bar7SopA4Id: string;
} {
  const path = resolve(
    __dirname,
    "../../../../docs/epics/satb-choir/fixtures/abide-with-me-satb.fixture.json"
  );
  const raw = JSON.parse(readFileSync(path, "utf8")) as {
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
      dynamics?: Array<{ beat: { num: number; den: number }; mark: "pp" | "p" | "mp" | "mf" | "f" | "ff" }>;
      hairpins?: Array<{ kind: "cresc" | "dim"; startBar: number; endBar: number }>;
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
  let bar7SopA4Id = "";

  const parts = raw.setup.parts.map((partSpec) => {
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
        if (partSpec.id === "soprano" && bar.bar === 7 && evIdx === 3) {
          bar7SopA4Id = eventId;
        }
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
        // Intentionally also pass a lyric on tenorBar4ContId to verify SpanIndex defensive guard skips it
        const lyrics: LyricDTO[] | undefined =
          partSpec.id === "tenor" && bar.bar === 4 && evIdx === 1
            ? [{ verse: 1, text: "SHOULD_SKIP", syllabic: "single" }]
            : matchedLyric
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
      // Bar 2 beat 1/2 -> Bar 3 beat 0 cresc; Bar 5 beat 1/2 -> Bar 6 beat 0 cresc; Bar 7 beat 1/2 -> Bar 8 beat 0 cresc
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
    bar7SopA4Id,
  };
}

describe("MeiSerializer", () => {
  const serializer = new MeiSerializer();

  it("serializes Happy Birthday with pickup metcon='false' n='0', <mNum>1..8, beaming, and 26 xml:ids", () => {
    const hbPath = resolve(
      __dirname,
      "../../../../docs/epics/single-score-mvp/fixtures/happy-birthday.fixture.json"
    );
    const hb = JSON.parse(readFileSync(hbPath, "utf8")) as {
      setup: { title: string };
      expectedScoreSummary: {
        measures: Array<{
          isPickup: boolean;
          effectiveCapacity: { num: number; den: number };
          events: Array<{
            kind: "note" | "rest";
            duration: { num: number; den: number };
            pitch: Pitch | null;
          }>;
        }>;
      };
    };

    const score = buildSingleMelodyScore(
      hb.setup.title,
      0,
      3,
      4,
      hb.expectedScoreSummary.measures.map((m) => ({
        ...(m.isPickup ? { capacityOverride: m.effectiveCapacity } : {}),
        events: m.events,
      }))
    );

    const doc = serializer.serialize(score);
    expect(doc.measureCount).toBe(9);
    expect(doc.staffCount).toBe(1);
    expect(doc.eventCount).toBe(26);
    expect(doc.xml).toContain('keysig="0" meter.count="3" meter.unit="4"');
    expect(doc.xml).toContain('n="0" metcon="false"');
    expect(doc.xml).not.toContain("<mNum>0</mNum>");
    expect(doc.xml).toContain("<mNum>1</mNum>");
    expect(doc.xml).toContain("<mNum>8</mNum>");
    expect(doc.xml).toContain("<beam>");
    expect(doc.xml).toContain("<rest xml:id=");
    expect(doc.xml).not.toContain("<mRest");

    expect(serializer.serialize(score).xml).toBe(doc.xml);
  });

  it("enforces EI-2 <mRest> strictly on full non-pickup 1-voice bars and individual <rest> on 3/4", () => {
    const score44 = buildSingleMelodyScore("Empty 4/4", 0, 4, 4, [
      { events: [{ kind: "rest", duration: { num: 1, den: 1 } }] },
    ]);
    const doc44 = serializer.serialize(score44);
    expect(doc44.xml).toContain('<mRest xml:id="e_3"/>');

    const score34 = buildSingleMelodyScore("Empty 3/4", 0, 3, 4, [
      {
        events: [
          { kind: "rest", duration: { num: 1, den: 2 } },
          { kind: "rest", duration: { num: 1, den: 4 } },
        ],
      },
    ]);
    const doc34 = serializer.serialize(score34);
    expect(doc34.xml).not.toContain("<mRest");
    expect(doc34.xml).toContain('<rest xml:id="e_3" dur="2"/>');
    expect(doc34.xml).toContain('<rest xml:id="e_4" dur="4"/>');
  });

  it("serializes G major key-sig accidentals and cautionary natural/sharp across barline (AC-6)", () => {
    const score = buildSingleMelodyScore("G Major & <XML>", 1, 4, 4, [
      {
        events: [
          { kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: 1, octave: 4 } },
          { kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: 0, octave: 4 } },
          { kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: -1, octave: 4 } },
          { kind: "rest", duration: { num: 1, den: 4 } },
        ],
      },
      {
        events: [
          { kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: 1, octave: 4 } },
          { kind: "rest", duration: { num: 1, den: 4 } },
          { kind: "rest", duration: { num: 1, den: 2 } },
        ],
      },
    ]);

    const doc = serializer.serialize(score);
    expect(doc.xml).toContain("<title>G Major &amp; &lt;XML&gt;</title>");
    expect(doc.xml).toContain('keysig="1s"');
    expect(doc.xml).toContain('pname="f" oct="4" dur="4" accid.ges="s"/>');
    expect(doc.xml).toContain('pname="f" oct="4" dur="4" accid="n"/>');
    expect(doc.xml).toContain('pname="f" oct="4" dur="4" accid="f"/>');
    expect(doc.xml).toContain('pname="f" oct="4" dur="4" accid="s"/>');
  });

  it("serializes non-dyadic 5/10 and 8/10 with exact <tuplet num='5' numbase='4'>", () => {
    const score510 = buildSingleMelodyScore("5/10 Meter", 0, 5, 10, [
      {
        events: [
          { kind: "note", duration: { num: 1, den: 10 }, pitch: { step: "C", alter: 0, octave: 4 } },
          { kind: "note", duration: { num: 1, den: 10 }, pitch: { step: "D", alter: 0, octave: 4 } },
          { kind: "rest", duration: { num: 3, den: 10 } },
        ],
      },
    ]);
    const doc510 = serializer.serialize(score510);
    expect(doc510.xml).toContain('meter.count="5" meter.unit="10"');
    expect(doc510.xml).toContain('<tuplet num="5" numbase="4" bracket.visible="false" num.visible="false"><note xml:id="e_3" pname="c" oct="4" dur="8"/></tuplet>');
    expect(doc510.xml).toContain('<tuplet num="5" numbase="3" bracket.visible="false" num.visible="false"><rest xml:id="e_5" dur="2"/></tuplet>');
    expect(doc510.xml).not.toContain("<beam>");

    const score810 = buildSingleMelodyScore("8/10 Empty", 0, 8, 10, [
      { events: [{ kind: "rest", duration: { num: 4, den: 5 } }] },
    ]);
    const doc810 = serializer.serialize(score810);
    expect(doc810.xml).toContain('meter.count="8" meter.unit="10"');
    expect(doc810.xml).toContain('<mRest xml:id="e_3"/>');
  });

  it("serializes Abide With Me 8-bar SATB with bracket, 4 clefs, dotted notes, origin-measure spans, Bar 7 A♮4, and tied-continuation lyric skip", () => {
    const { score, tenorBar4ContId, bar7SopA4Id } = buildAbideWithMeScore();
    const doc = serializer.serialize(score);

    expect(doc.staffCount).toBe(4);
    expect(doc.measureCount).toBe(8);
    expect(doc.spanCount).toBe(score.spans.length);

    expect(doc.xml).toContain('<staffGrp symbol="bracket" bar.thru="false">');
    expect(doc.xml).toContain("<label>Soprano</label><labelAbbr>S</labelAbbr>");
    expect(doc.xml).toContain('clef.shape="G" clef.line="2" clef.dis="8" clef.dis.place="below"');
    expect(doc.xml).toContain('clef.shape="F" clef.line="4"');
    expect(doc.xml).toContain("<mNum>1</mNum>");
    expect(doc.xml).toContain("<mNum>8</mNum>");

    // Dotted half (3/4) & Bass Bar 6 dotted quarter (3/8) emit @dots="1", never <tuplet>
    expect(doc.xml).toContain('dur="2" dots="1"');
    expect(doc.xml).toContain('dur="4" dots="1"');
    expect(doc.xml).not.toContain("<tuplet");

    // Bar 7 Soprano A♮4 emits accid="n"
    expect(doc.xml).toContain(`xml:id="${bar7SopA4Id}" pname="a" oct="4" dur="4" accid="n"`);

    // Origin-measure spans: tie, slur, dynam, hairpin form="cres"
    expect(doc.xml).toContain('<tie xml:id="');
    expect(doc.xml).toContain('<slur xml:id="');
    expect(doc.xml).toContain('<dynam xml:id="');
    expect(doc.xml).toContain('<hairpin xml:id="');
    expect(doc.xml).toContain('form="cres"');
    expect(doc.xml).not.toContain('form="cresc"');

    // Lyrics & defensive tied-continuation skip on Tenor Bar 4 Beat 3
    expect(doc.xml).toContain('<verse n="1"><syl con="d" wordpos="i">A</syl></verse>');
    expect(doc.xml).toContain('<verse n="1"><syl wordpos="t">bide</syl></verse>');
    expect(doc.xml).toContain(`<note xml:id="${tenorBar4ContId}" pname="b" oct="3" dur="4" accid.ges="f"/>`);
    expect(doc.xml).not.toContain("SHOULD_SKIP");
  });

  it("serializes SATB + Piano 6-staff with brace, all 5 clefs, 2-layer stems/cross-layer accidentals/no-<mRest>, and mid-score key/meter change", () => {
    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 100,
      metadata: { title: "SATB + Piano", composer: "Test" },
      measureMap: [
        {
          measureId: "m_1",
          index: 0,
          timeSignature: { beats: 4, beatType: 4 },
          keySignature: { fifths: 0, mode: "major" },
        },
        {
          measureId: "m_2",
          index: 1,
          timeSignature: { beats: 3, beatType: 4 },
          keySignature: { fifths: 1, mode: "major" },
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
                { measureId: "m_1", voices: [{ voiceId: "v_s1", events: [{ eventId: "e_s1", kind: "rest", duration: { num: 1, den: 1 } }] }] },
                { measureId: "m_2", voices: [{ voiceId: "v_s2", events: [{ eventId: "e_s2", kind: "note", duration: { num: 3, den: 4 }, pitch: { step: "F", alter: 1, octave: 4 } }] }] },
              ],
            },
          ],
        },
        {
          partId: "p_a",
          name: "Alto",
          shortName: "A",
          role: "alto",
          staves: [
            {
              staffId: "s_a",
              clef: "alto",
              measures: [
                { measureId: "m_1", voices: [{ voiceId: "v_a1", events: [{ eventId: "e_a1", kind: "rest", duration: { num: 1, den: 1 } }] }] },
                { measureId: "m_2", voices: [{ voiceId: "v_a2", events: [{ eventId: "e_a2", kind: "rest", duration: { num: 3, den: 4 } }] }] },
              ],
            },
          ],
        },
        {
          partId: "p_t",
          name: "Tenor",
          shortName: "T",
          role: "tenor",
          staves: [
            {
              staffId: "s_t",
              clef: "tenor",
              measures: [
                { measureId: "m_1", voices: [{ voiceId: "v_t1", events: [{ eventId: "e_t1", kind: "rest", duration: { num: 1, den: 1 } }] }] },
                { measureId: "m_2", voices: [{ voiceId: "v_t2", events: [{ eventId: "e_t2", kind: "rest", duration: { num: 3, den: 4 } }] }] },
              ],
            },
          ],
        },
        {
          partId: "p_b",
          name: "Bass",
          shortName: "B",
          role: "bass",
          staves: [
            {
              staffId: "s_b",
              clef: "bass",
              measures: [
                { measureId: "m_1", voices: [{ voiceId: "v_b1", events: [{ eventId: "e_b1", kind: "rest", duration: { num: 1, den: 1 } }] }] },
                { measureId: "m_2", voices: [{ voiceId: "v_b2", events: [{ eventId: "e_b2", kind: "rest", duration: { num: 3, den: 4 } }] }] },
              ],
            },
          ],
        },
        {
          partId: "p_pno",
          name: "Piano",
          shortName: "Pno",
          role: "piano",
          staves: [
            {
              staffId: "s_rh",
              clef: "treble",
              measures: [
                {
                  measureId: "m_1",
                  voices: [
                    {
                      voiceId: "v_rh1",
                      events: [
                        { eventId: "e_rh1_1", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "F", alter: 1, octave: 4 } },
                        { eventId: "e_rh1_2", kind: "rest", duration: { num: 1, den: 2 } },
                      ],
                    },
                    {
                      voiceId: "v_rh2",
                      events: [
                        { eventId: "e_rh2_1", kind: "rest", duration: { num: 1, den: 4 } },
                        { eventId: "e_rh2_2", kind: "note", duration: { num: 3, den: 4 }, pitch: { step: "F", alter: 1, octave: 4 } },
                      ],
                    },
                  ],
                },
                {
                  measureId: "m_2",
                  voices: [
                    { voiceId: "v_rh2_m2_1", events: [{ eventId: "e_rh2_m2_1", kind: "rest", duration: { num: 3, den: 4 } }] },
                    { voiceId: "v_rh2_m2_2", events: [{ eventId: "e_rh2_m2_2", kind: "rest", duration: { num: 3, den: 4 } }] },
                  ],
                },
              ],
            },
            {
              staffId: "s_lh",
              clef: "bass",
              measures: [
                { measureId: "m_1", voices: [{ voiceId: "v_lh1", events: [{ eventId: "e_lh1", kind: "rest", duration: { num: 1, den: 1 } }] }] },
                { measureId: "m_2", voices: [{ voiceId: "v_lh2", events: [{ eventId: "e_lh2", kind: "rest", duration: { num: 3, den: 4 } }] }] },
              ],
            },
          ],
        },
      ],
      spans: [],
    };

    const doc = serializer.serialize(score);
    expect(doc.staffCount).toBe(6);
    expect(doc.xml).toContain('<staffGrp symbol="bracket" bar.thru="false">');
    expect(doc.xml).toContain('<staffGrp symbol="brace" bar.thru="true">');
    expect(doc.xml).toContain('clef.shape="C" clef.line="3"');
    expect(doc.xml).toContain('clef.shape="C" clef.line="4"');

    // 2-layer RH stems + cross-layer F#4 inheritance (layer 2 omits redundant accid="s", uses accid.ges="s")
    expect(doc.xml).toContain('<note xml:id="e_rh1_1" pname="f" oct="4" dur="2" stem.dir="up" accid="s"/>');
    expect(doc.xml).toContain('<note xml:id="e_rh2_2" pname="f" oct="4" dur="2" dots="1" stem.dir="down" accid.ges="s"/>');

    // 2-voice staff in m_2 MUST NOT emit <mRest>, must emit explicit <rest>
    expect(doc.xml).toContain('<rest xml:id="e_rh2_m2_1" dur="2" dots="1"/>');
    expect(doc.xml).toContain('<rest xml:id="e_rh2_m2_2" dur="2" dots="1"/>');

    // Mid-score key/meter change emits <scoreDef> and resets Soprano BarAccidentalState to G major (no cautionary sharp on F#4)
    expect(doc.xml).toContain('<scoreDef keysig="1s" meter.count="3" meter.unit="4"/>');
    expect(doc.xml).toContain('<note xml:id="e_s2" pname="f" oct="4" dur="2" dots="1" accid.ges="s"/>');
  });

  it("rejects malformed score inputs with ErrInvalidScoreInput", () => {
    const broken = buildSingleMelodyScore("Broken", 0, 4, 4, [
      { events: [{ kind: "rest", duration: { num: 1, den: 2 } }] },
    ]);
    expect(() => serializer.serialize(broken)).toThrowError(EngraverError);
  });

  it("serializes <chord>, child-note <tie> anchors, chord lyrics, [F#4, F♮5] accidentals, mixed chord/note <beam>, and 4-layer alternating stems (F-09A, F-09B, F-09C, M-18)", () => {
    const c4: Pitch = { step: "C", alter: 0, octave: 4 };
    const e4: Pitch = { step: "E", alter: 0, octave: 4 };
    const g4: Pitch = { step: "G", alter: 0, octave: 4 };
    const b4: Pitch = { step: "B", alter: 0, octave: 4 };
    const a4: Pitch = { step: "A", alter: 0, octave: 4 };
    const c5: Pitch = { step: "C", alter: 0, octave: 5 };
    const fSharp4: Pitch = { step: "F", alter: 1, octave: 4 };
    const fNat5: Pitch = { step: "F", alter: 0, octave: 5 };

    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 200,
      metadata: { title: "Chords & 4 Voices", composer: "Test" },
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
                          eventId: "e_12",
                          kind: "chord",
                          duration: { num: 1, den: 2 },
                          pitches: [c4, e4, g4, b4],
                          lyrics: [{ verse: 1, text: "Hal", syllabic: "single" }],
                        },
                        { eventId: "e_b1", kind: "chord", duration: { num: 1, den: 8 }, pitches: [c4, e4] },
                        { eventId: "e_b2", kind: "note", duration: { num: 1, den: 8 }, pitch: g4 },
                        { eventId: "e_r_b1", kind: "rest", duration: { num: 1, den: 4 } },
                      ],
                    },
                    {
                      voiceId: "v_2",
                      events: [
                        { eventId: "e_l2_n", kind: "chord", duration: { num: 1, den: 2 }, pitches: [fSharp4, fNat5] },
                        { eventId: "e_l2_r", kind: "rest", duration: { num: 1, den: 2 } },
                      ],
                    },
                    {
                      voiceId: "v_3",
                      events: [{ eventId: "e_l3_n", kind: "note", duration: { num: 1, den: 1 }, pitch: c5 }],
                    },
                    {
                      voiceId: "v_4",
                      events: [{ eventId: "e_l4_r", kind: "rest", duration: { num: 1, den: 1 } }],
                    },
                  ],
                },
                {
                  measureId: "m_2",
                  voices: [
                    {
                      voiceId: "v_1_m2",
                      events: [
                        {
                          eventId: "e_13",
                          kind: "chord",
                          duration: { num: 1, den: 2 },
                          pitches: [c4, e4, a4, c5],
                          lyrics: [{ verse: 1, text: "le", syllabic: "single" }],
                        },
                        {
                          eventId: "e_full_tie",
                          kind: "chord",
                          duration: { num: 1, den: 2 },
                          pitches: [c4, e4],
                          lyrics: [{ verse: 1, text: "DROP_ME", syllabic: "single" }],
                        },
                      ],
                    },
                    {
                      voiceId: "v_2_m2",
                      events: [{ eventId: "e_m2_v2", kind: "rest", duration: { num: 1, den: 1 } }],
                    },
                    {
                      voiceId: "v_3_m2",
                      events: [{ eventId: "e_m2_v3", kind: "rest", duration: { num: 1, den: 1 } }],
                    },
                    {
                      voiceId: "v_4_m2",
                      events: [{ eventId: "e_m2_v4", kind: "note", duration: { num: 1, den: 1 }, pitch: c4 }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
      spans: [
        { spanId: "t_c4", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13", tiePitch: c4 },
        { spanId: "t_e4", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13", tiePitch: e4 },
        { spanId: "t_f1", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_13", endEventId: "e_full_tie", tiePitch: c4 },
        { spanId: "t_f2", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_13", endEventId: "e_full_tie", tiePitch: e4 },
        { spanId: "sl_1", kind: "slur", staffId: "s_1", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13" },
      ],
    };

    const doc = serializer.serialize(score);

    // 4-tone <chord> with child __p0..__p3 notes and direct lyric
    expect(doc.xml).toContain('<chord xml:id="e_12" dur="2" stem.dir="up">');
    expect(doc.xml).toContain('<note xml:id="e_12__p0" pname="c" oct="4"/>');
    expect(doc.xml).toContain('<note xml:id="e_12__p3" pname="b" oct="4"/>');
    expect(doc.xml).toContain('<verse n="1"><syl>Hal</syl></verse></chord>');

    // Partially-tied chord e_13 keeps lyrics; fully-tied chord e_full_tie suppresses lyrics
    expect(doc.xml).toContain('<verse n="1"><syl>le</syl></verse></chord>');
    expect(doc.xml).not.toContain("DROP_ME");

    // Partial chord <tie> targets child-note IDs (kills M-18); <slur> targets chord directly
    expect(doc.xml).toContain('<tie xml:id="t_c4" staff="1" startid="#e_12__p0" endid="#e_13__p0"/>');
    expect(doc.xml).toContain('<tie xml:id="t_e4" staff="1" startid="#e_12__p1" endid="#e_13__p1"/>');
    expect(doc.xml).toContain('<slur xml:id="sl_1" staff="1" startid="#e_12" endid="#e_13"/>');

    // [F#4, F♮5] accidental octave isolation (F-09B)
    expect(doc.xml).toContain('<note xml:id="e_l2_n__p0" pname="f" oct="4" accid="s"/>');
    expect(doc.xml).toContain('<note xml:id="e_l2_n__p1" pname="f" oct="5"/>');

    // Mixed <chord> + <note> beaming (F-09C)
    expect(doc.xml).toMatch(/<beam>\s*<chord xml:id="e_b1"[\s\S]*?<\/chord>\s*<note xml:id="e_b2"/);

    // 4-layer alternating stems (1:up, 2:down, 3:up, 4:down) and zero <mRest>
    expect(doc.xml).toContain('<layer n="1">');
    expect(doc.xml).toContain('<layer n="2">');
    expect(doc.xml).toContain('<layer n="3">');
    expect(doc.xml).toContain('<layer n="4">');
    expect(doc.xml).toContain('<chord xml:id="e_l2_n" dur="2" stem.dir="down">');
    expect(doc.xml).toContain('<note xml:id="e_l3_n" pname="c" oct="5" dur="1" stem.dir="up"/>');
    expect(doc.xml).toContain('<note xml:id="e_m2_v4" pname="c" oct="4" dur="1" stem.dir="down"/>');
    expect(doc.xml).not.toContain("<mRest");
  });

  it("serializes child <artic> before <verse> (including tied continuations) and measure-level <fermata>/<trill>/<turn>/<mordent> after </staff> (including <mRest>) (F-09A, F-09B, F-09C, F-09N3)", () => {
    const c4: Pitch = { step: "C", alter: 0, octave: 4 };
    const e4: Pitch = { step: "E", alter: 0, octave: 4 };
    const g4: Pitch = { step: "G", alter: 0, octave: 4 };

    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 300,
      metadata: { title: "Expressions", composer: "Test" },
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
                      voiceId: "v_1_m1",
                      events: [
                        {
                          eventId: "e1",
                          kind: "note",
                          duration: { num: 1, den: 4 },
                          pitch: c4,
                          articulations: ["staccato", "accent", "marcato", "tenuto"],
                          lyrics: [{ verse: 1, text: "La", syllabic: "single" }],
                          fermata: "normal",
                        },
                        {
                          eventId: "e2",
                          kind: "chord",
                          duration: { num: 1, den: 4 },
                          pitches: [c4, e4, g4],
                          articulations: ["staccato", "accent", "marcato", "tenuto"],
                          lyrics: [{ verse: 1, text: "Sol", syllabic: "single" }],
                          fermata: "angled",
                        },
                        {
                          eventId: "e3",
                          kind: "note",
                          duration: { num: 1, den: 4 },
                          pitch: e4,
                          fermata: "square",
                          ornaments: ["trill", "turn", "mordent"],
                        },
                        {
                          eventId: "e4",
                          kind: "note",
                          duration: { num: 1, den: 4 },
                          pitch: g4,
                        },
                      ],
                    },
                  ],
                },
                {
                  measureId: "m_2",
                  voices: [
                    {
                      voiceId: "v_1_m2",
                      events: [
                        {
                          eventId: "r_m37",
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
          partId: "p_2",
          name: "Piano",
          shortName: "Pno",
          role: "melody",
          staves: [
            {
              staffId: "s_2",
              clef: "bass",
              measures: [
                {
                  measureId: "m_1",
                  voices: [
                    {
                      voiceId: "v_2_m1",
                      events: [
                        {
                          eventId: "e5",
                          kind: "note",
                          duration: { num: 1, den: 2 },
                          pitch: c4,
                        },
                        {
                          eventId: "e6",
                          kind: "note",
                          duration: { num: 1, den: 2 },
                          pitch: c4,
                          articulations: ["staccato"],
                          fermata: "normal",
                          lyrics: [{ verse: 1, text: "TIED_DROP", syllabic: "single" }],
                        },
                      ],
                    },
                  ],
                },
                {
                  measureId: "m_2",
                  voices: [
                    {
                      voiceId: "v_2_m2",
                      events: [
                        {
                          eventId: "r_p37",
                          kind: "rest",
                          duration: { num: 1, den: 4 },
                          fermata: "normal",
                        },
                        {
                          eventId: "r_p37_rest",
                          kind: "rest",
                          duration: { num: 3, den: 4 },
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
      spans: [
        { spanId: "t_tie", kind: "tie", staffId: "s_2", voiceSlot: 0, startEventId: "e5", endEventId: "e6" },
      ],
    };

    const doc = serializer.serialize(score);
    const m1Start = doc.xml.indexOf('<measure xml:id="m_1"');
    const m1End = doc.xml.indexOf("</measure>", m1Start);
    const m1Xml = doc.xml.slice(m1Start, m1End);
    const m1LastStaffEnd = m1Xml.lastIndexOf("</staff>");
    const m1AfterStaves = m1Xml.slice(m1LastStaffEnd + "</staff>".length);

    // F-09A: <artic> inside <note> and <chord> strictly after child <note>s and before <verse>
    expect(m1Xml).toContain(
      '<note xml:id="e1" pname="c" oct="4" dur="4"><artic artic="stacc acc marc ten"/><verse n="1"><syl>La</syl></verse></note>'
    );
    expect(m1Xml).toContain(
      '<note xml:id="e2__p2" pname="g" oct="4"/><artic artic="stacc acc marc ten"/><verse n="1"><syl>Sol</syl></verse></chord>'
    );

    // Tied continuation preserves <artic> and <fermata> while still suppressing <verse> (M-18)
    expect(m1Xml).toContain('<note xml:id="e6" pname="c" oct="4" dur="2"><artic artic="stacc"/></note>');
    expect(m1Xml).not.toContain("TIED_DROP");
    expect(m1AfterStaves).toContain(
      '<fermata xml:id="fm_e6" staff="2" startid="#e6" form="norm" place="above"/>'
    );

    // F-09B: Control events strictly after </staff>
    expect(m1AfterStaves).toContain(
      '<fermata xml:id="fm_e1" staff="1" startid="#e1" form="norm" place="above"/>'
    );
    expect(m1AfterStaves).toContain(
      '<fermata xml:id="fm_e2" staff="1" startid="#e2" form="norm" shape="angular" place="above"/>'
    );
    expect(m1AfterStaves).toContain(
      '<fermata xml:id="fm_e3" staff="1" startid="#e3" form="norm" shape="square" place="above"/>'
    );
    expect(m1AfterStaves).toContain('<trill xml:id="tr_e3" staff="1" startid="#e3" place="above"/>');
    expect(m1AfterStaves).toContain(
      '<turn xml:id="tu_e3" staff="1" startid="#e3" form="upper" place="above"/>'
    );
    expect(m1AfterStaves).toContain(
      '<mordent xml:id="mo_e3" staff="1" startid="#e3" form="lower" place="above"/>'
    );
    const m1InsideStaves = m1Xml.slice(0, m1LastStaffEnd);
    expect(m1InsideStaves).not.toMatch(/<(fermata|trill|turn|mordent)\b/);

    // F-09C: Weber m37 whole-bar <mRest> + quarter <rest> fermatas after </staff> (M-19)
    const m2Start = doc.xml.indexOf('<measure xml:id="m_2"');
    const m2End = doc.xml.indexOf("</measure>", m2Start);
    const m2Xml = doc.xml.slice(m2Start, m2End);
    const m2LastStaffEnd = m2Xml.lastIndexOf("</staff>");
    const m2AfterStaves = m2Xml.slice(m2LastStaffEnd + "</staff>".length);

    expect(m2Xml).toContain('<mRest xml:id="r_m37"/>');
    expect(m2Xml).toContain('<rest xml:id="r_p37" dur="4"/>');
    expect(m2AfterStaves).toContain(
      '<fermata xml:id="fm_r_m37" staff="1" startid="#r_m37" form="norm" place="above"/>'
    );
    expect(m2AfterStaves).toContain(
      '<fermata xml:id="fm_r_p37" staff="2" startid="#r_p37" form="norm" place="above"/>'
    );
  });

  it("produces byte-identical MEI output when expression fields are omitted (backward compatibility)", () => {
    const plain = buildSingleMelodyScore("Plain", 0, 4, 4, [
      {
        events: [
          { kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "C", alter: 0, octave: 4 } },
          { kind: "rest", duration: { num: 1, den: 2 } },
        ],
      },
    ]);
    const xml = serializer.serialize(plain).xml;
    expect(xml).not.toMatch(/<(artic|fermata|trill|turn|mordent)\b/);
  });

  it("serializes grace=\"acc|unacc\", separate grace beams, grace chords, Nachschlag, grace slurs, and cross-voice grace accidentals (F-09A, F-09C, F-09N2, F-09N3, M-19, M-21)", () => {
    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 100,
      metadata: { title: "Grace Notes", composer: "Test" },
      measureMap: [
        { measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" } },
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
                          eventId: "g_acc",
                          kind: "note",
                          duration: { num: 0, den: 1 },
                          pitch: { step: "D", alter: 0, octave: 5 },
                          grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 64 } },
                        },
                        { eventId: "m_e1", kind: "note", duration: { num: 1, den: 8 }, pitch: { step: "F", alter: 1, octave: 4 } },
                        {
                          eventId: "g_b1",
                          kind: "note",
                          duration: { num: 0, den: 1 },
                          pitch: { step: "E", alter: 0, octave: 5 },
                          grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 16 } },
                        },
                        {
                          eventId: "g_b2",
                          kind: "note",
                          duration: { num: 0, den: 1 },
                          pitch: { step: "F", alter: 0, octave: 5 },
                          grace: { kind: "appoggiatura", displayDuration: { num: 1, den: 16 } },
                        },
                        { eventId: "m_e2", kind: "note", duration: { num: 1, den: 8 }, pitch: { step: "C", alter: 0, octave: 5 } },
                        { eventId: "m_e3", kind: "note", duration: { num: 1, den: 8 }, pitch: { step: "D", alter: 0, octave: 5 } },
                        {
                          eventId: "g_ch",
                          kind: "chord",
                          duration: { num: 0, den: 1 },
                          pitches: [
                            { step: "C", alter: 0, octave: 5 },
                            { step: "E", alter: 0, octave: 5 },
                          ],
                          grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
                        },
                        { eventId: "m_e4", kind: "note", duration: { num: 1, den: 8 }, pitch: { step: "E", alter: 0, octave: 5 } },
                        { eventId: "m_r", kind: "rest", duration: { num: 1, den: 2 } },
                        {
                          eventId: "g_trail",
                          kind: "note",
                          duration: { num: 0, den: 1 },
                          pitch: { step: "G", alter: 0, octave: 5 },
                          grace: { kind: "appoggiatura", displayDuration: { num: 1, den: 8 } },
                        },
                      ],
                    },
                    {
                      voiceId: "v_2",
                      events: [
                        {
                          eventId: "v2_gf",
                          kind: "note",
                          duration: { num: 0, den: 1 },
                          pitch: { step: "F", alter: 1, octave: 4 },
                          grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
                        },
                        { eventId: "v2_r", kind: "rest", duration: { num: 1, den: 1 } },
                      ],
                    },
                  ],
                },
                {
                  measureId: "m_2",
                  voices: [
                    {
                      voiceId: "v_3",
                      events: [
                        {
                          eventId: "g_bar2",
                          kind: "note",
                          duration: { num: 0, den: 1 },
                          pitch: { step: "A", alter: 0, octave: 4 },
                          grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
                        },
                        { eventId: "r_bar2", kind: "rest", duration: { num: 1, den: 1 } },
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
        { spanId: "sl_g2m", kind: "slur", staffId: "s_1", voiceSlot: 0, startEventId: "g_acc", endEventId: "m_e1" },
        { spanId: "sl_g2g", kind: "slur", staffId: "s_1", voiceSlot: 0, startEventId: "g_b1", endEventId: "g_b2" },
        { spanId: "sl_m2g", kind: "slur", staffId: "s_1", voiceSlot: 0, startEventId: "m_e4", endEventId: "g_trail" },
      ],
    };

    const xml = serializer.serialize(score).xml;

    // 64th acciaccatura grace note
    expect(xml).toContain('<note xml:id="g_acc" pname="d" oct="5" dur="64" grace="acc" stem.dir="up"/>');

    // Cross-voice grace accidental precedes equal-onset main F#4 (M-21)
    expect(xml).toContain('<note xml:id="v2_gf" pname="f" oct="4" dur="8" grace="acc" stem.dir="down" accid="s"/>');
    expect(xml).toContain('<note xml:id="m_e1" pname="f" oct="4" dur="8" stem.dir="up" accid.ges="s"/>');

    // Separate grace <beam> with grace="acc" and grace="unacc" (M-19)
    expect(xml).toMatch(
      /<beam>\s*<note xml:id="g_b1" pname="e" oct="5" dur="16" grace="acc" stem\.dir="up"\/>\s*<note xml:id="g_b2" pname="f" oct="5" dur="16" grace="unacc" stem\.dir="up"\/>\s*<\/beam>/
    );
    // Main beam split around grace chord and grace beam
    expect(xml).toMatch(
      /<beam>\s*<note xml:id="m_e2" pname="c" oct="5" dur="8" stem\.dir="up"\/>\s*<note xml:id="m_e3" pname="d" oct="5" dur="8" stem\.dir="up"\/>\s*<\/beam>/
    );

    // Grace chord puts grace="acc" on <chord>, never on child <note>s (F-09N3)
    expect(xml).toContain(
      '<chord xml:id="g_ch" dur="8" grace="acc" stem.dir="up"><note xml:id="g_ch__p0" pname="c" oct="5"/><note xml:id="g_ch__p1" pname="e" oct="5"/></chord>'
    );

    // Trailing Nachschlag preserved with original xml:id
    expect(xml).toContain('<note xml:id="g_trail" pname="g" oct="5" dur="8" grace="unacc" stem.dir="up"/>');

    // Grace-note bar does NOT collapse to <mRest> (F-09N2)
    expect(xml).not.toContain('<mRest xml:id="r_bar2"/>');
    expect(xml).toContain('<rest xml:id="r_bar2" dur="1"/>');

    // All 3 grace-slur topologies emitted
    expect(xml).toContain('<slur xml:id="sl_g2m" staff="1" startid="#g_acc" endid="#m_e1"/>');
    expect(xml).toContain('<slur xml:id="sl_g2g" staff="1" startid="#g_b1" endid="#g_b2"/>');
    expect(xml).toContain('<slur xml:id="sl_m2g" staff="1" startid="#m_e4" endid="#g_trail"/>');
  });

  it("serializes grouped <tuplet> containers across 3:2, 9:6, 11:12, 13:12, quarter triplets, rests, and preserves legacy 5/10 fallback (F-09B, M-20)", () => {
    const tNote = (
      id: string,
      groupId: string,
      actualNotes: number,
      normalNotes: number,
      wDen: number,
      dNum: number,
      dDen: number,
      extra: Partial<Extract<EventDTO, { kind: "note" }>["tuplet"]> = {}
    ): EventDTO => ({
      eventId: id,
      kind: "note",
      duration: { num: dNum, den: dDen },
      pitch: { step: "C", alter: 0, octave: 5 },
      tuplet: { groupId, actualNotes, normalNotes, writtenDuration: { num: 1, den: wDen }, ...extra },
    });

    const m2Events: EventDTO[] = [];
    for (let i = 0; i < 11; i++) m2Events.push(tNote(`e11_${i}`, "g11", 11, 12, 32, 3, 88, { showNumber: "both" }));
    m2Events.push({ eventId: "r_m2_fill", kind: "rest", duration: { num: 5, den: 8 } });

    const m3Events: EventDTO[] = [];
    for (let i = 0; i < 13; i++) m3Events.push(tNote(`e13_${i}`, "g13", 13, 12, 32, 3, 104));
    m3Events.push({ eventId: "r_m3_fill", kind: "rest", duration: { num: 5, den: 8 } });

    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 200,
      metadata: { title: "Tuplets", composer: "Test" },
      measureMap: [
        { measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" } },
        { measureId: "m_2", index: 1 },
        { measureId: "m_3", index: 2 },
        { measureId: "m_4", index: 3 },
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
                        // Beamed 3:2 eighth triplet (1/4) -> bracket.visible="false"
                        tNote("b1", "gb", 3, 2, 8, 1, 12),
                        tNote("b2", "gb", 3, 2, 8, 1, 12),
                        tNote("b3", "gb", 3, 2, 8, 1, 12),
                        // Unbeamed 3:2 quarter triplet (1/2) -> bracket.visible="true", no <beam>
                        tNote("q1", "gq", 3, 2, 4, 1, 6, { showNumber: "none" }),
                        tNote("q2", "gq", 3, 2, 4, 1, 6, { showNumber: "none" }),
                        tNote("q3", "gq", 3, 2, 4, 1, 6, { showNumber: "none" }),
                        // 3:2 triplet with rest (1/4) -> bracket.visible="true", inner beam split
                        tNote("tr1", "gr", 3, 2, 8, 1, 12),
                        {
                          eventId: "tr_rest",
                          kind: "rest",
                          duration: { num: 1, den: 12 },
                          tuplet: { groupId: "gr", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
                        },
                        tNote("tr3", "gr", 3, 2, 8, 1, 12),
                      ],
                    },
                  ],
                },
                { measureId: "m_2", voices: [{ voiceId: "v_2", events: m2Events }] },
                { measureId: "m_3", voices: [{ voiceId: "v_3", events: m3Events }] },
                {
                  measureId: "m_4",
                  voices: [
                    {
                      voiceId: "v_4",
                      events: [
                        ...Array.from({ length: 9 }, (_, i) => tNote(`e9_${i}`, "g9", 9, 6, 16, 1, 24)),
                        { eventId: "r_m4_fill", kind: "rest", duration: { num: 5, den: 8 } },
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

    const xml = serializer.serialize(score).xml;

    // Beamed 3:2 eighth triplet uses written dur="8" and bracket.visible="false"
    expect(xml).toMatch(
      /<tuplet num="3" numbase="2" bracket\.visible="false" num\.visible="true">\s*<beam>\s*<note xml:id="b1" pname="c" oct="5" dur="8"\/>/
    );
    // Unbeamed quarter triplet uses written dur="4", bracket.visible="true", num.visible="false", no inner <beam>
    expect(xml).toMatch(
      /<tuplet num="3" numbase="2" bracket\.visible="true" num\.visible="false">\s*<note xml:id="q1" pname="c" oct="5" dur="4"\/>\s*<note xml:id="q2" pname="c" oct="5" dur="4"\/>\s*<note xml:id="q3" pname="c" oct="5" dur="4"\/>\s*<\/tuplet>/
    );
    // Triplet with rest stays inside ONE <tuplet> with bracket.visible="true"
    expect(xml).toMatch(
      /<tuplet num="3" numbase="2" bracket\.visible="true" num\.visible="true">\s*<note xml:id="tr1" pname="c" oct="5" dur="8"\/>\s*<rest xml:id="tr_rest" dur="8"\/>\s*<note xml:id="tr3" pname="c" oct="5" dur="8"\/>\s*<\/tuplet>/
    );
    // Exact corpus ratios preserved (no reduction of 9:6 -> 3:2)
    expect(xml).toContain('<tuplet num="9" numbase="6" bracket.visible="false" num.visible="true">');
    expect(xml).toContain('<tuplet num="11" numbase="12" bracket.visible="false" num.visible="true" num.format="ratio">');
    expect(xml).toContain('<tuplet num="13" numbase="12" bracket.visible="false" num.visible="true">');

    // Legacy 5/10 non-dyadic event without tuplet metadata retains wrapXml fallback
    const legacy = buildSingleMelodyScore("Legacy 5/10", 0, 5, 10, [
      {
        events: [
          { kind: "note", duration: { num: 1, den: 10 }, pitch: { step: "C", alter: 0, octave: 5 } },
          { kind: "rest", duration: { num: 4, den: 10 } },
        ],
      },
    ]);
    expect(serializer.serialize(legacy).xml).toContain(
      '<tuplet num="5" numbase="4" bracket.visible="false" num.visible="false">'
    );
  });

  it("serializes literal MEI barline attrs, adjacent back-to-back repeats, and omits non-MEI repeatTimes (F-09A, F-09N2, M-19)", () => {
    const bar = (
      id: string,
      index: number,
      extra: Partial<MeasureMetaDTO> = {}
    ): MeasureMetaDTO => ({
      measureId: id,
      index,
      ...(index === 0
        ? { timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" } }
        : {}),
      ...extra,
    });

    const measureMap: MeasureMetaDTO[] = [
      bar("m1", 0, { barlineLeft: "repeat-start", barlineRight: "repeat-end", repeatTimes: 3 }),
      bar("m2", 1, { barlineLeft: "repeat-start", barlineRight: "repeat-both" }),
      bar("m3", 2, { barlineLeft: "double", barlineRight: "double" }),
      bar("m4", 3, { barlineRight: "final" }),
    ];

    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 50,
      metadata: { title: "Barlines", composer: "Test" },
      measureMap,
      parts: [
        {
          partId: "p1",
          name: "Melody",
          shortName: "Mel",
          role: "melody",
          staves: [
            {
              staffId: "s1",
              clef: "treble",
              measures: measureMap.map((m, i) => ({
                measureId: m.measureId,
                voices: [{ voiceId: `v${i}`, events: [{ eventId: `e${i}`, kind: "rest", duration: { num: 1, den: 1 } }] }],
              })),
            },
          ],
        },
      ],
      spans: [],
    };

    const xml = serializer.serialize(score).xml;
    expect(xml).toContain('<measure xml:id="m1" n="1" left="rptstart" right="rptend">');
    expect(xml).toContain('<measure xml:id="m2" n="2" left="rptstart" right="rptboth">');
    expect(xml).toContain('<measure xml:id="m3" n="3" left="dbl" right="dbl">');
    expect(xml).toContain('<measure xml:id="m4" n="4" right="end">');
    expect(xml).not.toContain("repeatTimes");
  });

  it("serializes grouped <ending> containers, hook symbols, XML-escaped text, and mid-score <scoreDef> placement (F-09B, F-09C, F-09N3, M-20)", () => {
    const measureMap: MeasureMetaDTO[] = [
      {
        measureId: "m1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
        barlineLeft: "repeat-start",
      },
      // Opening bar of 4-bar 1st ending carries a key change -> <scoreDef> MUST precede <ending>
      {
        measureId: "m2",
        index: 1,
        keySignature: { fifths: 1, mode: "major" },
        volta: { groupId: "vol_1", numbers: [1], openRight: false },
      },
      // Inner bar of 4-bar 1st ending carries a meter+key change -> <scoreDef> MUST sit inside <ending>
      {
        measureId: "m3",
        index: 2,
        timeSignature: { beats: 3, beatType: 4 },
        keySignature: { fifths: 2, mode: "major" },
        volta: { groupId: "vol_1", numbers: [1], openRight: false },
      },
      {
        measureId: "m4",
        index: 3,
        volta: { groupId: "vol_1", numbers: [1], openRight: false },
      },
      {
        measureId: "m5",
        index: 4,
        barlineRight: "repeat-end",
        volta: { groupId: "vol_1", numbers: [1], openRight: false },
      },
      // Open 2nd ending with XML-escaped custom label
      {
        measureId: "m6",
        index: 5,
        barlineRight: "final",
        volta: { groupId: "vol_2", numbers: [2], text: '2nd & "Alt"', openRight: true },
      },
    ];

    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 100,
      metadata: { title: "Voltas", composer: "Test" },
      measureMap,
      parts: [
        {
          partId: "p1",
          name: "Melody",
          shortName: "Mel",
          role: "melody",
          staves: [
            {
              staffId: "s1",
              clef: "treble",
              measures: measureMap.map((m, i) => ({
                measureId: m.measureId,
                voices: [
                  {
                    voiceId: `v${i}`,
                    events: [
                      i === 2
                        ? {
                            eventId: `e${i}`,
                            kind: "note",
                            duration: { num: 3, den: 4 },
                            pitch: { step: "F", alter: 1, octave: 4 },
                          }
                        : {
                            eventId: `e${i}`,
                            kind: "rest",
                            duration: i >= 2 ? { num: 3, den: 4 } : { num: 1, den: 1 },
                          },
                    ],
                  },
                ],
              })),
            },
          ],
        },
      ],
      spans: [],
    };

    const xml = serializer.serialize(score).xml;
    // Exactly 2 <ending> containers total (1 for 4-bar vol_1, 1 for 1-bar vol_2)
    expect(xml.match(/<ending\b/g)).toHaveLength(2);
    expect(xml).toContain('<ending n="1." lendsym="angledown" rendsym="angledown">');
    expect(xml).toContain('<ending n="2nd &amp; &quot;Alt&quot;" lendsym="angledown" rendsym="none">');

    // Case 1: <scoreDef keysig="1s"/> appears BEFORE <ending n="1.">
    expect(xml).toMatch(/<scoreDef keysig="1s"\/>\s*<ending n="1\." lendsym="angledown" rendsym="angledown">/);

    // Case 2: <scoreDef keysig="2s" meter.count="3" meter.unit="4"/> appears INSIDE <ending n="1."> before m3
    expect(xml).toMatch(
      /<ending n="1\."[\s\S]*?<scoreDef keysig="2s" meter\.count="3" meter\.unit="4"\/>\s*<measure xml:id="m3"/
    );

    // BarAccidentalState reset to D major (2s) so F#4 in m3 emits accid.ges="s"
    expect(xml).toContain('<note xml:id="e2" pname="f" oct="4" dur="2" dots="1" accid.ges="s"/>');
  });

  it("emits two-mode <scoreDef>, per-staff written BarAccidentalState, trans.diat/trans.semi, and chamber <staffGrp> (EMP3 / FIX-AC8-02..03)", () => {
    // 1) Mixed Bb Clarinet + braced Piano in Concert Eb (-3) -> mid-score change to Concert Bb (-2) (inside <ending> too!)
    const mixedMap: MeasureMetaDTO[] = [
      {
        measureId: "m1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: -3, mode: "major" },
      },
      {
        measureId: "m2",
        index: 1,
        keySignature: { fifths: -2, mode: "major" },
        volta: { groupId: "v1", numbers: [1], openRight: false },
      },
      {
        measureId: "m3",
        index: 2,
        timeSignature: { beats: 3, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
        volta: { groupId: "v1", numbers: [1], openRight: false },
      },
    ];

    const mixedScore: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 50,
      metadata: { title: "Weber Mixed", composer: "Weber" },
      measureMap: mixedMap,
      parts: [
        {
          partId: "p_cl",
          name: "Bb Clarinet",
          shortName: "Cl",
          role: "clarinet",
          transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 },
          staves: [
            {
              staffId: "s_cl",
              clef: "treble",
              measures: [
                {
                  measureId: "m1",
                  voices: [
                    {
                      voiceId: "v_cl_1",
                      events: [
                        // Written F major (1f): E4 and A4 natural emit NO accid="n"; Bb4 emits accid.ges="f"
                        { eventId: "cl_e4", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "E", alter: 0, octave: 4 } },
                        { eventId: "cl_a4", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "A", alter: 0, octave: 4 } },
                        { eventId: "cl_bb4", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "B", alter: -1, octave: 4 } },
                      ],
                    },
                  ],
                },
                {
                  measureId: "m2",
                  voices: [
                    {
                      voiceId: "v_cl_2",
                      events: [
                        // Written C major (0): B4 natural emits NO accid="n"
                        { eventId: "cl_m2_b4", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "B", alter: 0, octave: 4 } },
                      ],
                    },
                  ],
                },
                {
                  measureId: "m3",
                  voices: [
                    {
                      voiceId: "v_cl_3",
                      events: [
                        // Written D major (2s): F#4 emits accid.ges="s"
                        { eventId: "cl_m3_fs4", kind: "note", duration: { num: 3, den: 4 }, pitch: { step: "F", alter: 1, octave: 4 } },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          partId: "p_pno",
          name: "Piano",
          shortName: "Pno",
          role: "piano",
          staves: [
            {
              staffId: "s_rh",
              clef: "treble",
              measures: mixedMap.map((m, i) => ({
                measureId: m.measureId,
                voices: [{ voiceId: `v_rh_${i}`, events: [{ eventId: `rh_${i}`, kind: "rest", duration: i === 2 ? { num: 3, den: 4 } : { num: 1, den: 1 } }] }],
              })),
            },
            {
              staffId: "s_lh",
              clef: "bass",
              measures: mixedMap.map((m, i) => ({
                measureId: m.measureId,
                voices: [{ voiceId: `v_lh_${i}`, events: [{ eventId: `lh_${i}`, kind: "rest", duration: i === 2 ? { num: 3, den: 4 } : { num: 1, den: 1 } }] }],
              })),
            },
          ],
        },
      ],
      spans: [],
    };

    const xml = serializer.serialize(mixedScore).xml;
    // Root <scoreDef> omits @keysig
    expect(xml).toContain('<scoreDef meter.count="4" meter.unit="4">');
    expect(xml).not.toMatch(/<scoreDef[^>]*\skeysig="/);
    // Solitary clarinet is bare <staffDef> with written 1f and trans.diat="-1" trans.semi="-2"
    expect(xml).toContain('<staffDef n="1" lines="5" clef.shape="G" clef.line="2" keysig="1f" trans.diat="-1" trans.semi="-2"><label>Bb Clarinet</label><labelAbbr>Cl</labelAbbr></staffDef>');
    // Braced piano carries explicit concert 3f on both staves
    expect(xml).toContain('<staffGrp symbol="brace" bar.thru="true">');
    expect(xml).toContain('<staffDef n="2" lines="5" clef.shape="G" clef.line="2" keysig="3f"/>');
    expect(xml).toContain('<staffDef n="3" lines="5" clef.shape="F" clef.line="4" keysig="3f"/>');
    // Clarinet written F major accidental resolution (zero bogus naturals on E4/A4, accid.ges="f" on Bb4)
    expect(xml).toContain('<note xml:id="cl_e4" pname="e" oct="4" dur="4"/>');
    expect(xml).toContain('<note xml:id="cl_a4" pname="a" oct="4" dur="4"/>');
    expect(xml).toContain('<note xml:id="cl_bb4" pname="b" oct="4" dur="2" accid.ges="f"/>');
    // Mid-score key change before <ending>: omits @keysig, emits flat <staffGrp> with 0 / 2f / 2f
    expect(xml).toMatch(
      /<scoreDef>\s*<staffGrp>\s*<staffDef n="1" keysig="0"\/>\s*<staffDef n="2" keysig="2f"\/>\s*<staffDef n="3" keysig="2f"\/>\s*<\/staffGrp>\s*<\/scoreDef>\s*<ending/
    );
    expect(xml).toContain('<note xml:id="cl_m2_b4" pname="b" oct="4" dur="1"/>');
    // Mid-score key+meter change inside <ending>: omits @keysig, keeps meter attrs, emits 2s / 0 / 0
    expect(xml).toMatch(
      /<ending[\s\S]*?<scoreDef meter\.count="3" meter\.unit="4">\s*<staffGrp>\s*<staffDef n="1" keysig="2s"\/>\s*<staffDef n="2" keysig="0"\/>\s*<staffDef n="3" keysig="0"\/>\s*<\/staffGrp>\s*<\/scoreDef>/
    );
    expect(xml).toContain('<note xml:id="cl_m3_fs4" pname="f" oct="4" dur="2" dots="1" accid.ges="s"/>');

    // 2) Octave-only transposition stays in legacy concert <scoreDef keysig="..."> mode; treble-8vb alone emits NO trans.*
    const octaveScore: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 20,
      metadata: { title: "Octave Only", composer: "Test" },
      measureMap: [
        { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: -3, mode: "major" } },
      ],
      parts: [
        {
          partId: "p_t",
          name: "Tenor",
          shortName: "T",
          role: "tenor",
          staves: [{ staffId: "s_t", clef: "treble-8vb", measures: [{ measureId: "m1", voices: [{ voiceId: "v_t", events: [{ eventId: "e_t", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
        },
        {
          partId: "p_o",
          name: "Horn Oct",
          shortName: "Hn",
          role: "horn",
          transpose: { octaveChange: -1 },
          staves: [{ staffId: "s_o", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_o", events: [{ eventId: "e_o", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
        },
      ],
      spans: [],
    };
    const octXml = serializer.serialize(octaveScore).xml;
    expect(octXml).toContain('<scoreDef keysig="3f" meter.count="4" meter.unit="4">');
    expect(octXml).toContain('<staffDef n="1" lines="5" clef.shape="G" clef.line="2" clef.dis="8" clef.dis.place="below">');
    expect(octXml).toContain('<staffDef n="2" lines="5" clef.shape="G" clef.line="2" trans.diat="-7" trans.semi="-12">');

    // 3) Chamber <staffGrp> grouping: String Quartet bracket, Corelli violins bracket + bare 1-staff organ, 2-staff organ brace
    const makeRestPart = (id: string, role: PartRole, staffCount = 1) => ({
      partId: id,
      name: id,
      shortName: id,
      role,
      staves: Array.from({ length: staffCount }, (_, s) => ({
        staffId: `${id}_s${s}`,
        clef: (s === 1 || role === "cello" ? "bass" : role === "viola" ? "alto" : "treble") as ClefKind,
        measures: [{ measureId: "m1", voices: [{ voiceId: `${id}_v${s}`, events: [{ eventId: `${id}_e${s}`, kind: "rest" as const, duration: { num: 1, den: 1 } }] }] }],
      })),
    });

    const corelliXml = serializer.serialize({
      schemaVersion: "2.0",
      nextId: 10,
      metadata: { title: "Corelli", composer: "Corelli" },
      measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" } }],
      parts: [makeRestPart("v1", "violin"), makeRestPart("v2", "violin"), makeRestPart("org", "organ", 1)],
      spans: [],
    }).xml;
    expect(corelliXml.match(/<staffGrp symbol="bracket" bar\.thru="true">/g)).toHaveLength(1);
    expect(corelliXml).not.toContain('symbol="brace"');
    expect(corelliXml).toContain('<staffDef n="3" lines="5" clef.shape="G" clef.line="2"><label>org</label>');

    const organ2Xml = serializer.serialize({
      schemaVersion: "2.0",
      nextId: 10,
      metadata: { title: "Organ 2", composer: "Bach" },
      measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" } }],
      parts: [makeRestPart("org2", "organ", 2)],
      spans: [],
    }).xml;
    expect(organ2Xml).toContain('<staffGrp symbol="brace" bar.thru="true">');

    const quartetXml = serializer.serialize({
      schemaVersion: "2.0",
      nextId: 10,
      metadata: { title: "Quartet", composer: "Mozart" },
      measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" } }],
      parts: [
        makeRestPart("vn1", "violin"),
        makeRestPart("vn2", "violin"),
        makeRestPart("va", "viola"),
        makeRestPart("vc", "cello"),
      ],
      spans: [],
    }).xml;
    expect(quartetXml.match(/<staffGrp symbol="bracket" bar\.thru="true">/g)).toHaveLength(1);
  });

  describe("Expressive dynamics and score directions (AC-5, AC-6)", () => {
    const ALL_DYNAMICS: readonly DynamicLevel[] = [
      "ppp", "pp", "p", "mp", "mf", "f", "ff", "fff",
      "sfz", "sf", "fz", "fp", "sfp",
    ];
    const c4: Pitch = { step: "C", alter: 0, octave: 4 };
    const e4: Pitch = { step: "E", alter: 0, octave: 4 };
    const g4: Pitch = { step: "G", alter: 0, octave: 4 };
    const c5: Pitch = { step: "C", alter: 0, octave: 5 };

    function makeDirScore(spans: readonly SpanDTO[]): ScoreDTO {
      return {
        schemaVersion: "2.0",
        nextId: 100,
        metadata: { title: "Directions Test", composer: "Sari" },
        measureMap: [
          {
            measureId: "m1",
            index: 0,
            timeSignature: { beats: 4, beatType: 4 },
            keySignature: { fifths: 0, mode: "major" },
          },
          {
            measureId: "m2",
            index: 1,
            timeSignature: { beats: 6, beatType: 8 },
          },
        ],
        parts: [
          {
            partId: "p1",
            name: "Violin I",
            shortName: "Vln I",
            role: "violin",
            staves: [
              {
                staffId: "s1",
                clef: "treble",
                measures: [
                  {
                    measureId: "m1",
                    voices: [
                      {
                        voiceId: "v1_m1",
                        events: [
                          {
                            eventId: "ev_gr",
                            kind: "note",
                            duration: { num: 0, den: 1 },
                            pitch: e4,
                            grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 16 } },
                          },
                          { eventId: "ev_1", kind: "note", duration: { num: 1, den: 4 }, pitch: c5 },
                          { eventId: "ev_2", kind: "chord", duration: { num: 1, den: 8 }, pitches: [c4, e4, g4] },
                          { eventId: "ev_3", kind: "rest", duration: { num: 1, den: 8 } },
                          { eventId: "ev_4", kind: "note", duration: { num: 1, den: 2 }, pitch: g4 },
                        ],
                      },
                    ],
                  },
                  {
                    measureId: "m2",
                    voices: [
                      {
                        voiceId: "v1_m2",
                        events: [
                          { eventId: "ev_5", kind: "note", duration: { num: 3, den: 8 }, pitch: g4 },
                          { eventId: "ev_6", kind: "note", duration: { num: 3, den: 8 }, pitch: c5 },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            partId: "p2",
            name: "Viola",
            shortName: "Vla",
            role: "viola",
            staves: [
              {
                staffId: "s2",
                clef: "alto",
                measures: [
                  {
                    measureId: "m1",
                    voices: [
                      {
                        voiceId: "v2_m1",
                        events: [{ eventId: "ev_mrest", kind: "rest", duration: { num: 1, den: 1 } }],
                      },
                    ],
                  },
                  {
                    measureId: "m2",
                    voices: [
                      {
                        voiceId: "v2_m2",
                        events: [{ eventId: "ev_v2_2", kind: "note", duration: { num: 3, den: 4 }, pitch: c4 }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
        spans,
      };
    }

    function expectRejected(span: SpanDTO): void {
      const score = makeDirScore([span]);
      expect(validateEngraverInput(score).length).toBeGreaterThan(0);
      expect(() => serializer.serialize(score)).toThrowError(EngraverError);
      try {
        serializer.serialize(score);
      } catch (err) {
        expect(err).toBeInstanceOf(EngraverError);
        expect((err as EngraverError).code).toBe("ErrInvalidScoreInput");
      }
    }

    it("serializes all 13 canonical DynamicLevel tokens to <dynam>", () => {
      const anchors = ["ev_gr", "ev_1", "ev_2", "ev_3", "ev_4", "ev_5", "ev_6"];
      for (let i = 0; i < ALL_DYNAMICS.length; i++) {
        const level = ALL_DYNAMICS[i]!;
        const anchor = anchors[i % anchors.length]!;
        const xml = serializer.serialize(
          makeDirScore([{ spanId: `dyn_${i}`, kind: "dynamic", staffId: "s1", startEventId: anchor, level }])
        ).xml;
        expect(xml).toContain(`<dynam xml:id="dyn_${i}" staff="1" startid="#${anchor}">${level}</dynam>`);
      }
    });

    it("serializes all 4 DirectionCategory values, default/explicit placements, co-location, and all 5 anchor kinds", () => {
      const spans: SpanDTO[] = [
        { spanId: "sp_tech_def", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "technique", text: "pizz." },
        { spanId: "sp_tech_bel", kind: "direction", staffId: "s1", startEventId: "ev_2", category: "technique", text: "sul tasto", placement: "below" },
        { spanId: "sp_expr_def", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "expression", text: "dolce" },
        { spanId: "sp_expr_abv", kind: "direction", staffId: "s1", startEventId: "ev_3", category: "expression", text: "espress.", placement: "above" },
        { spanId: "sp_tempo", kind: "direction", staffId: "s1", startEventId: "ev_gr", category: "tempo", text: "rit." },
        { spanId: "sp_reh_a", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "rehearsal", text: "A" },
        { spanId: "sp_reh_mrest", kind: "direction", staffId: "s2", startEventId: "ev_mrest", category: "rehearsal", text: "M" },
        { spanId: "sp_dyn_mrest", kind: "dynamic", staffId: "s2", startEventId: "ev_mrest", level: "sfz" },
        { spanId: "sp_dyn_gr", kind: "dynamic", staffId: "s1", startEventId: "ev_gr", level: "fp" },
      ];

      const xml = serializer.serialize(makeDirScore(spans)).xml;
      expect(xml).toContain('<dir xml:id="sp_tech_def" staff="1" startid="#ev_1" place="above">pizz.</dir>');
      expect(xml).toContain('<dir xml:id="sp_tech_bel" staff="1" startid="#ev_2" place="below">sul tasto</dir>');
      expect(xml).toContain('<dir xml:id="sp_expr_def" staff="1" startid="#ev_1" place="below"><rend fontstyle="italic">dolce</rend></dir>');
      expect(xml).toContain('<dir xml:id="sp_expr_abv" staff="1" startid="#ev_3" place="above"><rend fontstyle="italic">espress.</rend></dir>');
      expect(xml).toContain('<tempo xml:id="sp_tempo" staff="1" startid="#ev_gr" place="above">rit.</tempo>');
      expect(xml).toContain('<reh xml:id="sp_reh_a" staff="1" tstamp="1" place="above"><rend rend="box">A</rend></reh>');
      expect(xml).toContain('<reh xml:id="sp_reh_mrest" staff="2" tstamp="1" place="above"><rend rend="box">M</rend></reh>');
      expect(xml).toContain('<dynam xml:id="sp_dyn_mrest" staff="2" startid="#ev_mrest">sfz</dynam>');
      expect(xml).toContain('<dynam xml:id="sp_dyn_gr" staff="1" startid="#ev_gr">fp</dynam>');

      // Regex mutant killers: <reh> must never use startid; <dir> must never carry fontstyle="italic" directly
      expect(xml).not.toMatch(/<reh\b[^>]*\bstartid=/);
      expect(xml).not.toMatch(/<dir\b[^>]*\bfontstyle=/);
    });

    it("computes exact 1-based MEI @tstamp for beat 0, integer/fractional onsets, meter change 6/8, and grace notes", () => {
      const spans: SpanDTO[] = [
        { spanId: "r_gr", kind: "direction", staffId: "s1", startEventId: "ev_gr", category: "rehearsal", text: "G" },
        { spanId: "r_0", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "rehearsal", text: "A" },
        { spanId: "r_frac", kind: "direction", staffId: "s1", startEventId: "ev_3", category: "rehearsal", text: "B" },
        { spanId: "r_2", kind: "direction", staffId: "s1", startEventId: "ev_4", category: "rehearsal", text: "C" },
        { spanId: "r_68", kind: "direction", staffId: "s1", startEventId: "ev_6", category: "rehearsal", text: "D" },
      ];
      const xml = serializer.serialize(makeDirScore(spans)).xml;
      expect(xml).toContain('<reh xml:id="r_gr" staff="1" tstamp="1" place="above"><rend rend="box">G</rend></reh>');
      expect(xml).toContain('<reh xml:id="r_0" staff="1" tstamp="1" place="above"><rend rend="box">A</rend></reh>');
      expect(xml).toContain('<reh xml:id="r_frac" staff="1" tstamp="2.5" place="above"><rend rend="box">B</rend></reh>');
      expect(xml).toContain('<reh xml:id="r_2" staff="1" tstamp="3" place="above"><rend rend="box">C</rend></reh>');
      expect(xml).toContain('<reh xml:id="r_68" staff="1" tstamp="4" place="above"><rend rend="box">D</rend></reh>');
      expect(xml).not.toContain('tstamp="0"');
    });

    it("trims whitespace, escapes XML special characters, and counts UTF-8 runes (120 astral runes pass, 121 fail)", () => {
      const rawText = `  A&B <"c"> 'd'  `;
      const xmlEsc = serializer.serialize(
        makeDirScore([
          { spanId: "sp_esc", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "expression", text: rawText },
          { spanId: 'sp_"id"', kind: "direction", staffId: "s1", startEventId: "ev_2", category: "tempo", text: "  Lento & cantabile  " },
        ])
      ).xml;
      expect(xmlEsc).toContain(
        '<dir xml:id="sp_esc" staff="1" startid="#ev_1" place="below"><rend fontstyle="italic">A&amp;B &lt;&quot;c&quot;&gt; &apos;d&apos;</rend></dir>'
      );
      expect(xmlEsc).toContain(
        '<tempo xml:id="sp_&quot;id&quot;" staff="1" startid="#ev_2" place="above">Lento &amp; cantabile</tempo>'
      );

      // UTF-8 rune count mutant killer: "𝄞" has UTF-16 length 2, rune length 1
      const astral120 = "𝄞".repeat(120);
      expect(astral120.length).toBe(240);
      const xml120 = serializer.serialize(
        makeDirScore([{ spanId: "sp_120", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "expression", text: astral120 }])
      ).xml;
      expect(xml120).toContain(`<rend fontstyle="italic">${astral120}</rend>`);

      expectRejected({ spanId: "sp_121a", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "technique", text: "a".repeat(121) });
      expectRejected({ spanId: "sp_121u", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "technique", text: "𝄞".repeat(121) });
    });

    it("rejects duplicate dynamics, invalid enums, blank text, unknown kinds, and stray cross-kind fields", () => {
      // Duplicate dynamic on same (staffId, startEventId)
      const dupDyn = makeDirScore([
        { spanId: "d1", kind: "dynamic", staffId: "s1", startEventId: "ev_1", level: "p" },
        { spanId: "d2", kind: "dynamic", staffId: "s1", startEventId: "ev_1", level: "f" },
      ]);
      expect(validateEngraverInput(dupDyn).length).toBeGreaterThan(0);
      expect(() => serializer.serialize(dupDyn)).toThrowError(EngraverError);

      // Invalid dynamic levels & hairpin direction
      for (const bad of ["rfz", "", "MF"]) {
        expectRejected({ spanId: "bd", kind: "dynamic", staffId: "s1", startEventId: "ev_1", level: bad as DynamicLevel });
      }
      expectRejected({ spanId: "bh", kind: "hairpin", staffId: "s1", startEventId: "ev_1", endEventId: "ev_4", direction: "swell" as "cresc" });

      // Invalid direction category, placement, blank text
      expectRejected({ spanId: "bc", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "mood" as DirectionCategory, text: "dolce" });
      expectRejected({ spanId: "bp", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "tempo", text: "rit.", placement: "left" as DirectionPlacement });
      expectRejected({ spanId: "bt1", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "technique", text: "" });
      expectRejected({ spanId: "bt2", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "technique", text: "   \t\n  " });

      // Unknown span kind
      expectRejected({ spanId: "uk", kind: "glissando", staffId: "s1", startEventId: "ev_1" } as unknown as SpanDTO);

      // Stray cross-kind fields
      const strayDynamic = [
        { endEventId: "ev_4" },
        { direction: "cresc" },
        { category: "tempo" },
        { text: "rit." },
        { placement: "above" },
        { tiePitch: c4 },
      ];
      for (const extra of strayDynamic) {
        expectRejected({ spanId: "sd", kind: "dynamic", staffId: "s1", startEventId: "ev_1", level: "mf", ...extra } as unknown as SpanDTO);
      }

      const strayDirection = [
        { level: "mf" },
        { direction: "cresc" },
        { endEventId: "ev_4" },
        { tiePitch: c4 },
      ];
      for (const extra of strayDirection) {
        expectRejected({ spanId: "sr", kind: "direction", staffId: "s1", startEventId: "ev_1", category: "tempo", text: "rit.", ...extra } as unknown as SpanDTO);
      }

      const strayOtherKinds: SpanDTO[] = [
        { spanId: "st", kind: "tie", staffId: "s1", voiceSlot: 0, startEventId: "ev_1", endEventId: "ev_1", text: "bad" } as unknown as SpanDTO,
        { spanId: "ss", kind: "slur", staffId: "s1", voiceSlot: 0, startEventId: "ev_1", endEventId: "ev_4", category: "tempo" } as unknown as SpanDTO,
        { spanId: "sh", kind: "hairpin", staffId: "s1", startEventId: "ev_1", endEventId: "ev_4", direction: "cresc", placement: "below" } as unknown as SpanDTO,
      ];
      for (const s of strayOtherKinds) {
        expectRejected(s);
      }
    });
  });
});
