import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePlaybackConfig } from "../../config";
import type {
  PlaybackQualityMode,
  PlaybackQualityPort,
  SoundbankLoaderPort,
  SoundEngineControlPort,
  SoundEngineFallbackReason,
  SoundEngineId,
  SoundEngineLoader,
  SoundEnginePhase,
  SoundEnginePlugin,
  SoundEngineRegistrar,
  SoundEngineRegistry,
} from "../../ports";
import { PlaybackDomainError } from "../errors";
import {
  DEFAULT_SOUNDBANK_BASE_URL,
  MAX_MANIFEST_ASSETS,
  MAX_MANIFEST_JSON_BYTES,
  MAX_PACK_TOTAL_BYTES,
  MAX_SINGLE_ASSET_BYTES,
  SoundbankAssetPath,
  SoundbankBaseUrl,
  SoundbankManifestSpecification,
  normalizeSoundbankBaseUrl,
  parseSoundbankManifest,
  parseSoundbankManifestJson,
  resolveSoundbankAssetUrl,
  tryNormalizeSoundbankBaseUrl,
} from "../soundbankManifest";
import {
  SoundEngineActivationMachine,
  mapLoaderFailureToFallbackReason,
} from "../soundEngineMachine";

const FX_MANIFEST_CC0_VALID = {
  schemaVersion: "1.0",
  engineId: "cc0-acoustic",
  packId: "chamber-strings-v1",
  license: "CC0-1.0",
  totalBytes: 4200000,
  assets: [
    {
      id: "violin-c4",
      path: "strings/violin-c4.ogg",
      bytes: 2000000,
      format: "ogg",
      mime: "audio/ogg",
      sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      family: "strings",
      rootMidi: 60,
      sampleRate: 48000,
      loop: true,
      loopStartSample: 12000,
      loopEndSample: 96000,
    },
    {
      id: "cello-c3",
      path: "strings/cello-c3.ogg",
      bytes: 2200000,
      format: "ogg",
      mime: "audio/ogg",
      sha256: "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
      family: "strings",
      rootMidi: 48,
      sampleRate: 48000,
      loop: false,
    },
  ],
};

const FX_MANIFEST_SF2_VALID = {
  schemaVersion: "1.0",
  engineId: "soundfont",
  packId: "general-choir-v1",
  license: "MIT",
  totalBytes: 1048576,
  assets: [
    {
      id: "choir-sf2",
      path: "sf2/general-choir.sf2",
      bytes: 1048576,
      format: "sf2",
      mime: "application/octet-stream",
    },
  ],
};

function expectInvalidPlan(fn: () => unknown): void {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(PlaybackDomainError);
  expect((caught as PlaybackDomainError).code).toBe("ErrInvalidPlaybackPlan");
}

