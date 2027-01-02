import type { Command } from "../../contracts/commands";
import { Rational } from "../../contracts/rational";
import type {
  BarlineStyle, ClefKind, EventDTO, KeySignature, LyricDTO, MeasureMetaDTO,
  PartDTO, PartRole, Pitch, ScoreDTO, SpanDTO, SyllabicKind, TimeSignature, TupletMetaDTO,
} from "../../contracts/score";
import { MovableDoScale, type ChromaticSlash } from "./notasiAngkaProjection";
import type { Specification } from "./ports";
import { validateEngraverInput } from "./validate";

export type NotasiParseErrorCode =
  | "ErrInputLimitExceeded" | "ErrSyntax" | "ErrInvalidHeader" | "ErrUnknownPart"
  | "ErrMeasureCapacity" | "ErrPitchRange" | "ErrBeamDepth" | "ErrScoreValidation";

export interface NotasiParseError {
  readonly code: NotasiParseErrorCode; readonly line: number; readonly column: number; readonly message: string;
}

export type ParseNotasiAngkaResult =
  | { readonly ok: true; readonly score: ScoreDTO; readonly commands: readonly Command[] }
  | { readonly ok: false; readonly errors: readonly NotasiParseError[] };

const MAX_CHARS = 65_536; const MAX_LINES = 2_000; const MAX_PARTS = 12;
const MAX_MEASURES = 256; const MAX_EVENTS_PER_BAR = 64; const MAX_TOTAL_EVENTS = 8_192;
const MAX_BEAM_DEPTH = 3; const MAX_VERSES = 4;

const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype", "toString", "valueOf"]);
const VALID_BEAT_TYPES = new Set([1, 2, 4, 8, 16, 32]);
const BARLINE_SET = new Set(["|", "||", "|:", ":|", ":|:", ":||:"]);

interface PartTagMeta { readonly name: string; readonly shortName: string; readonly role: PartRole; readonly clef: ClefKind; }

function buildPartTagMap(): Map<string, PartTagMeta> {
  const rows: readonly [string, string, PartRole, ClefKind][] = [
    ["S", "Soprano", "soprano", "treble"], ["S1", "Soprano 1", "soprano", "treble"], ["S2", "Soprano 2", "soprano", "treble"],
    ["A", "Alto", "alto", "treble"], ["A1", "Alto 1", "alto", "treble"], ["A2", "Alto 2", "alto", "treble"],
    ["T", "Tenor", "tenor", "treble-8vb"], ["T1", "Tenor 1", "tenor", "treble-8vb"], ["T2", "Tenor 2", "tenor", "treble-8vb"],
    ["B", "Bass", "bass", "bass"], ["B1", "Bass 1", "bass", "bass"], ["B2", "Bass 2", "bass", "bass"],
    ["M", "Melody", "melody", "treble"],
  ];
  const map = new Map<string, PartTagMeta>(rows.map(([t, name, role, clef]) => [t, { name, shortName: t, role, clef }]));
  for (let k = 1; k <= 12; k++) {
    map.set(`V${k}`, { name: `Voice ${k}`, shortName: `V${k}`, role: "melody", clef: "treble" });
    map.set(`P${k}`, { name: `Part ${k}`, shortName: `P${k}`, role: "melody", clef: "treble" });
  }
  return map;
}

const PART_TAGS = buildPartTagMap();

/** Pre-parse linear-time bounds guard enforcing character and line limits. */
export class NotasiInputBoundsSpec implements Specification<string> {
  isSatisfiedBy(input: string): boolean { return this.failureReasons(input).length === 0; }

  failureReasons(input: string): readonly string[] {
    if (typeof input !== "string") return ["Input must be a string"];
    if (input.length > MAX_CHARS) return [`Input length ${input.length} exceeds ${MAX_CHARS} characters`];
    let lines = input.length === 0 ? 0 : 1;
    for (let i = 0; i < input.length; i++) {
      if (input.charCodeAt(i) === 10 && ++lines > MAX_LINES) return [`Input exceeds ${MAX_LINES} lines`];
    }
    return [];
  }
}

