import { EngraverError, type RawEventGeometry, type RawMeasureGeometry, type RawPageGeometry, type RawStaffGeometry, type RawSystemGeometry } from "./errors";
import type { LaidOutEvent, LaidOutMeasure, LaidOutPage, LaidOutSlot, LaidOutSystem, NotasiLayoutDocument } from "./notasiAngkaLayout";
import type { ProjectedDigit } from "./notasiAngkaProjection";
import type { Specification } from "./ports";

const ALLOWED_TAGS = new Set(["svg", "title", "style", "g", "text", "line", "path", "circle", "rect"]);
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/g;
const FORBIDDEN_RAW_PATTERNS: readonly [string, RegExp][] = [
  ["<script tag", /<script\b/i],
  ["<foreignObject tag", /<foreignobject\b/i],
  ["<use tag", /<use\b/i],
  ["javascript: URI", /javascript:/i],
  ["external URL", /https?:\/\//i],
  ["control character", /[\u0000-\u001f\u007f]/],
];
const FORBIDDEN_TAG_PATTERNS: readonly [string, RegExp][] = [
  ["inline event handler", /\son[a-z]+\s*=/i],
  ["xmlns attribute", /\bxmlns(?::\w+)?\s*=/i],
  ["non-finite NaN coordinate", /\bNaN\b/],
  ["non-finite Infinity coordinate", /\bInfinity\b/],
];

const EMBEDDED_STYLE = [
  '.na-digit, .na-sustain, .na-rest { font-family: var(--font-sans, "Plus Jakarta Sans", system-ui, -apple-system, sans-serif); font-weight: 600; font-variant-numeric: tabular-nums; fill: currentColor; }',
  '.na-key, .na-meta, g.syl text, g.labelAbbr text, g.mNum text, g.voltaBracket text, g.dir text, g.dynam text { font-family: var(--font-score, "Newsreader", Georgia, serif); }',
  'g.mNum text, .na-meta, g.labelAbbr text { fill: var(--text-muted, #55607B); }',
  'g.mNum text { font-style: italic; font-size: 11px; }',
  'g.syl text { fill: currentColor; }',
  'g.dir text, g.dynam text { fill: currentColor; font-style: italic; }',
  '.na-barline { stroke: currentColor; stroke-width: 1; }',
  '.na-barline-heavy { stroke: currentColor; stroke-width: 2.5; }',
  '.na-overbar { stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; }',
  '.na-slash { stroke: currentColor; stroke-width: 1.25; stroke-linecap: round; }',
  '.na-slur, .na-hairpin { fill: none; stroke: currentColor; stroke-width: 1.1; stroke-linecap: round; }',
  '.na-volta { fill: none; stroke: currentColor; stroke-width: 1; }',
].join(" ");

/** Strips C0/DEL control bytes and XML/HTML-escapes untrusted text for SVG nodes and attributes. */
export function sanitizeSvgText(value: string): string {
  return String(value)
    .replace(CONTROL_CHAR_RE, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Validates finiteness and formats an SVG numeric coordinate cleanly (throws on NaN/Infinity). */
export function formatSafeCoord(value: number): string {
  if (!Number.isFinite(value)) {
    throw new EngraverError("ErrInvalidScoreInput", `Non-finite SVG coordinate: ${String(value)}`);
  }
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/** Allowlisted SVG builder guaranteeing escaped text/attributes and finite coordinates. */
class SvgSafeWriter {
  private readonly parts: string[] = [];

  private formatAttrs(attrs?: Readonly<Record<string, string | number>>): string {
    if (!attrs) return "";
    let out = "";
    for (const [k, v] of Object.entries(attrs)) {
      const rendered = typeof v === "number" ? formatSafeCoord(v) : sanitizeSvgText(v);
      out += ` ${k}="${rendered}"`;
    }
    return out;
  }

  private assertTag(tag: string): void {
    if (!ALLOWED_TAGS.has(tag)) throw new EngraverError("ErrInvalidScoreInput", `Disallowed SVG tag: ${tag}`);
  }

  openTag(tag: string, attrs?: Readonly<Record<string, string | number>>): void {
    this.assertTag(tag);
    this.parts.push(`<${tag}${this.formatAttrs(attrs)}>`);
  }

  closeTag(tag: string): void {
    this.assertTag(tag);
    this.parts.push(`</${tag}>`);
  }

  emptyTag(tag: string, attrs?: Readonly<Record<string, string | number>>): void {
    this.assertTag(tag);
    this.parts.push(`<${tag}${this.formatAttrs(attrs)}/>`);
  }

  textElement(tag: "text" | "title" | "style", text: string, attrs?: Readonly<Record<string, string | number>>): void {
    this.assertTag(tag);
    const body = tag === "style" ? text.replace(CONTROL_CHAR_RE, "") : sanitizeSvgText(text);
    this.parts.push(`<${tag}${this.formatAttrs(attrs)}>${body}</${tag}>`);
  }

  toString(): string { return this.parts.join(""); }
}

/** Specification certifying emitted SVG is offline-safe, XSS-clean, and free of non-finite coordinates. */
export class NotasiSvgSafetySpec implements Specification<string> {
  isSatisfiedBy(svgMarkup: string): boolean { return this.failureReasons(svgMarkup).length === 0; }

  failureReasons(svgMarkup: string): readonly string[] {
    const reasons: string[] = [];
    for (const [label, pattern] of FORBIDDEN_RAW_PATTERNS) {
      if (pattern.test(svgMarkup)) reasons.push(`SVG safety violation: ${label}`);
    }
    const tags = svgMarkup.match(/<[^>]+>/g) ?? [];
    for (const tag of tags) {
      for (const [label, pattern] of FORBIDDEN_TAG_PATTERNS) {
        if (pattern.test(tag)) reasons.push(`SVG safety violation: ${label}`);
      }
    }
    return reasons;
  }
}

const safetySpec = new NotasiSvgSafetySpec();

function drawBarline(w: SvgSafeWriter, x: number, y1: number, y2: number, style?: string): void {
  if (!style || style === "single") {
    w.emptyTag("line", { class: "na-barline", x1: x, y1, x2: x, y2 });
    return;
  }
  const midY = (y1 + y2) * 0.5;
  if (style === "double") {
    w.emptyTag("line", { class: "na-barline", x1: x - 3, y1, x2: x - 3, y2 });
    w.emptyTag("line", { class: "na-barline", x1: x, y1, x2: x, y2 });
  } else if (style === "final") {
    w.emptyTag("line", { class: "na-barline", x1: x - 4, y1, x2: x - 4, y2 });
    w.emptyTag("line", { class: "na-barline-heavy", x1: x - 0.5, y1, x2: x - 0.5, y2 });
  } else if (style === "repeat-start") {
    w.emptyTag("line", { class: "na-barline-heavy", x1: x + 0.5, y1, x2: x + 0.5, y2 });
    w.emptyTag("line", { class: "na-barline", x1: x + 4, y1, x2: x + 4, y2 });
    w.emptyTag("circle", { cx: x + 8, cy: midY - 4, r: 1.4, fill: "currentColor" });
    w.emptyTag("circle", { cx: x + 8, cy: midY + 4, r: 1.4, fill: "currentColor" });
  } else if (style === "repeat-end") {
    w.emptyTag("circle", { cx: x - 8, cy: midY - 4, r: 1.4, fill: "currentColor" });
    w.emptyTag("circle", { cx: x - 8, cy: midY + 4, r: 1.4, fill: "currentColor" });
    w.emptyTag("line", { class: "na-barline", x1: x - 4, y1, x2: x - 4, y2 });
    w.emptyTag("line", { class: "na-barline-heavy", x1: x - 0.5, y1, x2: x - 0.5, y2 });
  } else if (style === "repeat-both") {
    drawBarline(w, x, y1, y2, "repeat-end");
    drawBarline(w, x + 2, y1, y2, "repeat-start");
  }
}

function drawChromaticSlash(w: SvgSafeWriter, cx: number, cy: number, half: number, slash: ProjectedDigit["slash"]): void {
  if (slash === "none") return;
  const drawOne = (dx: number, rising: boolean): void => {
    w.emptyTag("line", {
      class: "na-slash",
      x1: cx - half + dx, y1: rising ? cy + half * 0.9 : cy - half * 0.9,
      x2: cx + half + dx, y2: rising ? cy - half * 0.9 : cy + half * 0.9,
    });
  };
  if (slash === "raised") drawOne(0, true);
  else if (slash === "lowered") drawOne(0, false);
  else if (slash === "double-raised") { drawOne(-1.5, true); drawOne(1.5, true); }
  else { drawOne(-1.5, false); drawOne(1.5, false); }
}

function drawDigit(w: SvgSafeWriter, d: ProjectedDigit, cx: number, midY: number, fontPx: number): void {
  const baselineY = midY + fontPx * 0.35;
  w.textElement("text", String(d.degree), { class: "na-digit", x: cx, y: baselineY, "font-size": fontPx, "text-anchor": "middle" });
  drawChromaticSlash(w, cx, midY, fontPx * 0.42, d.slash);
  const dotR = Math.max(1.2, fontPx * 0.1);
  if (d.octaveOffset > 0) {
    const count = Math.min(2, d.octaveOffset);
    for (let k = 0; k < count; k++) w.emptyTag("circle", { cx, cy: midY - fontPx * 0.62 - k * 4, r: dotR, fill: "currentColor" });
  } else if (d.octaveOffset < 0) {
    const count = Math.min(2, -d.octaveOffset);
    for (let k = 0; k < count; k++) w.emptyTag("circle", { cx, cy: midY + fontPx * 0.62 + k * 4, r: dotR, fill: "currentColor" });
  }
}

function drawSlot(w: SvgSafeWriter, slot: LaidOutSlot, fontPx: number, isGrace: boolean): void {
  const effFont = isGrace ? Math.max(9, Math.round(fontPx * 0.72)) : fontPx;
  const baselineY = slot.y + effFont * 0.35;
  if (slot.kind === "rest") {
    w.textElement("text", "0", { class: "na-rest", x: slot.x, y: baselineY, "font-size": effFont, "text-anchor": "middle" });
    return;
  }
  if (slot.kind === "sustain") {
    w.textElement("text", ".", { class: "na-sustain", x: slot.x, y: baselineY, "font-size": effFont, "text-anchor": "middle" });
    return;
  }
  if (slot.digits.length === 1) {
    drawDigit(w, slot.digits[0]!, slot.x, slot.y, effFont);
    return;
  }
  const stepY = effFont * 1.15;
  for (let i = 0; i < slot.digits.length; i++) {
    drawDigit(w, slot.digits[i]!, slot.x, slot.y + i * stepY, effFont);
  }
}

function drawEventMarks(w: SvgSafeWriter, ev: LaidOutEvent, fontPx: number): void {
  const topY = ev.bbox.y - 3;
  if (ev.event.fermata) {
    w.emptyTag("path", { d: `M ${formatSafeCoord(ev.anchorX - 5)} ${formatSafeCoord(topY)} A 5 4 0 0 1 ${formatSafeCoord(ev.anchorX + 5)} ${formatSafeCoord(topY)}`, fill: "none", stroke: "currentColor", "stroke-width": 1 });
    w.emptyTag("circle", { cx: ev.anchorX, cy: topY - 1.5, r: 1, fill: "currentColor" });
  }
  if (ev.event.articulations?.includes("staccato")) {
    w.emptyTag("circle", { cx: ev.anchorX, cy: ev.bbox.y + ev.bbox.height + 3, r: 1.2, fill: "currentColor" });
  }
  if (ev.event.articulations?.includes("accent")) {
    w.textElement("text", ">", { class: "na-digit", x: ev.anchorX, y: topY - 1, "font-size": Math.max(9, fontPx - 4), "text-anchor": "middle" });
  }
  if (ev.event.ornaments?.includes("trill")) {
    w.textElement("text", "tr", { x: ev.anchorX, y: topY - 3, "font-size": 9, "text-anchor": "middle", fill: "currentColor" });
  }
}

function drawMeasureContent(
  w: SvgSafeWriter, m: LaidOutMeasure, isFirstInSystem: boolean, layout: NotasiLayoutDocument
): void {
  w.openTag("g", { class: "measure", id: m.measureId, "data-n": m.measureNumber });
  if (m.mNumBBox) {
    w.openTag("g", { class: "mNum" });
    w.textElement("text", String(m.measureNumber), { x: m.mNumBBox.x, y: m.mNumBBox.y + 11 });
    w.closeTag("g");
  }
  if (m.volta) {
    const label = m.volta.text ?? `${m.volta.numbers.join(",")}.`;
    const vy = m.staffTop - 16;
    w.openTag("g", { class: "voltaBracket" });
    w.emptyTag("path", { class: "na-volta", d: `M ${formatSafeCoord(m.bbox.x + 2)} ${formatSafeCoord(vy + 8)} L ${formatSafeCoord(m.bbox.x + 2)} ${formatSafeCoord(vy)} L ${formatSafeCoord(m.bbox.x + m.bbox.width - 2)} ${formatSafeCoord(vy)}` });
    w.textElement("text", label, { x: m.bbox.x + 6, y: vy + 10, "font-size": 10 });
    w.closeTag("g");
  }
  if (m.keyChangeLabel) {
    w.textElement("text", m.keyChangeLabel, { class: "na-key", x: m.contentStartX, y: m.staffTop - 6, "font-size": 10 });
  }
  if (isFirstInSystem || m.barlineLeft) drawBarline(w, m.bbox.x, m.staffTop - 2, m.staffBottom + 2, m.barlineLeft);
  drawBarline(w, m.bbox.x + m.bbox.width, m.staffTop - 2, m.staffBottom + 2, m.barlineRight);

  for (const sm of m.staves) {
    w.openTag("g", { class: "staff", "data-n": sm.staffN });
    const byLayer = new Map<number, LaidOutEvent[]>();
    for (const ev of sm.events) {
      const list = byLayer.get(ev.layerN) ?? [];
      list.push(ev); byLayer.set(ev.layerN, list);
    }
    for (const [layerN, evs] of byLayer.entries()) {
      w.openTag("g", { class: "layer", "data-n": layerN });
      for (const ev of evs) {
        const cls = ev.event.kind === "rest" ? "rest" : ev.event.kind === "chord" ? "note chord" : "note";
        w.openTag("g", { class: cls, id: ev.event.eventId });
        drawSlot(w, ev.primarySlot, layout.digitFontPx, ev.event.isGrace);
        if (ev.event.kind !== "rest") drawEventMarks(w, ev, layout.digitFontPx);
        w.closeTag("g");
        for (const sus of ev.sustainSlots) drawSlot(w, sus, layout.digitFontPx, false);
        for (const lyr of ev.lyricPositions) {
          w.openTag("g", { class: "syl" });
          w.textElement("text", lyr.text, { x: lyr.x, y: lyr.y, "font-size": layout.lyricFontPx, "text-anchor": "middle" });
          w.closeTag("g");
        }
      }
      w.closeTag("g");
    }
    for (const ob of sm.overbars) {
      w.emptyTag("line", { class: "na-overbar", x1: ob.x1, y1: ob.y, x2: ob.x2, y2: ob.y });
    }
    w.closeTag("g");
  }
  w.closeTag("g");
}

function drawSystemSpans(
  w: SvgSafeWriter, sys: LaidOutSystem, layout: NotasiLayoutDocument,
  eventPosById: ReadonlyMap<string, LaidOutEvent>, orderById: ReadonlyMap<string, number>
): void {
  const sysEventIds = new Set<string>();
  let minOrder = Infinity; let maxOrder = -Infinity;
  for (const m of sys.measures) {
    for (const sm of m.staves) {
      for (const ev of sm.events) {
        sysEventIds.add(ev.event.eventId);
        const o = orderById.get(ev.event.eventId);
        if (o !== undefined) { minOrder = Math.min(minOrder, o); maxOrder = Math.max(maxOrder, o); }
      }
    }
  }
  const sysLeft = sys.bbox.x; const sysRight = sys.bbox.x + sys.bbox.width;
  const staffByN = new Map(sys.staves.map((st) => [st.staffN, st]));

  for (const dyn of layout.spans.dynamics) {
    if (!sysEventIds.has(dyn.startEventId)) continue;
    const ev = eventPosById.get(dyn.startEventId)!;
    w.openTag("g", { class: "dynam", id: dyn.spanId, "data-staff": dyn.staffN });
    w.textElement("text", dyn.level, { x: ev.anchorX, y: ev.staffTop - 10, "font-size": 11, "text-anchor": "middle" });
    w.closeTag("g");
  }
  for (const dir of layout.spans.directions) {
    if (!sysEventIds.has(dir.startEventId)) continue;
    const ev = eventPosById.get(dir.startEventId)!;
    const dy = dir.placement === "above" ? ev.staffTop - 12 : ev.staffBottom + 14;
    w.openTag("g", { class: "dir", id: dir.spanId, "data-staff": dir.staffN });
    w.textElement("text", dir.text, { x: ev.anchorX, y: dy, "font-size": 10 });
    w.closeTag("g");
  }
  for (const slur of layout.spans.slurs) {
    const o1 = orderById.get(slur.startEventId); const o2 = orderById.get(slur.endEventId);
    const inStart = sysEventIds.has(slur.startEventId); const inEnd = sysEventIds.has(slur.endEventId);
    if (!inStart && !inEnd && !(o1 !== undefined && o2 !== undefined && o1 <= minOrder && o2 >= maxOrder)) continue;
    const st = staffByN.get(slur.staffN);
    if (!st) continue;
    const x1 = inStart ? eventPosById.get(slur.startEventId)!.anchorX : sysLeft + 4;
    const x2 = inEnd ? eventPosById.get(slur.endEventId)!.anchorX : sysRight - 4;
    const y = st.staffTop - 4;
    const cx = (x1 + x2) * 0.5;
    w.openTag("g", { class: "slur", id: slur.spanId, "data-staff": slur.staffN });
    w.emptyTag("path", { class: "na-slur", d: `M ${formatSafeCoord(x1)} ${formatSafeCoord(y)} Q ${formatSafeCoord(cx)} ${formatSafeCoord(y - 9)} ${formatSafeCoord(x2)} ${formatSafeCoord(y)}` });
    w.closeTag("g");
  }
  for (const hp of layout.spans.hairpins) {
    const o1 = orderById.get(hp.startEventId); const o2 = orderById.get(hp.endEventId);
    const inStart = sysEventIds.has(hp.startEventId); const inEnd = sysEventIds.has(hp.endEventId);
    if (!inStart && !inEnd && !(o1 !== undefined && o2 !== undefined && o1 <= minOrder && o2 >= maxOrder)) continue;
    const st = staffByN.get(hp.staffN);
    if (!st) continue;
    const x1 = inStart ? eventPosById.get(hp.startEventId)!.anchorX : sysLeft + 4;
    const x2 = inEnd ? eventPosById.get(hp.endEventId)!.anchorX : sysRight - 4;
    const y = st.staffTop - 10;
    const d = hp.direction === "cresc"
      ? `M ${formatSafeCoord(x2)} ${formatSafeCoord(y - 3)} L ${formatSafeCoord(x1)} ${formatSafeCoord(y)} L ${formatSafeCoord(x2)} ${formatSafeCoord(y + 3)}`
      : `M ${formatSafeCoord(x1)} ${formatSafeCoord(y - 3)} L ${formatSafeCoord(x2)} ${formatSafeCoord(y)} L ${formatSafeCoord(x1)} ${formatSafeCoord(y + 3)}`;
    w.openTag("g", { class: "hairpin", id: hp.spanId, "data-staff": hp.staffN });
    w.emptyTag("path", { class: "na-hairpin", d });
    w.closeTag("g");
  }
}

function collectPageGeometry(page: LaidOutPage): {
  events: RawEventGeometry[]; measures: RawMeasureGeometry[]; staves: RawStaffGeometry[]; systems: RawSystemGeometry[];
} {
  const events: RawEventGeometry[] = [];
  const measures: RawMeasureGeometry[] = [];
  const staves: RawStaffGeometry[] = [];
  const systems: RawSystemGeometry[] = [];
  for (const sys of page.systems) {
    systems.push({ systemIndex: sys.systemIndex, bbox: sys.bbox, firstMeasureId: sys.firstMeasureId, lastMeasureId: sys.lastMeasureId });
    for (const st of sys.staves) {
      staves.push({ staffN: st.staffN, systemIndex: sys.systemIndex, staffTop: st.staffTop, staffBottom: st.staffBottom, leftX: st.leftX, rightX: st.rightX });
    }
    for (const m of sys.measures) {
      measures.push({ measureId: m.measureId, systemIndex: m.systemIndex, bbox: m.bbox, contentStartX: m.contentStartX, contentEndX: m.contentEndX, mNumBBox: m.mNumBBox, staffTop: m.staffTop, staffBottom: m.staffBottom });
      for (const sm of m.staves) {
        for (const ev of sm.events) {
          events.push({ eventId: ev.event.eventId, measureId: ev.measureId, staffN: ev.staffN, layerN: ev.layerN, systemIndex: ev.systemIndex, bbox: ev.bbox, anchorX: ev.anchorX, noteheadCenterY: ev.noteheadCenterY, staffTop: ev.staffTop, staffBottom: ev.staffBottom });
        }
      }
    }
  }
  return { events, measures, staves, systems };
}

/** Pure offline Spotlight-safe SVG serializer converting NotasiLayoutDocument into RawPageGeometry[]. */
export function renderNotasiAngkaPages(layout: NotasiLayoutDocument): readonly RawPageGeometry[] {
  const eventPosById = new Map<string, LaidOutEvent>();
  const orderById = new Map<string, number>();
  let order = 0;
  for (const page of layout.pages) {
    for (const sys of page.systems) {
      for (const m of sys.measures) {
        for (const sm of m.staves) {
          for (const ev of sm.events) { eventPosById.set(ev.event.eventId, ev); orderById.set(ev.event.eventId, order++); }
        }
      }
    }
  }
  const titleText = layout.composer ? `${layout.title} — ${layout.composer}` : layout.title;
  return layout.pages.map((page): RawPageGeometry => {
    const viewBox = `0 0 ${formatSafeCoord(page.width)} ${formatSafeCoord(page.height)}`;
    const w = new SvgSafeWriter();
    w.openTag("svg", { viewBox, width: page.width, height: page.height, "data-lens": "notasi-angka" });
    w.textElement("title", titleText);
    w.textElement("style", EMBEDDED_STYLE);
    if (page.headerStrip) {
      w.openTag("g", { class: "na-header" });
      w.textElement("text", page.headerStrip.keyLabel, { class: "na-key", x: page.headerStrip.leftX, y: page.headerStrip.y, "font-size": 13, "font-weight": 600 });
      w.textElement("text", page.headerStrip.metaLabel, { class: "na-meta", x: page.headerStrip.rightX, y: page.headerStrip.y, "font-size": 11.5, "text-anchor": "end" });
      w.closeTag("g");
    }
    for (const sys of page.systems) {
      w.openTag("g", { class: "system", "data-system": sys.systemIndex });
      for (const st of sys.staves) {
        w.openTag("g", { class: "labelAbbr", "data-staff": st.staffN });
        w.textElement("text", st.shortName, { x: st.labelX, y: st.labelY, "font-size": 11, "text-anchor": "end" });
        w.closeTag("g");
      }
      sys.measures.forEach((m, idx) => drawMeasureContent(w, m, idx === 0, layout));
      drawSystemSpans(w, sys, layout, eventPosById, orderById);
      w.closeTag("g");
    }
    w.closeTag("svg");
    const svgMarkup = w.toString();
    const safetyErrors = safetySpec.failureReasons(svgMarkup);
    if (safetyErrors.length > 0) throw new EngraverError("ErrInvalidScoreInput", safetyErrors.join("; "), { reasons: safetyErrors });
    const geom = collectPageGeometry(page);
    return { pageIndex: page.pageIndex, viewBox, width: page.width, height: page.height, svgMarkup, systemCount: page.systems.length, ...geom };
  });
}
