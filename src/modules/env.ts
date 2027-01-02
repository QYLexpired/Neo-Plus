import { getBackend, getFrontend } from 'siyuan';
export function isMobile(): boolean {
  return getFrontend().endsWith('mobile');
}
export function isMobileBackend(): boolean {
  return ['android', 'ios', 'harmony'].includes(getBackend());
}
export function isDesktopApp(): boolean {
  return getFrontend() === 'desktop';
}
export function isDesktopBrowser(): boolean {
  return getFrontend() === 'browser-desktop';
}
