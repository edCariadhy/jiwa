import { Rational } from "../../contracts/rational";
import type {
  ChordEventDTO,
  EventDTO,
  LyricDTO,
  MeasureMetaDTO,
  ScoreDTO,
  VoiceSlot,
} from "../../contracts/score";
import { BarAccidentalState, type ResolvedAccidental } from "./accidentals";
import { MetricBeamPolicy, type VoiceBeamItem } from "./beaming";
import { formatMeiTstamp } from "./directions";
import type { DurationSpec } from "./duration";
import { EngraverError, type MeiDocument } from "./errors";
import { EventExpressionSpec } from "./expression";
import { KeySignatureSpec } from "./keySignature";
import { MetricContext } from "./metricContext";
import type { BeamBucketPolicy, MeiSerializerPort } from "./ports";
import {
  RepeatVoltaSpec,
  groupSectionRuns,
  type LeftBarlineStyle,
  type RightBarlineStyle,
} from "./repeats";
import {
  TranspositionSpec,
  buildMidScoreDefLines,
  buildRootScoreDefLines,
  hasMixedKeySignatures,
  type StaffRenderEntry,
} from "./scoreDef";
import { SpanIndex, chordNoteXmlId, type EventLocation } from "./spanIndex";
import { GraceTupletSpec, groupLayerItems, type VoiceLayerItem } from "./tupletGrace";
import { EngraverInputSpec } from "./validate";

const MEI_LEFT_BARLINE: Readonly<Record<LeftBarlineStyle, string>> = { "repeat-start": "rptstart", double: "dbl" };
const MEI_RIGHT_BARLINE: Readonly<Record<RightBarlineStyle, string>> = {
  double: "dbl",
  final: "end",
  "repeat-end": "rptend",
  "repeat-both": "rptboth",
};

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function serializeArticXml(ev: EventDTO): string {
  const expr = EventExpressionSpec.fromEvent(ev);
  if (!expr.hasArticulations()) return "";
  return `<artic artic="${expr.articulationMeiTokens().join(" ")}"/>`;
}

function serializeLyricsXml(lyrics: readonly LyricDTO[]): string {
  const sorted = [...lyrics].sort((a, b) => a.verse - b.verse);
  return sorted
    .map((l) => {
      let attrs = "";
      if (l.syllabic === "begin") attrs = ' con="d" wordpos="i"';
      else if (l.syllabic === "middle") attrs = ' con="d" wordpos="m"';
      else if (l.syllabic === "end") attrs = ' wordpos="t"';
      return `<verse n="${l.verse}"><syl${attrs}>${escapeXml(l.text)}</syl></verse>`;
    })
    .join("");
}

/** Pure deterministic multistaff ScoreDTO -> MEI 5.0 XML serializer (EI-2..EI-7). */
export class MeiSerializer implements MeiSerializerPort {
  private readonly beamPolicy: BeamBucketPolicy;
  private readonly inputSpec = new EngraverInputSpec();

  constructor(beamPolicy: BeamBucketPolicy = new MetricBeamPolicy()) {
    this.beamPolicy = beamPolicy;
  }

