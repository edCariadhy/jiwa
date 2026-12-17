import type { BrowserFilePort } from "../domain/ports";

/**
 * Browser file download, <input type="file"> picker, and beforeunload dirty guard adapter.
 */
export class BrowserFileAdapter implements BrowserFilePort {
  private unloadHandler: ((e: BeforeUnloadEvent) => void) | null = null;

  public downloadJson(filename: string, content: string): void {
    const blob = new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  public pickJsonFile(): Promise<string | null> {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".jiwa.json,application/json";
      input.style.display = "none";

      let settled = false;
      const cleanup = () => {
        input.remove();
        window.removeEventListener("focus", handleFocusReturn);
      };

      const handleFocusReturn = () => {
        setTimeout(() => {
          if (!settled) {
            settled = true;
            cleanup();
            resolve(null);
          }
        }, 300);
      };

      input.addEventListener("change", async () => {
        settled = true;
        const file = input.files?.[0];
        cleanup();
        if (!file) {
          resolve(null);
          return;
        }
        try {
          resolve(await file.text());
        } catch {
          resolve(null);
        }
      });

      window.addEventListener("focus", handleFocusReturn, { once: true });
      document.body.append(input);
      input.click();
    });
  }

  public setDirtyUnloadGuard(isDirty: boolean): void {
    if (isDirty && !this.unloadHandler) {
      this.unloadHandler = (e: BeforeUnloadEvent) => {
        e.preventDefault();
        e.returnValue = "";
      };
      window.addEventListener("beforeunload", this.unloadHandler);
    } else if (!isDirty && this.unloadHandler) {
      window.removeEventListener("beforeunload", this.unloadHandler);
      this.unloadHandler = null;
    }
  }

  public dispose(): void {
    this.setDirtyUnloadGuard(false);
  }
}
