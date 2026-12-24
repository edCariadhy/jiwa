import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const FORBIDDEN_PATTERNS: readonly { readonly label: string; readonly regex: RegExp }[] = [
  { label: "window", regex: /\bwindow\b/ },
  { label: "document", regex: /\bdocument\b/ },
  { label: "HTMLElement", regex: /\bHTMLElement\b/ },
  { label: "SVGElement", regex: /\bSVGElement\b/ },
  { label: "AudioContext", regex: /\bAudioContext\b/ },
  { label: "requestAnimationFrame", regex: /\brequestAnimationFrame\b/ },
  { label: "verovio", regex: /\bverovio\b/i },
  { label: "__jiwaCore", regex: /__jiwaCore/ },
  { label: "../adapters/", regex: /\.\.\/adapters\// },
  { label: "duplicate class Rational", regex: /\bclass\s+Rational\b/ },
];

describe("editor-ui domain purity audit", () => {
  it("contains zero DOM, browser global, WASM, Verovio, duplicate Rational, or >500 LOC files in web/src/editor/domain/*.ts", () => {
    const domainDir = resolve(process.cwd(), "src/editor/domain");
    const entries = readdirSync(domainDir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith(".ts"));

    expect(entries.length).toBeGreaterThanOrEqual(13);

    for (const entry of entries) {
      const fullPath = join(domainDir, entry.name);
      const src = readFileSync(fullPath, "utf8");
      const lines = src.split(/\r?\n/);
      expect(lines.length, `${entry.name} exceeds 500 LOC ratchet (${lines.length})`).toBeLessThanOrEqual(500);

      for (const rule of FORBIDDEN_PATTERNS) {
        expect(
          rule.regex.test(src),
          `Forbidden reference "${rule.label}" found in ${entry.name}`,
        ).toBe(false);
      }
    }
  });
});
