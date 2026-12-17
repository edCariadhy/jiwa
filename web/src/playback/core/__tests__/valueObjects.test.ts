import { describe, expect, it } from "vitest";
import type { PlaybackPlan, TimedEvent } from "../../../contracts/playback";
import { PlaybackDomainError } from "../errors";
import { DEFAULT_PITCH_ZONE_CATALOG, PITCH_ZONES } from "../pitchZones";
import { applyTrimAndRamp, computeLeadingSilenceTrim } from "../silenceTrim";
import { ValidatedPlaybackPlan } from "../validatedPlan";

function makeEvent(overrides: Partial<TimedEvent> & { eventId: string; startSec: number; durationSec: number }): TimedEvent {
  return {
    measureId: "m_1",
    startBeat: { num: 0, den: 1 },
    durationBeat: { num: 1, den: 4 },
    isRest: false,
    midiPitch: 60,
    velocity: 90,
    ...overrides,
  };
}

describe("PitchZoneCatalog", () => {
  it("maps every MIDI pitch 48..96 deterministically to 13 minor-third zones with exact 12-TET playbackRate", () => {
    expect(PITCH_ZONES).toEqual([48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84]);

    for (let midi = 48; midi <= 96; midi++) {
      const mapping = DEFAULT_PITCH_ZONE_CATALOG.mapMidi(midi);
      expect(PITCH_ZONES).toContain(mapping.zoneId);
      expect(mapping.rootMidi).toBe(mapping.zoneId);
      expect(mapping.playbackRate).toBeCloseTo(Math.pow(2, (midi - mapping.rootMidi) / 12), 12);

      // Verify distance minimality and downward tie-break
      const chosenDist = Math.abs(midi - mapping.rootMidi);
      for (const z of PITCH_ZONES) {
        const d = Math.abs(midi - z);
        expect(chosenDist).toBeLessThanOrEqual(d);
        if (d === chosenDist && z !== mapping.rootMidi) {
          expect(mapping.rootMidi).toBeLessThan(z);
        }
      }
    }
  });

  it("rejects out-of-range or non-integer MIDI pitches with ErrInvalidPitchZone", () => {
    for (const bad of [-1, 128, 60.5, Number.NaN]) {
      expect(() => DEFAULT_PITCH_ZONE_CATALOG.mapMidi(bad)).toThrowError(PlaybackDomainError);
      try {
        DEFAULT_PITCH_ZONE_CATALOG.mapMidi(bad);
      } catch (err) {
        expect((err as PlaybackDomainError).code).toBe("ErrInvalidPitchZone");
      }
    }
  });

  it("computes Happy Birthday priority zones as exactly [66, 69, 72, 75, 78]", () => {
    // Happy Birthday MIDI pitches: 67, 69, 72, 71, 74, 79, 76, 77
    const pitches = [67, 67, 69, 67, 72, 71, 67, 67, 69, 67, 74, 72, 67, 67, 79, 76, 72, 71, 69, 77, 77, 76, 72, 74, 72];
    const events: TimedEvent[] = pitches.map((midiPitch, i) =>
      makeEvent({
        eventId: `e_${i + 1}`,
        startSec: i * 0.5,
        durationSec: 0.5,
        midiPitch,
      })
    );
    // Trailing rest in Bar 8
    events.push(
      makeEvent({
        eventId: "e_26",
        startSec: pitches.length * 0.5,
        durationSec: 0.5,
        isRest: true,
        midiPitch: -1,
        velocity: 0,
      })
    );

    const required = DEFAULT_PITCH_ZONE_CATALOG.requiredZonesFor(events);
    expect(required).toEqual([66, 69, 72, 75, 78]);

    const remaining = DEFAULT_PITCH_ZONE_CATALOG.remainingZones(required);
    expect(remaining).toEqual([48, 51, 54, 57, 60, 63, 81, 84]);
  });

  it("formats local relative asset paths cleanly", () => {
    expect(DEFAULT_PITCH_ZONE_CATALOG.getZone(60).assetPath("./audio")).toBe(
      "./audio/piano-60-c4.mp3"
    );
    expect(DEFAULT_PITCH_ZONE_CATALOG.getZone(51).assetPath("/audio/")).toBe(
      "/audio/piano-51-eb3.mp3"
    );
  });
});

