import "./styles/tokens.css";
import "./styles/editor.css";

import type { EngraverPort, PlaybackPort, ScoreCorePort } from "./contracts";
import { EditorShell, type EditorConfig } from "./editor/adapters/editorShell";
import { createVerovioEngraver } from "./engraver";
import { createWebAudioPlayer } from "./playback";

interface CoreClientModule {
  readonly WasmScoreCoreClient?: new () => ScoreCorePort;
  readonly createWasmScoreCoreClient?: () => ScoreCorePort;
}

const coreClientModules = import.meta.glob<CoreClientModule>(
  ["./core-client/index.ts", "./core-client/wasmClient.ts"],
  { eager: true },
);

function parseEditorConfig(search: string): EditorConfig {
  const params = new URLSearchParams(search);
  const scaleRaw = Number(params.get("scale"));
  return {
    pageWidthPx: 920,
    scale: Number.isFinite(scaleRaw) && scaleRaw > 0 ? scaleRaw : 40,
    overflowFlashMs: 600,
  };
}

function createDefaultScoreCore(): ScoreCorePort {
  const mod =
    coreClientModules["./core-client/index.ts"] ??
    coreClientModules["./core-client/wasmClient.ts"];
  if (mod?.createWasmScoreCoreClient) {
    return mod.createWasmScoreCoreClient();
  }
  if (mod?.WasmScoreCoreClient) {
    return new mod.WasmScoreCoreClient();
  }
  throw new Error(
    "WasmScoreCoreClient is not available yet (expected ./core-client/index.ts or ./core-client/wasmClient.ts).",
  );
}

export interface BootPorts {
  readonly scoreCore?: ScoreCorePort;
  readonly engraver?: EngraverPort;
  readonly playback?: PlaybackPort;
}

export async function bootEditorApp(
  root: HTMLElement,
  ports: BootPorts = {},
): Promise<EditorShell> {
  const config = parseEditorConfig(window.location.search);
  const scoreCore = ports.scoreCore ?? createDefaultScoreCore();
  const engraver = ports.engraver ?? createVerovioEngraver();
  const playback = ports.playback ?? createWebAudioPlayer();

  const shell = new EditorShell(root, {
    scoreCore,
    engraver,
    playback,
    config,
  });
  await shell.boot();
  const demoSlug = new URLSearchParams(window.location.search).get("demo");
  if (demoSlug) {
    await shell.loadDemoScore(demoSlug);
  }
  return shell;
}

const appRoot = document.getElementById("app");
if (appRoot) {
  void bootEditorApp(appRoot);
}
