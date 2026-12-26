import { getFrontend } from 'siyuan';
export function isMobile(): boolean {
  return getFrontend().endsWith('mobile');
}
export function isDesktopApp(): boolean {
  return getFrontend() === 'desktop';
}
