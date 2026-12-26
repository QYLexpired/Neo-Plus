import { ensureCss, removeCss } from './cssloader';
import { isDesktopApp, isDesktopBrowser } from './env';
const styleKey = 'modules-scrollbarstyle';
const macCss = `body {
  scrollbar-width: thin !important;
  scrollbar-color: var(--b3-scroll-color) transparent !important;
}`;
const customCss = `::-webkit-scrollbar {
  background-color: transparent !important;
  width: 12px !important;
  height: 12px !important;
}
::-webkit-scrollbar-thumb {
  border: 2px solid transparent !important;
  border-radius: 8px !important;
  background-clip: padding-box !important;
  background-color: var(--b3-scroll-color) !important;
  box-shadow: none !important;
}
::-webkit-scrollbar-thumb:hover {
  background-color: var(--b3-scroll-color-hover) !important;
}`;
export function getScrollbarCss(pdfExport = false): string {
  const desktopApp = isDesktopApp();
  if (desktopApp && navigator.platform.includes('Mac')) return macCss;
  if (pdfExport) return '';
  return desktopApp || isDesktopBrowser() ? customCss : '';
}
export function initScrollbarStyle(): void {
  ensureCss(styleKey, getScrollbarCss());
}
export function destroyScrollbarStyle(): void {
  removeCss(styleKey);
}
