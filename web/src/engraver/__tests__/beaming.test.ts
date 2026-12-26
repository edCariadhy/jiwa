import { describe, expect, it } from "vitest";
import type { ChordEventDTO, EventDTO, NoteEventDTO, RestEventDTO } from "../../contracts/score";
import { MetricContext } from "../core/metricContext";
import { Rational } from "../../contracts/rational";
import { MetricBeamPolicy } from "../core/beaming";

function chord(id: string, num: number, den: number): ChordEventDTO {
  return {
    eventId: id,
    kind: "chord",
    duration: { num, den },
    pitches: [
      { step: "C", alter: 0, octave: 4 },
      { step: "E", alter: 0, octave: 4 },
    ],
  };
}

function note(id: string, num: number, den: number): NoteEventDTO {
  return {
    eventId: id,
    kind: "note",
    duration: { num, den },
    pitch: { step: "G", alter: 0, octave: 4 },
  };
}

function rest(id: string, num: number, den: number): RestEventDTO {
  return {
    eventId: id,
    kind: "rest",
    duration: { num, den },
  };
}

describe("MetricBeamPolicy", () => {
  const policy = new MetricBeamPolicy();

  it("computes bucket sizes for 4/4, 3/4, 2/4, 5/4, 6/8, 9/8, 12/8, 7/8, 5/10, 8/10", () => {
    expect(policy.bucketSize({ beats: 4, beatType: 4 }).equals(Rational.of(1, 2))).toBe(true);
    expect(policy.bucketSize({ beats: 3, beatType: 4 }).equals(Rational.of(1, 4))).toBe(true);
    expect(policy.bucketSize({ beats: 2, beatType: 4 }).equals(Rational.of(1, 4))).toBe(true);
    expect(policy.bucketSize({ beats: 5, beatType: 4 }).equals(Rational.of(1, 4))).toBe(true);
    expect(policy.bucketSize({ beats: 6, beatType: 8 }).equals(Rational.of(3, 8))).toBe(true);
    expect(policy.bucketSize({ beats: 9, beatType: 8 }).equals(Rational.of(3, 8))).toBe(true);
    expect(policy.bucketSize({ beats: 12, beatType: 8 }).equals(Rational.of(3, 8))).toBe(true);
    expect(policy.bucketSize({ beats: 7, beatType: 8 }).equals(Rational.of(1, 8))).toBe(true);
    expect(policy.bucketSize({ beats: 5, beatType: 10 }).equals(Rational.of(1, 10))).toBe(true);
    expect(policy.bucketSize({ beats: 8, beatType: 10 }).equals(Rational.of(1, 10))).toBe(true);
  });

  it("groups 4/4 eighth notes into half-bar beams and breaks at half-bar or rests", () => {
    const ctx = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 4, beatType: 4 }, false);
    const events: EventDTO[] = [
      note("e_1", 1, 8),
      note("e_2", 1, 8),
      note("e_3", 1, 8),
      note("e_4", 1, 8),
      note("e_5", 1, 8),
      rest("e_6", 1, 8),
      note("e_7", 1, 8),
      note("e_8", 1, 8),
    ];

    const items = policy.partitionVoiceEvents(events, ctx);
    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({ kind: "beam" });
    if (items[0]?.kind === "beam") {
      expect(items[0].events.map((e) => e.eventId)).toEqual(["e_1", "e_2", "e_3", "e_4"]);
    }
    expect(items[1]).toMatchObject({ kind: "single", event: { eventId: "e_5" } });
    expect(items[2]).toMatchObject({ kind: "single", event: { eventId: "e_6" } });
    expect(items[3]).toMatchObject({ kind: "beam" });
    if (items[3]?.kind === "beam") {
      expect(items[3].events.map((e) => e.eventId)).toEqual(["e_7", "e_8"]);
    }
  });

  it("beams Happy Birthday Bar 0 1/4 pickup eighths in 3/4 using metricOrigin = 1/2", () => {
    const pickupCtx = new MetricContext(
      {
        measureId: "m_1",
        index: 0,
        timeSignature: { beats: 3, beatType: 4 },
        capacityOverride: { num: 1, den: 4 },
      },
      { beats: 3, beatType: 4 },
      true
    );
    const items = policy.partitionVoiceEvents([note("e_1", 1, 8), note("e_2", 1, 8)], pickupCtx);
    expect(items).toHaveLength(1);
    expect(items[0]?.kind).toBe("beam");
  });

  it("groups 6/8 into 3/8 compound buckets and never beams non-dyadic tuplet notes (5/10, 8/10)", () => {
    const ctx68 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 6, beatType: 8 }, false);
    const items68 = policy.partitionVoiceEvents(
      [
        note("e_1", 1, 8),
        note("e_2", 1, 8),
        note("e_3", 1, 8),
        note("e_4", 1, 8),
        note("e_5", 1, 8),
        note("e_6", 1, 8),
      ],
      ctx68
    );
    expect(items68).toHaveLength(2);
    expect(items68[0]?.kind).toBe("beam");
    expect(items68[1]?.kind).toBe("beam");

    const ctx510 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 5, beatType: 10 }, false);
    const items510 = policy.partitionVoiceEvents(
      [note("e_1", 1, 10), note("e_2", 1, 10), note("e_3", 1, 10)],
      ctx510
    );
    expect(items510.every((i) => i.kind === "single")).toBe(true);
  });

  it("breaks beams when a dyadic note crosses a bucket boundary", () => {
    const ctx34 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 3, beatType: 4 }, false);
    // e_1(1/8) at 0, e_2(1/4) at 1/8 crosses 1/4, e_3(1/8) at 3/8 (bucket 1), e_4(1/8) at 1/2 (bucket 2)
    const items = policy.partitionVoiceEvents(
      [note("e_1", 1, 8), note("e_2", 1, 4), note("e_3", 1, 8), note("e_4", 1, 8), note("e_5", 1, 8)],
      ctx34
    );
    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({ kind: "single", event: { eventId: "e_1" } });
    expect(items[1]).toMatchObject({ kind: "single", event: { eventId: "e_2" } });
    expect(items[2]).toMatchObject({ kind: "single", event: { eventId: "e_3" } });
    expect(items[3]?.kind).toBe("beam");
  });

  it("beams dotted-8th (3/16) + 16th (1/16) inside 1/4 and 1/2 buckets, and never beams dotted-quarter (3/8)", () => {
    const ctx44 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 4, beatType: 4 }, false);
    const items44 = policy.partitionVoiceEvents(
      [
        note("e_1", 3, 16),
        note("e_2", 1, 16),
        note("e_3", 3, 8),
        note("e_4", 1, 8),
        note("e_5", 3, 16),
        note("e_6", 1, 16),
      ],
      ctx44
    );

    // 3/16 + 1/16 in bucket 0 [0..1/2] -> beamed; 3/8 in bucket 0 -> single (not flagged); 1/8 + 3/16 + 1/16 in bucket 1 [1/2..1] -> beamed
    expect(items44).toHaveLength(3);
    expect(items44[0]?.kind).toBe("beam");
    if (items44[0]?.kind === "beam") {
      expect(items44[0].events.map((e) => e.eventId)).toEqual(["e_1", "e_2"]);
    }
    expect(items44[1]).toMatchObject({ kind: "single", event: { eventId: "e_3" } });
    expect(items44[2]?.kind).toBe("beam");
    if (items44[2]?.kind === "beam") {
      expect(items44[2].events.map((e) => e.eventId)).toEqual(["e_4", "e_5", "e_6"]);
    }
  });

  it("beams mixed <chord> and <note> flagged runs and preserves rest/dotted-quarter/tuplet breaks (F-09C)", () => {
    const ctx44 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 4, beatType: 4 }, false);
    const items = policy.partitionVoiceEvents(
      [
        chord("e_c1", 1, 8),
        note("e_n1", 1, 8),
        chord("e_c2", 1, 8),
        note("e_n2", 1, 8),
        chord("e_dq", 3, 8),
        chord("e_s1", 1, 8),
      ],
      ctx44
    );

    expect(items).toHaveLength(3);
    expect(items[0]?.kind).toBe("beam");
    if (items[0]?.kind === "beam") {
      expect(items[0].events.map((e) => e.eventId)).toEqual(["e_c1", "e_n1", "e_c2", "e_n2"]);
    }
    expect(items[1]).toMatchObject({ kind: "single", event: { eventId: "e_dq" } });
    expect(items[2]).toMatchObject({ kind: "single", event: { eventId: "e_s1" } });

    const ctx510 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 5, beatType: 10 }, false);
    const tupletItems = policy.partitionVoiceEvents(
      [chord("e_t1", 1, 10), note("e_t2", 1, 10), chord("e_t3", 3, 10)],
      ctx510
    );
    expect(tupletItems.every((i) => i.kind === "single")).toBe(true);
  });
});
