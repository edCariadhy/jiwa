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
