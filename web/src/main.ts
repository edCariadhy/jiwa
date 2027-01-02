import "./styles/editor.css";
import type { EngraverLayoutMode, EnsemblePreset } from "./contracts";
import { WasmScoreCoreClient } from "./core-client/wasmClient";
import { BrowserBarReviewStore } from "./editor/adapters/browserBarReviewStore";
import { BrowserFileAdapter } from "./editor/adapters/browserFileAdapter";
import { EditorShell, type EditorConfig } from "./editor/adapters/editorShell";
import { LazyAgentBridgeAdapter } from "./editor/adapters/lazyAgentBridgeAdapter";
import { StudioMoodAdapter } from "./editor/adapters/studioMoodAdapter";
import { TimbreStorageAdapter } from "./editor/adapters/timbreStorageAdapter";
import { createVerovioEngraver } from "./engraver";
import { createLiveWebAudioPlaybackRuntime } from "./playback/liveRuntime";
import { ServiceWorkerRegistrar, runProgressiveMount } from "./progressiveBoot";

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
  const agentBridge = new LazyAgentBridgeAdapter({
    loadMcpBridge: async () => {
      const { WasmMcpClient } = await import("./core-client/wasmMcpClient");
      return new WasmMcpClient();
    },
  });
  const barReview = new BrowserBarReviewStore();
  Object.defineProperty(window, "__jiwaExtensions", {
    value: Object.freeze({ barReview: barReview.createFrozenExtensionSurface() }),
    configurable: true,
    enumerable: true,
  });
  const engraver = createVerovioEngraver();
  const { player: playback, loadStemExporter } = createLiveWebAudioPlaybackRuntime({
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
    loadNotasiAngkaEngraver: () =>
      import("./engraver/notasiAngkaEngraver").then((m) => m.createNotasiAngkaEngraver()),
    pbCtrl: playback,
    pbPlan: playback,
    pbRehearse: playback,
    pbAudition: playback,
    pbObs: playback,
    pbQuality: playback,
    pbSoundEngine: playback,
    pbDispose: playback,
    files: new BrowserFileAdapter(),
    loadStemExporter,
    timbreStorage: new TimbreStorageAdapter(),
    agentBridge,
    barReview,
    studioMood,
    config,
  });

  await runProgressiveMount(appRoot, (root) => shell.mount(root), document);
  new ServiceWorkerRegistrar({ isDev: import.meta.env.DEV }).schedule();
}

void bootstrap();
