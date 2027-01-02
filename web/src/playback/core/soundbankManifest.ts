import { PlaybackDomainError } from "./errors";

export const DEFAULT_SOUNDBANK_BASE_URL = "https://edCariadhy.github.io/jiwa-soundbanks/";
export const MAX_MANIFEST_JSON_BYTES = 524_288;
export const MAX_MANIFEST_ASSETS = 512;
export const MAX_SINGLE_ASSET_BYTES = 268_435_456;
export const MAX_PACK_TOTAL_BYTES = 536_870_912;

const MAX_BASE_URL_LEN = 2048;
const MAX_ASSET_PATH_LEN = 512;
const MAX_PATH_SEGMENTS = 16;
const MAX_ID_LEN = 128;
const MAX_FAMILY_LEN = 64;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const WHITESPACE_RE = /\s/;
const ENCODED_SEP_RE = /%2e|%2f|%5c|%00/i;
const SAFE_SEGMENT_RE = /^[A-Za-z0-9._-]+$/;
const VERSION_TOKEN_RE = /^[0-9a-f]{8,64}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const ABSOLUTE_URL_RE = /^(https?):\/\/(\[[0-9a-fA-F:]+\]|[^/:?#]+)(?::(\d{1,5}))?(\/.*)?$/;
const FORBIDDEN_KEYS = ["__proto__", "constructor", "prototype"] as const;
const LOCALHOST_RAW = new Set(["localhost", "127.0.0.1", "[::1]"]);
const LOCALHOST_PARSED = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export type RemoteSoundbankEngineId = "studio-samples" | "cc0-acoustic" | "soundfont";
export type SoundbankAssetFormat = "ogg" | "wav" | "mp3" | "flac" | "sf2" | "sf3" | "json";

const ALLOWED_ENGINES = new Set<string>(["studio-samples", "cc0-acoustic", "soundfont"]);
const ALLOWED_LICENSES = new Set<string>(["CC0-1.0", "CC0", "CC-BY-4.0", "MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0"]);
const ALLOWED_FORMATS = new Set<string>(["ogg", "wav", "mp3", "flac", "sf2", "sf3", "json"]);
const ALLOWED_MIMES = new Set<string>([
  "audio/ogg", "audio/wav", "audio/x-wav", "audio/mpeg", "audio/flac",
  "application/octet-stream", "application/json", "audio/x-soundfont",
]);

export interface SoundbankManifestAsset {
  readonly id: string;
  readonly path: string;
  readonly bytes: number;
  readonly format?: SoundbankAssetFormat;
  readonly mime?: string;
  readonly sha256?: string;
  readonly family?: string;
  readonly rootMidi?: number;
  readonly minVelocity?: number;
  readonly maxVelocity?: number;
  readonly minMidi?: number;
  readonly maxMidi?: number;
  readonly sampleRate?: number;
  readonly loop?: boolean;
  readonly loopStartSample?: number;
  readonly loopEndSample?: number;
}

export interface SoundbankManifest {
  readonly schemaVersion: "1.0";
  readonly engineId: RemoteSoundbankEngineId;
  readonly packId: string;
  readonly license: string;
  readonly totalBytes: number;
  readonly assets: readonly SoundbankManifestAsset[];
}

function invalid(msg: string): never {
  throw new PlaybackDomainError("ErrInvalidPlaybackPlan", msg);
}
const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

function assertCleanUrlString(raw: unknown, maxLen: number, label: string): string {
  if (typeof raw !== "string" || raw.trim().length === 0) invalid(`${label} must be a non-empty string`);
  if (raw.length > maxLen) invalid(`${label} exceeds ${maxLen} characters`);
  if (CONTROL_CHAR_RE.test(raw) || WHITESPACE_RE.test(raw)) invalid(`${label} contains control chars or whitespace`);
  if (raw.includes("\\") || raw.includes("?") || raw.includes("#")) invalid(`${label} contains disallowed delimiter`);
  if (ENCODED_SEP_RE.test(raw)) invalid(`${label} contains encoded separator`);
  return raw;
}

function validateSafeSegments(segments: readonly string[], label: string): void {
  if (segments.length > MAX_PATH_SEGMENTS) invalid(`${label} exceeds ${MAX_PATH_SEGMENTS} segments`);
  for (const seg of segments) {
    if (!seg || seg === "." || seg === ".." || !SAFE_SEGMENT_RE.test(seg)) {
      invalid(`${label} contains invalid segment`);
    }
  }
}

function parseAbsoluteBase(raw: string): string {
  if (raw.includes("@")) invalid("Soundbank base URL must not contain userinfo");
  const match = ABSOLUTE_URL_RE.exec(raw);
  if (!match) invalid("Soundbank base URL has unsupported scheme or authority");
  const [, scheme, rawHostRaw, rawPort, rawPath = "/"] = match;
  if (rawPort !== undefined && (!Number.isInteger(Number(rawPort)) || Number(rawPort) < 1 || Number(rawPort) > 65535)) {
    invalid("Soundbank base URL has invalid port");
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    invalid("Soundbank base URL is malformed");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    invalid("Soundbank base URL must not include credentials, query, or fragment");
  }
  if (scheme === "http" && (!LOCALHOST_RAW.has(rawHostRaw!.toLowerCase()) || !LOCALHOST_PARSED.has(parsed.hostname.toLowerCase()))) {
    invalid("HTTP soundbank base URL is only allowed for literal localhost hosts");
  }
  const trimmedPath = rawPath.replace(/\/+$/, "");
  if (trimmedPath && trimmedPath.slice(1).split("/").some((s) => s === "." || s === "..")) {
    invalid("Soundbank base URL must not contain dot segments");
  }
  const authorityEnd = raw.indexOf("/", scheme!.length + 3);
  const originPart = authorityEnd === -1 ? raw : raw.slice(0, authorityEnd);
  return `${originPart}${trimmedPath ? `${trimmedPath}/` : "/"}`;
}

export class SoundbankAssetPath {
  private constructor(private readonly value: string) {}

  static parse(raw: unknown): SoundbankAssetPath {
    const clean = assertCleanUrlString(raw, MAX_ASSET_PATH_LEN, "Soundbank asset path");
    if (clean.startsWith("/") || clean.endsWith("/") || clean.includes(":")) {
      invalid("Soundbank asset path must be relative without leading/trailing '/' or ':'");
    }
    const segments = clean.split("/");
    validateSafeSegments(segments, "Soundbank asset path");
    return new SoundbankAssetPath(segments.join("/"));
  }

  asString(): string {
    return this.value;
  }

  extension(): string {
    const file = this.value.slice(this.value.lastIndexOf("/") + 1);
    const dot = file.lastIndexOf(".");
    return dot <= 0 || dot === file.length - 1 ? "" : file.slice(dot + 1).toLowerCase();
  }

  isSoundFontBinary(): boolean {
    const ext = this.extension();
    return ext === "sf2" || ext === "sf3";
  }
}

export class SoundbankBaseUrl {
  private constructor(
    private readonly normalized: string,
    private readonly relative: boolean
  ) {}

  static parse(raw: unknown): SoundbankBaseUrl {
    const clean = assertCleanUrlString(raw, MAX_BASE_URL_LEN, "Soundbank base URL");
    if (clean.startsWith("./")) {
      const rest = clean.slice(2).replace(/\/+$/, "");
      if (!rest) return new SoundbankBaseUrl("./", true);
      const segments = rest.split("/");
      validateSafeSegments(segments, "Soundbank base URL");
      return new SoundbankBaseUrl(`./${segments.join("/")}/`, true);
    }
    return new SoundbankBaseUrl(parseAbsoluteBase(clean), false);
  }

  static tryParse(raw: unknown): SoundbankBaseUrl | null {
    try {
      return SoundbankBaseUrl.parse(raw);
    } catch {
      return null;
    }
  }

  asString(): string {
    return this.normalized;
  }

  isRelative(): boolean {
    return this.relative;
  }

  resolveAsset(assetPath: string | SoundbankAssetPath, versionToken?: string): string {
    const asset = assetPath instanceof SoundbankAssetPath ? assetPath : SoundbankAssetPath.parse(assetPath);
    if (versionToken !== undefined && !VERSION_TOKEN_RE.test(versionToken)) {
      invalid("Soundbank asset versionToken must be 8-64 lowercase hex characters");
    }
    const base = this.relative ? new URL(this.normalized, "https://soundbank.local/") : new URL(this.normalized);
    const resolved = new URL(asset.asString(), base);
    if (resolved.origin !== base.origin || !resolved.pathname.startsWith(base.pathname)) {
      invalid("Resolved soundbank asset escapes base URL");
    }
    return `${this.normalized}${asset.asString()}${versionToken !== undefined ? `?v=${versionToken}` : ""}`;
  }
}

function assertPlainSafeObject(raw: unknown, label: string): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) invalid(`${label} must be a plain object`);
  const proto: unknown = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) invalid(`${label} must be a plain object`);
  for (const key of FORBIDDEN_KEYS) {
    if (hasOwn(raw, key)) invalid(`${label} contains forbidden key '${key}'`);
  }
  return raw as Record<string, unknown>;
}