describe("AC-1: consumer-owned ports & frozen contracts", () => {
  it("exports exact four-mode SoundEngine types and preserves PlaybackQualityPort", () => {
    type AssertExact<T, U> = [T] extends [U] ? ([U] extends [T] ? true : never) : never;
    const idCheck: AssertExact<SoundEngineId, "fast-offline" | "studio-samples" | "cc0-acoustic" | "soundfont"> = true;
    const phaseCheck: AssertExact<SoundEnginePhase, "idle" | "loading" | "ready" | "fallback" | "error"> = true;
    const reasonCheck: AssertExact<
      SoundEngineFallbackReason,
      | "force-synth-locked"
      | "not-registered"
      | "load-failed"
      | "activation-failed"
      | "offline"
      | "http-error"
      | "timeout"
      | "invalid-manifest"
      | "cancelled"
      | "disposed"
    > = true;
    const qualityCheck: AssertExact<PlaybackQualityMode, "fast-offline" | "studio-samples"> = true;
    const loaderCheck: AssertExact<SoundEngineLoader, () => Promise<SoundEnginePlugin>> = true;
    expect(idCheck && phaseCheck && reasonCheck && qualityCheck && loaderCheck).toBe(true);

    // Ensure key counts via typed shape records.
    const loaderKeys: Record<keyof SoundbankLoaderPort, true> = {
      loadManifest: true,
      loadAsset: true,
      dispose: true,
    };
    const pluginKeys: Record<keyof SoundEnginePlugin, true> = {
      id: true,
      activate: true,
      getVoiceRenderer: true,
      deactivate: true,
      dispose: true,
    };
    const registrarKeys: Record<keyof SoundEngineRegistrar, true> = { register: true };
    const registryKeys: Record<keyof SoundEngineRegistry, true> = {
      activate: true,
      getActiveVoiceRenderer: true,
      getStatus: true,
      onStatusChange: true,
      dispose: true,
    };
    const controlKeys: Record<keyof SoundEngineControlPort, true> = {
      getSoundEngine: true,
      setSoundEngine: true,
      getSoundEngineStatus: true,
      onSoundEngineStatus: true,
      loadLocalSoundFont: true,
      clearLocalSoundFont: true,
      getLocalSoundFont: true,
    };
    const qualityPortKeys: Record<keyof PlaybackQualityPort, true> = {
      getQualityMode: true,
      setQualityMode: true,
      onQualityModeChange: true,
    };
    expect(Object.keys(loaderKeys)).toHaveLength(3);
    expect(Object.keys(pluginKeys)).toHaveLength(5);
    expect(Object.keys(registrarKeys)).toHaveLength(1);
    expect(Object.keys(registryKeys)).toHaveLength(5);
    expect(Object.keys(controlKeys)).toHaveLength(7);
    expect(Object.keys(qualityPortKeys)).toHaveLength(3);
  });

  it("keeps web/src/playback/ports.ts 100% type-only and editor/domain/ports.ts at 15 interfaces", () => {
    const portsPath = path.resolve(__dirname, "../../ports.ts");
    const portsSrc = fs.readFileSync(portsPath, "utf8");
    expect(portsSrc).not.toMatch(/^\s*export\s+(const|let|var|function|class)\s+/m);

    const editorPortsPath = path.resolve(__dirname, "../../../editor/domain/ports.ts");
    const editorSrc = fs.readFileSync(editorPortsPath, "utf8");
    const count = (editorSrc.match(/^\s*export\s+interface\s+/gm) ?? []).length;
    expect(count).toBe(15);
  });
});

describe("AC-2: soundbank config precedence & validation", () => {
  it("applies defaults, env override, runtime override precedence, and invalid fallback", () => {
    const def = resolvePlaybackConfig({}, "", {});
    expect(def.soundbankBaseUrl).toBe(DEFAULT_SOUNDBANK_BASE_URL);
    expect(def.soundbankFetchTimeoutMs).toBe(15000);

    const fromEnv = resolvePlaybackConfig({}, "", {
      VITE_SOUNDBANK_BASE_URL: "https://cdn.example.org/banks",
    });
    expect(fromEnv.soundbankBaseUrl).toBe("https://cdn.example.org/banks/");

    const fromOverride = resolvePlaybackConfig(
      { soundbankBaseUrl: "https://override.example.org/audio/" },
      "",
      { VITE_SOUNDBANK_BASE_URL: "https://env.example.org/banks/" }
    );
    expect(fromOverride.soundbankBaseUrl).toBe("https://override.example.org/audio/");

    const invalidOverrideWithEnv = resolvePlaybackConfig(
      { soundbankBaseUrl: "javascript:alert(1)" },
      "",
      { VITE_SOUNDBANK_BASE_URL: "https://env.example.org/banks/" }
    );
    expect(invalidOverrideWithEnv.soundbankBaseUrl).toBe("https://env.example.org/banks/");

    for (const bad of ["", "   ", "http://evil.example.com/", "ftp://host/x"]) {
      const res = resolvePlaybackConfig({ soundbankBaseUrl: bad }, "", {});
      expect(res.soundbankBaseUrl).toBe(DEFAULT_SOUNDBANK_BASE_URL);
    }
  });

  it("clamps soundbankFetchTimeoutMs and ignores non-finite values while preserving forceSynth", () => {
    expect(resolvePlaybackConfig({ soundbankFetchTimeoutMs: 0 }, "", {}).soundbankFetchTimeoutMs).toBe(1);
    expect(resolvePlaybackConfig({ soundbankFetchTimeoutMs: -500 }, "", {}).soundbankFetchTimeoutMs).toBe(1);
    expect(resolvePlaybackConfig({ soundbankFetchTimeoutMs: 999999 }, "", {}).soundbankFetchTimeoutMs).toBe(300000);
    expect(resolvePlaybackConfig({ soundbankFetchTimeoutMs: 25000 }, "", {}).soundbankFetchTimeoutMs).toBe(25000);
    expect(resolvePlaybackConfig({ soundbankFetchTimeoutMs: Number.NaN }, "", {}).soundbankFetchTimeoutMs).toBe(15000);
    expect(resolvePlaybackConfig({ soundbankFetchTimeoutMs: Number.POSITIVE_INFINITY }, "", {}).soundbankFetchTimeoutMs).toBe(15000);

    const locked = resolvePlaybackConfig({ forceSynth: true, qualityMode: "studio-samples" }, "", {});
    expect(locked.forceSynth).toBe(true);
    expect(locked.qualityMode).toBe("fast-offline");
  });
});

