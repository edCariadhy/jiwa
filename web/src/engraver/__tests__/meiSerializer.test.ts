import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { EventDTO, MeasureDTO, MeasureMetaDTO, ScoreDTO } from "../../contracts/score";
import { EngraverError } from "../core/errors";
import { MeiSerializer } from "../core/meiSerializer";

function buildScoreFromSummary(
  title: string,
  fifths: number,
  beats: number,
  beatType: number,
  measuresSpec: Array<{
    capacityOverride?: { num: number; den: number };
    events: Array<{
      kind: "note" | "rest";
      duration: { num: number; den: number };
      pitch?: { step: "C" | "D" | "E" | "F" | "G" | "A" | "B"; alter: -2 | -1 | 0 | 1 | 2; octave: number } | null;
    }>;
  }>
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
    schemaVersion: "1.0",
    nextId: id,
    metadata: { title, composer: "Test" },
    measureMap,
    parts: [
      {
        partId: "p_1",
        name: "Melody",
        staves: [{ staffId: "s_1", clef: "treble", measures }],
      },
    ],
  };
}

describe("MeiSerializer", () => {
  const serializer = new MeiSerializer();

  it("serializes Happy Birthday with pickup metcon='false' n='0', beaming, and 26 xml:ids", () => {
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
            pitch: { step: "C" | "D" | "E" | "F" | "G" | "A" | "B"; alter: 0; octave: number } | null;
          }>;
        }>;
      };
    };

    const score = buildScoreFromSummary(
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
    expect(doc.eventCount).toBe(26);
    expect(doc.xml).toContain('keysig="0" meter.count="3" meter.unit="4"');
    expect(doc.xml).toContain('n="0" metcon="false"');
    expect(doc.xml).toContain('n="1"');
    expect(doc.xml).toContain('n="8"');
    expect(doc.xml).toContain("<beam>");
    expect(doc.xml).toContain("<rest xml:id=");
    expect(doc.xml).not.toContain("<mRest");

    // Deterministic output across repeated invocations
    expect(serializer.serialize(score).xml).toBe(doc.xml);
  });

  it("enforces EI-2 <mRest> strictly on full non-pickup 1-rest bars and individual <rest> on 3/4", () => {
    const score44 = buildScoreFromSummary("Empty 4/4", 0, 4, 4, [
      { events: [{ kind: "rest", duration: { num: 1, den: 1 } }] },
    ]);
    const doc44 = serializer.serialize(score44);
    expect(doc44.xml).toContain('<mRest xml:id="e_3"/>');

    const score34 = buildScoreFromSummary("Empty 3/4", 0, 3, 4, [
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
    const score = buildScoreFromSummary("G Major & <XML>", 1, 4, 4, [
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
    // Cautionary sharp on first F#4 in bar 2
    expect(doc.xml).toContain('pname="f" oct="4" dur="4" accid="s"/>');
  });

  it("serializes non-dyadic 5/10 and 8/10 with exact <tuplet num='5' numbase='4'>", () => {
    const score510 = buildScoreFromSummary("5/10 Meter", 0, 5, 10, [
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

    const score810 = buildScoreFromSummary("8/10 Empty", 0, 8, 10, [
      { events: [{ kind: "rest", duration: { num: 4, den: 5 } }] },
    ]);
    const doc810 = serializer.serialize(score810);
    expect(doc810.xml).toContain('meter.count="8" meter.unit="10"');
    expect(doc810.xml).toContain('<mRest xml:id="e_3"/>');
  });

  it("rejects malformed score inputs with ErrInvalidScoreInput", () => {
    const broken = buildScoreFromSummary("Broken", 0, 4, 4, [
      { events: [{ kind: "rest", duration: { num: 1, den: 2 } }] },
    ]);
    expect(() => serializer.serialize(broken)).toThrowError(EngraverError);
  });
});
