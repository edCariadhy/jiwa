import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export const VEROVIO_VENDOR_FILES = [
  "public/vendor/verovio/verovio-wasm.wasm",
  "public/vendor/verovio/verovio-wasm.js",
  "public/vendor/verovio/verovio-toolkit.mjs",
] as const;

export function filesContentHash(relPaths: readonly string[], rootDir: string = __dirname): string {
  const hash = createHash("sha256");
  for (const relPath of relPaths) {
    const abs = resolve(rootDir, relPath);
    if (!existsSync(abs)) {
      return "dev";
    }
    hash.update(`${relPath}\0`);
    hash.update(readFileSync(abs));
    hash.update("\0");
  }
  return hash.digest("hex").slice(0, 12);
}

function fileContentHash(relPath: string): string {
  const abs = resolve(__dirname, relPath);
  if (!existsSync(abs)) {
    return "dev";
  }
  return createHash("sha256").update(readFileSync(abs)).digest("hex").slice(0, 12);
}

const SHARE_STEM_RE = /\/src\/playback\/core\/(stemExporter|naturalStemRenderer)(\.|$)|\/src\/editor\/adapters\/shareSheetView(\.|$)/;
const CC0_ACOUSTIC_RE = /\/src\/playback\/(core\/cc0AcousticCatalog|adapters\/cc0AcousticEngine)(\.|$)/;
const SOUNDFONT_RE = /\/src\/playback\/(core\/soundfont\w*|adapters\/soundfont\w*)(\.|$)/;
const AGENT_RE = /\/src\/core-client\/(wasmMcpClient|mcpTypes)(\.|$)|\/src\/editor\/adapters\/(agentBridgeModalView|browserAgentBridgeAdapter|byokComposeAdapter)(\.|$)/;
const ARRANGE_RE = /\/src\/editor\/adapters\/(arrangeLeftDockView|arrangeNotationPaletteView|arrangeRightInspectorView|choralLinterRailView|ghostDiffBarView|miniDslStripView|cursorMicroHudView|onCanvasTokenView)(\.|$)/;
const TIMBRE_RE = /\/src\/editor\/adapters\/(timbrePanelView|timbreSoundEngineSection)(\.|$)/;
const MODALS_RE = /\/src\/editor\/adapters\/(commandPaletteView|shortcutModalView|emptyPresetView)(\.|$)/;

/**
 * Pure priority classifier partitioning web/src into an acyclic 10-chunk DAG.
 * Never returns "index" so Rollup emits the entry chunk natively.
 */
function classifyManualChunk(rawId: string): string | undefined {
  const id = rawId.replace(/\\/g, "/");
  if (id.includes("/src/contracts/")) return "contracts";
  if (SHARE_STEM_RE.test(id)) return "share-stem";
  if (AGENT_RE.test(id)) return "agent";
  if (ARRANGE_RE.test(id)) return "arrange";
  if (TIMBRE_RE.test(id)) return "timbre";
  if (MODALS_RE.test(id)) return "modals";
  if (id.includes("/src/engraver/")) return "engraver";
  if (CC0_ACOUSTIC_RE.test(id)) return "cc0-acoustic";
  if (SOUNDFONT_RE.test(id)) return "soundfont";
  if (id.includes("/src/playback/")) return "playback";
  if (id.includes("/src/editor/domain/")) return "editor-domain";
  return undefined;
}

export default defineConfig({
  base: "./",
  define: {
    __JIWA_WASM_HASH__: JSON.stringify(fileContentHash("public/jiwa-core.wasm")),
    __JIWA_WASM_EXEC_HASH__: JSON.stringify(fileContentHash("public/wasm_exec.js")),
    __JIWA_DEMO_HASH__: JSON.stringify(fileContentHash("public/demos/ode-to-joy.jiwa.json")),
    __JIWA_VEROVIO_HASH__: JSON.stringify(filesContentHash(VEROVIO_VENDOR_FILES)),
  },
  build: {
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: false,
    target: "es2022",
    rollupOptions: {
      output: {
        manualChunks: classifyManualChunk
      }
    }
  },
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    clearMocks: true,
    restoreMocks: true
  }
});
