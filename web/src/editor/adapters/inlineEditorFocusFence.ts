/**
 * Pure zero-DOM focus fence coordinating effect-before-render ordering and
 * 60fps playhead ticks for inline token editors keyed by monotonic openKey.
 */
export class InlineEditorFocusFence {
  private mountedOpenKey: number | null = null;
  private lastFocusedOpenKey: number | null = null;
  private pendingFocus = false;

  public armFocus(): void {
    this.pendingFocus = true;
  }

  public isMountedFor(openKey: number): boolean {
    return this.mountedOpenKey === openKey;
  }

  public markMounted(openKey: number): void {
    this.mountedOpenKey = openKey;
  }

  public consumeFocusGrant(openKey: number, inInlineScope: boolean): boolean {
    if (!inInlineScope) return false;
    if (!this.pendingFocus && this.lastFocusedOpenKey === openKey) return false;
    this.lastFocusedOpenKey = openKey;
    this.pendingFocus = false;
    return true;
  }

  public reset(): void {
    this.mountedOpenKey = null;
    this.lastFocusedOpenKey = null;
    this.pendingFocus = false;
  }
}
