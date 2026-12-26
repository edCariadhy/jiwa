import { Rational } from "../../contracts/rational";
import type { ChordEventDTO, EventDTO, NoteEventDTO, TimeSignature } from "../../contracts/score";
import { DurationSpec } from "./duration";
import type { MetricContext } from "./metricContext";
import type { BeamBucketPolicy } from "./ports";

export type PitchedEventDTO = NoteEventDTO | ChordEventDTO;

export type VoiceBeamItem =
  | { readonly kind: "single"; readonly event: EventDTO }
  | { readonly kind: "beam"; readonly events: readonly PitchedEventDTO[] };

function flushRun(run: PitchedEventDTO[], output: VoiceBeamItem[]): void {
  if (run.length >= 2) {
    output.push({ kind: "beam", events: [...run] });
  } else if (run.length === 1) {
    const only = run[0];
    if (only) {
      output.push({ kind: "single", event: only });
    }
  }
  run.length = 0;
}

/** Strategy partitioning voice events into metric beams without crossing buckets or tuplets (EI-4). */
export class MetricBeamPolicy implements BeamBucketPolicy {
  bucketSize(ts: TimeSignature): Rational {
    if (ts.beats === 4 && ts.beatType === 4) {
      return Rational.of(1, 2);
    }
    if (ts.beatType === 8 && ts.beats >= 6 && ts.beats % 3 === 0) {
      return Rational.of(3, 8);
    }
    if (ts.beatType === 4) {
      return Rational.of(1, 4);
    }
    return Rational.of(1, ts.beatType);
  }

  partitionVoiceEvents(
    events: readonly EventDTO[],
    metricCtx: MetricContext
  ): readonly VoiceBeamItem[] {
    const bucket = this.bucketSize(metricCtx.timeSignature());
    const origin = metricCtx.metricOrigin();
    const output: VoiceBeamItem[] = [];
    const activeMainRun: PitchedEventDTO[] = [];
    const activeGraceRun: PitchedEventDTO[] = [];
    let activeBucket = -1;
    let offset = Rational.ZERO;

    for (const ev of events) {
      if (ev.kind !== "rest" && ev.grace !== undefined) {
        flushRun(activeMainRun, output);
        activeBucket = -1;
        const graceDurSpec = DurationSpec.fromRational(
          Rational.fromFraction(ev.grace.displayDuration)
        );
        if (graceDurSpec.isFlagged()) {
          activeGraceRun.push(ev);
        } else {
          flushRun(activeGraceRun, output);
          output.push({ kind: "single", event: ev });
        }
        continue;
      }

      flushRun(activeGraceRun, output);
      const dur = Rational.fromFraction(ev.duration);
      const durSpec = DurationSpec.fromRational(dur);
      const metricStart = origin.add(offset);
      const metricEnd = metricStart.add(dur);
      offset = offset.add(dur);

      if (ev.tuplet !== undefined) {
        flushRun(activeMainRun, output);
        activeBucket = -1;
        output.push({ kind: "single", event: ev });
        continue;
      }

      const b = metricStart.bucketIndex(bucket);
      const bucketEnd = bucket.mul(Rational.of(b + 1, 1));
      const isBeamable =
        (ev.kind === "note" || ev.kind === "chord") &&
        durSpec.isFlagged() &&
        dur.lt(Rational.QUARTER) &&
        metricEnd.compare(bucketEnd) <= 0;

      if (isBeamable) {
        if (activeMainRun.length > 0 && activeBucket !== b) {
          flushRun(activeMainRun, output);
        }
        activeBucket = b;
        activeMainRun.push(ev);
      } else {
        flushRun(activeMainRun, output);
        activeBucket = -1;
        output.push({ kind: "single", event: ev });
      }
    }

    flushRun(activeGraceRun, output);
    flushRun(activeMainRun, output);
    return output;
  }
}