  serialize(score: ScoreDTO): MeiDocument {
    const reasons = this.inputSpec.failureReasons(score);
    if (reasons.length > 0) {
      throw new EngraverError("ErrInvalidScoreInput", reasons.join("; "), { reasons });
    }

    const staffEntries: StaffRenderEntry[] = [];
    const staffNByStaffId = new Map<string, number>();
    const eventLocationById = new Map<string, EventLocation>();
    const beatTypeByMeasureIdx: number[] = [];
    let activeBeatType = score.measureMap[0]!.timeSignature!.beatType;
    for (const meta of score.measureMap) {
      activeBeatType = meta.timeSignature?.beatType ?? activeBeatType;
      beatTypeByMeasureIdx.push(activeBeatType);
    }

    for (const part of score.parts) {
      const transposition = TranspositionSpec.fromDTO(part.transpose);
      for (const staff of part.staves) {
        const staffN = staffEntries.length + 1;
        staffEntries.push({ part, staff, staffN, transposition });
        staffNByStaffId.set(staff.staffId, staffN);
        for (let mIdx = 0; mIdx < staff.measures.length; mIdx++) {
          const measure = staff.measures[mIdx]!;
          const beatType = beatTypeByMeasureIdx[mIdx]!;
          for (let vIdx = 0; vIdx < measure.voices.length; vIdx++) {
            const voice = measure.voices[vIdx]!;
            let onset = Rational.ZERO;
            for (const ev of voice.events) {
              const isGrace = ev.kind !== "rest" && ev.grace !== undefined;
              eventLocationById.set(ev.eventId, {
                measureId: measure.measureId,
                staffId: staff.staffId,
                voiceId: voice.voiceId,
                voiceSlot: vIdx as VoiceSlot,
                event: ev,
                tstamp: formatMeiTstamp(onset, beatType, isGrace),
              });
              onset = onset.add(Rational.fromFraction(ev.duration));
            }
          }
        }
      }
    }

    const spanIndex = SpanIndex.fromScore(score, eventLocationById, staffNByStaffId);
    const firstMeta = score.measureMap[0]!;
    const rootKeySpec = KeySignatureSpec.fromDTO(firstMeta.keySignature!);
    const rootTs = firstMeta.timeSignature!;
    const hasPickup = firstMeta.capacityOverride !== undefined;
    const mixedKeysig = hasMixedKeySignatures(score.parts);

    const accStates = staffEntries.map((entry) =>
      BarAccidentalState.initial(entry.transposition.resolveWrittenKey(rootKeySpec))
    );
    let activeTs = rootTs;
    const sectionItems: string[] = [];

    for (const run of groupSectionRuns(score.measureMap)) {
      if (run.kind === "measure") {
        const meta = score.measureMap[run.index]!;
        const sd = buildMidScoreDefLines({
          index: run.index,
          meta,
          activeTs,
          staffEntries,
          accStates,
          mixedKeysig,
        });
        activeTs = sd.nextTs;
        if (sd.xml) sectionItems.push(sd.xml);
        sectionItems.push(
          this.serializeMeasure(run.index, meta, new MetricContext(meta, activeTs, hasPickup), staffEntries, accStates, spanIndex, staffNByStaffId)
        );
        continue;
      }
      const openSd = buildMidScoreDefLines({
        index: run.indices[0]!,
        meta: score.measureMap[run.indices[0]!]!,
        activeTs,
        staffEntries,
        accStates,
        mixedKeysig,
      });
      activeTs = openSd.nextTs;
      if (openSd.xml) sectionItems.push(openSd.xml);
      const endingChildren: string[] = [];
      for (let pos = 0; pos < run.indices.length; pos++) {
        const idx = run.indices[pos]!;
        const meta = score.measureMap[idx]!;
        if (pos > 0) {
          const innerSd = buildMidScoreDefLines({
            index: idx,
            meta,
            activeTs,
            staffEntries,
            accStates,
            mixedKeysig,
            baseIndent: "            ",
          });
          activeTs = innerSd.nextTs;
          if (innerSd.xml) endingChildren.push(innerSd.xml);
        }
        endingChildren.push(
          this.serializeMeasure(idx, meta, new MetricContext(meta, activeTs, hasPickup), staffEntries, accStates, spanIndex, staffNByStaffId)
        );
      }
      sectionItems.push(`          <ending ${run.spec.toMeiAttrs(escapeXml)}>\n${endingChildren.join("\n")}\n          </ending>`);
    }

    const title = escapeXml(score.metadata?.title ?? "");
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">',
      "  <meiHead>",
      "    <fileDesc>",
      `      <titleStmt><title>${title}</title></titleStmt>`,
      "      <pubStmt/>",
      "    </fileDesc>",
      "  </meiHead>",
      "  <music>",
      "    <body>",
      "      <mdiv>",
      "        <score>",
      ...buildRootScoreDefLines({
        parts: score.parts,
        staffNByStaffId,
        rootKeySpec,
        rootTs,
        escapeXml,
      }),
      "          <section>",
      ...sectionItems,
      "          </section>",
      "        </score>",
      "      </mdiv>",
      "    </body>",
      "  </music>",
      "</mei>",
    ].join("\n");

