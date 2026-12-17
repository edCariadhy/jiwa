import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const CORE_DIR = path.resolve(__dirname, "..");

const FORBIDDEN_PATTERNS: readonly RegExp[] = [
  /(?<!["'])\bwindow\b(?!["'])/,
  /\bdocument\b/,
  /\bAudioContext\b/,
  /\bwebkitAudioContext\b/,
  /\bfetch\s*\(/,
  /\brequestAnimationFrame\b/,
  /\bsetInterval\b/,
  /(?<!["'])\bperformance\b(?!["'])/,
  /\b__jiwaCore\b/,
  /\bengraver\b/,
  /\bScoreDTO\b/,
];

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
}

function collectCoreSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      results.push(...collectCoreSourceFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      results.push(full);
    }
  }
  return results;
}

describe("playback/core static purity gate", () => {
  it("contains zero forbidden browser, WebAudio, DOM, timer, WASM, engraver, or ScoreDTO references and stays <= 500 LOC", () => {
    const files = collectCoreSourceFiles(CORE_DIR);
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const lineCount = content.split("\n").length;
      expect(lineCount, `${path.basename(file)} exceeds 500 LOC`).toBeLessThanOrEqual(500);
      const codeOnly = stripComments(content);

      for (const pattern of FORBIDDEN_PATTERNS) {
        expect(
          pattern.test(codeOnly),
          `Forbidden pattern ${pattern.source} found in pure core file ${path.basename(file)}`
        ).toBe(false);
      }
    }
  });
});