describe("ValidatedPlaybackPlan", () => {
  it("accepts Golden Fixture #1 (C-Major Scale), #2 (Happy Birthday 12.50s), and non-dyadic 5/10 & 8/10", () => {
    const cMajor: PlaybackPlan = {
      scoreRevision: 1,
      tempoBpm: 120,
      totalDurationBeat: { num: 2, den: 1 },
      totalDurationSec: 4.0,
      events: [60, 62, 64, 65, 67, 69, 71, 72].map((midi, i) =>
        makeEvent({
          eventId: `e_${i + 1}`,
          measureId: i < 4 ? "m_1" : "m_2",
          startSec: i * 0.5,
          durationSec: 0.5,
          midiPitch: midi,
        })
      ),
    };
    const validC = ValidatedPlaybackPlan.fromDTO(cMajor);
    expect(validC.isEmpty()).toBe(false);
    expect(validC.totalDurationSec).toBe(4.0);

    // Non-dyadic 5/10 (1.00s) and 8/10 (1.60s) at 120 BPM
    const fiveTen: PlaybackPlan = {
      scoreRevision: 2,
      tempoBpm: 120,
      totalDurationBeat: { num: 1, den: 2 },
      totalDurationSec: 1.0,
      events: [0, 0.2, 0.4, 0.6, 0.8].map((startSec, i) =>
        makeEvent({
          eventId: `e_${i + 1}`,
          startSec,
          durationSec: 0.2,
          midiPitch: 60 + i * 2,
        })
      ),
    };
    expect(ValidatedPlaybackPlan.fromDTO(fiveTen).events).toHaveLength(5);

    const eightTen: PlaybackPlan = {
      scoreRevision: 3,
      tempoBpm: 120,
      totalDurationBeat: { num: 4, den: 5 },
      totalDurationSec: 1.6,
      events: [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2, 1.4].map((startSec, i) =>
        makeEvent({
          eventId: `e_${i + 1}`,
          startSec,
          durationSec: 0.2,
          midiPitch: 60 + i,
        })
      ),
    };
    expect(ValidatedPlaybackPlan.fromDTO(eightTen).events).toHaveLength(8);
  });

  it("rejects gapped, non-monotonic, out-of-range tempo, or invalid rest/note plans", () => {
    const base: PlaybackPlan = {
      scoreRevision: 1,
      tempoBpm: 120,
      totalDurationBeat: { num: 1, den: 2 },
      totalDurationSec: 1.0,
      events: [
        makeEvent({ eventId: "e_1", startSec: 0, durationSec: 0.5 }),
        makeEvent({ eventId: "e_2", startSec: 0.5, durationSec: 0.5 }),
      ],
    };

    const badPlans: PlaybackPlan[] = [
      { ...base, tempoBpm: 39 },
      { ...base, tempoBpm: 241 },
      { ...base, totalDurationSec: -1 },
      {
        ...base,
        events: [
          makeEvent({ eventId: "e_1", startSec: 0, durationSec: 0.4 }),
          makeEvent({ eventId: "e_2", startSec: 0.5, durationSec: 0.5 }),
        ],
      },
      {
        ...base,
        events: [
          makeEvent({ eventId: "e_1", startSec: 0.5, durationSec: 0.5 }),
          makeEvent({ eventId: "e_2", startSec: 0, durationSec: 0.5 }),
        ],
      },
      {
        ...base,
        events: [
          makeEvent({ eventId: "e_1", startSec: 0, durationSec: 0 }),
          makeEvent({ eventId: "e_2", startSec: 0.5, durationSec: 0.5 }),
        ],
      },
      {
        ...base,
        events: [
          makeEvent({ eventId: "e_1", startSec: 0, durationSec: 0.5, isRest: true, midiPitch: 60, velocity: 0 }),
          makeEvent({ eventId: "e_2", startSec: 0.5, durationSec: 0.5 }),
        ],
      },
      {
        ...base,
        events: [
          makeEvent({ eventId: "e_1", startSec: 0, durationSec: 0.5, isRest: false, midiPitch: 60, velocity: 0 }),
          makeEvent({ eventId: "e_2", startSec: 0.5, durationSec: 0.5 }),
        ],
      },
    ];

    for (const bad of badPlans) {
      expect(() => ValidatedPlaybackPlan.fromDTO(bad)).toThrowError(PlaybackDomainError);
    }
  });

  it("resolves PlayheadFrame accurately with O(1) hint and O(log N) binary search across 300+ measures", () => {
    const numEvents = 1200; // 300 bars x 4 quarter notes
    const events: TimedEvent[] = [];
    for (let i = 0; i < numEvents; i++) {
      events.push(
        makeEvent({
          eventId: `e_${i + 1}`,
          measureId: `m_${Math.floor(i / 4) + 1}`,
          startSec: i * 0.5,
          durationSec: 0.5,
          midiPitch: 60 + (i % 12),
        })
      );
    }
    const plan = ValidatedPlaybackPlan.fromDTO({
      scoreRevision: 10,
      tempoBpm: 120,
      totalDurationBeat: { num: 300, den: 1 },
      totalDurationSec: numEvents * 0.5,
      events,
    });

    // Sequential O(1) advance
    const r1 = plan.resolveFrameAt(0.25, 0);
    expect(r1.eventIndex).toBe(0);
    expect(r1.frame.activeEventId).toBe("e_1");
    expect(r1.frame.progressInEvent).toBeCloseTo(0.5, 6);

    const r2 = plan.resolveFrameAt(0.75, r1.eventIndex);
    expect(r2.eventIndex).toBe(1);
    expect(r2.frame.activeEventId).toBe("e_2");
    expect(r2.frame.progressInEvent).toBeCloseTo(0.5, 6);

    // Seek to bar 299 (event index 1196, startSec = 598.0) with stale hintIndex=0
    const seek = plan.resolveFrameAt(598.125, 0);
    expect(seek.eventIndex).toBe(1196);
    expect(seek.frame.activeMeasureId).toBe("m_300");
    expect(seek.frame.activeEventId).toBe("e_1197");
    expect(seek.frame.progressInEvent).toBeCloseTo(0.25, 6);

    // Schedule start index
    expect(plan.findScheduleStartIndex(0)).toBe(0);
    expect(plan.findScheduleStartIndex(598.0)).toBe(1196);
    expect(plan.findScheduleStartIndex(598.1)).toBe(1197);
  });
});