type BarTokenValue = "single" | BarlineStyle;
type Token =
  | { readonly kind: "bar"; readonly value: BarTokenValue; readonly line: number; readonly col: number }
  | { readonly kind: "lparen" | "rparen" | "lbrace" | "rbrace" | "rest" | "sustain"; readonly line: number; readonly col: number }
  | { readonly kind: "note"; readonly degree: 1 | 2 | 3 | 4 | 5 | 6 | 7; readonly slash: ChromaticSlash; readonly octaveOffset: number; readonly line: number; readonly col: number };

const PUNCT_KIND = new Map<string, "lparen" | "rparen" | "lbrace" | "rbrace" | "rest" | "sustain">([
  ["(", "lparen"], [")", "rparen"], ["{", "lbrace"], ["}", "rbrace"], ["0", "rest"], [".", "sustain"],
]);

/** Single-pass O(n) character tokenizer with exact line/column tracking and zero regexes. */
class NotasiLineScanner {
  static scan(text: string, line: number, startCol: number, errors: NotasiParseError[]): Token[] {
    const tokens: Token[] = [];
    let i = 0;
    while (i < text.length) {
      const ch = text[i]!;
      const col = startCol + i;
      if (ch === " " || ch === "\t" || ch === "\r") { i += 1; continue; }
      const bar = NotasiLineScanner.tryBar(text, i);
      if (bar) { tokens.push({ kind: "bar", value: bar.value, line, col }); i += bar.len; continue; }
      const punct = PUNCT_KIND.get(ch);
      if (punct) { tokens.push({ kind: punct, line, col }); i += 1; continue; }
      if (ch >= "1" && ch <= "7") {
        const res = NotasiLineScanner.readNote(text, i, line, col, errors);
        if (res.token) tokens.push(res.token);
        i = res.nextIdx;
        continue;
      }
      errors.push({ code: "ErrSyntax", line, column: col, message: `Unexpected character '${ch}'` });
      i += 1;
    }
    return tokens;
  }

  private static tryBar(text: string, i: number): { value: BarTokenValue; len: number } | null {
    if (text.startsWith(":||:", i)) return { value: "repeat-both", len: 4 };
    if (text.startsWith(":|:", i)) return { value: "repeat-both", len: 3 };
    if (text.startsWith("|:", i)) return { value: "repeat-start", len: 2 };
    if (text.startsWith(":|", i)) return { value: "repeat-end", len: 2 };
    if (text.startsWith("||", i)) return { value: "double", len: 2 };
    return text[i] === "|" ? { value: "single", len: 1 } : null;
  }

  private static readNote(text: string, i: number, line: number, col: number, errors: NotasiParseError[]) {
    const degree = Number(text[i]!) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
    let idx = i + 1; let slash: ChromaticSlash = "none";
    if (text.startsWith("//", idx)) { slash = "double-raised"; idx += 2; }
    else if (text.startsWith("\\\\", idx)) { slash = "double-lowered"; idx += 2; }
    else if (text[idx] === "/") { slash = "raised"; idx += 1; }
    else if (text[idx] === "\\") { slash = "lowered"; idx += 1; }
    let up = 0; let down = 0;
    while (idx < text.length && (text[idx] === "'" || text[idx] === ",")) { if (text[idx++] === "'") up += 1; else down += 1; }
    if (up > 0 && down > 0) {
      errors.push({ code: "ErrSyntax", line, column: col, message: "Cannot mix upper and lower octave marks" });
      return { token: null as Token | null, nextIdx: idx };
    }
    return { token: { kind: "note", degree, slash, octaveOffset: up - down, line, col } as Token, nextIdx: idx };
  }
}

