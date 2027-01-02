import { createNeoLifecycleGuard } from '../main/lifecycle';
let previewInput: HTMLInputElement | null = null;
let previewOwner: (() => boolean) | undefined;
let palettePreviewGuard: (() => boolean) | null = null;
const pendingPaletteValues = new Map<string, string>();
let palettePreviewFrame: number | null = null;
let paletteRestoreFrame: number | null = null;
let restorePaletteTransition: (() => void) | null = null;
let previewIdleTimer: number | null = null;
function clearPreviewIdleTimer(): void {
  if (previewIdleTimer !== null) window.clearTimeout(previewIdleTimer);
  previewIdleTimer = null;
}
export function cancelPalettePreview(owner?: () => boolean): void {
  if (owner && owner !== previewOwner) return;
  previewInput = null;
  previewOwner = undefined;
  palettePreviewGuard = null;
  clearPreviewIdleTimer();
  if (palettePreviewFrame !== null) cancelAnimationFrame(palettePreviewFrame);
  if (paletteRestoreFrame !== null) cancelAnimationFrame(paletteRestoreFrame);
  palettePreviewFrame = null;
  paletteRestoreFrame = null;
  pendingPaletteValues.clear();
  restorePaletteTransition?.();
  restorePaletteTransition = null;
  window.removeEventListener('pointerup', handlePalettePreviewEnd, true);
  window.removeEventListener('pointercancel', handlePalettePreviewEnd, true);
  window.removeEventListener('blur', handlePalettePreviewEnd);
}
function flushPalettePreview(): void {
  palettePreviewFrame = null;
  if (previewOwner && !previewOwner()) {
    pendingPaletteValues.clear();
    return;
  }
  for (const [name, value] of pendingPaletteValues) {
    document.documentElement.style.setProperty(name, value);
  }
  pendingPaletteValues.clear();
}
function flushPendingPreview(): void {
  if (palettePreviewFrame === null) return;
  cancelAnimationFrame(palettePreviewFrame);
  flushPalettePreview();
}
export function handlePalettePreviewEnd(event?: Event): void {
  if (event && event.target !== window && event.target !== previewInput) {
    if (previewInput?.isConnected || (event.type !== 'pointerup' && event.type !== 'pointercancel')) return;
  }
  const isCurrent = palettePreviewGuard;
  if (!isCurrent?.()) return;
  clearPreviewIdleTimer();
  if (paletteRestoreFrame !== null) return;
  flushPendingPreview();
  paletteRestoreFrame = requestAnimationFrame(() => {
    if (!isCurrent()) return;
    paletteRestoreFrame = requestAnimationFrame(() => {
      if (isCurrent()) cancelPalettePreview();
    });
  });
}
export function queuePalettePreview(input: HTMLInputElement, cssVar: string, value: string, owner?: () => boolean): void {
  if (palettePreviewGuard && previewOwner !== owner) {
    if (palettePreviewGuard()) flushPendingPreview();
    cancelPalettePreview();
  }
  if (!palettePreviewGuard) {
    previewOwner = owner;
    const isActive = createNeoLifecycleGuard();
    const guard = () => palettePreviewGuard === guard && isActive();
    palettePreviewGuard = guard;
  }
  const isCurrent = palettePreviewGuard;
  if (!isCurrent()) return;
  clearPreviewIdleTimer();
  previewInput = input;
  pendingPaletteValues.set(cssVar, value);
  if (paletteRestoreFrame !== null) {
    cancelAnimationFrame(paletteRestoreFrame);
    paletteRestoreFrame = null;
  }
  if (!restorePaletteTransition) {
    const style = document.documentElement.style;
    const property = '--b3-transition';
    const previous = style.getPropertyValue(property);
    const priority = style.getPropertyPriority(property);
    style.setProperty(property, '0s');
    restorePaletteTransition = () => {
      if (style.getPropertyValue(property) === '0s' && !style.getPropertyPriority(property)) {
        style.setProperty(property, previous, priority);
      }
    };
    window.addEventListener('pointerup', handlePalettePreviewEnd, true);
    window.addEventListener('pointercancel', handlePalettePreviewEnd, true);
    window.addEventListener('blur', handlePalettePreviewEnd);
  }
  if (palettePreviewFrame === null) {
    palettePreviewFrame = requestAnimationFrame(() => {
      if (isCurrent()) flushPalettePreview();
    });
  }
  previewIdleTimer = window.setTimeout(() => {
    if (isCurrent()) handlePalettePreviewEnd();
  }, 200);
}
