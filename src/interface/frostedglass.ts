import { saveConfig, loadConfig, getConfig, type Config } from '../main/data';
import { ensureCss, removeCss } from '../modules/cssloader';
import { featureCss } from '../modules/csschunks';
import { buildSettingsTitle, Dialog } from '../modules/dialog';
import { getPlugin } from '../main/context';
import { withViewTransition } from '../modules/viewtransition';
import { createNeoLifecycleGuard } from '../main/lifecycle';
const scopeOptions = ['light', 'global'] as const;
const defaultConfig = {
  'frostedglass-scope': 'light',
  'frostedglass-luminous': true,
} satisfies Config;
type ModuleConfig = Required<Pick<Config, keyof typeof defaultConfig>>;
function readConfig(config: Partial<Record<keyof ModuleConfig, unknown>>): ModuleConfig {
  return {
    'frostedglass-scope': scopeOptions.find(value => value === config['frostedglass-scope'])
      ?? defaultConfig['frostedglass-scope'],
    'frostedglass-luminous': typeof config['frostedglass-luminous'] === 'boolean'
      ? config['frostedglass-luminous'] : defaultConfig['frostedglass-luminous'],
  };
}
let frostedGlassScope: 'light' | 'global' = defaultConfig['frostedglass-scope'];
let frostedGlassLuminous: boolean = defaultConfig['frostedglass-luminous'];
let neoFeatureActive = false;
let configRevision = 0;
let actionRevision = 0;
function applySettings(): void {
  document.documentElement.classList.toggle('neo-frostedglass-scope-global', frostedGlassScope === 'global');
  document.documentElement.classList.toggle('neo-frostedglass-luminous-on', frostedGlassLuminous);
}
function enableFrostedGlass(): void {
  if (neoFeatureActive) return;
  ensureCss('interface-frostedglass', featureCss['interface-frostedglass']);
  document.documentElement.classList.add('neo-frostedglass');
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
              <div class="config-name">${i18n.frostedGlassScope}</div>
              <div class="b3-label__text">${i18n.frostedGlassScopeTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-frostedglass-scope">
              ${scopeOptions.map(value =>
                `<option value="${value}">${i18n[`frostedGlassScope${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.frostedGlassLuminous}</div>
              <div class="b3-label__text">${i18n.frostedGlassLuminousTip}</div>
            </div>
            <span class="fn__space"></span>
            <input class="b3-switch fn__flex-center" id="neo-frostedglass-luminous" type="checkbox">
          </label>
        </div>
      </div>
    </div>
  </div>
  <div class="b3-dialog__action">
    <button class="b3-button b3-button--cancel" id="neo-frostedglass-cancel">${i18n.cancel}</button>
    <span class="fn__space"></span>
    <button class="b3-button b3-button--text" id="neo-frostedglass-confirm">${i18n.confirm}</button>
  </div>`;
}
export async function showFrostedGlassSettings(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (!isCurrent()) return;
  const initialConfig = readConfig(getConfig());
  const dialog = new Dialog({
    title: buildSettingsTitle(plugin.i18n.frostedGlassSettings, plugin.i18n.settingsResetDefault, 'neo-frostedglass-reset-default'),
    content: buildSettingsHTML(plugin.i18n),
  });
  dialog.element.classList.add('neo-settings-dialog');
  const scopeSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-frostedglass-scope')!;
  const luminousSwitch = dialog.element.querySelector<HTMLInputElement>('#neo-frostedglass-luminous')!;
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-frostedglass-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-frostedglass-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-frostedglass-confirm')!;
  function setFormValues(config: ModuleConfig): void {
    scopeSelect.value = config['frostedglass-scope'];
    luminousSwitch.checked = config['frostedglass-luminous'];
  }
  function getFormValues(): ModuleConfig {
    return readConfig({
      'frostedglass-scope': scopeSelect.value,
      'frostedglass-luminous': luminousSwitch.checked,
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
      frostedGlassScope = patch['frostedglass-scope'] ?? frostedGlassScope;
      frostedGlassLuminous = patch['frostedglass-luminous'] ?? frostedGlassLuminous;
      if (neoFeatureActive) applySettings();
    }
    dialog.destroy();
  });
}
export function initFrostedGlass(): Promise<void> {
  const revision = ++configRevision;
  const isCurrent = createNeoLifecycleGuard();
  return loadConfig().then(() => {
    if (!isCurrent()) return;
    const config = getConfig();
    const values = readConfig(config);
    frostedGlassScope = values['frostedglass-scope'];
    frostedGlassLuminous = values['frostedglass-luminous'];
    if (neoFeatureActive) {
      applySettings();
    } else if (revision === configRevision && config['frostedglass'] === true) {
      enableFrostedGlass();
    }
  });
}
export function onFrostedGlassClick(): void {
  configRevision += 1;
  const revision = ++actionRevision;
  const shouldEnable = !neoFeatureActive;
  const isCurrent = createNeoLifecycleGuard();
  withViewTransition(() => {
    if (!isCurrent() || revision !== actionRevision) return;
    configRevision += 1;
    if (shouldEnable) {
      enableFrostedGlass();
      saveConfig({ 'frostedglass': true });
    } else {
      destroyFrostedGlass();
      saveConfig({ 'frostedglass': false });
    }
  });
}
export function destroyFrostedGlass(): void {
  neoFeatureActive = false;
  configRevision += 1;
  actionRevision += 1;
  removeCss('interface-frostedglass');
  document.documentElement?.classList.remove('neo-frostedglass', 'neo-frostedglass-scope-global', 'neo-frostedglass-luminous-on');
}
