// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ImportFileRejectedError,
  MAX_MXL_IMPORT_BYTES,
  MAX_TEXT_IMPORT_BYTES,
  MUSICXML_FILE_ACCEPT,
} from "../../domain/importFilePolicy";
import { BrowserFileAdapter } from "../browserFileAdapter";

interface MockFileSpec {
  readonly name: string;
  readonly size: number;
  readonly arrayBuffer: () => Promise<ArrayBuffer>;
}

function stubFileInput(file: MockFileSpec | null, trigger: (input: HTMLInputElement) => void): HTMLInputElement {
  const origCreate = document.createElement.bind(document);
  let capturedInput: HTMLInputElement | null = null;
  vi.spyOn(document, "createElement").mockImplementation((tag: string, options?: ElementCreationOptions) => {
    const el = origCreate(tag, options);
    if (tag.toLowerCase() === "input") {
      const input = el as HTMLInputElement;
      capturedInput = input;
      Object.defineProperty(input, "files", {
        configurable: true,
        get: () => (file ? ([file] as unknown as FileList) : ([] as unknown as FileList)),
      });
      vi.spyOn(input, "click").mockImplementation(() => {
        trigger(input);
      });
    }
    return el;
  });
  return capturedInput!;
}

describe("BrowserFileAdapter.pickBinaryFile (FX-8.2–FX-8.6)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("reads exact raw binary bytes without UTF-8 replacement (FX-8.2)", async () => {
    const raw = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]);
    const arrayBuffer = vi.fn().mockResolvedValue(raw.buffer.slice(0));
    let seenAccept = "";
    stubFileInput({ name: "test.mxl", size: raw.byteLength, arrayBuffer }, (input) => {
      seenAccept = input.accept;
      queueMicrotask(() => input.dispatchEvent(new Event("change")));
    });

    const adapter = new BrowserFileAdapter();
    const picked = await adapter.pickBinaryFile(MUSICXML_FILE_ACCEPT);
    adapter.dispose();

    expect(seenAccept).toBe(MUSICXML_FILE_ACCEPT);
    expect(picked).not.toBeNull();
    expect(picked?.name).toBe("test.mxl");
    expect(picked?.size).toBe(6);
    expect(Array.from(picked!.bytes)).toEqual([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]);
    expect(arrayBuffer).toHaveBeenCalledTimes(1);
  });

  it("resolves null cleanly on cancel event (FX-8.3)", async () => {
    stubFileInput(null, (input) => {
      queueMicrotask(() => input.dispatchEvent(new Event("cancel")));
    });

    const adapter = new BrowserFileAdapter();
    const picked = await adapter.pickBinaryFile(MUSICXML_FILE_ACCEPT);
    adapter.dispose();

    expect(picked).toBeNull();
  });

  it("resolves null after 300ms window.focus fallback when cancel is absent (FX-8.4)", async () => {
    vi.useFakeTimers();
    stubFileInput(null, () => {
      window.dispatchEvent(new Event("focus"));
    });

    const adapter = new BrowserFileAdapter();
    const promise = adapter.pickBinaryFile(MUSICXML_FILE_ACCEPT);

    await vi.advanceTimersByTimeAsync(299);
    let settled = false;
    void promise.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(await promise).toBeNull();
    adapter.dispose();
  });

  it("rejects 0 B files before calling arrayBuffer() (FX-8.5)", async () => {
    const arrayBuffer = vi.fn();
    stubFileInput({ name: "empty.mxl", size: 0, arrayBuffer }, (input) => {
      queueMicrotask(() => input.dispatchEvent(new Event("change")));
    });

    const adapter = new BrowserFileAdapter();
    await expect(adapter.pickBinaryFile(MUSICXML_FILE_ACCEPT)).rejects.toBeInstanceOf(ImportFileRejectedError);
    expect(arrayBuffer).toHaveBeenCalledTimes(0);
    adapter.dispose();
  });

  it("rejects oversized .mxl and .musicxml files before calling arrayBuffer() (FX-8.6)", async () => {
    const mxlSpy = vi.fn();
    stubFileInput({ name: "huge.mxl", size: MAX_MXL_IMPORT_BYTES + 1, arrayBuffer: mxlSpy }, (input) => {
      queueMicrotask(() => input.dispatchEvent(new Event("change")));
    });
    const adapter = new BrowserFileAdapter();
    await expect(adapter.pickBinaryFile(MUSICXML_FILE_ACCEPT)).rejects.toMatchObject({
      domainError: { code: "ErrUnsupportedMusicXML" },
    });
    expect(mxlSpy).toHaveBeenCalledTimes(0);

    vi.restoreAllMocks();
    const xmlSpy = vi.fn();
    stubFileInput({ name: "huge.musicxml", size: MAX_TEXT_IMPORT_BYTES + 1, arrayBuffer: xmlSpy }, (input) => {
      queueMicrotask(() => input.dispatchEvent(new Event("change")));
    });
    await expect(adapter.pickBinaryFile(MUSICXML_FILE_ACCEPT)).rejects.toMatchObject({
      domainError: { code: "ErrUnsupportedMusicXML" },
    });
    expect(xmlSpy).toHaveBeenCalledTimes(0);
    adapter.dispose();
  });
});

