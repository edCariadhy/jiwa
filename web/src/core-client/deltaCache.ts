import type { MeasureDTO, MeasureMetaDTO, MeasurePatch, ScoreDTO, ScoreDelta } from "../contracts";
import type { DeltaScoreCache } from "./types";

export class ImmutableDeltaScoreCache implements DeltaScoreCache {
  private snapshot: ScoreDTO | null = null;

  public current(): ScoreDTO {
    if (!this.snapshot) {
      throw new Error("Score cache accessed before WasmScoreCoreClient.init()");
    }
    return this.snapshot;
  }

  public replace(score: ScoreDTO): ScoreDTO {
    this.snapshot = score;
    return score;
  }

  public applyDelta(delta: ScoreDelta): ScoreDTO {
    const prev = this.current();
    const firstPart = prev.parts[0];
    const firstStaff = firstPart?.staves[0];
    if (!firstPart || !firstStaff) {
      throw new Error("Invalid cached ScoreDTO structure: missing primary part/staff");
    }

    const patchMap = new Map<string, MeasurePatch>();
    for (const mp of delta.updatedMeasures) {
      patchMap.set(mp.measureId, mp);
    }

    let nextMeasureMap: readonly MeasureMetaDTO[];
    let nextMeasures: readonly MeasureDTO[];

    if (delta.measureOrderChanged && delta.measureIds) {
      const oldMetaMap = new Map<string, MeasureMetaDTO>();
      for (const meta of prev.measureMap) {
        oldMetaMap.set(meta.measureId, meta);
      }
      const oldMeasureMap = new Map<string, MeasureDTO>();
      for (const measure of firstStaff.measures) {
        oldMeasureMap.set(measure.measureId, measure);
      }

      const builtMetas: MeasureMetaDTO[] = [];
      const builtMeasures: MeasureDTO[] = [];
      for (let i = 0; i < delta.measureIds.length; i++) {
        const id = delta.measureIds[i];
        if (!id) continue;
        const patch = patchMap.get(id);
        const meta = patch?.meta ?? oldMetaMap.get(id);
        const measure = patch?.measure ?? oldMeasureMap.get(id);
        if (!meta || !measure) {
          throw new Error(`Missing measure ${id} during delta splice`);
        }
        builtMetas.push(meta.index === i ? meta : { ...meta, index: i });
        builtMeasures.push(measure);
      }
      nextMeasureMap = builtMetas;
      nextMeasures = builtMeasures;
    } else if (patchMap.size === 0) {
      nextMeasureMap = prev.measureMap;
      nextMeasures = firstStaff.measures;
    } else {
      nextMeasureMap = prev.measureMap.map((meta) => patchMap.get(meta.measureId)?.meta ?? meta);
      nextMeasures = firstStaff.measures.map((m) => patchMap.get(m.measureId)?.measure ?? m);
    }

    const nextScore: ScoreDTO = {
      schemaVersion: prev.schemaVersion,
      nextId: delta.nextId,
      metadata: delta.metadata ?? prev.metadata,
      measureMap: nextMeasureMap,
      parts: [
        {
          ...firstPart,
          staves: [
            {
              ...firstStaff,
              measures: nextMeasures,
            },
            ...firstPart.staves.slice(1),
          ],
        },
        ...prev.parts.slice(1),
      ],
    };

    this.snapshot = nextScore;
    return nextScore;
  }
}