interface ParsedLyricEntry { readonly verse: 1 | 2 | 3 | 4; readonly text: string; readonly syllabic: SyllabicKind; }
interface ParsedEventDraft {
  readonly eventId: string; readonly kind: "note" | "rest"; readonly offset: Rational;
  duration: Rational; readonly pitch?: Pitch; readonly isTiedContinuation: boolean;
  readonly tuplet?: TupletMetaDTO; readonly lyrics: ParsedLyricEntry[];
}
interface ParsedMeasureDraft { readonly events: ParsedEventDraft[]; barlineLeft?: BarlineStyle; barlineRight?: BarlineStyle; }
interface PendingSpan { readonly kind: "tie" | "slur"; readonly partTag: string; readonly startEventId: string; readonly endEventId: string; }
interface PartDraft {
  readonly tag: string; readonly meta: PartTagMeta; readonly measures: ParsedMeasureDraft[];
  activeSlur: { startEventId: string | null; endEventId: string | null } | null;
}
class IdMinter { nextId = 1; mint(prefix: string): string { return `${prefix}_${this.nextId++}`; } }

type GroupNode =
  | { readonly kind: "atom"; readonly token: Token }
  | { readonly kind: "group"; readonly items: GroupNode[] };

interface FlatAtom { readonly token: Token; readonly dur: Rational; readonly tuplet?: TupletMetaDTO; }

function flattenGroup(node: GroupNode, dur: Rational, minter: IdMinter, out: FlatAtom[]): void {
  if (node.kind === "atom") { out.push({ token: node.token, dur }); return; }
  const k = node.items.length;
  const childDur = dur.div(Rational.of(k, 1));
  const written = dur.div(Rational.of(2, 1));
  const isTriplet = k === 3 && written.isDyadic() && node.items.every((it) => it.kind === "atom" && it.token.kind !== "sustain");
  const groupId = isTriplet ? minter.mint("tup") : undefined;
  for (const item of node.items) {
    if (groupId && item.kind === "atom") {
      out.push({ token: item.token, dur: childDur, tuplet: { groupId, actualNotes: 3, normalNotes: 2, writtenDuration: written.toFractionDTO() } });
    } else {
      flattenGroup(item, childDur, minter, out);
    }
  }
}

function parseLyricLine(rawVal: string, verse: 1 | 2 | 3 | 4): ParsedLyricEntry[] {
  const entries: ParsedLyricEntry[] = [];
  let inHyphen = false;
  for (const tok of rawVal.split(/\s+/)) {
    if (!tok || BARLINE_SET.has(tok)) continue;
    if (tok === "_") { entries.push({ verse, text: "_", syllabic: "single" }); inHyphen = false; continue; }
    const startsDash = tok.startsWith("-") && tok.length > 1;
    const endsDash = tok.endsWith("-") && tok.length > 1;
    const text = tok.slice(startsDash ? 1 : 0, endsDash ? -1 : tok.length);
    const cont = inHyphen || startsDash;
    entries.push({ verse, text, syllabic: cont && endsDash ? "middle" : cont ? "end" : endsDash ? "begin" : "single" });
    inHyphen = endsDash;
  }
  return entries;
}

function parseLyricKey(key: string, line: number, errors: NotasiParseError[]): { verse: 1 | 2 | 3 | 4; targetTag: string | null } | null {
  let idx = 1;
  while (idx < key.length && key[idx]! >= "0" && key[idx]! <= "9") idx += 1;
  const verseNum = idx === 1 ? 1 : Number(key.slice(1, idx));
  if (verseNum < 1 || verseNum > MAX_VERSES) {
    errors.push({ code: "ErrInvalidHeader", line, column: 1, message: `Lyric verse ${verseNum} outside 1..${MAX_VERSES}` });
    return null;
  }
  if (idx === key.length) return { verse: verseNum as 1 | 2 | 3 | 4, targetTag: null };
  if (key[idx] === "(" && key.endsWith(")")) {
    const tag = key.slice(idx + 1, -1).trim();
    if (RESERVED_KEYS.has(tag) || !PART_TAGS.has(tag)) {
      errors.push({ code: "ErrUnknownPart", line, column: idx + 2, message: `Unknown lyric target part '${tag}'` });
      return null;
    }
    return { verse: verseNum as 1 | 2 | 3 | 4, targetTag: tag };
  }
  errors.push({ code: "ErrInvalidHeader", line, column: 1, message: `Invalid lyric header '${key}'` });
  return null;
}

