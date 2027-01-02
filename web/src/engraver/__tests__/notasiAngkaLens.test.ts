import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Rational } from "../../contracts/rational";
import type { ScoreDTO } from "../../contracts/score";
import { EngraverError } from "../core/errors";
import { buildRenderedScore } from "../core/hitMapNormalizer";
import { KeySignatureSpec } from "../core/keySignature";
import { layoutNotasiAngkaScore, ResponsiveSystemPackingPolicy } from "../core/notasiAngkaLayout";
import { parseNotasiAngka } from "../core/notasiAngkaParser";
import {
  formatDoKeyLabel,
  projectPitchToNotasiDigit,
  projectScoreToNotasiAngka,
} from "../core/notasiAngkaProjection";
import {
  formatSafeCoord,
  NotasiSvgSafetySpec,
  renderNotasiAngkaPages,
  sanitizeSvgText,
} from "../core/notasiAngkaSvg";
import { RenderConfig } from "../core/renderConfig";
import { validateEngraverInput, validateHitMapCoverage } from "../core/validate";
import { createNotasiAngkaEngraver, NotasiAngkaEngraver } from "../notasiAngkaEngraver";

const ABIDE_SCORE: ScoreDTO = JSON.parse(
  readFileSync(resolve(__dirname, "../../editor/adapters/demoAbideWithMe.json"), "utf8")
) as ScoreDTO;

