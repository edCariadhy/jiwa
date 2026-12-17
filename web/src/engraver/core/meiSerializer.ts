import type { EventDTO, MeasureDTO, MeasureMetaDTO, ScoreDTO } from "../../contracts/score";
import { BarAccidentalState } from "./accidentals";
import { MetricBeamPolicy } from "./beaming";
import { DurationSpec } from "./duration";
import { EngraverError, type MeiDocument } from "./errors";
import { KeySignatureSpec } from "./keySignature";
import { MetricContext } from "./metricContext";
import type { BeamBucketPolicy, MeiSerializerPort } from "./ports";
import { Rational } from "./rational";
import { EngraverInputSpec } from "./specs";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** Pure deterministic ScoreDTO -> MEI 5.0 XML serializer (EI-2, EI-3, EI-4, EI-5). */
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

    const firstMeta = score.measureMap[0]!;
    const keySpec = KeySignatureSpec.fromDTO(firstMeta.keySignature!);
    const rootTs = firstMeta.timeSignature!;
    const hasPickup = firstMeta.capacityOverride !== undefined;
    const measures = score.parts[0]!.staves[0]!.measures;

    let accState = BarAccidentalState.initial(keySpec);
    let activeTs = rootTs;
    let totalEvents = 0;
    const measureXmls: string[] = [];

    for (let i = 0; i < score.measureMap.length; i++) {
      const meta = score.measureMap[i]!;
      const measure = measures[i]!;
      if (meta.timeSignature) {
        activeTs = meta.timeSignature;
      }
      const metricCtx = new MetricContext(meta, activeTs, hasPickup);
      const serialized = this.serializeMeasure(i, meta, measure, metricCtx, accState);
      measureXmls.push(serialized.xml);
      accState = serialized.nextAccState.advanceBar();
      totalEvents += measure.voices[0]!.events.length;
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
      `          <scoreDef keysig="${keySpec.toMeiKeySig()}" meter.count="${rootTs.beats}" meter.unit="${rootTs.beatType}">`,
      "            <staffGrp>",
      '              <staffDef n="1" lines="5" clef.shape="G" clef.line="2"/>',
      "            </staffGrp>",
      "          </scoreDef>",
      "          <section>",
      ...measureXmls,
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
      eventCount: totalEvents,
    };
  }

  private serializeMeasure(
    index: number,
    meta: MeasureMetaDTO,
    measure: MeasureDTO,
    metricCtx: MetricContext,
    initialAccState: BarAccidentalState
  ): { xml: string; nextAccState: BarAccidentalState } {
    const events = measure.voices[0]!.events;
    const barNum = metricCtx.displayBarNumber(index);
    const metconAttr = metricCtx.isPickup() ? ' metcon="false"' : "";
    const measureIdAttr = escapeXml(meta.measureId);
    let accState = initialAccState;

    const layerItems: string[] = [];
    if (metricCtx.isWholeBarMRest(events)) {
      const mRestId = escapeXml(events[0]!.eventId);
      layerItems.push(`                <mRest xml:id="${mRestId}"/>`);
    } else {
      const partitioned = this.beamPolicy.partitionVoiceEvents(events, metricCtx);
      for (const item of partitioned) {
        if (item.kind === "beam") {
          const children: string[] = [];
          for (const noteEv of item.events) {
            const res = this.serializeEvent(noteEv, accState);
            children.push(`                  ${res.xml}`);
            accState = res.nextAccState;
          }
          layerItems.push(`                <beam>\n${children.join("\n")}\n                </beam>`);
        } else {
          const res = this.serializeEvent(item.event, accState);
          layerItems.push(`                ${res.xml}`);
          accState = res.nextAccState;
        }
      }
    }

    const xml = [
      `            <measure xml:id="${measureIdAttr}" n="${barNum}"${metconAttr}>`,
      '              <staff n="1">',
      '                <layer n="1">',
      ...layerItems,
      "                </layer>",
      "              </staff>",
      "            </measure>",
    ].join("\n");

    return { xml, nextAccState: accState };
  }

  private serializeEvent(
    ev: EventDTO,
    accState: BarAccidentalState
  ): { xml: string; nextAccState: BarAccidentalState } {
    const id = escapeXml(ev.eventId);
    const durSpec = DurationSpec.fromRational(Rational.fromFraction(ev.duration));

    if (ev.kind === "rest") {
      return {
        xml: durSpec.wrapXml(`<rest xml:id="${id}" dur="${durSpec.dur}"/>`),
        nextAccState: accState,
      };
    }

    const resolved = accState.resolveNote(ev.pitch);
    const accidAttr = resolved.accid ? ` accid="${resolved.accid}"` : "";
    const accidGesAttr = resolved.accidGes ? ` accid.ges="${resolved.accidGes}"` : "";
    const pname = ev.pitch.step.toLowerCase();
    const noteXml = `<note xml:id="${id}" pname="${pname}" oct="${ev.pitch.octave}" dur="${durSpec.dur}"${accidAttr}${accidGesAttr}/>`;

    return {
      xml: durSpec.wrapXml(noteXml),
      nextAccState: resolved.nextState,
    };
  }
}
