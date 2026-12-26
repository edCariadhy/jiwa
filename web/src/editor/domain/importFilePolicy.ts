import type { DomainError } from "../../contracts";

export type ImportFileKind = "mxl" | "musicxml" | "json" | "unknown";

export interface ImportFileMetadata {
  readonly name: string;
  readonly size: number;
}

export type ImportFileValidationResult =
  | { readonly ok: true; readonly descriptor: ImportFileDescriptor }
  | { readonly ok: false; readonly error: DomainError };

export const MAX_MXL_IMPORT_BYTES = 16 * 1024 * 1024;
export const MAX_TEXT_IMPORT_BYTES = 32 * 1024 * 1024;

export const MUSICXML_FILE_ACCEPT =
  ".mxl,.musicxml,.xml,application/vnd.recordare.musicxml,application/vnd.recordare.musicxml+xml,application/xml,text/xml";

export const JIWA_JSON_FILE_ACCEPT = ".json,.jiwa.json";

export class ImportFileRejectedError extends Error {
  public readonly domainError: DomainError;

  public constructor(domainError: DomainError) {
    super(domainError.message);
    this.name = "ImportFileRejectedError";
    this.domainError = domainError;
  }
}

export class ImportFileDescriptor {
  public readonly name: string;
  public readonly size: number;

  private constructor(name: string, size: number) {
    this.name = name;
    this.size = size;
  }

  public static fromMetadata(meta: ImportFileMetadata): ImportFileDescriptor {
    return new ImportFileDescriptor(meta.name, meta.size);
  }

  public kind(): ImportFileKind {
    const lower = this.name.toLowerCase();
    if (lower.endsWith(".mxl")) return "mxl";
    if (lower.endsWith(".musicxml") || lower.endsWith(".xml")) return "musicxml";
    if (lower.endsWith(".json")) return "json";
    return "unknown";
  }

  public maxBytes(): number {
    return this.kind() === "mxl" ? MAX_MXL_IMPORT_BYTES : MAX_TEXT_IMPORT_BYTES;
  }

  public isEmpty(): boolean {
    return !Number.isFinite(this.size) || this.size <= 0;
  }

  public exceedsLimit(): boolean {
    return !Number.isFinite(this.size) || this.size > this.maxBytes();
  }

  public toRejectionError(): DomainError | null {
    if (this.isEmpty()) {
      return { code: "ErrUnsupportedMusicXML", message: "Cannot import empty file." };
    }
    if (this.exceedsLimit()) {
      return {
        code: "ErrUnsupportedMusicXML",
        message: "File exceeds maximum allowed size (16 MiB for .mxl, 32 MiB for XML/JSON).",
      };
    }
    return null;
  }
}

export class ImportFilePolicy {
  public static validateMetadata(meta: ImportFileMetadata): ImportFileValidationResult {
    const descriptor = ImportFileDescriptor.fromMetadata(meta);
    const error = descriptor.toRejectionError();
    if (error !== null) return { ok: false, error };
    return { ok: true, descriptor };
  }

  public static toDomainError(
    err: unknown,
    fallbackCode: DomainError["code"] = "ErrUnsupportedMusicXML",
  ): DomainError {
    if (err instanceof ImportFileRejectedError) return err.domainError;
    if (err instanceof Error) return { code: fallbackCode, message: err.message };
    return { code: fallbackCode, message: String(err) };
  }
}
