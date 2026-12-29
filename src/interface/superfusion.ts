import { saveConfig, loadConfig, getConfig, type Config } from '../main/data';
import { ensureCss, removeCss } from '../modules/cssloader';
import { featureCss } from '../modules/csschunks';
import { buildSettingsTitle, Dialog } from '../modules/dialog';
import { getPlugin } from '../main/context';
import { isMobile } from '../modules/env';
import { withViewTransition } from '../modules/viewtransition';
import { createNeoLifecycleGuard } from '../main/lifecycle';
const modeOptions = ['blur', 'frostedGlass', 'liquidGlass'] as const;
const parallaxOptions = ['off', 'depth', 'zoom', 'lock', 'distance', 'pullback', 'reveal', 'defocus'] as const;
const defaultConfig = {
  'superfusion-mode': 'blur',
  'superfusion-bannerfade': true,
  'superfusion-parallax': 'depth',
} satisfies Config;
type ModuleConfig = Required<Pick<Config, keyof typeof defaultConfig>>;
function readConfig(config: Partial<Record<keyof ModuleConfig, unknown>>): ModuleConfig {
  return {
    'superfusion-mode': modeOptions.find(value => value === config['superfusion-mode'])
      ?? defaultConfig['superfusion-mode'],
    'superfusion-parallax': parallaxOptions.find(value => value === config['superfusion-parallax'])
      ?? defaultConfig['superfusion-parallax'],
    'superfusion-bannerfade': typeof config['superfusion-bannerfade'] === 'boolean'
      ? config['superfusion-bannerfade'] : defaultConfig['superfusion-bannerfade'],
  };
}
let neoFeatureActive = false;
let configRevision = 0;
let actionRevision = 0;
function applySettings(): void {
  const config = readConfig(getConfig());
  const superFusionMode = config['superfusion-mode'];
  for (const value of parallaxOptions) {
    document.body.classList.toggle(`neo-superfusion-parallax-${value}`, config['superfusion-parallax'] === value);
  }
  document.body.classList.toggle('neo-superfusion-bannerfade-on', config['superfusion-bannerfade']);
  document.body.classList.toggle('neo-superfusion-mode-blur', superFusionMode === 'blur');
  document.body.classList.toggle('neo-superfusion-mode-frostedglass', superFusionMode === 'frostedGlass');
  document.body.classList.toggle('neo-superfusion-mode-liquidglass', superFusionMode === 'liquidGlass');
}
function enableSuperFusion(): void {
  if (neoFeatureActive) return;
  ensureCss('interface-superfusion', featureCss['interface-superfusion']);
  document.documentElement.classList.add('neo-superfusion');
  neoFeatureActive = true;
  applySettings();
}
function buildSettingsHTML(i18n: Record<string, string>): string {
  return `<div class="b3-dialog__content">
    <div class="config__tab-container">
      <div class="config-group">
        <div class="config-items">
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.superFusionMode}</div>
              <div class="b3-label__text">${i18n.superFusionModeTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-superfusion-mode">
              ${modeOptions.map(value =>
                `<option value="${value}">${i18n[`superFusionMode${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.superFusionBannerFade}</div>
              <div class="b3-label__text">${i18n.superFusionBannerFadeTip}</div>
            </div>
            <span class="fn__space"></span>
            <input class="b3-switch fn__flex-center" id="neo-superfusion-bannerfade" type="checkbox">
          </label>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.superFusionParallax}</div>
              <div class="b3-label__text">${i18n.superFusionParallaxTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-superfusion-parallax">
              ${parallaxOptions.map(value =>
                `<option value="${value}">${i18n[`superFusionParallax${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
        </div>
      </div>
    </div>
  </div>
  <div class="b3-dialog__action">
    <button class="b3-button b3-button--cancel" id="neo-superfusion-cancel">${i18n.cancel}</button>
    <span class="fn__space"></span>
    <button class="b3-button b3-button--text" id="neo-superfusion-confirm">${i18n.confirm}</button>
  </div>`;
}
export async function showSuperFusionSettings(): Promise<void> {
  if (isMobile()) return;
  const plugin = getPlugin();
  if (!plugin) return;
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (!isCurrent()) return;
  const initialConfig = readConfig(getConfig());
  const dialog = new Dialog({
    title: buildSettingsTitle(plugin.i18n.superFusionSettings, plugin.i18n.settingsResetDefault, 'neo-superfusion-reset-default'),
    content: buildSettingsHTML(plugin.i18n),
  });
  dialog.element.classList.add('neo-settings-dialog');
  const modeSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-superfusion-mode')!;
  const bannerFadeSwitch = dialog.element.querySelector<HTMLInputElement>('#neo-superfusion-bannerfade')!;
  const parallaxSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-superfusion-parallax')!;
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-superfusion-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-superfusion-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-superfusion-confirm')!;
  function setFormValues(config: ModuleConfig): void {
    modeSelect.value = config['superfusion-mode'];
    parallaxSelect.value = config['superfusion-parallax'];
    bannerFadeSwitch.checked = config['superfusion-bannerfade'];
  }
  function getFormValues(): ModuleConfig {
    return readConfig({
      'superfusion-mode': modeSelect.value,
      'superfusion-bannerfade': bannerFadeSwitch.checked,
      'superfusion-parallax': parallaxSelect.value,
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
      saveConfig(patch);
      if (neoFeatureActive) applySettings();
    }
    dialog.destroy();
  });
}
export function initSuperFusion(): Promise<void> | void {
  if (isMobile()) return;
  const revision = ++configRevision;
  const isCurrent = createNeoLifecycleGuard();
  return loadConfig().then(() => {
    if (!isCurrent()) return;
    const config = getConfig();
    if (neoFeatureActive) {
      applySettings();
    } else if (revision === configRevision && config['superfusion'] === true) {
      enableSuperFusion();
    }
  });
}
export function onSuperFusionClick(): void {
  if (isMobile()) return;
  configRevision += 1;
  const revision = ++actionRevision;
  const shouldEnable = !neoFeatureActive;
  const isCurrent = createNeoLifecycleGuard();
  withViewTransition(() => {
    if (!isCurrent() || revision !== actionRevision) return;
    configRevision += 1;
    if (shouldEnable) {
      enableSuperFusion();
      saveConfig({ 'superfusion': true });
    } else {
      destroySuperFusion();
      saveConfig({ 'superfusion': false });
    }
  });
}
export function destroySuperFusion(): void {
  neoFeatureActive = false;
  configRevision += 1;
  actionRevision += 1;
  removeCss('interface-superfusion');
  document.documentElement?.classList.remove('neo-superfusion');
  for (const value of parallaxOptions) {
    document.body?.classList.remove(`neo-superfusion-parallax-${value}`);
  }
  document.body?.classList.remove('neo-superfusion-mode-blur', 'neo-superfusion-mode-frostedglass', 'neo-superfusion-mode-liquidglass', 'neo-superfusion-bannerfade-on');
}
