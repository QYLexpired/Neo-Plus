import { getThemeMode } from '../modules/thememode';
import { initScrollbarStyle, destroyScrollbarStyle } from '../modules/scrollbarstyle';
import { initNeoIcons, destroyNeoIcons } from './icons';
import { initTopBar, destroyTopBar } from './topbar';
import { initStatusHidden, destroyStatusHidden } from '../modules/statushidden';
import { initLayout, destroyLayout } from '../modules/layout';
import { initFetchMonitor, destroyFetchMonitor } from '../modules/fetchmonitor';
import { initSvgFilter, destroySvgFilter } from '../modules/svgfilter';
import { initPalette, destroyPalette } from '../palette/manager';
import { initTexture, destroyTexture } from '../texture/manager';
import { initMulticolumnSlashMenu, destroyMulticolumnSlashMenu } from '../appearance/multicolumnslashmenu';
import { initCardSearchList, destroyCardSearchList } from '../appearance/cardsearchlist';
import { initElement, destroyElement } from '../appearance/element';
import { initSmoothCaret, destroySmoothCaret } from '../extension/smoothcaret';
import { initCompactMode, destroyCompactMode } from '../interface/compactmode';
import { initGlass, destroyGlass } from '../interface/glass';
import { initFluidCursor, destroyFluidCursor } from '../extension/fluidcursor';
import { initVerticalTabs, destroyVerticalTabs } from '../interface/verticaltabs';
import { initSuperFusion, destroySuperFusion } from '../interface/superfusion';
import { initIde, destroyIde } from '../interface/ide';
import { initSidebarMute, destroySidebarMute } from '../interface/sidebarmute';
import { initListBulletLine, destroyListBulletLine } from '../extension/listbulletline';
import { initFocusBlockIndicator, destroyFocusBlockIndicator } from '../extension/focusblockindicator';
import { initSnackbar, destroySnackbar } from '../motion/snackbar';
import { initModeTransition, destroyModeTransition } from '../modules/modetransition';
import { initSidebarBlur, destroySidebarBlur } from '../modules/sidebarblur';
import { ensureCss, removeCss } from '../modules/cssloader';
import { baseCss, motionCss } from '../modules/csschunks';
import { initMenuSettings, destroyMenuSettings } from '../modules/menusettings';
import { beginNeoLifecycle, endNeoLifecycle } from './lifecycle';
import { closeNeoDialogs } from '../modules/dialog';
interface RuntimeModule {
  init: () => void | PromiseLike<void>;
  destroy: () => void;
}
let runtimeActive = false;
function initRuntimeCss(): void {
  ensureCss('base', baseCss);
  ensureCss('motion', motionCss);
}
function destroyRuntimeCss(): void {
  removeCss('motion');
  removeCss('base');
}
function initNeoRootClass(): void {
  document.documentElement.classList.add('neo-enabled');
  syncNeoRootMode();
}
function destroyNeoRootClass(): void {
  document.documentElement.classList.remove('neo-enabled', 'neo-mode-light', 'neo-mode-dark');
}
export function syncNeoRootMode(): void {
  if (!runtimeActive) return;
  document.documentElement.classList.remove('neo-mode-light', 'neo-mode-dark');
  document.documentElement.classList.add(
    getThemeMode() === 'dark' ? 'neo-mode-dark' : 'neo-mode-light',
  );
}
const runtimeModules: readonly RuntimeModule[] = [
  { init: initRuntimeCss, destroy: destroyRuntimeCss },
  { init: initNeoRootClass, destroy: destroyNeoRootClass },
  { init: initScrollbarStyle, destroy: destroyScrollbarStyle },
  { init: initNeoIcons, destroy: destroyNeoIcons },
  { init: initMenuSettings, destroy: destroyMenuSettings },
  { init: initTopBar, destroy: destroyTopBar },
  { init: initStatusHidden, destroy: destroyStatusHidden },
  { init: initLayout, destroy: destroyLayout },
  { init: initFetchMonitor, destroy: destroyFetchMonitor },
  { init: initSvgFilter, destroy: destroySvgFilter },
  { init: initPalette, destroy: destroyPalette },
  { init: initTexture, destroy: destroyTexture },
  { init: initMulticolumnSlashMenu, destroy: destroyMulticolumnSlashMenu },
  { init: initCardSearchList, destroy: destroyCardSearchList },
  { init: initElement, destroy: destroyElement },
  { init: initSmoothCaret, destroy: destroySmoothCaret },
  { init: initCompactMode, destroy: destroyCompactMode },
  { init: initGlass, destroy: destroyGlass },
  { init: initFluidCursor, destroy: destroyFluidCursor },
  { init: initVerticalTabs, destroy: destroyVerticalTabs },
  { init: initSuperFusion, destroy: destroySuperFusion },
  { init: initSidebarMute, destroy: destroySidebarMute },
  { init: initIde, destroy: destroyIde },
  { init: initListBulletLine, destroy: destroyListBulletLine },
  { init: initFocusBlockIndicator, destroy: destroyFocusBlockIndicator },
  { init: initSnackbar, destroy: destroySnackbar },
  { init: initModeTransition, destroy: destroyModeTransition },
  { init: initSidebarBlur, destroy: destroySidebarBlur },
];
export function startNeoRuntime(): void {
  if (runtimeActive) return;
  runtimeActive = true;
  beginNeoLifecycle();
  for (const module of runtimeModules) {
    try {
      const result = module.init();
      if (result) Promise.resolve(result).catch(() => {});
    } catch {}
  }
}
export function stopNeoRuntime(): void {
  if (!runtimeActive) return;
  runtimeActive = false;
  endNeoLifecycle();
  closeNeoDialogs();
  for (let index = runtimeModules.length - 1; index >= 0; index--) {
    try { runtimeModules[index].destroy(); } catch {}
  }
}