/** Deterministic canonical ScoreDTO + Command[] builder for parsed notasi angka text. */
class NotasiScoreBuilder {
  private readonly minter = new IdMinter();
  private readonly parts = new Map<string, PartDraft>();
  private readonly partOrder: string[] = [];
  private readonly pendingSpans: PendingSpan[] = [];
  private readonly pendingLyrics: { targetTag: string | null; entries: ParsedLyricEntry[] }[] = [];
  private title = ""; private composer = "";
  private scale = MovableDoScale.fromKeySignature({ fifths: 0, mode: "major" });
  private timeSig: TimeSignature = { beats: 4, beatType: 4 };
  private tempoBpm: number | null = null; private totalEvents = 0;

  setHeader(key: string, val: string, line: number, errors: NotasiParseError[]): void {
    if (key === "title") { this.title = val; return; }
    if (key === "composer") { this.composer = val; return; }
    if (key === "time") {
      const parts = val.split("/");
      const beats = parts.length === 2 ? Number(parts[0]) : NaN;
      const beatType = parts.length === 2 ? Number(parts[1]) : NaN;
      if (!Number.isInteger(beats) || beats < 1 || !Number.isInteger(beatType) || !VALID_BEAT_TYPES.has(beatType)) {
        errors.push({ code: "ErrInvalidHeader", line, column: 1, message: `Invalid time signature '${val}'` }); return;
      }
      this.timeSig = { beats, beatType }; return;
    }
    const bpm = Number(val);
    if (!Number.isFinite(bpm) || bpm <= 0 || bpm > 400) {
      errors.push({ code: "ErrInvalidHeader", line, column: 1, message: `Invalid tempo '${val}'` }); return;
    }
    this.tempoBpm = bpm;
  }

  setDoKey(raw: string, line: number, errors: NotasiParseError[]): void {
    const parsed = MovableDoScale.parseDoHeader(raw);
    if (!parsed) { errors.push({ code: "ErrInvalidHeader", line, column: 1, message: `Invalid key header '${raw}'` }); return; }
    this.scale = parsed;
  }

  addLyric(key: string, val: string, line: number, errors: NotasiParseError[]): void {
    const pk = parseLyricKey(key, line, errors);
    if (pk) this.pendingLyrics.push({ targetTag: pk.targetTag, entries: parseLyricLine(val, pk.verse) });
  }

  addPartLine(tag: string, tokens: readonly Token[], line: number, errors: NotasiParseError[]): void {
    let draft = this.parts.get(tag);
    if (!draft) {
      if (this.partOrder.length >= MAX_PARTS) {
        errors.push({ code: "ErrInputLimitExceeded", line, column: 1, message: `Exceeds max ${MAX_PARTS} parts` });
        return;
      }
      draft = { tag, meta: PART_TAGS.get(tag)!, measures: [], activeSlur: null };
      this.parts.set(tag, draft);
      this.partOrder.push(tag);
    }
    this.parsePartTokens(draft, tokens, line, errors);
  }

