import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ENGRAVER_DIR = resolve(__dirname, "..");
const CORE_DIR = resolve(ENGRAVER_DIR, "core");

function listTsFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      files.push(full);
    }
  }
  return files;
}

function stripCommentsAndStrings(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/.*$/gm, " ")
    .replace(/(["'`])(?:\\.|(?!\1).)*\1/g, " ");
}

describe("Engraver Architecture Boundary & Ratchet Audit", () => {
  it("keeps web/src/engraver/core/** free of adapters, verovio, sibling domains, and DOM APIs and <= 500 LOC per file", () => {
    const coreFiles = listTsFiles(CORE_DIR);
    expect(coreFiles.length).toBeGreaterThanOrEqual(19);

    const forbiddenCoreCodeTokens = [
      /\bwindow\b/,
      /\bdocument\b/,
      /\bHTMLElement\b/,
      /\bSVGElement\b/,
      /\bDOMPoint\b/,
      /\bgetBBox\b/,
      /\bgetScreenCTM\b/,
    ];
    const forbiddenCoreImportTokens = [
      /from\s+["'][^"']*adapters/,
      /from\s+["'][^"']*verovio/,
      /from\s+["'][^"']*editor/,
      /from\s+["'][^"']*playback/,
      /from\s+["'][^"']*core-client/,
    ];

    for (const file of coreFiles) {
      const src = readFileSync(file, "utf8");
      const lineCount = src.split("\n").length;
      expect(lineCount, `${file} exceeds 500 LOC`).toBeLessThanOrEqual(500);
      if (file.endsWith("/validate.ts") || file.endsWith("/hitMapCoverageSpec.ts")) {
        expect(lineCount, `${file} exceeds 420 LOC`).toBeLessThan(420);
      }

      const codeOnly = stripCommentsAndStrings(src);
      for (const pattern of forbiddenCoreCodeTokens) {
        expect(codeOnly, `${file} matched forbidden DOM token ${pattern}`).not.toMatch(pattern);
      }
      for (const pattern of forbiddenCoreImportTokens) {
        expect(src, `${file} matched forbidden import ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  it("ensures web/src/engraver/** never imports from pkg/core, editor/, playback/, or core-client/, has 0 external URLs, and never duplicates Rational", () => {
    const prodFiles = listTsFiles(ENGRAVER_DIR).filter(
      (f) => !f.includes(`${resolve(ENGRAVER_DIR, "__tests__")}`)
    );
    const forbiddenImports = [
      /from\s+["'][^"']*pkg\/core/,
      /from\s+["'][^"']*\/editor\//,
      /from\s+["'][^"']*\/playback\//,
      /from\s+["'][^"']*\/core-client\//,
      /https?:\/\/(?!www\.music-encoding\.org\/ns\/mei|127\.0\.0\.1|localhost)/,
    ];

    for (const file of prodFiles) {
      const src = readFileSync(file, "utf8");
      for (const pattern of forbiddenImports) {
        expect(src, `${file} matched forbidden cross-domain or network pattern ${pattern}`).not.toMatch(
          pattern
        );
      }
      expect(src, `${file} duplicates Rational class/interface`).not.toMatch(
        /\b(?:class|interface|type)\s+Rational\b/
      );
    }
  });

  it("enforces ISP <= 4 methods on every interface in core/ports.ts and 0 Epic 3/4 deferred stubs (AC-20)", () => {
    const portsSrc = readFileSync(resolve(CORE_DIR, "ports.ts"), "utf8");
    const interfaceBlocks = portsSrc.match(/export interface\s+\w+(?:<[^>]+>)?\s*\{[\s\S]*?\n\}/g) ?? [];
    expect(interfaceBlocks.length).toBeGreaterThanOrEqual(6);

    for (const block of interfaceBlocks) {
      const body = block.slice(block.indexOf("{") + 1, block.lastIndexOf("}"));
      const methodMatches = body.match(/^\s{2}[a-zA-Z_]\w*\s*\(/gm) ?? [];
      expect(methodMatches.length, `Interface exceeds 4 methods:\n${block}`).toBeLessThanOrEqual(4);
    }

    const prodFiles = listTsFiles(ENGRAVER_DIR).filter(
      (f) => !f.includes(`${resolve(ENGRAVER_DIR, "__tests__")}`)
    );
    for (const file of prodFiles) {
      const src = readFileSync(file, "utf8");
      expect(src, `${file} contains Epic 3/4 stub marker`).not.toMatch(/\b(?:TODO|FIXME|NotImplemented)\b/);
    }

    const validateSrc = readFileSync(resolve(CORE_DIR, "validate.ts"), "utf8");
    expect(validateSrc).not.toMatch(/\.voices\.length\s*>\s*2\b/);

    const scoreDefSrc = readFileSync(resolve(CORE_DIR, "scoreDef.ts"), "utf8");
    expect(scoreDefSrc).toContain("trans.diat");
    expect(scoreDefSrc).toContain("trans.semi");

    const meiSrc = readFileSync(resolve(CORE_DIR, "meiSerializer.ts"), "utf8");
    expect(meiSrc).toContain("<chord");
    expect(meiSrc).toContain("<artic");
    expect(meiSrc).toContain("<fermata");
    expect(meiSrc).toMatch(/<(trill|turn|mordent)\b/);
    expect(meiSrc).toContain("<trill");
    expect(meiSrc).toContain("<turn");
    expect(meiSrc).toContain("<mordent");
    expect(meiSrc).toContain("grace=");
    expect(meiSrc).toContain('grace="acc"');
    expect(meiSrc).toContain('grace="unacc"');
    expect(meiSrc).toContain("<tuplet");
    expect(meiSrc).toContain("rptstart");
    expect(meiSrc).toContain("rptend");
    expect(meiSrc).toContain("rptboth");
    expect(meiSrc).toContain('"dbl"');
    expect(meiSrc).toContain('"end"');
    expect(meiSrc).toContain("<ending");
  });
});
