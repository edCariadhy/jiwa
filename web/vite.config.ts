import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

function fileContentHash(relPath: string): string {
  const abs = resolve(__dirname, relPath);
  if (!existsSync(abs)) {
    return "dev";
  }
  return createHash("sha256").update(readFileSync(abs)).digest("hex").slice(0, 12);
}

export default defineConfig({
  base: "./",
  define: {
    __JIWA_WASM_HASH__: JSON.stringify(fileContentHash("public/jiwa-core.wasm")),
    __JIWA_WASM_EXEC_HASH__: JSON.stringify(fileContentHash("public/wasm_exec.js")),
    __JIWA_DEMO_HASH__: JSON.stringify(fileContentHash("public/demos/ode-to-joy.jiwa.json")),
  },
  build: {
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: false,
    target: "es2022",
    rollupOptions: {
      output: {
        manualChunks: undefined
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