describe("AC-3: pure manifest URL & path security", () => {
  it("normalizes valid HTTPS, localhost HTTP, and relative base URLs and resolves assets safely", () => {
    expect(normalizeSoundbankBaseUrl("https://edCariadhy.github.io/jiwa-soundbanks")).toBe(
      "https://edCariadhy.github.io/jiwa-soundbanks/"
    );
    expect(normalizeSoundbankBaseUrl("https://edCariadhy.github.io/jiwa-soundbanks/")).toBe(
      "https://edCariadhy.github.io/jiwa-soundbanks/"
    );
    expect(normalizeSoundbankBaseUrl("https://cdn.example.org/banks")).toBe("https://cdn.example.org/banks/");
    expect(normalizeSoundbankBaseUrl("http://localhost:8080/banks")).toBe("http://localhost:8080/banks/");
    expect(normalizeSoundbankBaseUrl("http://127.0.0.1:4173/audio")).toBe("http://127.0.0.1:4173/audio/");
    expect(normalizeSoundbankBaseUrl("http://[::1]:4173/audio")).toBe("http://[::1]:4173/audio/");
    expect(normalizeSoundbankBaseUrl("./audio/soundbanks")).toBe("./audio/soundbanks/");
    expect(SoundbankBaseUrl.parse("./banks/").isRelative()).toBe(true);
    expect(SoundbankBaseUrl.parse("https://cdn.example.org/banks").isRelative()).toBe(false);

    expect(
      resolveSoundbankAssetUrl("https://edCariadhy.github.io/jiwa-soundbanks/", "strings/violin-c4.ogg")
    ).toBe("https://edCariadhy.github.io/jiwa-soundbanks/strings/violin-c4.ogg");
    expect(
      resolveSoundbankAssetUrl("https://edCariadhy.github.io/jiwa-soundbanks/", "strings/violin-c4.ogg", "abcdef01")
    ).toBe("https://edCariadhy.github.io/jiwa-soundbanks/strings/violin-c4.ogg?v=abcdef01");
    expect(resolveSoundbankAssetUrl("./audio/banks", "sf2/choir.sf2", "0123456789abcdef")).toBe(
      "./audio/banks/sf2/choir.sf2?v=0123456789abcdef"
    );
    expect(SoundbankAssetPath.parse("sf2/choir.sf3").isSoundFontBinary()).toBe(true);
    expect(SoundbankAssetPath.parse("strings/violin.ogg").isSoundFontBinary()).toBe(false);
  });

  it("rejects all security mutant base URLs, asset paths, and versionTokens", () => {
    const badBases: unknown[] = [
      "javascript:alert(1)",
      "data:text/plain,hi",
      "file:///etc/passwd",
      "ftp://example.com/bank/",
      "http://example.com/bank/",
      "http://2130706433/bank/",
      "http://0x7f000001/bank/",
      "http://127.1/bank/",
      "http://localhost.evil.com/bank/",
      "https://@evil.com/bank/",
      "https://user:pass@edCariadhy.github.io/jiwa-soundbanks/",
      "http://localhost@evil.com/",
      "https://cdn.example.org/a\u0000b/",
      "https://cdn.example.org/a\nb/",
      "https://cdn.example.org/a b/",
      "https://cdn.example.org/a\\b/",
      "https://cdn.example.org/bank?x=1",
      "https://cdn.example.org/bank#frag",
      "https://example.com/a%2f..%2fb/",
      "./audio/%2e%2e/secret",
      "./audio/a%5cb",
      "./audio/a%00b",
      "",
      null,
      123,
      `https://cdn.example.org/${"a".repeat(2049)}`,
      "././a",
      "./../a",
      `./${Array.from({ length: 17 }, (_, i) => `s${i}`).join("/")}`,
    ];
    for (const bad of badBases) {
      expect(tryNormalizeSoundbankBaseUrl(bad), `expected null for ${String(bad)}`).toBeNull();
      expectInvalidPlan(() => normalizeSoundbankBaseUrl(bad));
    }

    const badPaths: string[] = [
      "/abs/path.ogg",
      "//evil.com/x.ogg",
      "strings/sub/",
      "https://evil.com/x.ogg",
      "strings\\x.ogg",
      "strings/x.ogg?a=1",
      "strings/x.ogg#frag",
      "../escape.ogg",
      "./x.ogg",
      "strings/../other.ogg",
      `a/${"x".repeat(513)}.ogg`,
      `${Array.from({ length: 17 }, (_, i) => `p${i}`).join("/")}.ogg`,
      "strings/x.ogg\u0000",
    ];
    for (const bad of badPaths) {
      expectInvalidPlan(() => resolveSoundbankAssetUrl(DEFAULT_SOUNDBANK_BASE_URL, bad));
    }

    for (const badToken of ["xyz", "abc1234", "a".repeat(65), "ABCDEF01"]) {
      expectInvalidPlan(() =>
        resolveSoundbankAssetUrl(DEFAULT_SOUNDBANK_BASE_URL, "strings/violin-c4.ogg", badToken)
      );
    }
  });
});

