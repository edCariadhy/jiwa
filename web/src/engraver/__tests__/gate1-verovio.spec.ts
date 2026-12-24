import { readFileSync } from "node:fs";
import { createServer as createHttpServer, type Server } from "node:http";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { build as esbuild } from "esbuild";
import type { EventDTO, MeasureDTO, MeasureMetaDTO, ScoreDTO } from "../../contracts/score";

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(THIS_DIR, "../../..");
const FIXTURES_DIR = resolve(WEB_ROOT, "../docs/epics/single-score-mvp/fixtures");

function buildScore(
  title: string,
  fifths: number,
  beats: number,
  beatType: number,
  measuresSpec: Array<{
    capacityOverride?: { num: number; den: number };
    events: Array<{
      kind: "note" | "rest";
      duration: { num: number; den: number };
      pitch?: { step: "C" | "D" | "E" | "F" | "G" | "A" | "B"; alter: -1 | 0 | 1; octave: number } | null;
    }>;
  }>
): ScoreDTO {
  let id = 1;
  const mint = (prefix: string) => `${prefix}_${id++}`;
  const measureMap: MeasureMetaDTO[] = [];
  const measures: MeasureDTO[] = [];

  for (let i = 0; i < measuresSpec.length; i++) {
    const spec = measuresSpec[i]!;
    const measureId = mint("m");
    const voiceId = mint("v");
    measureMap.push(
      i === 0
        ? {
            measureId,
            index: i,
            timeSignature: { beats, beatType },
            keySignature: { fifths, mode: "major" },
            tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
            ...(spec.capacityOverride ? { capacityOverride: spec.capacityOverride } : {}),
          }
        : { measureId, index: i }
    );
    const events: EventDTO[] = spec.events.map((ev) => {
      const eventId = mint("e");
      if (ev.kind === "note") {
        return { eventId, kind: "note", duration: ev.duration, pitch: ev.pitch! };
      }
      return { eventId, kind: "rest", duration: ev.duration };
    });
    measures.push({ measureId, voices: [{ voiceId, events }] });
  }

  return {
    schemaVersion: "2.0",
    nextId: id,
    metadata: { title, composer: "Gate1" },
    measureMap,
    parts: [
      {
        partId: "p_1",
        name: "Melody",
        shortName: "Mel",
        role: "melody",
        staves: [{ staffId: "s_1", clef: "treble", measures }],
      },
    ],
    spans: [],
  };
}

function happyBirthdayScore(): ScoreDTO {
  const raw = JSON.parse(
    readFileSync(resolve(FIXTURES_DIR, "happy-birthday.fixture.json"), "utf8")
  ) as {
    setup: { title: string };
    expectedScoreSummary: {
      measures: Array<{
        isPickup: boolean;
        effectiveCapacity: { num: number; den: number };
        events: Array<{
          kind: "note" | "rest";
          duration: { num: number; den: number };
          pitch: { step: "C" | "D" | "E" | "F" | "G" | "A" | "B"; alter: 0; octave: number } | null;
        }>;
      }>;
    };
  };

  return buildScore(
    raw.setup.title,
    0,
    3,
    4,
    raw.expectedScoreSummary.measures.map((m) => ({
      ...(m.isPickup ? { capacityOverride: m.effectiveCapacity } : {}),
      events: m.events,
    }))
  );
}

function repeated44Score(measureCount: number): ScoreDTO {
  const steps = ["C", "D", "E", "F", "G", "A", "B", "C"] as const;
  const spec = Array.from({ length: measureCount }, (_, barIdx) => {
    if (barIdx % 5 === 4) {
      return { events: [{ kind: "rest" as const, duration: { num: 1, den: 1 } }] };
    }
    return {
      events: [0, 1, 2, 3].map((beat) => ({
        kind: "note" as const,
        duration: { num: 1, den: 4 },
        pitch: { step: steps[(barIdx + beat) % steps.length]!, alter: 0 as const, octave: 4 },
      })),
    };
  });
  return buildScore(`${measureCount}-Bar Stress`, 0, 4, 4, spec);
}

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[idx]!;
}

let httpServer: Server;
let baseUrl: string;
let bundledEngraverJs = "";