  private parsePartTokens(draft: PartDraft, tokens: readonly Token[], line: number, errors: NotasiParseError[]): void {
    let pendingLeftBar: BarlineStyle | undefined;
    let stack: GroupNode[][] = [[]];
    let slurDepth = draft.activeSlur ? 1 : 0;
    const flushMeasure = (rightBar: BarTokenValue | undefined, barLine: number, barCol: number): void => {
      if (stack.length > 1) { errors.push({ code: "ErrSyntax", line: barLine, column: barCol, message: "Unclosed '(' before barline" }); stack = [[]]; return; }
      const rootItems = stack[0]!;
      if (rootItems.length === 0) {
        if (rightBar === "repeat-start") pendingLeftBar = "repeat-start";
        else if (rightBar && rightBar !== "single" && draft.measures.length > 0) draft.measures[draft.measures.length - 1]!.barlineRight = rightBar;
        return;
      }
      if (draft.measures.length >= MAX_MEASURES) { errors.push({ code: "ErrInputLimitExceeded", line: barLine, column: barCol, message: `Exceeds max ${MAX_MEASURES} measures` }); stack = [[]]; return; }
      const md = this.buildMeasure(draft, rootItems, line, barCol, errors);
      if (pendingLeftBar) { md.barlineLeft = pendingLeftBar; pendingLeftBar = undefined; }
      if (rightBar === "repeat-start") pendingLeftBar = "repeat-start";
      else if (rightBar && rightBar !== "single") md.barlineRight = rightBar;
      draft.measures.push(md); stack = [[]];
    };
    for (const tok of tokens) {
      if (tok.kind === "bar") { flushMeasure(tok.value, tok.line, tok.col); continue; }
      if (tok.kind === "lparen") {
        if (stack.length > MAX_BEAM_DEPTH) { errors.push({ code: "ErrBeamDepth", line: tok.line, column: tok.col, message: `Subdivision depth exceeds ${MAX_BEAM_DEPTH}` }); return; }
        stack.push([]); continue;
      }
      if (tok.kind === "rparen") {
        if (stack.length <= 1) { errors.push({ code: "ErrSyntax", line: tok.line, column: tok.col, message: "Unmatched ')'" }); continue; }
        const items = stack.pop()!;
        if (items.length === 0) { errors.push({ code: "ErrSyntax", line: tok.line, column: tok.col, message: "Empty subdivision '()'" }); continue; }
        stack[stack.length - 1]!.push({ kind: "group", items }); continue;
      }
      if (tok.kind === "lbrace") {
        if (slurDepth > 0) { errors.push({ code: "ErrSyntax", line: tok.line, column: tok.col, message: "Nested '{' slur not allowed" }); continue; }
        slurDepth = 1;
      } else if (tok.kind === "rbrace") {
        if (slurDepth === 0) { errors.push({ code: "ErrSyntax", line: tok.line, column: tok.col, message: "Unmatched '}'" }); continue; }
        slurDepth = 0;
      }
      stack[stack.length - 1]!.push({ kind: "atom", token: tok });
    }
    if (stack.length > 1) { errors.push({ code: "ErrSyntax", line, column: 1, message: "Unmatched '(' at end of line" }); return; }
    if (stack[0]!.length > 0) flushMeasure(undefined, line, 1);
    if (slurDepth > 0 || draft.activeSlur !== null) { errors.push({ code: "ErrSyntax", line, column: 1, message: "Unclosed '{' slur" }); draft.activeSlur = null; }
  }

