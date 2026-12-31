import "./styles/editor.css";
import type { EngraverLayoutMode, EnsemblePreset } from "./contracts";
import { WasmMcpClient, WasmScoreCoreClient } from "./core-client";
import { BrowserAgentBridgeAdapter } from "./editor/adapters/browserAgentBridgeAdapter";
import { BrowserBarReviewStore } from "./editor/adapters/browserBarReviewStore";
import { BrowserFileAdapter } from "./editor/adapters/browserFileAdapter";
import { ByokComposeAdapter } from "./editor/adapters/byokComposeAdapter";
import { EditorShell, type EditorConfig } from "./editor/adapters/editorShell";
import { StudioMoodAdapter } from "./editor/adapters/studioMoodAdapter";
import { TimbreStorageAdapter } from "./editor/adapters/timbreStorageAdapter";
import { createVerovioEngraver } from "./engraver";
import { createWebAudioPlaybackRuntime } from "./playback";

interface AppBootstrapConfig extends EditorConfig {
  readonly forceSynth: boolean;
}

function parseConfig(): AppBootstrapConfig {
  const params = new URLSearchParams(window.location.search);
  const layoutMode: EngraverLayoutMode =
    params.get("layout") === "paginated" ? "paginated" : "continuous";
  const presetParam = params.get("preset");
  const initialPreset: EnsemblePreset | undefined =
    presetParam === "satb-choir" ||
    presetParam === "ssaattbb-choir" ||
    presetParam === "satb-piano" ||
    presetParam === "single-melody" ||
    presetParam === "string-quartet" ||
    presetParam === "clarinet-piano"
      ? presetParam
      : undefined;

  return {
    layoutMode,
    initialHash: window.location.hash,
    initialPreset,
    viewportWidth: window.innerWidth,
    forceSynth: params.get("audio") === "synth",
  };
}

async function bootstrap(): Promise<void> {
  const appRoot = document.getElementById("app");
  if (!appRoot) return;

  const studioMood = new StudioMoodAdapter();
  studioMood.hydrate(window.location.search);

  const config = parseConfig();
  const core = new WasmScoreCoreClient();
  const mcp = new WasmMcpClient();
  const byok = new ByokComposeAdapter();
  const agentBridge = new BrowserAgentBridgeAdapter(mcp, byok);
  const barReview = new BrowserBarReviewStore();
  Object.defineProperty(window, "__jiwaExtensions", {
    value: Object.freeze({ barReview: barReview.createFrozenExtensionSurface() }),
    configurable: true,
    enumerable: true,
  });
  const engraver = createVerovioEngraver();
  const { player: playback, stemExporter } = createWebAudioPlaybackRuntime({
    forceSynth: config.forceSynth,
  });

  const shell = new EditorShell({
    coreLife: core,
    coreCmd: core,
    coreQuery: core,
    corePersist: core,
    coreInterop: core,
    coreRulePacks: core,
    engraver,
    pbCtrl: playback,
    pbPlan: playback,
    pbRehearse: playback,
    pbAudition: playback,
    pbObs: playback,
    pbQuality: playback,
    pbDispose: playback,
    files: new BrowserFileAdapter(),
    stemExporter,
    timbreStorage: new TimbreStorageAdapter(),
    agentBridge,
    barReview,
    studioMood,
    config,
  });

  await shell.mount(appRoot);
}

void bootstrap();
