import type { BrowserFilePort } from "../domain/ports";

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

  public downloadTextFile(filename: string, content: string, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  public pickTextFile(accept: string): Promise<{ readonly name: string; readonly content: string } | null> {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = accept;
      input.addEventListener("change", async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        const content = await file.text();
        resolve({ name: file.name, content });
      });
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