const MIME_TYPES: Record<string, string> = {
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".html": "text/html; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

test.beforeAll(async () => {
  const result = await esbuild({
    entryPoints: [resolve(WEB_ROOT, "src/engraver/index.ts")],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    write: false,
  });
  bundledEngraverJs = result.outputFiles[0]!.text;

  httpServer = createHttpServer((req, res) => {
    const reqPath = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    if (reqPath === "/gate1.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><title>Gate 1 Verovio Harness</title></head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import { createVerovioEngraver } from "/engraver.js";
      window.__createVerovioEngraver = createVerovioEngraver;
    </script>
  </body>
</html>`);
      return;
    }
    if (reqPath === "/engraver.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end(bundledEngraverJs);
      return;
    }
    if (reqPath.startsWith("/vendor/verovio/")) {
      const rel = reqPath.slice("/vendor/verovio/".length);
      if (rel.includes("..")) {
        res.writeHead(403);
        res.end();
        return;
      }
      const filePath = resolve(WEB_ROOT, "public/vendor/verovio", rel);
      const data = readFileSync(filePath);
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[extname(filePath)] ?? "application/octet-stream",
      });
      res.end(data);
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });

  await new Promise<void>((resolveListen) => {
    httpServer.listen(0, "127.0.0.1", () => resolveListen());
  });
  const addr = httpServer.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind ephemeral HTTP server for Gate #1");
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolveClose) => httpServer?.close(() => resolveClose()));
});

test("Gate #1: Verovio WASM offline latency, 100% hit-map, non-dyadic 5/10 & 8/10, 300-bar pagination, and 0-leak lifecycle", async ({
  page,
}) => {
  test.setTimeout(60_000);

  const externalUrls: string[] = [];
  const runtimeErrors: string[] = [];

  await page.route("**/*", async (route) => {
    const reqUrl = route.request().url();
    const parsed = new URL(reqUrl);
    if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
      externalUrls.push(reqUrl);
      await route.abort();
      return;
    }
    await route.continue();
  });

  page.on("pageerror", (err) => runtimeErrors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      runtimeErrors.push(`console.error: ${msg.text()}`);
    }
  });

  await page.goto(`${baseUrl}/gate1.html`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => typeof (window as unknown as { __createVerovioEngraver?: unknown }).__createVerovioEngraver === "function");

  const hbScore = happyBirthdayScore();
  const stress32 = repeated44Score(32);
  const stress300 = repeated44Score(300);

  const accidentalAndMRestScore = buildScore("Accidental + mRest", 1, 4, 4, [
    {
      events: [
        { kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: 1, octave: 4 } },
        { kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: 0, octave: 4 } },
        { kind: "rest", duration: { num: 1, den: 2 } },
      ],
    },
    {
      events: [
        { kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: 1, octave: 4 } },
        { kind: "rest", duration: { num: 1, den: 4 } },
        { kind: "rest", duration: { num: 1, den: 2 } },
      ],
    },
    {
      events: [{ kind: "rest", duration: { num: 1, den: 1 } }],
    },
  ]);

  const meter510Score = buildScore("5/10 Meter", 0, 5, 10, [
    {
      events: ["C", "D", "E", "F", "G"].map((step) => ({
        kind: "note" as const,
        duration: { num: 1, den: 10 },
        pitch: { step: step as "C" | "D" | "E" | "F" | "G", alter: 0 as const, octave: 4 },
      })),
    },
    { events: [{ kind: "rest", duration: { num: 1, den: 2 } }] },
  ]);

  const meter810Score = buildScore("8/10 Meter", 0, 8, 10, [
    {
      events: ["C", "D", "E", "F", "G", "A", "B", "C"].map((step, idx) => ({
        kind: "note" as const,
        duration: { num: 1, den: 10 },
        pitch: {
          step: step as "C" | "D" | "E" | "F" | "G" | "A" | "B",
          alter: 0 as const,
          octave: idx === 7 ? 5 : 4,
        },
      })),
    },
  ]);

  const report = await page.evaluate(
    async ({ hbScore, stress32, stress300, accidentalAndMRestScore, meter510Score, meter810Score }) => {
      const factory = (window as unknown as {
        __createVerovioEngraver: () => {
          init(): Promise<void>;
          render(s: ScoreDTO, o: { pageWidthPx: number; scale?: number; layoutMode?: "continuous" | "paginated" }): {
            pages: Array<{ pageIndex: number; viewBox: string; width: number; height: number; svgMarkup: string }>;
            events: Map<string, { eventId: string; measureId: string; pageIndex: number; systemIndex: number; bbox: { x: number; y: number; width: number; height: number }; anchorX: number; staffTop: number; staffBottom: number }>;
            measures: Map<string, { measureId: string; pageIndex: number; systemIndex: number; bbox: { x: number; y: number; width: number; height: number }; contentEndX: number; staffTop: number; staffBottom: number }>;
            renderDurationMs: number;
          };
          dispose(): void;
        };
      }).__createVerovioEngraver;

      const engraver = factory();
      await engraver.init();

      function verifyScore(score: ScoreDTO, layoutMode: "continuous" | "paginated" = "continuous") {
        const res = engraver.render(score, { pageWidthPx: 920, scale: 40, layoutMode });
        const measures = score.parts[0]!.staves[0]!.measures;
        let expectedEventCount = 0;
        let prevSystem = -1;
        for (const m of measures) {
          const mBox = res.measures.get(m.measureId);
          if (!mBox || !(mBox.bbox.width > 0) || !(mBox.staffTop < mBox.staffBottom)) {
            throw new Error(`Invalid measure hitbox ${m.measureId}`);
          }
          if (mBox.systemIndex < prevSystem) {
            throw new Error(`Backward systemIndex at ${m.measureId}`);
          }
          prevSystem = mBox.systemIndex;

          let prevAnchor = -Infinity;
          for (const ev of m.voices[0]!.events) {
            expectedEventCount++;
            const eBox = res.events.get(ev.eventId);
            if (
              !eBox ||
              !Number.isFinite(eBox.bbox.width) ||
              !(eBox.bbox.width > 0) ||
              !Number.isFinite(eBox.bbox.height) ||
              !(eBox.bbox.height > 0) ||
              !Number.isFinite(eBox.anchorX) ||
              !(eBox.staffTop < eBox.staffBottom)
            ) {
              throw new Error(`Invalid event hitbox ${ev.eventId}`);
            }
            if (!(eBox.anchorX > prevAnchor)) {
              throw new Error(`Non-monotonic anchorX at ${ev.eventId}`);
            }
            prevAnchor = eBox.anchorX;
          }
        }
        if (res.events.size !== expectedEventCount) {
          throw new Error(`Coverage mismatch ${res.events.size} !== ${expectedEventCount}`);
        }
        return res;
      }

      // Fixture 1: Happy Birthday + warm latency (50 iterations)
      const hbRes = verifyScore(hbScore);
      const m0 = hbScore.parts[0]!.staves[0]!.measures[0]!;
      const m1 = hbScore.parts[0]!.staves[0]!.measures[1]!;
      const m0Box = hbRes.measures.get(m0.measureId)!;
      const m1Box = hbRes.measures.get(m1.measureId)!;
      const m0FirstEv = hbRes.events.get(m0.voices[0]!.events[0]!.eventId)!;
      const m1FirstEv = hbRes.events.get(m1.voices[0]!.events[0]!.eventId)!;
      const pickupWidth = m0Box.bbox.width;
      const fullBarWidth = m1Box.bbox.width;
      const pickupContentWidth = m0Box.contentEndX - m0FirstEv.bbox.x;
      const fullBarContentWidth = m1Box.contentEndX - m1FirstEv.bbox.x;
      const hbTimings: number[] = [];
      for (let i = 0; i < 50; i++) {
        hbTimings.push(engraver.render(hbScore, { pageWidthPx: 920, scale: 40 }).renderDurationMs);
      }

      // Accidental + cautionary + mRest verification
      const accRes = verifyScore(accidentalAndMRestScore);
      const hasMRestClass = accRes.pages[0]!.svgMarkup.includes('class="mRest"');

      // Fixture 2: 32-bar stress + warm latency (30 iterations)
      verifyScore(stress32);
      const stress32Timings: number[] = [];
      for (let i = 0; i < 30; i++) {
        stress32Timings.push(engraver.render(stress32, { pageWidthPx: 920, scale: 40 }).renderDurationMs);
      }

      // Fixture 3: 5/10 and 8/10 non-dyadic meters
      const res510 = verifyScore(meter510Score);
      const res810 = verifyScore(meter810Score);

      // Fixture 4: 300-measure multi-page pagination
      const res300 = verifyScore(stress300, "paginated");

      engraver.dispose();

      // Lifecycle check: 10 sequential init -> render -> dispose cycles with 0 leaked hosts
      for (let c = 0; c < 10; c++) {
        const temp = factory();
        await temp.init();
        temp.render(hbScore, { pageWidthPx: 920, scale: 40 });
        temp.dispose();
      }
      const leakedHosts = document.querySelectorAll("[data-jiwa-engraver-host]").length;

      return {
        hbEvents: hbRes.events.size,
        pickupTotalRatio: pickupWidth / fullBarWidth,
        pickupContentRatio: pickupContentWidth / fullBarContentWidth,
        hbTimings,
        accEvents: accRes.events.size,
        hasMRestClass,
        stress32Timings,
        has510MeterSig: res510.pages[0]!.svgMarkup.includes('class="meterSig"'),
        has810MeterSig: res810.pages[0]!.svgMarkup.includes('class="meterSig"'),
        pageCount300: res300.pages.length,
        eventCount300: res300.events.size,
        leakedHosts,
      };
    },
    { hbScore, stress32, stress300, accidentalAndMRestScore, meter510Score, meter810Score }
  );

  expect(externalUrls).toEqual([]);
  expect(runtimeErrors).toEqual([]);

  const hbP95 = p95(report.hbTimings);
  const stress32P95 = p95(report.stress32Timings);
  console.log(
    `[Gate #1 Metrics] hbP95=${hbP95.toFixed(2)}ms stress32P95=${stress32P95.toFixed(2)}ms pickupTotalRatio=${report.pickupTotalRatio.toFixed(3)} pickupContentRatio=${report.pickupContentRatio.toFixed(3)} pages300=${report.pageCount300}`
  );

  expect(report.hbEvents).toBe(26);
  expect(report.pickupTotalRatio).toBeLessThan(1.0);
  expect(report.pickupContentRatio).toBeLessThan(0.75);
  expect(hbP95).toBeLessThan(50);

  expect(report.accEvents).toBe(7);
  expect(report.hasMRestClass).toBe(true);

  expect(stress32P95).toBeLessThan(120);

  expect(report.has510MeterSig).toBe(true);
  expect(report.has810MeterSig).toBe(true);

  expect(report.pageCount300).toBeGreaterThanOrEqual(2);
  expect(report.eventCount300).toBe(1020);
  expect(report.leakedHosts).toBe(0);
});