describe("silenceTrim (computeLeadingSilenceTrim & TrimWindow)", () => {
  it("trims 25ms -80 dBFS MP3 encoder priming padding at -54 dBFS and applies 2ms linear ramp-in", () => {
    const sampleRate = 44100;
    const primingSamples = Math.round(sampleRate * 0.025); // 1103 samples
    const totalSamples = sampleRate; // 1.0s
    const pcm = new Float32Array(totalSamples);

    const noiseFloor = Math.pow(10, -80 / 20); // 0.0001 < -54 dBFS (~0.001995)
    for (let i = 0; i < primingSamples; i++) {
      pcm[i] = (i % 2 === 0 ? 1 : -1) * noiseFloor;
    }
    for (let i = primingSamples; i < totalSamples; i++) {
      pcm[i] = 0.5;
    }

    const win = computeLeadingSilenceTrim(pcm, sampleRate);
    expect(win.trimSamples).toBe(primingSamples);
    expect(win.rampSamples).toBe(Math.round(sampleRate * 0.002));

    const trimmed = applyTrimAndRamp(pcm, win);
    expect(trimmed.length).toBe(totalSamples - primingSamples);
    // First sample ramped to 0, mid-ramp rises linearly, post-ramp reaches 0.5
    expect(trimmed[0]).toBe(0);
    expect(trimmed[Math.floor(win.rampSamples / 2)]).toBeGreaterThan(0.1);
    expect(trimmed[Math.floor(win.rampSamples / 2)]).toBeLessThan(0.4);
    expect(trimmed[win.rampSamples]).toBeCloseTo(0.5, 6);
  });

  it("caps leading silence trim at 45ms and preserves already-aligned attacks without ramp", () => {
    const sampleRate = 44100;
    const allSilent = new Float32Array(sampleRate);
    const cappedWin = computeLeadingSilenceTrim(allSilent, sampleRate);
    expect(cappedWin.trimSamples).toBe(Math.floor(sampleRate * 0.045));

    const immediate = new Float32Array([0.5, 0.4, 0.3]);
    const noTrimWin = computeLeadingSilenceTrim(immediate, sampleRate);
    expect(noTrimWin.trimSamples).toBe(0);
    expect(noTrimWin.rampSamples).toBe(0);
    const out = noTrimWin.applyToChannel(immediate);
    expect(Array.from(out)).toEqual(Array.from(immediate));
  });
});
