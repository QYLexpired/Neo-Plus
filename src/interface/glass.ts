import { saveConfig, loadConfig, getConfig, type Config } from '../main/data';
import { ensureCss, removeCss } from '../modules/cssloader';
import { featureCss } from '../modules/csschunks';
import { setGlassFilters, setGlassPreviewFilter } from '../modules/svgfilter';
import { buildSettingsTitle, Dialog } from '../modules/dialog';
import { isMobile, isMobileBackend } from '../modules/env';
import { getPlugin } from '../main/context';
import { createToggleTransition } from '../modules/viewtransition';
import { createNeoLifecycleGuard } from '../main/lifecycle';
import { buildGlassPreviewStory } from './glasspreview';
const defaultMaterial = { 'glass-material': 'frosted', 'glass-variant': 'light' } as const;
const materialOptions = [
  { 'glass-material': 'liquid', 'glass-variant': 'clear' },
  { 'glass-material': 'liquid', 'glass-variant': 'balanced' },
  defaultMaterial,
  { 'glass-material': 'frosted', 'glass-variant': 'heavy' },
] as const;
const materialClasses = [
  ...new Set(materialOptions.map(option => `neo-glass-material-${option['glass-material']}`)),
  ...materialOptions.map(option => `neo-glass-variant-${option['glass-variant']}`),
];
const scopeOptions = ['light', 'global'] as const;
const defaultConfig = {
  ...defaultMaterial,
  'glass-scope': 'light',
  'glass-luminous': true,
} satisfies Config;
type ModuleConfig = Required<Pick<Config, keyof typeof defaultConfig>>;
type ConfigInput = Partial<Record<keyof ModuleConfig, unknown>>;
type Material = Pick<ModuleConfig, 'glass-material' | 'glass-variant'>;
function materialIndex(config: ConfigInput): number {
  return materialOptions.findIndex(option =>
    option['glass-material'] === config['glass-material'] && option['glass-variant'] === config['glass-variant']
  );
}
function readScope(value: unknown): ModuleConfig['glass-scope'] {
  return scopeOptions.find(scope => scope === value) ?? defaultConfig['glass-scope'];
}
function readConfig(config: ConfigInput): ModuleConfig {
  return {
    ...(materialOptions[materialIndex(config)] ?? defaultMaterial),
    'glass-scope': readScope(config['glass-scope']),
    'glass-luminous': typeof config['glass-luminous'] === 'boolean'
      ? config['glass-luminous'] : defaultConfig['glass-luminous'],
  };
}
let neoFeatureActive = false;
let configRevision = 0;
const featureTransition = createToggleTransition(enabled => {
  configRevision += 1;
  if (enabled) enableGlass();
  else destroyGlass();
  saveConfig({ 'glass': enabled });
});
function shouldFallbackGlass(): boolean {
  return isMobile() || isMobileBackend();
}
function applyMaterial(target: HTMLElement, selection: Material, luminous: boolean): void {
  const option = shouldFallbackGlass() && selection['glass-material'] === 'liquid' ? defaultMaterial : selection;
  const material = `neo-glass-material-${option['glass-material']}`;
  const variant = `neo-glass-variant-${option['glass-variant']}`;
  for (const name of materialClasses) {
    target.classList.toggle(name, name === material || name === variant);
  }
  target.classList.toggle('neo-glass-luminous-on', luminous);
}
function applySettings(): void {
  const config = readConfig(getConfig());
  const root = document.documentElement;
  applyMaterial(root, config, config['glass-luminous']);
  root.classList.toggle('neo-glass-scope-global', config['glass-scope'] === 'global');
}
function enableGlass(): void {
  if (neoFeatureActive) return;
  if (!shouldFallbackGlass()) setGlassFilters(true);
  ensureCss('interface-glass', featureCss['interface-glass']);
  document.documentElement.classList.add('neo-glass');
  neoFeatureActive = true;
  applySettings();
}
function supportsLiquidGlass(): boolean {
  const match = navigator.userAgent.match(/\b(?:Chrome|Chromium)\/(\d+)/);
  return match !== null && Number(match[1]) >= 119;
}
function buildSettingsHTML(i18n: Record<string, string>): string {
  const lastIndex = materialOptions.length - 1;
  return `<div class="b3-dialog__content">
    <div class="config__tab-container">
      <div class="config-group">
        <div class="config-items">
          <div class="b3-label config-item neo-glass-picker">
            <div class="config-item__main">
              <div class="config-name">${i18n.glassMaterial}</div>
              <div class="b3-label__text">${i18n.glassMaterialTip}</div>
              <div class="b3-label__text" id="neo-glass-material-performance" role="status" style="color:var(--b3-theme-error);min-height:1lh"></div>
              <div class="b3-label__text" id="neo-glass-material-readability" role="status" style="color:var(--b3-theme-error);min-height:1lh"></div>
            </div>
            <div style="min-width:0">
              <div class="neo-glass-preview">
                <div class="neo-glass-preview-story" tabindex="0">
                  ${buildGlassPreviewStory(i18n)}
                </div>
                <div class="neo-glass-preview-toolbar" aria-hidden="true">
                  <div class="neo-glass-preview-control" style="width:27.6cqw">
                    <svg viewBox="0 0 24 24"><path d="M8.5 7.5H6.2A2.2 2.2 0 0 0 4 9.7V20a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9.7a2.2 2.2 0 0 0-2.2-2.2h-2.3M12 14V1.5M8 5.5l4-4 4 4"/></svg>
                    <svg viewBox="0 0 24 24" fill="none"><g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></g></svg>
                  </div>
                  <div class="neo-glass-preview-control" style="width:13.5cqw"><svg viewBox="0 0 24 24"><rect x="7.3" y="7.1" width="14" height="14" rx="2.1"/><path d="M7.3 16.7H4.9a2.2 2.2 0 0 1-2.2-2.2V4.9a2.2 2.2 0 0 1 2.2-2.2h9.8A2.2 2.2 0 0 1 17 4.9v2.2"/></svg></div>
                  <div class="neo-glass-preview-control neo-glass-preview-search"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="7.1"/><path d="m15.2 15.2 6 6"/></svg>${i18n.glassPreviewSearch}</div>
                </div>
              </div>
              <div class="neo-glass-slider">
                <button type="button" tabindex="-1" data-index="0" aria-label="${i18n.glassMaterialMin}">
                  <svg aria-hidden="true"><use href="#iconNeoGlassClear"/></svg>
                </button>
                <div class="neo-glass-range">
                  <input class="b3-slider" type="range" min="0" max="${lastIndex}" step="1" id="neo-glass-material" aria-label="${i18n.glassMaterial}">
                  <div class="neo-glass-ticks" aria-hidden="true">${'<span></span>'.repeat(materialOptions.length)}</div>
                </div>
                <button type="button" tabindex="-1" data-index="${lastIndex}" aria-label="${i18n.glassMaterialMax}">
                  <svg aria-hidden="true"><use href="#iconNeoGlassFrosted"/></svg>
                </button>
              </div>
            </div>
          </div>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.glassScope}</div>
              <div class="b3-label__text">${i18n.glassScopeTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-glass-scope">
              ${scopeOptions.map(value =>
                `<option value="${value}">${i18n[`glassScope${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.glassLuminous}</div>
              <div class="b3-label__text">${i18n.glassLuminousTip}</div>
            </div>
            <span class="fn__space"></span>
            <input class="b3-switch fn__flex-center" id="neo-glass-luminous" type="checkbox">
          </label>
        </div>
      </div>
    </div>
  </div>
  <div class="b3-dialog__action">
    <button class="b3-button b3-button--cancel" id="neo-glass-cancel">${i18n.cancel}</button>
    <span class="fn__space"></span>
    <button class="b3-button b3-button--text" id="neo-glass-confirm">${i18n.confirm}</button>
  </div>`;
}
export async function showGlassSettings(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (!isCurrent()) return;
  const initialConfig = readConfig(getConfig());
  const fallback = shouldFallbackGlass();
  const narrowMobile = isMobile() && window.innerWidth <= 600;
  const liquidSupported = !fallback && supportsLiquidGlass();
  const liquidTip = fallback ? plugin.i18n.glassMaterialMobileTip
    : liquidSupported ? plugin.i18n.glassMaterialPerformanceTip : plugin.i18n.glassMaterialUnsupportedTip;
  const clearTip = liquidSupported ? plugin.i18n.glassMaterialReadabilityTip : '';
  const levelText = plugin.i18n.glassMaterialLevel.replace('${total}', String(materialOptions.length));
  let snapFrame: number | null = null;
  const dialog = new Dialog({
    title: buildSettingsTitle(plugin.i18n.glassSettings, plugin.i18n.settingsResetDefault, 'neo-glass-reset-default'),
    content: buildSettingsHTML(plugin.i18n),
    width: '640px',
    destroyCallback: () => {
      cancelSnap();
      setGlassPreviewFilter(preview, false);
    },
  });
  dialog.element.classList.add('neo-settings-dialog');
  const slider = dialog.element.querySelector<HTMLInputElement>('#neo-glass-material')!;
  const preview = dialog.element.querySelector<HTMLElement>('.neo-glass-preview')!;
  const endpoints = dialog.element.querySelectorAll<HTMLButtonElement>('.neo-glass-slider button');
  const performanceTip = dialog.element.querySelector<HTMLElement>('#neo-glass-material-performance')!;
  const readabilityTip = dialog.element.querySelector<HTMLElement>('#neo-glass-material-readability')!;
  const scopeSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-glass-scope')!;
  const luminousSwitch = dialog.element.querySelector<HTMLInputElement>('#neo-glass-luminous')!;
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-glass-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-glass-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-glass-confirm')!;
  let selectedIndex: number;
  function updatePreview(index: number): void {
    if (!isCurrent() || !preview.isConnected) return;
    selectedIndex = index;
    const config = materialOptions[index];
    applyMaterial(preview, config, luminousSwitch.checked);
    slider.setAttribute('aria-valuetext', levelText.replace('${n}', String(index + 1)));
    performanceTip.textContent = config['glass-material'] === 'liquid' ? liquidTip : '';
    readabilityTip.textContent = config['glass-variant'] === 'clear' ? clearTip : '';
    if (narrowMobile) {
      performanceTip.hidden = !performanceTip.textContent;
      readabilityTip.hidden = !readabilityTip.textContent;
    }
  }
  function handleSliderInput(): void {
    const index = Math.round(slider.valueAsNumber);
    if (selectedIndex !== index) updatePreview(index);
  }
  function cancelSnap(): void {
    if (snapFrame !== null) cancelAnimationFrame(snapFrame);
    snapFrame = null;
  }
  function finishSnap(): void {
    cancelSnap();
    slider.valueAsNumber = selectedIndex;
    slider.step = '1';
  }
  function snapTo(index: number): void {
    cancelSnap();
    const from = slider.valueAsNumber;
    if (selectedIndex !== index) updatePreview(index);
    if (from === index) return finishSnap();
    slider.step = 'any';
    const start = performance.now();
    const bounce = index > 0 && index < materialOptions.length - 1 ? 1.2 : 0;
    function animate(time: number): void {
      if (!isCurrent() || !slider.isConnected) return cancelSnap();
      const remaining = 1 - Math.max(0, time - start) / 240;
      if (remaining <= 0) return finishSnap();
      const offset = remaining ** 2 * ((1 + bounce) * remaining - bounce);
      slider.valueAsNumber = index + (from - index) * offset;
      snapFrame = requestAnimationFrame(animate);
    }
    snapFrame = requestAnimationFrame(animate);
  }
  function handleSliderRelease(): void {
    if (slider.step === 'any' && snapFrame === null) snapTo(Math.round(slider.valueAsNumber));
  }
  function setFormValues(config: ModuleConfig): void {
    scopeSelect.value = config['glass-scope'];
    luminousSwitch.checked = config['glass-luminous'];
    updatePreview(materialIndex(config));
    finishSnap();
  }
  function getFormValues(): ModuleConfig {
    return {
      ...materialOptions[selectedIndex],
      'glass-scope': readScope(scopeSelect.value),
      'glass-luminous': luminousSwitch.checked,
    };
  }
  if (fallback) {
    readabilityTip.hidden = true;
  } else {
    setGlassPreviewFilter(preview, true);
  }
  if (narrowMobile) slider.closest('.neo-glass-slider')!.after(performanceTip, readabilityTip);
  setFormValues(initialConfig);
  slider.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelSnap();
    slider.step = 'any';
  });
  slider.addEventListener('keydown', () => {
    if (snapFrame !== null) finishSnap();
  });
  slider.addEventListener('input', handleSliderInput);
  for (const event of ['change', 'pointerup', 'pointercancel', 'blur']) {
    slider.addEventListener(event, handleSliderRelease);
  }
  endpoints.forEach(button => button.addEventListener('click', () => snapTo(Number(button.dataset.index))));
  luminousSwitch.addEventListener('change', () => updatePreview(selectedIndex));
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
    const patch: Partial<ModuleConfig> = {};
    if (nextConfig['glass-material'] !== initialConfig['glass-material'] ||
        nextConfig['glass-variant'] !== initialConfig['glass-variant']) {
      patch['glass-material'] = nextConfig['glass-material'];
      patch['glass-variant'] = nextConfig['glass-variant'];
    }
    if (nextConfig['glass-scope'] !== initialConfig['glass-scope']) patch['glass-scope'] = nextConfig['glass-scope'];
    if (nextConfig['glass-luminous'] !== initialConfig['glass-luminous']) patch['glass-luminous'] = nextConfig['glass-luminous'];
    if (Object.keys(patch).length > 0) {
      saveConfig(patch);
      if (neoFeatureActive) applySettings();
    }
    dialog.destroy();
  });
}
export function initGlass(): Promise<void> {
  const revision = ++configRevision;
  const isCurrent = createNeoLifecycleGuard();
  return loadConfig().then(() => {
    if (!isCurrent()) return;
    const config = getConfig();
    if (neoFeatureActive) {
      applySettings();
    } else if (revision === configRevision && config['glass'] === true) {
      enableGlass();
    }
  });
}
export function onGlassClick(): void {
  featureTransition.toggle(neoFeatureActive);
}
export function destroyGlass(): void {
  neoFeatureActive = false;
  configRevision += 1;
  featureTransition.cancel();
  removeCss('interface-glass');
  document.documentElement?.classList.remove(
    'neo-glass', 'neo-glass-scope-global', 'neo-glass-luminous-on',
    ...materialClasses,
  );
  setGlassFilters(false);
}