  private buildMeasure(draft: PartDraft, items: GroupNode[], line: number, col: number, errors: NotasiParseError[]): ParsedMeasureDraft {
    const beatUnit = Rational.of(1, this.timeSig.beatType);
    const fullCap = Rational.of(this.timeSig.beats, this.timeSig.beatType);
    const flat: FlatAtom[] = [];
    for (const node of items) {
      if (node.kind === "atom" && (node.token.kind === "lbrace" || node.token.kind === "rbrace")) flat.push({ token: node.token, dur: Rational.ZERO });
      else flattenGroup(node, beatUnit, this.minter, flat);
    }

    const events: ParsedEventDraft[] = [];
    let sum = Rational.ZERO;
    let rawCount = 0;
    const prevMeasure = draft.measures[draft.measures.length - 1];
    const prevLast = prevMeasure?.events[prevMeasure.events.length - 1];

    for (const item of flat) {
      const tok = item.token;
      if (tok.kind === "lbrace") { draft.activeSlur = { startEventId: null, endEventId: null }; continue; }
      if (tok.kind === "rbrace") {
        const s = draft.activeSlur; draft.activeSlur = null;
        if (!s?.startEventId || !s.endEventId) errors.push({ code: "ErrSyntax", line: tok.line, column: tok.col, message: "Empty slur '{}'" });
        else this.pendingSpans.push({ kind: "slur", partTag: draft.tag, startEventId: s.startEventId, endEventId: s.endEventId });
        continue;
      }
      rawCount += 1;
      if (tok.kind === "sustain") {
        if (events.length === 0) {
          if (!prevLast || prevLast.kind !== "note" || !prevLast.pitch) {
            errors.push({ code: "ErrSyntax", line: tok.line, column: tok.col, message: "No preceding note to sustain or tie" });
            continue;
          }
          const eventId = this.minter.mint("e");
          events.push({ eventId, kind: "note", offset: sum, duration: item.dur, pitch: prevLast.pitch, isTiedContinuation: true, lyrics: [] });
          this.pendingSpans.push({ kind: "tie", partTag: draft.tag, startEventId: prevLast.eventId, endEventId: eventId });
          this.totalEvents += 1;
        } else {
          const prev = events[events.length - 1]!;
          if (prev.kind !== "note") { errors.push({ code: "ErrSyntax", line: tok.line, column: tok.col, message: "Cannot sustain a rest" }); continue; }
          prev.duration = prev.duration.add(item.dur);
        }
      } else if (tok.kind === "rest") {
        events.push({ eventId: this.minter.mint("e"), kind: "rest", offset: sum, duration: item.dur, isTiedContinuation: false, ...(item.tuplet ? { tuplet: item.tuplet } : {}), lyrics: [] });
        this.totalEvents += 1;
      } else if (tok.kind === "note") {
        const pitch = this.scale.toPitch({ degree: tok.degree, octaveOffset: tok.octaveOffset, slash: tok.slash });
        if (!pitch) {
          errors.push({ code: "ErrPitchRange", line: tok.line, column: tok.col, message: "Note pitch outside MIDI 21..108 (A0..C8)" });
          sum = sum.add(item.dur); continue;
        }
        const eventId = this.minter.mint("e");
        events.push({ eventId, kind: "note", offset: sum, duration: item.dur, pitch, isTiedContinuation: false, ...(item.tuplet ? { tuplet: item.tuplet } : {}), lyrics: [] });
        if (draft.activeSlur) { draft.activeSlur.startEventId ??= eventId; draft.activeSlur.endEventId = eventId; }
        this.totalEvents += 1;
      }
      sum = sum.add(item.dur);
    }

    if (events.length > MAX_EVENTS_PER_BAR || rawCount > MAX_EVENTS_PER_BAR) errors.push({ code: "ErrInputLimitExceeded", line, column: col, message: `Bar exceeds ${MAX_EVENTS_PER_BAR} events` });
    if (this.totalEvents > MAX_TOTAL_EVENTS) errors.push({ code: "ErrInputLimitExceeded", line, column: col, message: `Score exceeds ${MAX_TOTAL_EVENTS} events` });
    if (!sum.equals(fullCap)) errors.push({ code: "ErrMeasureCapacity", line, column: col, message: `Measure duration ${sum.toDisplayString()} !== ${fullCap.toDisplayString()}` });
    return { events };
  }

