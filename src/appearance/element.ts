import { getPlugin } from '../main/context';
import { saveConfig, loadConfig, getConfig, type Config } from '../main/data';
import { createNeoLifecycleGuard } from '../main/lifecycle';
import { buildSettingsTitle, Dialog } from '../modules/dialog';
const linkStyleOptions = ['underline', 'icon'] as const;
const ruleOptions = ['theme', 'fixed', 'accent'] as const;
const colorStyleOptions = ['soft', 'default', 'vivid'] as const;
const defaultConfig = {
  'element-link-style': 'underline',
  'element-heading-colored': false,
  'element-heading-colored-initial-hue-rule': 'theme',
  'element-heading-colored-color-style': 'default',
  'element-heading-colored-outline': true,
  'element-heading-colored-initial-hue': 0,
  'element-heading-level': false,
} satisfies Config;
type ModuleConfig = Required<Pick<Config, keyof typeof defaultConfig>>;
function readConfig(config: Partial<Record<keyof ModuleConfig, unknown>>): ModuleConfig {
  const hue = Number(config['element-heading-colored-initial-hue']);
  return {
    'element-link-style': linkStyleOptions.find(value => value === config['element-link-style'])
      ?? defaultConfig['element-link-style'],
    'element-heading-colored': typeof config['element-heading-colored'] === 'boolean'
      ? config['element-heading-colored'] : defaultConfig['element-heading-colored'],
    'element-heading-colored-initial-hue-rule': ruleOptions.find(value => value === config['element-heading-colored-initial-hue-rule'])
      ?? defaultConfig['element-heading-colored-initial-hue-rule'],
    'element-heading-colored-color-style': colorStyleOptions.find(value => value === config['element-heading-colored-color-style'])
      ?? defaultConfig['element-heading-colored-color-style'],
    'element-heading-colored-outline': typeof config['element-heading-colored-outline'] === 'boolean'
      ? config['element-heading-colored-outline'] : defaultConfig['element-heading-colored-outline'],
    'element-heading-colored-initial-hue': Number.isFinite(hue)
      ? Math.max(0, Math.min(360, Math.round(hue))) : defaultConfig['element-heading-colored-initial-hue'],
    'element-heading-level': typeof config['element-heading-level'] === 'boolean'
      ? config['element-heading-level'] : defaultConfig['element-heading-level'],
  };
}
export { readConfig as normalizeElementConfig };
let configRevision = 0;
const headingClassOptions = {
  colored: ['off', 'on'],
  'colored-outline': ['off', 'on'],
  'colored-initial-hue-rule': ruleOptions,
  'colored-color-style': colorStyleOptions,
  level: ['off', 'on'],
} as const;
function applyHeadingClass(name: keyof typeof headingClassOptions, value: string): void {
  for (const option of headingClassOptions[name]) {
    document.documentElement.classList.toggle(`neo-element-heading-${name}-${option}`, option === value);
  }
}
function applyLinkStyle(style: NonNullable<Config['element-link-style']>): void {
  document.documentElement.classList.toggle('neo-element-link-style-icon', style === 'icon');
  document.documentElement.classList.toggle('neo-element-link-style-underline', style === 'underline');
}
function applyElementSettings(config: Config): void {
  const values = readConfig(config);
  applyLinkStyle(values['element-link-style']);
  applyHeadingClass('colored', values['element-heading-colored'] ? 'on' : 'off');
  applyHeadingClass('colored-outline', values['element-heading-colored-outline'] ? 'on' : 'off');
  applyHeadingClass('colored-initial-hue-rule', values['element-heading-colored-initial-hue-rule']);
  applyHeadingClass('colored-color-style', values['element-heading-colored-color-style']);
  applyHeadingClass('level', values['element-heading-level'] ? 'on' : 'off');
  if (values['element-heading-colored'] && values['element-heading-colored-initial-hue-rule'] === 'fixed') {
    document.documentElement.style.setProperty('--_element-heading-colored-initial-hue', String(values['element-heading-colored-initial-hue']));
  } else {
    document.documentElement.style.removeProperty('--_element-heading-colored-initial-hue');
  }
}
export function initElement(): Promise<void> {
  const revision = ++configRevision;
  const isCurrent = createNeoLifecycleGuard();
  return loadConfig().then(() => {
    if (!isCurrent() || revision !== configRevision) return;
    applyElementSettings(getConfig());
  });
}
function buildSettingsHTML(i18n: Record<string, string>): string {
  return `<div class="b3-dialog__content">
    <div class="config__tab-container">
      <div class="config-group">
        <div class="config-title">${i18n.elementLink}</div>
        <div class="config-items">
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.elementLinkStyle}</div>
              <div class="b3-label__text">${i18n.elementLinkStyleTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-element-link-style">
              ${linkStyleOptions.map(value =>
                `<option value="${value}">${i18n[`elementLinkStyle${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
        </div>
      </div>
      <div class="config-group">
        <div class="config-title">${i18n.elementHeading}</div>
        <div class="config-items">
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.elementHeadingColored}</div>
              <div class="b3-label__text">${i18n.elementHeadingColoredTip}</div>
            </div>
            <span class="fn__space"></span>
            <input class="b3-switch fn__flex-center" id="neo-element-heading-colored" type="checkbox">
          </label>
          <label class="fn__flex b3-label config-item fn__none">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.elementHeadingColoredInitialHueRule}</div>
              <div class="b3-label__text">${i18n.elementHeadingColoredInitialHueRuleTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-element-heading-colored-initial-hue-rule">
              ${ruleOptions.map(value =>
                `<option value="${value}">${i18n[`elementHeadingColoredInitialHueRule${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
          <label class="fn__flex b3-label config-item fn__none">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.elementHeadingColoredColorStyle}</div>
              <div class="b3-label__text">${i18n.elementHeadingColoredColorStyleTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-element-heading-colored-color-style">
              ${colorStyleOptions.map(value =>
                `<option value="${value}">${i18n[`elementHeadingColoredColorStyle${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
          <label class="fn__flex b3-label config-item fn__none" id="neo-element-heading-colored-initial-hue-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.elementHeadingColoredInitialHue}</div>
              <div class="b3-label__text">${i18n.elementHeadingColoredInitialHueTip}</div>
            </div>
            <span class="fn__space"></span>
            <div class="b3-tooltips b3-tooltips__n fn__flex-center" id="neo-element-heading-colored-initial-hue-tooltip">
              <input class="b3-slider fn__size200 neo-colored-hue-slider neo-colored-hue-slider--element-heading" id="neo-element-heading-colored-initial-hue" min="0" max="360" type="range">
            </div>
          </label>
          <label class="fn__flex b3-label config-item fn__none">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.elementHeadingColoredOutline}</div>
              <div class="b3-label__text">${i18n.elementHeadingColoredOutlineTip}</div>
            </div>
            <span class="fn__space"></span>
            <input class="b3-switch fn__flex-center" id="neo-element-heading-colored-outline" type="checkbox">
          </label>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.elementHeadingLevel}</div>
              <div class="b3-label__text">${i18n.elementHeadingLevelTip}</div>
            </div>
            <span class="fn__space"></span>
            <input class="b3-switch fn__flex-center" id="neo-element-heading-level" type="checkbox">
          </label>
        </div>
      </div>
    </div>
  </div>
  <div class="b3-dialog__action">
    <button type="button" class="b3-button b3-button--cancel" id="neo-element-cancel">${i18n.cancel}</button>
    <span class="fn__space"></span>
    <button type="button" class="b3-button b3-button--text" id="neo-element-confirm">${i18n.confirm}</button>
  </div>`;
}
export async function showElementSettings(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const revision = configRevision;
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (!isCurrent() || revision !== configRevision) return;
  const initialConfig = readConfig(getConfig());
  const dialog = new Dialog({
    title: buildSettingsTitle(plugin.i18n.elementSettings, plugin.i18n.settingsResetDefault, 'neo-element-reset-default'),
    content: buildSettingsHTML(plugin.i18n),
  });
  dialog.element.classList.add('neo-settings-dialog');
  const linkStyleSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-element-link-style')!;
  const headingSwitch = dialog.element.querySelector<HTMLInputElement>('#neo-element-heading-colored')!;
  const ruleSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-element-heading-colored-initial-hue-rule')!;
  const colorStyleSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-element-heading-colored-color-style')!;
  const outlineSwitch = dialog.element.querySelector<HTMLInputElement>('#neo-element-heading-colored-outline')!;
  const hueSlider = dialog.element.querySelector<HTMLInputElement>('#neo-element-heading-colored-initial-hue')!;
  const levelSwitch = dialog.element.querySelector<HTMLInputElement>('#neo-element-heading-level')!;
  const hueItem = dialog.element.querySelector<HTMLElement>('#neo-element-heading-colored-initial-hue-item')!;
  const tooltip = dialog.element.querySelector<HTMLElement>('#neo-element-heading-colored-initial-hue-tooltip')!;
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-element-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-element-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-element-confirm')!;
  const updateVisibility = (): void => {
    hueSlider.dataset.colorstyle = colorStyleSelect.value;
    const enabled = headingSwitch.checked;
    ruleSelect.closest('.config-item')?.classList.toggle('fn__none', !enabled);
    colorStyleSelect.closest('.config-item')?.classList.toggle('fn__none', !enabled || ruleSelect.value === 'accent');
    outlineSwitch.closest('.config-item')?.classList.toggle('fn__none', !enabled);
    hueItem.classList.toggle('fn__none', !enabled || ruleSelect.value !== 'fixed');
  };
  headingSwitch.addEventListener('change', updateVisibility);
  ruleSelect.addEventListener('change', updateVisibility);
  colorStyleSelect.addEventListener('change', updateVisibility);
  const updateTooltip = (): void => {
    tooltip.setAttribute('aria-label', `${hueSlider.value}deg`);
  };
  hueSlider.addEventListener('input', updateTooltip);
  function setFormValues(config: ModuleConfig): void {
    linkStyleSelect.value = config['element-link-style'];
    headingSwitch.checked = config['element-heading-colored'];
    ruleSelect.value = config['element-heading-colored-initial-hue-rule'];
    colorStyleSelect.value = config['element-heading-colored-color-style'];
    outlineSwitch.checked = config['element-heading-colored-outline'];
    hueSlider.value = String(config['element-heading-colored-initial-hue']);
    levelSwitch.checked = config['element-heading-level'];
    updateVisibility();
    updateTooltip();
  }
  function getFormValues(): ModuleConfig {
    return readConfig({
      'element-link-style': linkStyleSelect.value,
      'element-heading-colored': headingSwitch.checked,
      'element-heading-colored-initial-hue-rule': ruleSelect.value,
      'element-heading-colored-color-style': colorStyleSelect.value,
      'element-heading-colored-outline': outlineSwitch.checked,
      'element-heading-colored-initial-hue': hueSlider.valueAsNumber,
      'element-heading-level': levelSwitch.checked,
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
      configRevision += 1;
      applyElementSettings(getConfig());
    }
    dialog.destroy();
  });
}
export function destroyElement(): void {
  configRevision += 1;
  document.documentElement.classList.remove('neo-element-link-style-icon', 'neo-element-link-style-underline');
  for (const [name, values] of Object.entries(headingClassOptions)) {
    document.documentElement.classList.remove(...values.map(value => `neo-element-heading-${name}-${value}`));
  }
  document.documentElement.style.removeProperty('--_element-heading-colored-initial-hue');
}
