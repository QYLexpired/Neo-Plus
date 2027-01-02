import { isMobile } from '../modules/env';
import { ensureCss, removeCss } from '../modules/cssloader';
import { featureCss } from '../modules/csschunks';
import { saveConfig, loadConfig, getConfig, type Config } from '../main/data';
import { fetchListener } from '../modules/fetchmonitor';
import { buildSettingsTitle, Dialog } from '../modules/dialog';
import { getPlugin } from '../main/context';
import { createNeoLifecycleGuard } from '../main/lifecycle';
import { setHideToolbar } from './hidetoolbar';
import { destroyIde } from './ide';
let neoFeatureActive = false;
let configRevision = 0;
let actionRevision = 0;
let pointerDownHandler: ((e: PointerEvent) => void) | null = null;
let dblClickHandler: ((e: MouseEvent) => void) | null = null;
interface ActiveResizeSession {
  controller: AbortController;
  handle: HTMLElement;
  flexEl: HTMLElement;
  pointerId: number;
  isCurrent: () => boolean;
  frame: number | null;
  width: number;
}
let activeResizeSession: ActiveResizeSession | null = null;
const minWidth = 100;
const maxWidth = 400;
const modeOptions = ['topLeftOnly', 'all'] as const;
const defaultConfig = {
  'verticaltabs-mode': 'topLeftOnly',
  'verticaltabs-width': 150,
} satisfies Config;
type ModuleConfig = Required<Pick<Config, keyof typeof defaultConfig>>;
function readConfig(config: Partial<Record<keyof ModuleConfig, unknown>>): ModuleConfig {
  const width = config['verticaltabs-width'];
  return {
    'verticaltabs-mode': modeOptions.find(value => value === config['verticaltabs-mode'])
      ?? defaultConfig['verticaltabs-mode'],
    'verticaltabs-width': typeof width === 'number' && Number.isFinite(width)
      ? Math.max(minWidth, Math.min(maxWidth, Math.round(width))) : defaultConfig['verticaltabs-width'],
  };
}
const defaultWidth = defaultConfig['verticaltabs-width'];
let configWidth: number | null = null;
let topLeftOnlyLastWidth: number | null = null;
let currentMode: 'topLeftOnly' | 'all' = defaultConfig['verticaltabs-mode'];
const wndSelector = '.layout__center [data-type="wnd"]';
function canResize(session: ActiveResizeSession): boolean {
  return neoFeatureActive && session.isCurrent() && session.handle.isConnected && session.flexEl.isConnected;
}
function applyResizeWidth(session: ActiveResizeSession): void {
  const width = `${session.width}px`;
  if (session.flexEl.style.width !== width) session.flexEl.style.width = width;
}
function finishActiveResize(commitWidth: boolean): void {
  const session = activeResizeSession;
  if (!session) return;
  activeResizeSession = null;
  session.controller.abort();
  if (session.frame !== null) cancelAnimationFrame(session.frame);
  if (session.handle.hasPointerCapture(session.pointerId)) {
    session.handle.releasePointerCapture(session.pointerId);
  }
  if (!commitWidth || !canResize(session)) return;
  if (session.frame !== null) applyResizeWidth(session);
  if (currentMode === 'topLeftOnly') topLeftOnlyLastWidth = session.flexEl.getBoundingClientRect().width;
}
function applyVerticalTabsConfig(config: Config): boolean {
  const values = readConfig(config);
  const raw = config['verticaltabs-width'];
  const width = typeof raw === 'number' && Number.isFinite(raw) ? values['verticaltabs-width'] : null;
  const mode = values['verticaltabs-mode'];
  if (width === configWidth && mode === currentMode) return false;
  finishActiveResize(false);
  configWidth = width;
  currentMode = mode;
  topLeftOnlyLastWidth = null;
  return true;
}
function queryWnds(): NodeListOf<HTMLElement> {
  return document.querySelectorAll<HTMLElement>(wndSelector);
}
function addResizeElement(wnd: HTMLElement, firstFlex: HTMLElement): void {
  if (!wnd.querySelector('.neo-verticaltabs-resize')) {
    const resizeEl = document.createElement('div');
    resizeEl.className = 'layout__resize--lr layout__resize neo-verticaltabs-resize';
    firstFlex.after(resizeEl);
  }
}
function clearVerticalTabsLayout(): void {
  queryWnds().forEach((wnd) => {
    wnd.classList.remove('neo-verticaltabs-wnd');
    const firstFlex = wnd.querySelector<HTMLElement>('.fn__flex:first-child');
    if (firstFlex) firstFlex.style.width = '';
  });
  document.querySelectorAll('.neo-verticaltabs-resize').forEach((el) => el.remove());
}
function doUpdateTopLeftOnly(): void {
  clearVerticalTabsLayout();
  const wnds = queryWnds();
  if (wnds.length === 0) return;
  let topLeftWnd: HTMLElement | null = null;
  let topLeftRect: DOMRect | null = null;
  for (let i = 0; i < wnds.length; i++) {
    const wnd = wnds[i];
    const rect = wnd.getBoundingClientRect();
    if (!topLeftWnd || !topLeftRect) {
      topLeftWnd = wnd;
      topLeftRect = rect;
      continue;
    }
    if (rect.top < topLeftRect.top || (rect.top === topLeftRect.top && rect.left < topLeftRect.left)) {
      topLeftWnd = wnd;
      topLeftRect = rect;
    }
  }
  if (!topLeftWnd) return;
  topLeftWnd.classList.add('neo-verticaltabs-wnd');
  const firstFlex = topLeftWnd.querySelector<HTMLElement>('.fn__flex:first-child');
  if (!firstFlex || firstFlex.classList.contains('fn__none')) return;
  firstFlex.style.width = `${topLeftOnlyLastWidth ?? configWidth ?? defaultWidth}px`;
  addResizeElement(topLeftWnd, firstFlex);
}
function doUpdateAll(): void {
  queryWnds().forEach((wnd) => {
    wnd.classList.remove('neo-verticaltabs-wnd');
  });
  document.querySelectorAll('.neo-verticaltabs-resize').forEach((el) => el.remove());
  const wnds = queryWnds();
  if (wnds.length === 0) return;
  wnds.forEach((wnd) => {
    wnd.classList.add('neo-verticaltabs-wnd');
    const firstFlex = wnd.querySelector<HTMLElement>('.fn__flex:first-child');
    if (firstFlex && !firstFlex.classList.contains('fn__none')) {
      if (!firstFlex.style.width) {
        firstFlex.style.width = `${configWidth ?? defaultWidth}px`;
      }
      addResizeElement(wnd, firstFlex);
    }
  });
}
function doUpdate(): void {
  if (!neoFeatureActive) return;
  finishActiveResize(true);
  if (document.body?.classList.contains('body--toolbar-hide') || document.body?.classList.contains('body--window')) {
    clearVerticalTabsLayout();
    return;
  }
  const wnds = queryWnds();
  if (wnds.length === 0) {
    clearVerticalTabsLayout();
    return;
  }
  if (currentMode === 'all') {
    doUpdateAll();
  } else {
    doUpdateTopLeftOnly();
  }
}
function initResizeHandle(): void {
  if (pointerDownHandler || dblClickHandler) return;
  pointerDownHandler = (e: PointerEvent) => {
    const target = e.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains('neo-verticaltabs-resize')) return;
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    const wnd = target.closest<HTMLElement>('.neo-verticaltabs-wnd');
    if (!wnd) return;
    const flexEl = wnd.querySelector<HTMLElement>('.fn__flex:first-child');
    if (!flexEl) return;
    finishActiveResize(true);
    const startX = e.clientX;
    const currentWidth = flexEl.getBoundingClientRect().width || defaultWidth;
    const controller = new AbortController();
    const pointerId = e.pointerId;
    const session: ActiveResizeSession = {
      controller, handle: target, flexEl, pointerId,
      isCurrent: createNeoLifecycleGuard(), frame: null, width: currentWidth,
    };
    activeResizeSession = session;
    const handleResizeFrame = (): void => {
      if (activeResizeSession !== session) return;
      session.frame = null;
      if (!canResize(session)) return finishActiveResize(false);
      applyResizeWidth(session);
    };
    const handlePointerMove = (event: PointerEvent): void => {
      if (event.pointerId !== pointerId || activeResizeSession !== session) return;
      const width = Math.max(minWidth, Math.min(maxWidth, currentWidth + (event.clientX - startX)));
      if (width === session.width) return;
      session.width = width;
      if (session.frame === null) session.frame = requestAnimationFrame(handleResizeFrame);
    };
    const handleResizeEnd = (event: Event): void => {
      if (event instanceof PointerEvent && event.pointerId !== pointerId) return;
      if (activeResizeSession === session) finishActiveResize(true);
    };
    document.addEventListener('pointermove', handlePointerMove, { signal: controller.signal });
    document.addEventListener('pointerup', handleResizeEnd, { signal: controller.signal });
    document.addEventListener('pointercancel', handleResizeEnd, { signal: controller.signal });
    target.addEventListener('lostpointercapture', handleResizeEnd, { signal: controller.signal });
    window.addEventListener('blur', handleResizeEnd, { signal: controller.signal });
    target.setPointerCapture(pointerId);
  };
  dblClickHandler = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (!target.classList.contains('neo-verticaltabs-resize')) return;
    const wnd = target.closest<HTMLElement>('.neo-verticaltabs-wnd');
    if (wnd) {
      const firstFlex = wnd.querySelector<HTMLElement>('.fn__flex:first-child');
      if (firstFlex) {
        finishActiveResize(false);
        firstFlex.style.width = `${configWidth ?? defaultWidth}px`;
        if (currentMode === 'topLeftOnly') {
          topLeftOnlyLastWidth = configWidth ?? defaultWidth;
        }
      }
    }
  };
  document.addEventListener('pointerdown', pointerDownHandler);
  document.addEventListener('dblclick', dblClickHandler);
}
function destroyResizeHandle(): void {
  finishActiveResize(false);
  if (pointerDownHandler) {
    document.removeEventListener('pointerdown', pointerDownHandler);
    pointerDownHandler = null;
  }
  if (dblClickHandler) {
    document.removeEventListener('dblclick', dblClickHandler);
    dblClickHandler = null;
  }
}
function buildSettingsHTML(i18n: Record<string, string>): string {
  return `<div class="b3-dialog__content">
    <div class="config__tab-container">
      <div class="config-group">
        <div class="config-items">
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.verticaltabsMode}</div>
              <div class="b3-label__text">${i18n.verticaltabsModeTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-verticaltabs-mode">
              ${modeOptions.map(value =>
                `<option value="${value}">${i18n[`verticaltabsMode${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.verticaltabsWidth}</div>
              <div class="b3-label__text">${i18n.verticaltabsWidthTip}</div>
            </div>
            <span class="fn__space"></span>
            <div class="b3-tooltips b3-tooltips__n fn__flex-center" id="neo-verticaltabs-width-tooltip">
              <input class="b3-slider fn__size200" id="neo-verticaltabs-width" min="${minWidth}" max="${maxWidth}" type="range">
            </div>
          </label>
        </div>
      </div>
    </div>
  </div>
  <div class="b3-dialog__action">
    <button class="b3-button b3-button--cancel" id="neo-verticaltabs-cancel">${i18n.cancel}</button>
    <span class="fn__space"></span>
    <button class="b3-button b3-button--text" id="neo-verticaltabs-confirm">${i18n.confirm}</button>
  </div>`;
}
export async function showVerticalTabsSettings(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (!isCurrent()) return;
  const initialConfig = readConfig(getConfig());
  const dialog = new Dialog({
    title: buildSettingsTitle(plugin.i18n.verticaltabsSettings, plugin.i18n.settingsResetDefault, 'neo-verticaltabs-reset-default'),
    content: buildSettingsHTML(plugin.i18n),
  });
  dialog.element.classList.add('neo-settings-dialog');
  const modeSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-verticaltabs-mode')!;
  const widthSlider = dialog.element.querySelector<HTMLInputElement>('#neo-verticaltabs-width')!;
  const tooltip = dialog.element.querySelector<HTMLElement>('#neo-verticaltabs-width-tooltip')!;
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-verticaltabs-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-verticaltabs-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-verticaltabs-confirm')!;
  const updateTooltip = (): void => {
    tooltip.setAttribute('aria-label', `${widthSlider.value}px`);
  };
  widthSlider.addEventListener('input', updateTooltip);
  function setFormValues(config: ModuleConfig): void {
    modeSelect.value = config['verticaltabs-mode'];
    widthSlider.value = String(config['verticaltabs-width']);
    updateTooltip();
  }
  function getFormValues(): ModuleConfig {
    return readConfig({
      'verticaltabs-mode': modeSelect.value,
      'verticaltabs-width': widthSlider.valueAsNumber,
    });
  }
  setFormValues(initialConfig);
  resetButton.addEventListener('click', () => {
    if (!isCurrent() || !dialog.element.isConnected) return;
    setFormValues(defaultConfig);
  });
  cancelButton.addEventListener('click', () => dialog.destroy());
  confirmButton.addEventListener('click', () => {
    if (!isCurrent() || !dialog.element.isConnected) {
      dialog.destroy();
      return;
    }
    const nextConfig = getFormValues();
    const patch: Partial<ModuleConfig> = { ...nextConfig };
    for (const key of Object.keys(nextConfig) as (keyof ModuleConfig)[]) {
      if (nextConfig[key] === initialConfig[key]) delete patch[key];
    }
    if (Object.keys(patch).length > 0) {
      finishActiveResize(false);
      saveConfig(patch);
      const mode = patch['verticaltabs-mode'];
      const width = patch['verticaltabs-width'];
      topLeftOnlyLastWidth = null;
      if (mode !== undefined) currentMode = mode;
      if (width !== undefined) configWidth = width;
      if (neoFeatureActive) {
        if (mode !== undefined) {
          queryWnds().forEach(wnd => {
            const firstFlex = wnd.querySelector<HTMLElement>('.fn__flex:first-child');
            if (firstFlex) firstFlex.style.width = '';
          });
        }
        if (mode !== undefined || currentMode === 'topLeftOnly') doUpdate();
        if (width !== undefined && currentMode === 'all') {
          queryWnds().forEach(wnd => {
            const firstFlex = wnd.querySelector<HTMLElement>('.fn__flex:first-child');
            if (firstFlex && !firstFlex.classList.contains('fn__none')) firstFlex.style.width = `${width}px`;
          });
        }
      }
    }
    dialog.destroy();
  });
}
const fetchMonitor = fetchListener();
fetchMonitor.onNotify('setUILayout', () => { doUpdate(); });
function enableVerticalTabs(): void {
  if (neoFeatureActive) return;
  ensureCss('interface-verticaltabs', featureCss['interface-verticaltabs']);
  document.documentElement.classList.add('neo-verticaltabs');
  neoFeatureActive = true;
  topLeftOnlyLastWidth = null;
  initResizeHandle();
  fetchMonitor.attach();
  doUpdate();
}
export function initVerticalTabs(): Promise<void> | void {
  if (isMobile()) return;
  const revision = ++configRevision;
  const isCurrent = createNeoLifecycleGuard();
  return loadConfig().then(() => {
    if (!isCurrent()) return;
    const config = getConfig();
    const changed = applyVerticalTabsConfig(config);
    if (neoFeatureActive) {
      if (changed) {
        clearVerticalTabsLayout();
        doUpdate();
      }
    } else if (revision === configRevision && config['verticaltabs'] === true) {
      enableVerticalTabs();
    }
  });
}
export function onVerticalTabsClick(): void {
  if (isMobile()) return;
  const isCurrent = createNeoLifecycleGuard();
  if (!isCurrent()) return;
  configRevision += 1;
  const revision = ++actionRevision;
  if (!neoFeatureActive) {
    setHideToolbar(false).then((applied) => {
      if (!applied || !isCurrent() || revision !== actionRevision) return;
      destroyIde();
      enableVerticalTabs();
      saveConfig({ 'verticaltabs': true, 'ide': false });
    });
  } else {
    destroyVerticalTabs();
    saveConfig({ 'verticaltabs': false });
  }
}
export function destroyVerticalTabs(): void {
  neoFeatureActive = false;
  configRevision += 1;
  actionRevision += 1;
  removeCss('interface-verticaltabs');
  fetchMonitor.detach();
  destroyResizeHandle();
  document.documentElement?.classList.remove('neo-verticaltabs');
  clearVerticalTabsLayout();
}
