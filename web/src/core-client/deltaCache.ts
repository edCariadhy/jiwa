import type {
  DirectorNoteDTO,
  MeasureDTO,
  MeasureMetaDTO,
  MeasurePatch,
  ScoreDTO,
  ScoreDelta,
} from "../contracts";
import type { DeltaScoreCache } from "./types";

function resolveNextDirectorNotes(
  prev: ScoreDTO,
  delta: ScoreDelta,
): readonly DirectorNoteDTO[] | undefined {
  if (delta.directorNotesChanged === true) {
    return delta.directorNotes && delta.directorNotes.length > 0
      ? delta.directorNotes
      : undefined;
  }
  return prev.directorNotes;
}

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
    if (prev.parts.length === 0) {
      throw new Error("Invalid cached ScoreDTO structure: missing parts");
    }

    const patchByMeasure = new Map<string, MeasurePatch>();
    const staffPatches = new Map<string, MeasureDTO>();
    for (const mp of delta.updatedMeasures) {
      patchByMeasure.set(mp.measureId, mp);
      for (const sm of mp.staffMeasures) {
        staffPatches.set(`${sm.partId}|${sm.staffId}|${mp.measureId}`, sm.measure);
      }
    }

    let nextMeasureMap: readonly MeasureMetaDTO[];
    if (delta.measureOrderChanged && delta.measureIds) {
      const oldMetaMap = new Map<string, MeasureMetaDTO>();
      for (const meta of prev.measureMap) {
        oldMetaMap.set(meta.measureId, meta);
      }
      const builtMetas: MeasureMetaDTO[] = [];
      for (let i = 0; i < delta.measureIds.length; i++) {
        const id = delta.measureIds[i];
        if (!id) continue;
        const meta = patchByMeasure.get(id)?.meta ?? oldMetaMap.get(id);
        if (!meta) {
          throw new Error(`Missing measure meta ${id} during delta splice`);
        }
        builtMetas.push(meta.index === i ? meta : { ...meta, index: i });
      }
      nextMeasureMap = builtMetas;
    } else if (patchByMeasure.size === 0) {
      nextMeasureMap = prev.measureMap;
    } else {
      nextMeasureMap = prev.measureMap.map((meta) => patchByMeasure.get(meta.measureId)?.meta ?? meta);
    }

    const nextParts = prev.parts.map((part) => {
      let partChanged = false;
      const nextStaves = part.staves.map((staff) => {
        if (delta.measureOrderChanged && delta.measureIds) {
          partChanged = true;
          const oldMeasureMap = new Map<string, MeasureDTO>();
          for (const m of staff.measures) {
            oldMeasureMap.set(m.measureId, m);
          }
          const builtMeasures: MeasureDTO[] = [];
          for (const id of delta.measureIds) {
            if (!id) continue;
            const patched = staffPatches.get(`${part.partId}|${staff.staffId}|${id}`) ?? oldMeasureMap.get(id);
            if (!patched) {
              throw new Error(`Missing measure ${id} for staff ${staff.staffId} during delta splice`);
            }
            builtMeasures.push(patched);
          }
          return { ...staff, measures: builtMeasures };
        }

        let staffChanged = false;
        const nextMeasures = staff.measures.map((m) => {
          const patched = staffPatches.get(`${part.partId}|${staff.staffId}|${m.measureId}`);
          if (patched) {
            staffChanged = true;
            return patched;
          }
          return m;
        });
        if (!staffChanged) {
          return staff;
        }
        partChanged = true;
        return { ...staff, measures: nextMeasures };
      });
      return partChanged ? { ...part, staves: nextStaves } : part;
    });

    const nextDirectorNotes = resolveNextDirectorNotes(prev, delta);
    const nextScore: ScoreDTO = {
      schemaVersion: prev.schemaVersion,
      nextId: delta.nextId,
      metadata: delta.metadata ?? prev.metadata,
      measureMap: nextMeasureMap,
      parts: nextParts,
      spans: delta.spansChanged ? (delta.spans ?? []) : prev.spans,
      ...(prev.customTimbres !== undefined ? { customTimbres: prev.customTimbres } : {}),
      ...(nextDirectorNotes !== undefined ? { directorNotes: nextDirectorNotes } : {}),
    };

    this.snapshot = nextScore;
    return nextScore;
  }
}