describe("BrowserFileAdapter.downloadTextFile (FX-04b–FX-04c, M4.2–M4.3)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function stubBlobAndDownload() {
    let capturedBlob: Blob | null = null;
    let capturedDownload = "";
    let clicked = 0;

    const createObjectURL = vi.fn((blob: Blob) => {
      capturedBlob = blob;
      return "blob:jiwa-test-url";
    });
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: revokeObjectURL });

    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string, options?: ElementCreationOptions) => {
      const el = origCreate(tag, options);
      if (tag.toLowerCase() === "a") {
        vi.spyOn(el as HTMLAnchorElement, "click").mockImplementation(() => {
          capturedDownload = (el as HTMLAnchorElement).download;
          clicked += 1;
        });
      }
      return el;
    });

    return {
      createObjectURL,
      revokeObjectURL,
      getBlob: () => capturedBlob,
      getDownload: () => capturedDownload,
      getClicked: () => clicked,
    };
  }

  function readBlobBytes(blob: Blob): Promise<number[]> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(Array.from(new Uint8Array(reader.result as ArrayBuffer)));
      reader.onerror = () => reject(reader.error ?? new Error("FileReader failed"));
      reader.readAsArrayBuffer(blob);
    });
  }

  function readBlobText(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error("FileReader failed"));
      reader.readAsText(blob);
    });
  }

  it("copies sliced Uint8Array payloads into an audio/wav Blob and defers URL.revokeObjectURL by 5000ms (FX-04b, M4.2, M4.3)", async () => {
    vi.useFakeTimers();
    const harness = stubBlobAndDownload();
    const backing = new Uint8Array([0xaa, 0xbb, 0x52, 0x49, 0x46, 0x46, 0xcc, 0xdd]);
    const slice = backing.subarray(2, 6); // "RIFF"

    const adapter = new BrowserFileAdapter();
    adapter.downloadTextFile("abide-with-me-full.wav", slice, "audio/wav");
    // Mutating the source backing array after calling downloadTextFile must not corrupt the Blob copy (M4.3)
    backing.fill(0);

    expect(harness.getClicked()).toBe(1);
    expect(harness.getDownload()).toBe("abide-with-me-full.wav");
    expect(harness.createObjectURL).toHaveBeenCalledTimes(1);
    const blob = harness.getBlob()!;
    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBe(4);
    // Deferred revoke must NOT fire synchronously or before 5000ms (M4.2)
    expect(harness.revokeObjectURL).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(4999);
    expect(harness.revokeObjectURL).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(harness.revokeObjectURL).toHaveBeenCalledWith("blob:jiwa-test-url");

    // Read actual Blob contents after switching back to real timers (jsdom FileReader uses setTimeout)
    vi.useRealTimers();
    expect(await readBlobBytes(blob)).toEqual([0x52, 0x49, 0x46, 0x46]);
    adapter.dispose();
  });

  it("keeps plain string downloads working with deferred revoke (FX-04c)", async () => {
    vi.useFakeTimers();
    const harness = stubBlobAndDownload();

    const adapter = new BrowserFileAdapter();
    adapter.downloadTextFile("score.jiwa.json", '{"ok":true}', "application/json");

    expect(harness.getClicked()).toBe(1);
    expect(harness.getDownload()).toBe("score.jiwa.json");
    const blob = harness.getBlob()!;
    expect(blob.type).toBe("application/json");

    await vi.advanceTimersByTimeAsync(5000);
    expect(harness.revokeObjectURL).toHaveBeenCalledWith("blob:jiwa-test-url");

    vi.useRealTimers();
    expect(await readBlobText(blob)).toBe('{"ok":true}');
    adapter.dispose();
  });
});