describe("AC-4: manifest schema bounds & immutability", () => {
  it("parses and deeply freezes valid CC0 and SoundFont manifests and all permissive licenses", () => {
    const cc0 = parseSoundbankManifest(FX_MANIFEST_CC0_VALID);
    expect(cc0.packId).toBe("chamber-strings-v1");
    expect(cc0.assets).toHaveLength(2);
    expect(Object.isFrozen(cc0)).toBe(true);
    expect(Object.isFrozen(cc0.assets)).toBe(true);
    expect(Object.isFrozen(cc0.assets[0])).toBe(true);
    expect(() => {
      (cc0 as { packId: string }).packId = "mutated";
    }).toThrow();

    const sf2 = parseSoundbankManifestJson(JSON.stringify(FX_MANIFEST_SF2_VALID));
    expect(sf2.engineId).toBe("soundfont");
    expect(sf2.assets[0]?.format).toBe("sf2");

    for (const license of ["CC0-1.0", "CC0", "CC-BY-4.0", "MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0"]) {
      expect(parseSoundbankManifest({ ...FX_MANIFEST_CC0_VALID, license }).license).toBe(license);
    }
    const ccBySf = parseSoundbankManifest({ ...FX_MANIFEST_SF2_VALID, license: "CC-BY-4.0" });
    expect(ccBySf.license).toBe("CC-BY-4.0");
    expect(Object.isFrozen(ccBySf)).toBe(true);
    expect(Object.isFrozen(ccBySf.assets)).toBe(true);
    expect(Object.isFrozen(ccBySf.assets[0])).toBe(true);
    for (const engineId of ["studio-samples", "cc0-acoustic"]) {
      expect(parseSoundbankManifest({ ...FX_MANIFEST_CC0_VALID, engineId }).engineId).toBe(engineId);
    }
    expectInvalidPlan(() => parseSoundbankManifest({ ...FX_MANIFEST_CC0_VALID, engineId: "fast-offline" }));
  });

  it("enforces byte ceilings, count limits, uniqueness, licenses, pollution guards, and .sf2/.sf3 requirement", () => {
    const spec = new SoundbankManifestSpecification();
    expectInvalidPlan(() => spec.validateRawJsonSize(" ".repeat(MAX_MANIFEST_JSON_BYTES + 1)));
    expectInvalidPlan(() => parseSoundbankManifestJson(" ".repeat(MAX_MANIFEST_JSON_BYTES + 1)));

    expectInvalidPlan(() => parseSoundbankManifest({ ...FX_MANIFEST_CC0_VALID, totalBytes: 0, assets: [] }));
    const assets512 = Array.from({ length: MAX_MANIFEST_ASSETS }, (_, i) => ({
      id: `a-${i}`,
      path: `p/a-${i}.ogg`,
      bytes: 1,
    }));
    expect(
      parseSoundbankManifest({ ...FX_MANIFEST_CC0_VALID, totalBytes: MAX_MANIFEST_ASSETS, assets: assets512 }).assets
    ).toHaveLength(MAX_MANIFEST_ASSETS);
    const assets513 = [...assets512, { id: "a-512", path: "p/a-512.ogg", bytes: 1 }];
    expectInvalidPlan(() =>
      parseSoundbankManifest({ ...FX_MANIFEST_CC0_VALID, totalBytes: 513, assets: assets513 })
    );

    expect(
      parseSoundbankManifest({
        ...FX_MANIFEST_CC0_VALID,
        totalBytes: MAX_SINGLE_ASSET_BYTES,
        assets: [{ id: "big", path: "p/big.ogg", bytes: MAX_SINGLE_ASSET_BYTES }],
      }).totalBytes
    ).toBe(MAX_SINGLE_ASSET_BYTES);
    expectInvalidPlan(() =>
      parseSoundbankManifest({
        ...FX_MANIFEST_CC0_VALID,
        totalBytes: MAX_SINGLE_ASSET_BYTES + 1,
        assets: [{ id: "big", path: "p/big.ogg", bytes: MAX_SINGLE_ASSET_BYTES + 1 }],
      })
    );
    expectInvalidPlan(() =>
      parseSoundbankManifest({
        ...FX_MANIFEST_CC0_VALID,
        totalBytes: MAX_PACK_TOTAL_BYTES + 1,
        assets: [
          { id: "b1", path: "p/b1.ogg", bytes: MAX_SINGLE_ASSET_BYTES },
          { id: "b2", path: "p/b2.ogg", bytes: MAX_SINGLE_ASSET_BYTES },
          { id: "b3", path: "p/b3.ogg", bytes: 1 },
        ],
      })
    );

    expectInvalidPlan(() => parseSoundbankManifest({ ...FX_MANIFEST_CC0_VALID, totalBytes: 4199999 }));
    expectInvalidPlan(() => parseSoundbankManifest({ ...FX_MANIFEST_CC0_VALID, totalBytes: 4200001 }));
    expectInvalidPlan(() =>
      parseSoundbankManifest({
        ...FX_MANIFEST_CC0_VALID,
        assets: [FX_MANIFEST_CC0_VALID.assets[0]!, { ...FX_MANIFEST_CC0_VALID.assets[1]!, id: "violin-c4" }],
      })
    );
    expectInvalidPlan(() =>
      parseSoundbankManifest({
        ...FX_MANIFEST_CC0_VALID,
        assets: [
          FX_MANIFEST_CC0_VALID.assets[0]!,
          { ...FX_MANIFEST_CC0_VALID.assets[1]!, path: "strings/violin-c4.ogg" },
        ],
      })
    );

    for (const license of [
      "CC-BY-SA-4.0",
      "CC-BY-NC-4.0",
      "CC-BY-NC-SA-4.0",
      "CC-BY",
      "GPL-3.0",
      "Proprietary",
      "",
    ]) {
      expectInvalidPlan(() => parseSoundbankManifest({ ...FX_MANIFEST_CC0_VALID, license }));
    }
    expectInvalidPlan(() => parseSoundbankManifest({ ...FX_MANIFEST_CC0_VALID, schemaVersion: "2.0" }));

    const protoJson = JSON.stringify({ ...FX_MANIFEST_CC0_VALID }).replace("{", '{"__proto__":{"polluted":true},');
    expectInvalidPlan(() => parseSoundbankManifestJson(protoJson));
    expect((({}) as { polluted?: boolean }).polluted).toBeUndefined();
    expectInvalidPlan(() =>
      parseSoundbankManifestJson(JSON.stringify({ ...FX_MANIFEST_CC0_VALID }).replace("{", '{"constructor":{},'))
    );
    expectInvalidPlan(() =>
      parseSoundbankManifestJson(JSON.stringify({ ...FX_MANIFEST_CC0_VALID }).replace("{", '{"prototype":{},'))
    );

    expectInvalidPlan(() =>
      parseSoundbankManifest({
        ...FX_MANIFEST_SF2_VALID,
        assets: [{ id: "only-ogg", path: "sf2/not-sf2.ogg", bytes: 1048576, format: "ogg" }],
      })
    );

    expectInvalidPlan(() => parseSoundbankManifest([]));
    expectInvalidPlan(() => parseSoundbankManifest(null));
    expectInvalidPlan(() => parseSoundbankManifest("str"));
    expectInvalidPlan(() =>
      parseSoundbankManifest({
        ...FX_MANIFEST_CC0_VALID,
        totalBytes: 10,
        assets: [{ id: "bad", path: "a/b.ogg", bytes: 10, sha256: "a".repeat(63) }],
      })
    );
    expectInvalidPlan(() =>
      parseSoundbankManifest({
        ...FX_MANIFEST_CC0_VALID,
        totalBytes: 10,
        assets: [{ id: "bad", path: "a/b.ogg", bytes: 10, format: "exe" }],
      })
    );
    expectInvalidPlan(() =>
      parseSoundbankManifest({
        ...FX_MANIFEST_CC0_VALID,
        totalBytes: 10,
        assets: [{ id: "bad", path: "a/b.ogg", bytes: 10.5 }],
      })
    );
  });
});