function readInt(obj: Record<string, unknown>, key: string, min: number, max: number, label: string): number {
  const val = hasOwn(obj, key) ? obj[key] : undefined;
  if (typeof val !== "number" || !Number.isInteger(val) || val < min || val > max) {
    invalid(`${label}.${key} must be an integer in [${min}, ${max}]`);
  }
  return val;
}

function readOptionalInt(
  obj: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  label: string
): number | undefined {
  if (!hasOwn(obj, key) || obj[key] === undefined) return undefined;
  return readInt(obj, key, min, max, label);
}

function readOptionalString(obj: Record<string, unknown>, key: string, label: string): string | undefined {
  if (!hasOwn(obj, key) || obj[key] === undefined) return undefined;
  const val = obj[key];
  if (typeof val !== "string" || val.trim().length === 0) invalid(`${label}.${key} must be a non-empty string`);
  return val;
}

function parseManifestAsset(raw: unknown, idx: number): { asset: SoundbankManifestAsset; path: SoundbankAssetPath } {
  const label = `assets[${idx}]`;
  const obj = assertPlainSafeObject(raw, label);
  const id = readOptionalString(obj, "id", label);
  if (!id || id.length > MAX_ID_LEN) invalid(`${label}.id must be 1..${MAX_ID_LEN} chars`);
  if (!hasOwn(obj, "path")) invalid(`${label}.path is required`);
  const parsedPath = SoundbankAssetPath.parse(obj["path"]);
  const bytes = readInt(obj, "bytes", 1, MAX_SINGLE_ASSET_BYTES, label);

  const format = readOptionalString(obj, "format", label);
  if (format !== undefined && !ALLOWED_FORMATS.has(format)) invalid(`${label}.format '${format}' is unsupported`);
  const mime = readOptionalString(obj, "mime", label);
  if (mime !== undefined && !ALLOWED_MIMES.has(mime)) invalid(`${label}.mime '${mime}' is unsupported`);
  const sha256 = readOptionalString(obj, "sha256", label);
  if (sha256 !== undefined && !SHA256_HEX_RE.test(sha256)) invalid(`${label}.sha256 must be 64 lowercase hex chars`);
  const family = readOptionalString(obj, "family", label);
  if (family !== undefined && family.length > MAX_FAMILY_LEN) invalid(`${label}.family exceeds ${MAX_FAMILY_LEN} chars`);

  const rootMidi = readOptionalInt(obj, "rootMidi", 0, 127, label);
  const minVelocity = readOptionalInt(obj, "minVelocity", 0, 127, label);
  const maxVelocity = readOptionalInt(obj, "maxVelocity", 0, 127, label);
  const minMidi = readOptionalInt(obj, "minMidi", 0, 127, label);
  const maxMidi = readOptionalInt(obj, "maxMidi", 0, 127, label);
  if (minVelocity !== undefined && maxVelocity !== undefined && minVelocity > maxVelocity) {
    invalid(`${label}.minVelocity (${minVelocity}) must not exceed maxVelocity (${maxVelocity})`);
  }
  if (minMidi !== undefined && maxMidi !== undefined && minMidi > maxMidi) {
    invalid(`${label}.minMidi (${minMidi}) must not exceed maxMidi (${maxMidi})`);
  }
  const srRaw = hasOwn(obj, "sampleRate") ? obj["sampleRate"] : undefined;
  if (srRaw !== undefined && (typeof srRaw !== "number" || !Number.isFinite(srRaw) || srRaw < 8000 || srRaw > 192_000)) {
    invalid(`${label}.sampleRate must be in [8000, 192000]`);
  }
  const hasLoop = hasOwn(obj, "loop") && obj["loop"] !== undefined;
  if (hasLoop && typeof obj["loop"] !== "boolean") invalid(`${label}.loop must be a boolean`);
  const loopStart = readOptionalInt(obj, "loopStartSample", 0, Number.MAX_SAFE_INTEGER, label);
  const loopEnd = readOptionalInt(obj, "loopEndSample", 0, Number.MAX_SAFE_INTEGER, label);
  if (obj["loop"] === true && loopStart !== undefined && loopEnd !== undefined && loopEnd <= loopStart) {
    invalid(`${label}.loopEndSample must exceed loopStartSample`);
  }

  return {
    path: parsedPath,
    asset: Object.freeze({
      id,
      path: parsedPath.asString(),
      bytes,
      ...(format !== undefined ? { format: format as SoundbankAssetFormat } : {}),
      ...(mime !== undefined ? { mime } : {}),
      ...(sha256 !== undefined ? { sha256 } : {}),
      ...(family !== undefined ? { family } : {}),
      ...(rootMidi !== undefined ? { rootMidi } : {}),
      ...(minVelocity !== undefined ? { minVelocity } : {}),
      ...(maxVelocity !== undefined ? { maxVelocity } : {}),
      ...(minMidi !== undefined ? { minMidi } : {}),
      ...(maxMidi !== undefined ? { maxMidi } : {}),
      ...(srRaw !== undefined ? { sampleRate: srRaw } : {}),
      ...(hasLoop ? { loop: obj["loop"] as boolean } : {}),
      ...(loopStart !== undefined ? { loopStartSample: loopStart } : {}),
      ...(loopEnd !== undefined ? { loopEndSample: loopEnd } : {}),
    }),
  };
}

