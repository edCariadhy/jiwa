import type { EditorAction, EditorSnapshot } from "../domain/actions";

export class EmptyPresetView {
  public readonly root: HTMLElement;

  public constructor(dispatch: (action: EditorAction) => void) {
    this.root = document.createElement("div");
    this.root.className = "jiwa-empty-picker";
    this.root.hidden = true;
    this.root.style.textAlign = "center";
    this.root.style.padding = "48px 16px";

    const title = document.createElement("h2");
    title.textContent = "Start a New Score";

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.justifyContent = "center";
    actions.style.flexWrap = "wrap";
    actions.style.gap = "10px";

    const buttons: readonly [string, EditorAction][] = [
      ["New SATB Choir", { type: "SelectPreset", preset: "satb-choir" }],
      ["New SATB + Piano", { type: "SelectPreset", preset: "satb-piano" }],
      ["Single Melody", { type: "SelectPreset", preset: "single-melody" }],
      ["New: String Quartet", { type: "SelectPreset", preset: "string-quartet" }],
      ["New: Clarinet + Piano", { type: "SelectPreset", preset: "clarinet-piano" }],
      ["Import .jiwa.json", { type: "OpenJsonRequested" }],
      ["Import .musicxml / .mxl", { type: "ImportMusicXmlRequested" }],
      ["Abide With Me (Demo)", { type: "LoadDemoRequested" }],
    ];
    for (const [label, act] of buttons) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "jiwa-btn";
      b.textContent = label;
      if (act.type === "ImportMusicXmlRequested") b.dataset.testid = "empty-import-musicxml-btn";
      b.addEventListener("click", () => dispatch(act));
      actions.appendChild(b);
    }

    this.root.append(title, actions);
  }

  public render(snap: EditorSnapshot): void {
    this.root.hidden = snap.substate !== "EmptyPresetPicker";
  }
}