  build(errors: NotasiParseError[]): ParseNotasiAngkaResult {
    if (errors.length > 0) return { ok: false, errors };
    if (this.partOrder.length === 0) return { ok: false, errors: [{ code: "ErrSyntax", line: 1, column: 1, message: "No part lines found" }] };
    const measureCount = this.parts.get(this.partOrder[0]!)!.measures.length;
    if (measureCount === 0) return { ok: false, errors: [{ code: "ErrSyntax", line: 1, column: 1, message: "No measures found" }] };
    for (const tag of this.partOrder) {
      if (this.parts.get(tag)!.measures.length !== measureCount) {
        return { ok: false, errors: [{ code: "ErrMeasureCapacity", line: 1, column: 1, message: `Measure count mismatch on part '${tag}'` }] };
      }
    }
    this.attachLyrics();

    const measureIds = Array.from({ length: measureCount }, () => this.minter.mint("m"));
    const keySig: KeySignature = { fifths: this.scale.keySpec.fifths, mode: this.scale.keySpec.mode };
    const tempo = this.tempoBpm !== null ? { beatUnit: { num: 1, den: this.timeSig.beatType }, bpm: this.tempoBpm } : undefined;
    const measureMap: MeasureMetaDTO[] = measureIds.map((measureId, i) => {
      let barlineLeft: BarlineStyle | undefined;
      let barlineRight: BarlineStyle | undefined;
      for (const tag of this.partOrder) {
        const md = this.parts.get(tag)!.measures[i]!;
        barlineLeft ??= md.barlineLeft;
        barlineRight ??= md.barlineRight;
      }
      return {
        measureId, index: i,
        ...(i === 0 ? { timeSignature: this.timeSig, keySignature: keySig, ...(tempo ? { tempo } : {}) } : {}),
        ...(barlineLeft ? { barlineLeft } : {}), ...(barlineRight ? { barlineRight } : {}),
      };
    });

    const isSatb = this.partOrder.length === 4 && this.partOrder.every((t, i) => t === ["S", "A", "T", "B"][i]);
    const commands: Command[] = [{
      type: "InitEnsemblePreset", preset: isSatb ? "satb-choir" : "single-melody",
      measures: measureCount, timeSignature: this.timeSig, keySignature: keySig,
      ...(tempo ? { tempo } : {}), metadata: { title: this.title, composer: this.composer },
    }];
    if (!isSatb) {
      for (const tag of this.partOrder.slice(1)) { const m = PART_TAGS.get(tag)!; commands.push({ type: "AddPart", role: m.role, name: m.name, shortName: m.shortName, clefs: [m.clef] }); }
    }
    for (const mm of measureMap) {
      if (mm.barlineLeft || mm.barlineRight) commands.push({ type: "SetBarline", measureId: mm.measureId, ...(mm.barlineLeft ? { barlineLeft: mm.barlineLeft } : {}), ...(mm.barlineRight ? { barlineRight: mm.barlineRight } : {}) });
    }

    const staffIdByTag = new Map<string, string>();
    const partsDTO: PartDTO[] = this.partOrder.map((tag) => {
      const draft = this.parts.get(tag)!;
      const partId = this.minter.mint("p");
      const staffId = this.minter.mint("s");
      staffIdByTag.set(tag, staffId);
      const measures = draft.measures.map((md, i) => {
        const voiceId = this.minter.mint("v");
        const events: EventDTO[] = md.events.map((ev) => {
          const lyrics: LyricDTO[] = [...ev.lyrics].sort((a, b) => a.verse - b.verse);
          commands.push({
            type: "PutEvent", partId, staffId, measureId: measureIds[i]!, voiceId,
            offset: ev.offset.toFractionDTO(), kind: ev.kind, duration: ev.duration.toFractionDTO(),
            ...(ev.kind === "note" && ev.pitch ? { pitch: ev.pitch } : {}),
          });
          if (lyrics.length > 0) commands.push({ type: "SetEventLyrics", eventId: ev.eventId, lyrics });
          if (ev.kind === "rest") return { eventId: ev.eventId, kind: "rest", duration: ev.duration.toFractionDTO(), ...(ev.tuplet ? { tuplet: ev.tuplet } : {}) };
          return { eventId: ev.eventId, kind: "note", duration: ev.duration.toFractionDTO(), pitch: ev.pitch!, ...(lyrics.length > 0 ? { lyrics } : {}), ...(ev.tuplet ? { tuplet: ev.tuplet } : {}) };
        });
        return { measureId: measureIds[i]!, voices: [{ voiceId, events }] };
      });
      return { partId, name: draft.meta.name, shortName: draft.meta.shortName, role: draft.meta.role, staves: [{ staffId, clef: draft.meta.clef, measures }] };
    });

    const spans: SpanDTO[] = this.pendingSpans.map((ps) => {
      const spanPayload = { kind: ps.kind, staffId: staffIdByTag.get(ps.partTag)!, voiceSlot: 0 as const, startEventId: ps.startEventId, endEventId: ps.endEventId };
      commands.push({ type: "AddSpan", span: spanPayload });
      return { spanId: this.minter.mint(ps.kind === "tie" ? "t" : "sl"), ...spanPayload };
    });

    const score: ScoreDTO = { schemaVersion: "2.0", nextId: this.minter.nextId, metadata: { title: this.title, composer: this.composer }, measureMap, parts: partsDTO, spans };
    const reasons = validateEngraverInput(score);
    if (reasons.length > 0) return { ok: false, errors: [{ code: "ErrScoreValidation", line: 1, column: 1, message: reasons.join("; ") }] };
    return { ok: true, score, commands };
  }