function makeSinglePartScore(overrides?: Partial<ScoreDTO>): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 100,
    metadata: { title: "Test", composer: "Composer" },
    measureMap: [
      {
        measureId: "m_1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 100 },
      },
    ],
    parts: [
      {
        partId: "p_1",
        name: "Melody",
        shortName: "M",
        role: "melody",
        staves: [
          {
            staffId: "s_1",
            clef: "treble",
            measures: [
              {
                measureId: "m_1",
                voices: [
                  {
                    voiceId: "v_1",
                    events: [
                      { eventId: "e_1", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "C", alter: 0, octave: 4 } },
                      { eventId: "e_2", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "D", alter: 0, octave: 4 } },
                      { eventId: "e_3", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "E", alter: 0, octave: 4 } },
                      { eventId: "e_4", kind: "rest", duration: { num: 1, den: 4 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    spans: [],
    ...overrides,
  };
}

function collectEvents(score: ScoreDTO): number {
  let count = 0;
  for (const p of score.parts) {
    for (const s of p.staves) {
      for (const m of s.measures) {
        for (const v of m.voices) count += v.events.length;
      }
    }
  }
  return count;
}

describe("AC-1: Movable-do key, octave & chromatic projection", () => {
  const keyTable: readonly [number, string, string][] = [
    [-7, "do = Cb", "do = Cb (la = Ab)"],
    [-6, "do = Gb", "do = Gb (la = Eb)"],
    [-5, "do = Db", "do = Db (la = Bb)"],
    [-4, "do = Ab", "do = Ab (la = F)"],
    [-3, "do = Eb", "do = Eb (la = C)"],
    [-2, "do = Bb", "do = Bb (la = G)"],
    [-1, "do = F", "do = F (la = D)"],
    [0, "do = C", "do = C (la = A)"],
    [1, "do = G", "do = G (la = E)"],
    [2, "do = D", "do = D (la = B)"],
    [3, "do = A", "do = A (la = F#)"],
    [4, "do = E", "do = E (la = C#)"],
    [5, "do = B", "do = B (la = G#)"],
    [6, "do = F#", "do = F# (la = D#)"],
    [7, "do = C#", "do = C# (la = A#)"],
  ];

  it("formats all 15 major and 15 minor key signatures accurately", () => {
    for (const [fifths, majorHeader, minorHeader] of keyTable) {
      expect(formatDoKeyLabel({ fifths, mode: "major" })).toBe(majorHeader);
      expect(formatDoKeyLabel({ fifths, mode: "minor" })).toBe(minorHeader);
    }
    const cMinor = projectPitchToNotasiDigit({ step: "C", alter: 0, octave: 4 }, KeySignatureSpec.fromDTO({ fifths: -3, mode: "minor" }));
    expect(cMinor.degree).toBe(6);
  });

  it("projects diatonic octave anchors, chromatic slashes, enharmonics, and double accidentals", () => {
    const eb = KeySignatureSpec.fromDTO({ fifths: -3, mode: "major" });
    const c = KeySignatureSpec.fromDTO({ fifths: 0, mode: "major" });
    expect(projectPitchToNotasiDigit({ step: "E", alter: -1, octave: 4 }, eb)).toEqual({ degree: 1, octaveOffset: 0, slash: "none" });
    expect(projectPitchToNotasiDigit({ step: "C", alter: 0, octave: 5 }, eb)).toEqual({ degree: 6, octaveOffset: 0, slash: "none" });
    expect(projectPitchToNotasiDigit({ step: "A", alter: 0, octave: 4 }, eb)).toEqual({ degree: 4, octaveOffset: 0, slash: "raised" });
    expect(projectPitchToNotasiDigit({ step: "D", alter: 0, octave: 4 }, eb)).toEqual({ degree: 7, octaveOffset: -1, slash: "none" });
    expect(projectPitchToNotasiDigit({ step: "G", alter: 0, octave: 2 }, eb)).toEqual({ degree: 3, octaveOffset: -2, slash: "none" });
    expect(projectPitchToNotasiDigit({ step: "D", alter: -1, octave: 4 }, eb)).toEqual({ degree: 7, octaveOffset: -1, slash: "lowered" });

    // High-key anchor rule: A3 in A major and B3 in B major -> octaveOffset 0
    expect(projectPitchToNotasiDigit({ step: "A", alter: 0, octave: 3 }, KeySignatureSpec.fromDTO({ fifths: 3, mode: "major" })).octaveOffset).toBe(0);
    expect(projectPitchToNotasiDigit({ step: "B", alter: 0, octave: 3 }, KeySignatureSpec.fromDTO({ fifths: 5, mode: "major" })).octaveOffset).toBe(0);

    // Enharmonic distinction: Cb4 vs B3 and E#4 vs F4
    expect(projectPitchToNotasiDigit({ step: "C", alter: -1, octave: 4 }, c)).toEqual({ degree: 1, octaveOffset: 0, slash: "lowered" });
    expect(projectPitchToNotasiDigit({ step: "B", alter: 0, octave: 3 }, c)).toEqual({ degree: 7, octaveOffset: -1, slash: "none" });
    expect(projectPitchToNotasiDigit({ step: "E", alter: 1, octave: 4 }, c)).toEqual({ degree: 3, octaveOffset: 0, slash: "raised" });
    expect(projectPitchToNotasiDigit({ step: "F", alter: 0, octave: 4 }, c)).toEqual({ degree: 4, octaveOffset: 0, slash: "none" });

    // Double sharp / double flat safety
    expect(projectPitchToNotasiDigit({ step: "F", alter: 2, octave: 4 }, c).slash).toBe("double-raised");
    expect(projectPitchToNotasiDigit({ step: "B", alter: -2, octave: 4 }, c).slash).toBe("double-lowered");
  });

  it("carries mid-score key changes forward across subsequent measures", () => {
    const score = makeSinglePartScore({
      measureMap: [
        { measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" } },
        { measureId: "m_2", index: 1, keySignature: { fifths: -3, mode: "major" } },
        { measureId: "m_3", index: 2 },
      ],
      parts: [
        {
          partId: "p_1", name: "Melody", shortName: "M", role: "melody",
          staves: [{
            staffId: "s_1", clef: "treble",
            measures: [
              { measureId: "m_1", voices: [{ voiceId: "v_1", events: [{ eventId: "e_1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 4 } }] }] },
              { measureId: "m_2", voices: [{ voiceId: "v_2", events: [
                { eventId: "e_2", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "E", alter: -1, octave: 4 } },
                { eventId: "e_3", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "A", alter: 0, octave: 4 } },
              ] }] },
              { measureId: "m_3", voices: [{ voiceId: "v_3", events: [{ eventId: "e_4", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "E", alter: -1, octave: 4 } }] }] },
            ],
          }],
        },
      ],
    });
    const proj = projectScoreToNotasiAngka(score);
    expect(proj.measures[1]!.keyChangeLabel).toBe("do = Eb");
    expect(proj.measures[1]!.staves[0]!.voices[0]!.events[1]!.primarySlot.digits[0]).toEqual({ degree: 4, octaveOffset: 0, slash: "raised" });
    expect(proj.measures[2]!.staves[0]!.voices[0]!.events[0]!.primarySlot.digits[0]).toEqual({ degree: 1, octaveOffset: 0, slash: "none" });
  });
});

describe("AC-2: Rational sustain dots, ties, chords & overbars", () => {
  it("projects Abide With Me Bass bar 6 (3/8 + 1/8 beamed . 7,,) and Tenor bar 4 tied continuation e_156", () => {
    const proj = projectScoreToNotasiAngka(ABIDE_SCORE);
    const bassBar6 = proj.measures[5]!.staves[3]!.voices[0]!;
    const lvl1 = bassBar6.overbarGroups.filter((g) => g.level === 1);
    expect(lvl1.length).toBeGreaterThanOrEqual(1);
    expect(lvl1.some((g) => g.startOffset.equals(Rational.of(3, 4)) && g.endOffset.equals(Rational.ONE))).toBe(true);

    const tenorBar4 = proj.measures[3]!.staves[2]!.voices[0]!;
    const e156 = tenorBar4.events.find((e) => e.eventId === "e_156");
    expect(e156).toBeDefined();
    expect(e156!.isTiedContinuation).toBe(true);
    expect(e156!.primarySlot.kind).toBe("sustain");
  });

  it("splits dotted subdivisions, groups triplets, prevents cross-beat beaming, and stacks chords top-to-bottom", () => {
    const score = makeSinglePartScore({
      parts: [{
        partId: "p_1", name: "Test", shortName: "T", role: "melody",
        staves: [{
          staffId: "s_1", clef: "treble",
          measures: [{
            measureId: "m_1",
            voices: [{
              voiceId: "v_1",
              events: [
                { eventId: "e_1", kind: "chord", duration: { num: 1, den: 4 }, pitches: [
                  { step: "E", alter: -1, octave: 4 }, { step: "G", alter: 0, octave: 4 }, { step: "B", alter: -1, octave: 4 },
                ] },
                { eventId: "e_2", kind: "note", duration: { num: 3, den: 16 }, pitch: { step: "C", alter: 0, octave: 4 } },
                { eventId: "e_3", kind: "note", duration: { num: 1, den: 16 }, pitch: { step: "D", alter: 0, octave: 4 } },
                { eventId: "e_4", kind: "note", duration: { num: 1, den: 12 }, pitch: { step: "E", alter: 0, octave: 4 }, tuplet: { groupId: "tup_1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } } },
                { eventId: "e_5", kind: "note", duration: { num: 1, den: 12 }, pitch: { step: "F", alter: 0, octave: 4 }, tuplet: { groupId: "tup_1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } } },
                { eventId: "e_6", kind: "note", duration: { num: 1, den: 12 }, pitch: { step: "G", alter: 0, octave: 4 }, tuplet: { groupId: "tup_1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } } },
                { eventId: "e_7", kind: "note", duration: { num: 1, den: 8 }, pitch: { step: "A", alter: 0, octave: 4 } },
                { eventId: "e_8", kind: "note", duration: { num: 1, den: 8 }, pitch: { step: "B", alter: 0, octave: 4 } },
              ],
            }],
          }],
        }],
      }],
    });
    const proj = projectScoreToNotasiAngka(score);
    const v = proj.measures[0]!.staves[0]!.voices[0]!;
    // Chord top-to-bottom descending pitch: B4 (7), G4 (5), Eb4 (3\)
    expect(v.events[0]!.primarySlot.digits.map((d) => d.degree)).toEqual([7, 5, 3]);
    // Dotted 16th + 16th inside beat 2 yields level 1 and level 2 overbar groups
    expect(v.overbarGroups.some((g) => g.level === 2)).toBe(true);
    // Beat 3 triplet and Beat 4 eighths must NOT merge into one cross-beat overbar
    const lvl1 = v.overbarGroups.filter((g) => g.level === 1);
    expect(lvl1.length).toBe(3);
  });
});

describe("AC-3 & AC-4: Pure notasi angka parser, round-trip & DoS guards", () => {
  it("parses SATB excerpt deterministically and round-trips through NotasiAngkaEngraver", async () => {
    const src = [
      "title: Abide With Me",
      "composer: W. H. Monk",
      "do = Eb",
      "time: 4/4",
      "tempo: 96",
      "S: 3 . 3 2 | 1 . 5 . |",
      "L1(S): A- bide with | me; fast |",
      "A: 1 . 7, 7, | 1 . 1 . |",
      "T: 5, . 5, 4, | 3, . 5, . |",
      "B: 1, . 5,, 5,, | 6,, 5,, 3,, . |",
    ].join("\n");

    const r1 = parseNotasiAngka(src);
    const r2 = parseNotasiAngka(src);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;
    expect(JSON.stringify(r1)).toBe(JSON.stringify(r2));
    expect(validateEngraverInput(r1.score)).toEqual([]);
    expect(r1.commands.some((c) => c.type === "InitEnsemblePreset")).toBe(true);
    expect(r1.commands.some((c) => c.type === "PutEvent")).toBe(true);
    expect(r1.commands.some((c) => c.type === "SetEventLyrics")).toBe(true);

    const eng = createNotasiAngkaEngraver();
    await eng.init();
    const rendered = eng.render(r1.score, { pageWidthPx: 1200 });
    expect(validateHitMapCoverage(r1.score, rendered)).toEqual([]);
    eng.dispose();
  });

  it("supports minor keys, cross-bar ties, nested subdivisions, slurs, barlines & multi-verse lyrics", () => {
    const src = [
      "do = Eb (la = C)",
      "time: 4/4",
      "M: |: {1 (2 3) (4 (5 6)) 7/} | . 0 1' 2,, :|",
      "L1(M): One two three four | five six |",
      "L2(M): Al- pha be- ta | gam- ma |",
      "L3(M): Three",
      "L4(M): Four",
    ].join("\n");
    const res = parseNotasiAngka(src);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.score.spans.some((s) => s.kind === "tie")).toBe(true);
    expect(res.score.spans.some((s) => s.kind === "slur")).toBe(true);
    expect(res.commands.some((c) => c.type === "SetBarline")).toBe(true);
    expect(res.commands.some((c) => c.type === "AddSpan")).toBe(true);
  });

  it("rejects malformed inputs, DoS limits, MIDI bounds & prototype-pollution keys in linear time", () => {
    const cases: string[] = [
      "do = C\ntime: 4/4\nM: 1 2 3 |",
      "do = C\ntime: 4/4\nM: 1 2 3 4 5 |",
      "do = H\nM: 1 2 3 4 |",
      "do = C\nM: 1 2 8 4 |",
      "do = C\nM: (1 2 3 4 |",
      "do = C\nM: {1 2 3 4 |",
      "do = C\nM: . 2 3 4 |",
      " ".repeat(65_537),
      "\n".repeat(2_001),
      "do = C\nM: ((((1)))) 2 3 4 |",
      Array.from({ length: 13 }, (_, i) => `V${i + 1}: 1 2 3 4 |`).join("\n"),
      `do = C\nM: ${"1 2 3 4 | ".repeat(257)}`,
      `do = C\nM: (${Array(65).fill("1").join(" ")}) 2 3 4 |`,
      "do = C\nM: 1 2 3 4 |\nL1: a\nL2: b\nL3: c\nL4: d\nL5: e",
      "do = C\nM: 1'''''' 2 3 4 |",
      "do = C\nM: 1,,,,, 2 3 4 |",
      "__proto__: 1 2 3 4 |\nconstructor: 1 2 3 4 |",
    ];
    for (const payload of cases) {
      const r = parseNotasiAngka(payload);
      expect(r.ok).toBe(false);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    // Linear-time ReDoS timing guard (< 200 ms for 60k chars)
    const t0 = performance.now();
    const big = `do = C\ntime: 4/4\nM: ${"1 2 3 4 | ".repeat(250)}`.padEnd(60_000, " ");
    const bigRes = parseNotasiAngka(big);
    expect(bigRes.ok).toBe(true);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

describe("AC-5 & AC-9: Responsive layout & Abide With Me 91/91 hit-map bijection", () => {
  it("renders Abide With Me with 100% hit-map coverage at 1200px ([4,4]), 390px ([2,2,2,2]), and 360px ([2,2,2,2])", async () => {
    const expectedEvents = collectEvents(ABIDE_SCORE);
    expect(expectedEvents).toBe(91);

    const eng = new NotasiAngkaEngraver();
    await eng.init();

    for (const [width, expectedSys] of [[1200, 2], [390, 4], [360, 4]] as const) {
      const rendered = eng.render(ABIDE_SCORE, { pageWidthPx: width, layoutMode: "continuous" });
      expect(validateHitMapCoverage(ABIDE_SCORE, rendered)).toEqual([]);
      expect(rendered.pages.length).toBe(1);
      expect(rendered.pages[0]!.width).toBeLessThanOrEqual(width);
      expect(rendered.systems.length).toBe(expectedSys);
      expect(rendered.events.size).toBe(91);
      expect(rendered.measures.size).toBe(8);
      expect(rendered.staves.length).toBe(expectedSys * 4);

      for (const m of rendered.measures.values()) {
        expect(m.mNumBBox).not.toBeNull();
        expect(m.staffTop - (m.mNumBBox!.y + m.mNumBBox!.height)).toBeGreaterThanOrEqual(6);
      }
      for (let i = 1; i < rendered.systems.length; i++) {
        const prev = rendered.systems[i - 1]!;
        const cur = rendered.systems[i]!;
        expect(cur.bbox.y - (prev.bbox.y + prev.bbox.height)).toBeGreaterThanOrEqual(24);
      }
      // Cross-staff beat alignment in bar 1 beat 1
      const bar1Events = [...rendered.events.values()].filter((e) => e.measureId === "m_1");
      const firstXByStaff = new Map<number, number>();
      for (const e of bar1Events) {
        const cur = firstXByStaff.get(e.staffN);
        if (cur === undefined || e.anchorX < cur) firstXByStaff.set(e.staffN, e.anchorX);
      }
      expect(new Set(firstXByStaff.values()).size).toBe(1);
    }

    eng.dispose();
  });

  it("supports paginated mode, orphan rebalancing, pickup bars, dense bars, multi-voice & grace notes", () => {
    const packer = new ResponsiveSystemPackingPolicy();
    const bars5 = Array.from({ length: 5 }, (_, i) => ({ measureIndex: i, naturalWidth: 100 }));
    expect(packer.pack(bars5, 1100, 1200)).toEqual([[0, 1, 2], [3, 4]]);

    const proj = projectScoreToNotasiAngka(ABIDE_SCORE);
    const paged = layoutNotasiAngkaScore(proj, RenderConfig.fromOptions({ pageWidthPx: 1200, layoutMode: "paginated" }), { pageHeightPx: 320 });
    expect(paged.pages.length).toBeGreaterThanOrEqual(2);
    const allSys = paged.pages.flatMap((p) => p.systems);
    expect(allSys.map((s) => s.systemIndex)).toEqual(allSys.map((_, i) => i));
    expect(paged.pages[0]!.headerStrip?.keyLabel).toBe("do = Eb");

    // Pickup bar + grace note + multi-voice + dense 16-sixteenths at 360px
    const complex = makeSinglePartScore({
      measureMap: [
        { measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 }, capacityOverride: { num: 1, den: 4 }, keySignature: { fifths: 0, mode: "major" } },
        { measureId: "m_2", index: 1 },
      ],
      parts: [{
        partId: "p_1", name: "Voice", shortName: "V", role: "melody",
        staves: [{
          staffId: "s_1", clef: "treble",
          measures: [
            { measureId: "m_1", voices: [{ voiceId: "v_1", events: [
              { eventId: "e_g", kind: "note", duration: { num: 0, den: 1 }, pitch: { step: "D", alter: 0, octave: 4 }, grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } } },
              { eventId: "e_1", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "C", alter: 0, octave: 4 } },
            ] }] },
            { measureId: "m_2", voices: [
              { voiceId: "v_2", events: Array.from({ length: 16 }, (_, k) => ({ eventId: `e_${k + 10}`, kind: "note" as const, duration: { num: 1, den: 16 }, pitch: { step: "E" as const, alter: 0 as const, octave: 4 } })) },
              { voiceId: "v_3", events: [{ eventId: "e_30", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 4 } }] },
            ] },
          ],
        }],
      }],
    });
    const eng = new NotasiAngkaEngraver();
    const res = eng.init().then(() => eng.render(complex, { pageWidthPx: 360 }));
    return res.then((rendered) => {
      expect(validateHitMapCoverage(complex, rendered)).toEqual([]);
      expect(rendered.measures.get("m_1")!.mNumBBox).toBeNull();
      expect(rendered.measures.get("m_2")!.mNumBBox).not.toBeNull();
      expect(rendered.events.get("e_g")!.anchorX).toBeLessThan(rendered.events.get("e_1")!.anchorX);
      expect(rendered.pages[0]!.width).toBeLessThanOrEqual(360);
      eng.dispose();
    });
  });
});

describe("AC-6 & AC-7: Offline Spotlight SVG & XSS hardening", () => {
  it("emits offline Spotlight-safe SVG with no xmlns, no external URLs, no nested data-staff, and no g.ending before g.measure", async () => {
    const score = makeSinglePartScore({
      measureMap: [
        { measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: -3, mode: "major" }, volta: { groupId: "vg_1", numbers: [1], text: "1." } },
      ],
      spans: [
        { spanId: "sp_1", kind: "slur", staffId: "s_1", voiceSlot: 0, startEventId: "e_1", endEventId: "e_3" },
        { spanId: "sp_2", kind: "dynamic", staffId: "s_1", startEventId: "e_1", level: "mp" },
        { spanId: "sp_3", kind: "hairpin", staffId: "s_1", startEventId: "e_1", endEventId: "e_3", direction: "cresc" },
        { spanId: "sp_4", kind: "direction", staffId: "s_1", startEventId: "e_2", category: "expression", text: "dolce", placement: "below" },
      ],
    });
    const eng = new NotasiAngkaEngraver();
    await eng.init();
    const rendered = eng.render(score, { pageWidthPx: 1200 });
    const svg = rendered.pages[0]!.svgMarkup;
    eng.dispose();

    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('data-lens="notasi-angka"');
    expect(svg).not.toMatch(/\bxmlns\b/i);
    expect(svg).not.toMatch(/https?:\/\//i);
    expect(svg).not.toContain("JetBrains Mono");
    expect(svg).toContain("var(--font-sans");
    expect(svg).toContain("var(--font-score");
    expect(svg).toContain('class="voltaBracket"');
    expect(svg).not.toContain('class="ending"');
    expect(svg).toContain('class="labelAbbr" data-staff="1"');
    expect(svg).toContain('class="slur" id="sp_1" data-staff="1"');
    expect(svg).toContain('class="dynam" id="sp_2" data-staff="1"');
    expect(svg).toContain('class="hairpin" id="sp_3" data-staff="1"');
    expect(svg).toContain('class="dir" id="sp_4" data-staff="1"');
    // Ensure zero data-staff attributes nested inside <g class="staff" ...>...</g>
    const staffBlockMatch = svg.match(/<g class="staff" data-n="1">[\s\S]*?<\/g>\s*<\/g>/);
    expect(staffBlockMatch?.[0] ?? "").not.toContain("data-staff=");
    expect(new NotasiSvgSafetySpec().isSatisfiedBy(svg)).toBe(true);
  });

  it("sanitizes XSS payloads, control bytes, and rejects non-finite coordinates", () => {
    const payloads = [
      "<script>alert(1)</script>",
      "<img src=x onerror=alert(1)>",
      '"><svg onload=alert(1)>',
      "'<foreignObject><body onload=alert(1)></body></foreignObject>",
      '<use href="javascript:alert(1)"/>',
      "A\u0000b\u0007c\u001bd\u007fe",
    ];
    for (const p of payloads) {
      const cleaned = sanitizeSvgText(p);
      expect(cleaned).not.toMatch(/<script|<img|<foreignObject|<use|[\u0000-\u001f\u007f]/i);
    }
    expect(() => formatSafeCoord(Number.NaN)).toThrow(EngraverError);
    expect(() => formatSafeCoord(Number.POSITIVE_INFINITY)).toThrow(EngraverError);
    expect(() => formatSafeCoord(Number.NEGATIVE_INFINITY)).toThrow(EngraverError);

    const poisoned = makeSinglePartScore({
      metadata: { title: payloads[0]!, composer: payloads[1]! },
      measureMap: [{
        measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
        volta: { groupId: "vg_1", numbers: [1], text: payloads[2]! },
      }],
    });
    const proj = projectScoreToNotasiAngka(poisoned);
    const layout = layoutNotasiAngkaScore(proj, RenderConfig.fromOptions({ pageWidthPx: 1200 }));
    const pages = renderNotasiAngkaPages(layout);
    const svg = pages[0]!.svgMarkup;
    expect(svg).not.toMatch(/<script|<img|<foreignObject|<use|javascript:|[\u0000-\u001f\u007f]/i);
    const openTags = svg.match(/<[^>]+>/g) ?? [];
    for (const tag of openTags) {
      expect(tag).not.toMatch(/\son[a-z]+\s*=|\bxmlns\b|\bNaN\b|\bInfinity\b/i);
    }
  });
});

describe("AC-8: Standalone NotasiAngkaEngraver lifecycle & lazy isolation", () => {
  it("enforces uninitialized, idempotent init, non-poisoning rollback, hit-map failure, and disposal", async () => {
    const eng = createNotasiAngkaEngraver({ now: () => 42 });
    expect(() => eng.render(ABIDE_SCORE, { pageWidthPx: 1200 })).toThrowError(
      expect.objectContaining({ code: "ErrEngraverNotReady" })
    );
    await eng.init();
    await eng.init(); // idempotent

    // Invalid option rolls back Rendering -> Ready cleanly
    expect(() => eng.render(ABIDE_SCORE, { pageWidthPx: 0 })).toThrowError(
      expect.objectContaining({ code: "ErrInvalidScoreInput" })
    );
    // Subsequent valid render succeeds
    const rendered = eng.render(ABIDE_SCORE, { pageWidthPx: 1200 });
    expect(rendered.events.size).toBe(91);

    // Incomplete hit-map throws ErrHitMapIncomplete via buildRenderedScore
    expect(() => buildRenderedScore(ABIDE_SCORE, [], 0)).toThrowError(
      expect.objectContaining({ code: "ErrHitMapIncomplete" })
    );

    eng.dispose();
    await expect(eng.init()).rejects.toMatchObject({ code: "ErrEngraverDisposed" });
    expect(() => eng.render(ABIDE_SCORE, { pageWidthPx: 1200 })).toThrowError(
      expect.objectContaining({ code: "ErrEngraverDisposed" })
    );
  });

  it("keeps web/src/engraver/index.ts completely free of notasi references", () => {
    const indexSrc = readFileSync(resolve(__dirname, "../index.ts"), "utf8");
    expect(indexSrc.toLowerCase()).not.toContain("notasi");
  });
});
