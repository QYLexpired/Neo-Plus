import { isDesktopApp } from '../modules/env';
function getSystemAccentColor(): string | null {
  try {
    const remote = require('@electron/remote');
    const color = remote.systemPreferences.getAccentColor();
    if (color && typeof color === 'string') {
      return `#${color}`;
    }
  } catch {}
  return null;
}
function applySystemAccentColor(): void {
  const color = getSystemAccentColor();
  if (color) {
    document.documentElement.style.setProperty('--_basefollowsystem-color', color);
  }
}
let focusHandler: (() => void) | null = null;
export function initBaseFollowSystem(): void {
  if (!isDesktopApp()) return;
  applySystemAccentColor();
  if (focusHandler) return;
  focusHandler = () => {
    applySystemAccentColor();
  };
  window.addEventListener('focus', focusHandler);
}
export function destroyBaseFollowSystem(): void {
  document.documentElement.style.removeProperty('--_basefollowsystem-color');
  if (focusHandler) {
    window.removeEventListener('focus', focusHandler);
    focusHandler = null;
  }
}
