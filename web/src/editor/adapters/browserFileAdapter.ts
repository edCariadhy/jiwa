import { ImportFilePolicy, ImportFileRejectedError } from "../domain/importFilePolicy";
import type { BrowserFilePort, PickedBinaryFile } from "../domain/ports";

export class BrowserFileAdapter implements BrowserFilePort {
  private dirtyGuardActive = false;
  private readonly onBeforeUnload = (ev: BeforeUnloadEvent): void => {
    if (!this.dirtyGuardActive) return;
    ev.preventDefault();
    ev.returnValue = "";
  };

  public constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("beforeunload", this.onBeforeUnload);
    }
  }

  public downloadTextFile(filename: string, content: string | Uint8Array, mimeType: string): void {
    const payload: BlobPart = content instanceof Uint8Array ? new Uint8Array(content) : content;
    const blob = new Blob([payload], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (typeof setTimeout === "function") {
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } else {
      URL.revokeObjectURL(url);
    }
  }

  public pickBinaryFile(accept: string): Promise<PickedBinaryFile | null> {
    return new Promise((resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = accept;

      let settled = false;
      let focusTimer: ReturnType<typeof setTimeout> | null = null;

      const onWindowFocus = (): void => {
        if (settled || focusTimer !== null) return;
        focusTimer = setTimeout(() => {
          if (settled) return;
          if (input.files && input.files.length > 0) return;
          settle(() => resolve(null));
        }, 300);
      };

      const onCancel = (): void => {
        settle(() => resolve(null));
      };

      const onChange = (): void => {
        const file = input.files?.[0];
        if (!file) {
          settle(() => resolve(null));
          return;
        }
        const verdict = ImportFilePolicy.validateMetadata({ name: file.name, size: file.size });
        if (!verdict.ok) {
          settle(() => reject(new ImportFileRejectedError(verdict.error)));
          return;
        }
        void file.arrayBuffer().then(
          (buf) => settle(() => resolve({ name: file.name, size: file.size, bytes: new Uint8Array(buf) })),
          (err: unknown) => settle(() => reject(err)),
        );
      };

      const settle = (action: () => void): void => {
        if (settled) return;
        settled = true;
        if (focusTimer !== null) {
          clearTimeout(focusTimer);
          focusTimer = null;
        }
        input.removeEventListener("change", onChange);
        input.removeEventListener("cancel", onCancel);
        if (typeof window !== "undefined") {
          window.removeEventListener("focus", onWindowFocus);
        }
        action();
      };

      input.addEventListener("change", onChange);
      input.addEventListener("cancel", onCancel);
      if (typeof window !== "undefined") {
        window.addEventListener("focus", onWindowFocus);
      }
      input.click();
    });
  }

  public async copyToClipboard(text: string): Promise<boolean> {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  public setDirtyUnloadGuard(isDirty: boolean): void {
    this.dirtyGuardActive = isDirty;
  }

  public dispose(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("beforeunload", this.onBeforeUnload);
    }
  }
}
