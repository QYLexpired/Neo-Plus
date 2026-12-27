import { buildSettingsTitle, Dialog } from '../modules/dialog';
import { getPlugin } from '../main/context';
import { createNeoLifecycleGuard } from '../main/lifecycle';
import {
  saveConfig,
  loadConfig,
  getConfig,
  type Config,
  type PresetTextureSettingValue,
  type PresetTextureSettings,
  type PresetTextureSettingsMap,
} from '../main/data';
import {
  presetTextures,
  type PresetTextureDefinition,
  type TextureRangeSetting,
  type TextureSettingDefinition,
} from './definitions';
let presetTextureSettings: PresetTextureSettingsMap = {};
const appliedCssVariables = new Set<string>();
function normalizeRangeValue(setting: TextureRangeSetting, value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return setting.defaultValue;
  const clamped = Math.min(setting.max, Math.max(setting.min, parsed));
  const stepped = setting.min + Math.round((clamped - setting.min) / setting.step) * setting.step;
  const decimals = Math.max(0, (String(setting.step).split('.')[1] || '').length);
  return Number(Math.min(setting.max, Math.max(setting.min, stepped)).toFixed(decimals));
}
function normalizeSettingValue(
  setting: TextureSettingDefinition,
  value: unknown,
): PresetTextureSettingValue {
  if (setting.type === 'range') return normalizeRangeValue(setting, value);
  if (typeof value === 'string' && setting.options.some(option => option.value === value)) return value;
  return setting.defaultValue;
}
function readConfig(texture: PresetTextureDefinition): PresetTextureSettings {
  const storedValues = presetTextureSettings[texture.key] || {};
  const values: PresetTextureSettings = {};
  for (const setting of texture.settings) {
    values[setting.key] = normalizeSettingValue(setting, storedValues[setting.key]);
  }
  return values;
}
export function loadPresetTextureSettings(config: Config): void {
  const source = config['texture-settings'];
  const nextSettings: PresetTextureSettingsMap = {};
  if (!source || typeof source !== 'object') {
    presetTextureSettings = nextSettings;
    return;
  }
  for (const texture of presetTextures) {
    const sourceValues = source[texture.key];
    if (!sourceValues || typeof sourceValues !== 'object') continue;
    const values: PresetTextureSettings = {};
    for (const setting of texture.settings) {
      if (!Object.prototype.hasOwnProperty.call(sourceValues, setting.key)) continue;
      values[setting.key] = normalizeSettingValue(setting, sourceValues[setting.key]);
    }
    if (Object.keys(values).length > 0) nextSettings[texture.key] = values;
  }
  presetTextureSettings = nextSettings;
}
export function clearAppliedPresetTextureSettings(): void {
  for (const cssVar of appliedCssVariables) {
    document.documentElement.style.removeProperty(cssVar);
  }
  appliedCssVariables.clear();
}
export function applyPresetTextureSettings(texture: PresetTextureDefinition): void {
  clearAppliedPresetTextureSettings();
  const values = readConfig(texture);
  for (const setting of texture.settings) {
    const value = values[setting.key];
    for (const binding of setting.css || []) {
      document.documentElement.style.setProperty(binding.cssVar, binding.toCss(value));
      appliedCssVariables.add(binding.cssVar);
    }
  }
}
function getInputId(texture: PresetTextureDefinition, setting: TextureSettingDefinition): string {
  return `neo-preset-texture-${texture.key}-${setting.key}`;
}
function buildSettingHTML(
  texture: PresetTextureDefinition,
  setting: TextureSettingDefinition,
  i18n: Record<string, string>,
): string {
  const inputId = getInputId(texture, setting);
  let control = '';
  if (setting.type === 'select') {
    const options = setting.options
      .map(option => `<option value="${option.value}">${i18n[option.labelKey]}</option>`)
      .join('');
    control = `<select class="b3-select fn__flex-center fn__size200" id="${inputId}">${options}</select>`;
  } else {
    control = `<div class="b3-tooltips b3-tooltips__n fn__flex-center" id="${inputId}-tooltip">
      <input class="b3-slider fn__size200" id="${inputId}" min="${setting.min}" max="${setting.max}" step="${setting.step}" type="range">
    </div>`;
  }
  return `<label class="fn__flex b3-label config-item">
    <div class="fn__flex-1 config-item__main">
      <div class="config-name">${i18n[setting.labelKey]}</div>
      <div class="b3-label__text">${i18n[setting.tipKey]}</div>
    </div>
    <span class="fn__space"></span>
    ${control}
  </label>`;
}
function buildSettingsHTML(
  texture: PresetTextureDefinition,
  i18n: Record<string, string>,
): string {
  const settingsHTML = texture.settings
    .map(setting => buildSettingHTML(texture, setting, i18n))
    .join('');
  return `<div class="b3-dialog__content">
    <div class="config__tab-container">
      <div class="config-group">
        <div class="config-items">
          ${settingsHTML}
        </div>
      </div>
    </div>
  </div>
  <div class="b3-dialog__action">
    <button class="b3-button b3-button--cancel" id="neo-preset-texture-cancel">${i18n.cancel}</button>
    <span class="fn__space"></span>
    <button class="b3-button b3-button--text" id="neo-preset-texture-confirm">${i18n.confirm}</button>
  </div>`;
}
export async function showPresetTextureSettings(
  texture: PresetTextureDefinition,
  textureLabel: string,
  onApply: () => void,
): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (!isCurrent()) return;
  loadPresetTextureSettings(getConfig());
  const initialConfig = readConfig(texture);
  const defaultConfig = Object.fromEntries(texture.settings.map(setting => [setting.key, setting.defaultValue]));
  const dialog = new Dialog({
    title: buildSettingsTitle(`${plugin.i18n.presetTextureSettings} · ${textureLabel}`, plugin.i18n.settingsResetDefault, 'neo-preset-texture-reset-default'),
    content: buildSettingsHTML(texture, plugin.i18n),
  });
  dialog.element.classList.add('neo-settings-dialog');
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-preset-texture-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-preset-texture-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-preset-texture-confirm')!;
  const controls = texture.settings.map(setting => {
    const id = getInputId(texture, setting);
    const input = dialog.element.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)!;
    const tooltip = dialog.element.querySelector<HTMLElement>(`#${id}-tooltip`);
    const updateTooltip = (): void => {
      if (setting.type === 'range') tooltip?.setAttribute('aria-label', input.value + setting.unit);
    };
    if (tooltip) input.addEventListener('input', updateTooltip);
    return { setting, input, updateTooltip };
  });
  function setFormValues(config: PresetTextureSettings): void {
    for (const { setting, input, updateTooltip } of controls) {
      input.value = String(config[setting.key]);
      updateTooltip();
    }
  }
  function getFormValues(): PresetTextureSettings {
    const values: PresetTextureSettings = {};
    for (const { setting, input } of controls) {
      values[setting.key] = normalizeSettingValue(setting, input.value);
    }
    return values;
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
    const patch: PresetTextureSettings = {};
    for (const [key, value] of Object.entries(nextConfig)) {
      if (value !== initialConfig[key]) patch[key] = value;
    }
    if (Object.keys(patch).length === 0) {
      dialog.destroy();
      return;
    }
    loadPresetTextureSettings(getConfig());
    presetTextureSettings = {
      ...presetTextureSettings,
      [texture.key]: { ...presetTextureSettings[texture.key], ...patch },
    };
    saveConfig({
      'texture-settings': Object.fromEntries(
        Object.entries(presetTextureSettings).map(([key, settings]) => [key, { ...settings }]),
      ),
    });
    onApply();
    dialog.destroy();
  });
}