export class SoundbankManifestSpecification {
  validateRawJsonSize(rawJson: string): void {
    if (typeof rawJson !== "string") invalid("Soundbank manifest JSON must be a string");
    if (new TextEncoder().encode(rawJson).byteLength > MAX_MANIFEST_JSON_BYTES) {
      invalid(`Soundbank manifest JSON exceeds ${MAX_MANIFEST_JSON_BYTES} bytes`);
    }
  }

  parseAndFreeze(raw: unknown): SoundbankManifest {
    const obj = assertPlainSafeObject(raw, "Soundbank manifest");
    if ((hasOwn(obj, "schemaVersion") ? obj["schemaVersion"] : undefined) !== "1.0") {
      invalid("Soundbank manifest schemaVersion must be '1.0'");
    }
    const engineId = readOptionalString(obj, "engineId", "Soundbank manifest");
    if (!engineId || !ALLOWED_ENGINES.has(engineId)) invalid("Soundbank manifest engineId is invalid");
    const packId = readOptionalString(obj, "packId", "Soundbank manifest");
    if (!packId || packId.length > MAX_ID_LEN) invalid(`Soundbank manifest packId must be 1..${MAX_ID_LEN} chars`);
    const license = readOptionalString(obj, "license", "Soundbank manifest");
    if (!license || !ALLOWED_LICENSES.has(license)) invalid("Soundbank manifest license is not permitted");
    const totalBytes = readInt(obj, "totalBytes", 1, MAX_PACK_TOTAL_BYTES, "Soundbank manifest");
    const rawAssets = hasOwn(obj, "assets") ? obj["assets"] : undefined;
    if (!Array.isArray(rawAssets) || rawAssets.length < 1 || rawAssets.length > MAX_MANIFEST_ASSETS) {
      invalid(`Soundbank manifest assets must contain 1..${MAX_MANIFEST_ASSETS} entries`);
    }

    const seenIds = new Set<string>();
    const seenPaths = new Set<string>();
    const assets: SoundbankManifestAsset[] = [];
    let summed = 0;
    let hasSf = false;
    for (let i = 0; i < rawAssets.length; i += 1) {
      const entry = parseManifestAsset(rawAssets[i], i);
      if (seenIds.has(entry.asset.id)) invalid(`Duplicate soundbank asset id '${entry.asset.id}'`);
      if (seenPaths.has(entry.asset.path)) invalid(`Duplicate soundbank asset path '${entry.asset.path}'`);
      seenIds.add(entry.asset.id);
      seenPaths.add(entry.asset.path);
      summed += entry.asset.bytes;
      if (summed > MAX_PACK_TOTAL_BYTES) invalid(`Soundbank assets exceed ${MAX_PACK_TOTAL_BYTES} total bytes`);
      if (entry.path.isSoundFontBinary() || entry.asset.format === "sf2" || entry.asset.format === "sf3") hasSf = true;
      assets.push(entry.asset);
    }
    if (summed !== totalBytes) invalid(`Soundbank totalBytes (${totalBytes}) != sum (${summed})`);
    if (engineId === "soundfont" && !hasSf) invalid("SoundFont manifest must include at least one .sf2 or .sf3 asset");

    return Object.freeze({
      schemaVersion: "1.0" as const,
      engineId: engineId as RemoteSoundbankEngineId,
      packId,
      license,
      totalBytes,
      assets: Object.freeze(assets),
    });
  }
}

const DEFAULT_MANIFEST_SPEC = new SoundbankManifestSpecification();

export const normalizeSoundbankBaseUrl = (raw: unknown): string => SoundbankBaseUrl.parse(raw).asString();
export const tryNormalizeSoundbankBaseUrl = (raw: unknown): string | null => SoundbankBaseUrl.tryParse(raw)?.asString() ?? null;
export const resolveSoundbankAssetUrl = (baseUrl: string, assetPath: string, versionToken?: string): string =>
  SoundbankBaseUrl.parse(baseUrl).resolveAsset(assetPath, versionToken);
export const parseSoundbankManifest = (raw: unknown): SoundbankManifest => DEFAULT_MANIFEST_SPEC.parseAndFreeze(raw);

export function parseSoundbankManifestJson(rawJson: string): SoundbankManifest {
  DEFAULT_MANIFEST_SPEC.validateRawJsonSize(rawJson);
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    invalid("Soundbank manifest JSON is malformed");
  }
  return DEFAULT_MANIFEST_SPEC.parseAndFreeze(parsed);
}