describe("SD-1: SoundEngineActivationMachine pure reducer", () => {
  it("fences stale progress, load, and activate events and enforces forceSynth & dispose", () => {
    const machine = new SoundEngineActivationMachine({ forceSynth: false });
    expect(machine.status().phase).toBe("idle");

    const req1 = machine.dispatch({ type: "RequestActivation", engineId: "cc0-acoustic", isRegistered: true });
    const gen1 = machine.status().generation;
    expect(gen1).toBe(1);
    expect(req1.some((e) => e.type === "InvokeLoader" && e.engineId === "cc0-acoustic")).toBe(true);

    const req2 = machine.dispatch({ type: "RequestActivation", engineId: "soundfont", isRegistered: true });
    const gen2 = machine.status().generation;
    expect(gen2).toBe(2);
    expect(req2.some((e) => e.type === "AbortPending")).toBe(true);

    expect(
      machine.dispatch({
        type: "ProgressReported",
        generation: gen1,
        progress: { phase: "asset", assetPath: "a.ogg", loadedBytes: 10, totalBytes: 100, fraction: 0.1, fromCache: false },
      })
    ).toEqual([]);
    expect(machine.dispatch({ type: "PluginLoaded", generation: gen1, engineId: "cc0-acoustic" })).toEqual([
      { type: "DisposeStalePlugin", engineId: "cc0-acoustic" },
    ]);
    expect(machine.dispatch({ type: "PluginActivated", generation: gen1, engineId: "cc0-acoustic" })).toEqual([
      { type: "DisposeStalePlugin", engineId: "cc0-acoustic" },
    ]);

    expect(machine.dispatch({ type: "PluginLoaded", generation: gen2, engineId: "soundfont" })).toEqual([
      { type: "ActivatePlugin", engineId: "soundfont", generation: gen2 },
    ]);
    const act = machine.dispatch({ type: "PluginActivated", generation: gen2, engineId: "soundfont" });
    expect(machine.activeEngineId()).toBe("soundfont");
    expect(machine.status().phase).toBe("ready");
    expect(act.some((e) => e.type === "NotifyStatus")).toBe(true);

    // Same-engine ready reactivation is idempotent without forceReload.
    expect(machine.dispatch({ type: "RequestActivation", engineId: "soundfont", isRegistered: true })).toEqual([]);

    // forceReload bumps generation, aborts pending work, and re-invokes loader without self-deactivating.
    const reloadFx = machine.dispatch({
      type: "RequestActivation",
      engineId: "soundfont",
      isRegistered: true,
      forceReload: true,
    });
    const gen3 = machine.status().generation;
    expect(gen3).toBe(gen2 + 1);
    expect(reloadFx.some((e) => e.type === "AbortPending")).toBe(true);
    expect(reloadFx.some((e) => e.type === "InvokeLoader" && e.engineId === "soundfont" && e.generation === gen3)).toBe(true);
    const reloadAct = machine.dispatch({ type: "PluginActivated", generation: gen3, engineId: "soundfont" });
    expect(reloadAct.some((e) => e.type === "DeactivateOutgoing")).toBe(false);
    expect(machine.activeEngineId()).toBe("soundfont");
    expect(machine.status().phase).toBe("ready");

    // Unregistered fallback deactivates outgoing.
    const unreg = machine.dispatch({ type: "RequestActivation", engineId: "cc0-acoustic", isRegistered: false });
    expect(unreg.some((e) => e.type === "DeactivateOutgoing" && e.engineId === "soundfont")).toBe(true);
    expect(machine.activeEngineId()).toBe("fast-offline");
    expect(machine.status().fallbackReason).toBe("not-registered");

    // Dispose is terminal.
    const disp = machine.dispatch({ type: "Dispose" });
    expect(disp.map((e) => e.type)).toEqual(["AbortPending", "DisposeAllPlugins", "ClearListeners"]);
    expect(machine.isDisposed()).toBe(true);
    expect(machine.dispatch({ type: "RequestActivation", engineId: "studio-samples", isRegistered: true })).toEqual([]);

    // forceSynth lock blocks loader invocation.
    const locked = new SoundEngineActivationMachine({ forceSynth: true });
    const lfx = locked.dispatch({ type: "RequestActivation", engineId: "studio-samples", isRegistered: true });
    expect(lfx.some((e) => e.type === "InvokeLoader")).toBe(false);
    expect(locked.status().fallbackReason).toBe("force-synth-locked");
    expect(locked.status().generation).toBe(1);

    // Failure reason mapping.
    expect(mapLoaderFailureToFallbackReason("aborted")).toBe("cancelled");
    expect(mapLoaderFailureToFallbackReason("invalid-url")).toBe("invalid-manifest");
    expect(mapLoaderFailureToFallbackReason("size-limit-exceeded")).toBe("load-failed");
  });
});