    return {
      xml,
      measureCount: score.measureMap.length,
      staffCount: staffEntries.length,
      eventCount: eventLocationById.size,
      spanCount: spanIndex.count,
    };
  }

  private serializeMeasure(
    index: number,
    meta: MeasureMetaDTO,
    metricCtx: MetricContext,
    staffEntries: readonly StaffRenderEntry[],
    accStates: BarAccidentalState[],
    spanIndex: SpanIndex,
    staffNByStaffId: ReadonlyMap<string, number>
  ): string {
    const barNum = metricCtx.displayBarNumber(index);
    const metconAttr = metricCtx.isPickup() ? ' metcon="false"' : "";
    const rvSpec = RepeatVoltaSpec.fromMeasureMeta(meta);
    const leftStyle = rvSpec.leftBarlineStyle();
    const rightStyle = rvSpec.rightBarlineStyle();
    const leftAttr = leftStyle ? ` left="${MEI_LEFT_BARLINE[leftStyle]}"` : "";
    const rightAttr = rightStyle ? ` right="${MEI_RIGHT_BARLINE[rightStyle]}"` : "";
    const measureIdAttr = escapeXml(meta.measureId);
    const measureChildren: string[] = [];

    if (!metricCtx.isPickup()) {
      measureChildren.push(`              <mNum>${barNum}</mNum>`);
    }

    const expressionControlXml: string[] = [];

    for (let s = 0; s < staffEntries.length; s++) {
      const entry = staffEntries[s]!;
      const measure = entry.staff.measures[index]!;
      const { resolvedByEventId, resolvedChordByEventId, nextState } =
        accStates[s]!.resolveMeasureVoices(measure.voices);
      accStates[s] = nextState.advanceBar();

      const voiceCount = measure.voices.length;
      const layerXmls: string[] = [];

      for (let v = 0; v < voiceCount; v++) {
        const voice = measure.voices[v]!;
        for (const ev of voice.events) {
          this.collectExpressionControlEvents(ev, entry.staffN, expressionControlXml);
        }
        const layerN = v + 1;
        const stemDir: "up" | "down" | null =
          voiceCount >= 2 ? (layerN % 2 === 1 ? "up" : "down") : null;
        const layerItemsXml: string[] = [];

        if (metricCtx.isWholeBarMRest(voice.events, voiceCount)) {
          layerItemsXml.push(`                  <mRest xml:id="${escapeXml(voice.events[0]!.eventId)}"/>`);
        } else {
          const layerItems = groupLayerItems(
            this.beamPolicy.partitionVoiceEvents(voice.events, metricCtx)
          );
          for (const item of layerItems) {
            layerItemsXml.push(
              this.serializeLayerItem(item, resolvedByEventId, resolvedChordByEventId, stemDir, spanIndex)
            );
          }
        }

        layerXmls.push(
          [`                <layer n="${layerN}">`, ...layerItemsXml, "                </layer>"].join("\n")
        );
      }

      measureChildren.push(
        [`              <staff n="${entry.staffN}">`, ...layerXmls, "              </staff>"].join("\n")
      );
    }

    measureChildren.push(
      ...expressionControlXml,
      ...spanIndex.serializeMeasureSpansXml(meta.measureId, staffNByStaffId, "              ")
    );

    return [
      `            <measure xml:id="${measureIdAttr}" n="${barNum}"${metconAttr}${leftAttr}${rightAttr}>`,
      ...measureChildren,
      "            </measure>",
    ].join("\n");
  }

  private collectExpressionControlEvents(ev: EventDTO, staffN: number, out: string[]): void {
    const expr = EventExpressionSpec.fromEvent(ev);
    const fm = expr.fermataControl(ev.eventId, staffN);
    if (fm) {
      const shapeAttr = fm.shape ? ` shape="${fm.shape}"` : "";
      out.push(
        `              <fermata xml:id="${escapeXml(fm.xmlId)}" staff="${fm.staffN}" startid="#${escapeXml(fm.targetEventId)}" form="${fm.form}"${shapeAttr} place="${fm.place}"/>`
      );
    }
    for (const orn of expr.ornamentControls(ev.eventId, staffN)) {
      const idAttr = `xml:id="${escapeXml(orn.xmlId)}" staff="${orn.staffN}" startid="#${escapeXml(orn.targetEventId)}"`;
      if (orn.kind === "trill") {
        out.push(`              <trill ${idAttr} place="${orn.place}"/>`);
      } else if (orn.kind === "turn") {
        out.push(`              <turn ${idAttr} form="${orn.form}" place="${orn.place}"/>`);
      } else {
        out.push(`              <mordent ${idAttr} form="${orn.form}" place="${orn.place}"/>`);
      }
    }
  }

  private serializeLayerItem(
    item: VoiceLayerItem,
    resolvedByEventId: ReadonlyMap<string, ResolvedAccidental>,
    resolvedChordByEventId: ReadonlyMap<string, readonly ResolvedAccidental[]>,
    stemDir: "up" | "down" | null,
    spanIndex: SpanIndex
  ): string {
    if (item.kind === "tuplet") {
      const innerLines = item.group.innerItems.map((inner) =>
        this.serializeBeamOrSingle(
          inner,
          resolvedByEventId,
          resolvedChordByEventId,
          stemDir,
          spanIndex,
          "                    "
        )
      );
      return `                  <tuplet ${item.group.toMeiOpenAttrs()}>\n${innerLines.join("\n")}\n                  </tuplet>`;
    }
    return this.serializeBeamOrSingle(
      item,
      resolvedByEventId,
      resolvedChordByEventId,
      stemDir,
      spanIndex,
      "                  "
    );
  }

  private serializeBeamOrSingle(
    item: VoiceBeamItem,
    resolvedByEventId: ReadonlyMap<string, ResolvedAccidental>,
    resolvedChordByEventId: ReadonlyMap<string, readonly ResolvedAccidental[]>,
    stemDir: "up" | "down" | null,
    spanIndex: SpanIndex,
    indent: string
  ): string {
    if (item.kind === "beam") {
      const beamChildren = item.events.map(
        (pitchedEv) =>
          `${indent}  ${this.serializeEvent(pitchedEv, resolvedByEventId, resolvedChordByEventId, stemDir, spanIndex)}`
      );
      return `${indent}<beam>\n${beamChildren.join("\n")}\n${indent}</beam>`;
    }
    return `${indent}${this.serializeEvent(item.event, resolvedByEventId, resolvedChordByEventId, stemDir, spanIndex)}`;
  }

  private serializeEvent(
    ev: EventDTO,
    resolvedByEventId: ReadonlyMap<string, ResolvedAccidental>,
    resolvedChordByEventId: ReadonlyMap<string, readonly ResolvedAccidental[]>,
    stemDir: "up" | "down" | null,
    spanIndex: SpanIndex
  ): string {
    const id = escapeXml(ev.eventId);
    const gtSpec = GraceTupletSpec.fromEvent(ev);
    const durSpec = gtSpec.resolveDurationSpec();
    const wrap = (xml: string): string => (gtSpec.shouldWrapLegacyTuplet() ? durSpec.wrapXml(xml) : xml);

    if (ev.kind === "rest") {
      return wrap(`<rest xml:id="${id}" ${durSpec.toMeiAttrs()}/>`);
    }

    const graceAttr =
      ev.grace !== undefined
        ? ev.grace.kind === "acciaccatura"
          ? ' grace="acc"'
          : ' grace="unacc"'
        : "";

    if (ev.kind === "chord") {
      const resolvedTones = resolvedChordByEventId.get(ev.eventId);
      if (!resolvedTones || resolvedTones.length !== ev.pitches.length) {
        throw new EngraverError(
          "ErrInvalidScoreInput",
          `Missing accidental resolution for chord ${ev.eventId}`
        );
      }
      return wrap(this.serializeChordEvent(ev, resolvedTones, durSpec, graceAttr, stemDir, spanIndex));
    }

    const resolved = resolvedByEventId.get(ev.eventId);
    if (!resolved) {
      throw new EngraverError("ErrInvalidScoreInput", `Missing accidental resolution for note ${ev.eventId}`);
    }
    const stemAttr = stemDir ? ` stem.dir="${stemDir}"` : "";
    const accidAttr = resolved.accid ? ` accid="${resolved.accid}"` : "";
    const accidGesAttr = resolved.accidGes ? ` accid.ges="${resolved.accidGes}"` : "";
    const pname = ev.pitch.step.toLowerCase();
    const attrs = `xml:id="${id}" pname="${pname}" oct="${ev.pitch.octave}" ${durSpec.toMeiAttrs()}${graceAttr}${stemAttr}${accidAttr}${accidGesAttr}`;

    const articXml = serializeArticXml(ev);
    const hasLyrics =
      !spanIndex.isTiedContinuation(ev.eventId) && ev.lyrics !== undefined && ev.lyrics.length > 0;
    const lyricsXml = hasLyrics ? serializeLyricsXml(ev.lyrics!) : "";
    const noteXml =
      articXml || lyricsXml
        ? `<note ${attrs}>${articXml}${lyricsXml}</note>`
        : `<note ${attrs}/>`;

    return wrap(noteXml);
  }

  private serializeChordEvent(
    ev: ChordEventDTO,
    resolvedTones: readonly ResolvedAccidental[],
    durSpec: DurationSpec,
    graceAttr: string,
    stemDir: "up" | "down" | null,
    spanIndex: SpanIndex
  ): string {
    const id = escapeXml(ev.eventId);
    const stemAttr = stemDir ? ` stem.dir="${stemDir}"` : "";
    const childNotes = ev.pitches.map((pitch, idx) => {
      const resolved = resolvedTones[idx]!;
      const accidAttr = resolved.accid ? ` accid="${resolved.accid}"` : "";
      const accidGesAttr = resolved.accidGes ? ` accid.ges="${resolved.accidGes}"` : "";
      const noteId = escapeXml(chordNoteXmlId(ev.eventId, idx));
      return `<note xml:id="${noteId}" pname="${pitch.step.toLowerCase()}" oct="${pitch.octave}"${accidAttr}${accidGesAttr}/>`;
    });

    const articXml = serializeArticXml(ev);
    const hasLyrics =
      !spanIndex.isTiedContinuation(ev.eventId) && ev.lyrics !== undefined && ev.lyrics.length > 0;
    const lyricsXml = hasLyrics ? serializeLyricsXml(ev.lyrics!) : "";
    return `<chord xml:id="${id}" ${durSpec.toMeiAttrs()}${graceAttr}${stemAttr}>${childNotes.join("")}${articXml}${lyricsXml}</chord>`;
  }
}