  private attachLyrics(): void {
    for (const item of this.pendingLyrics) {
      const draft = this.parts.get(item.targetTag ?? this.partOrder[0] ?? "");
      if (!draft) continue;
      const singable = draft.measures.flatMap((m) => m.events.filter((ev) => ev.kind === "note" && !ev.isTiedContinuation));
      for (let i = 0; i < item.entries.length && i < singable.length; i++) {
        if (item.entries[i]!.text !== "_") singable[i]!.lyrics.push(item.entries[i]!);
      }
    }
  }
}

/** Parses Indonesian numbered musical notation text into a validated ScoreDTO and Command[]. */
export function parseNotasiAngka(input: string): ParseNotasiAngkaResult {
  const boundsReasons = new NotasiInputBoundsSpec().failureReasons(input);
  if (boundsReasons.length > 0) return { ok: false, errors: [{ code: "ErrInputLimitExceeded", line: 1, column: 1, message: boundsReasons.join("; ") }] };
  const errors: NotasiParseError[] = [];
  const builder = new NotasiScoreBuilder();
  const lines = input.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const rawLine = lines[i]!;
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) continue;
    if (trimmed.startsWith("do") && trimmed.slice(2).trimStart().startsWith("=")) { builder.setDoKey(trimmed, lineNo, errors); continue; }
    const colonIdx = rawLine.indexOf(":");
    if (colonIdx === -1) { errors.push({ code: "ErrSyntax", line: lineNo, column: 1, message: "Expected header or part line with ':'" }); continue; }
    const key = rawLine.slice(0, colonIdx).trim();
    const val = rawLine.slice(colonIdx + 1);
    if (key === "title" || key === "composer" || key === "time" || key === "tempo") { builder.setHeader(key, val.trim(), lineNo, errors); continue; }
    if (key.startsWith("L")) { builder.addLyric(key, val.trim(), lineNo, errors); continue; }
    if (RESERVED_KEYS.has(key) || !PART_TAGS.has(key)) { errors.push({ code: "ErrUnknownPart", line: lineNo, column: 1, message: `Unknown or reserved part tag '${key}'` }); continue; }
    builder.addPartLine(key, NotasiLineScanner.scan(val, lineNo, colonIdx + 2, errors), lineNo, errors);
  }
  return builder.build(errors);
}
