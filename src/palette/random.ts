import { saveConfig, loadConfig, getConfig, type Config } from '../main/data';
import { buildSettingsTitle, Dialog } from '../modules/dialog';
import { getPlugin } from '../main/context';
import { isMobile } from '../modules/env';
import { withViewTransition } from '../modules/viewtransition';
import { getThemeMode, getBuiltinPresets } from './presets';
import { paletteLibrary } from './library';
import type { Preset, ThemeMode } from './presets';
import { createNeoLifecycleGuard } from '../main/lifecycle';
import { enableInvert, destroyInvert } from './invert';
import { enableHighContrast, destroyHighContrast } from './highcontrast';
import { getFreePresetColors, getFreePresetCss, applyCoreColors, clearCoreColors, applyFreePresetCss, clearFreePresetCss } from './free';
type RandomPool = 'preset' | 'free' | 'basecustom' | 'library';
const randomPools: RandomPool[] = ['preset', 'free', 'basecustom', 'library'];
const tristateOptions = ['random', 'on', 'off'] as const;
const defaultConfig = {
  'random-scope': randomPools,
  'random-highcontrast': 'random',
  'random-invert': 'random',
  'random-saturation-min': 0,
  'random-saturation-max': 5,
  'random-brightness-min': -1,
  'random-brightness-max': 1,
} satisfies Config;
type ModuleConfig = Required<Pick<Config, keyof typeof defaultConfig>>;
function readConfig(config: Partial<Record<keyof ModuleConfig, unknown>>): ModuleConfig {
  const scope = config['random-scope'];
  const pools = Array.isArray(scope) ? randomPools.filter(pool => scope.includes(pool)) : [];
  const saturationMin = config['random-saturation-min'];
  const saturationMax = config['random-saturation-max'];
  const brightnessMin = config['random-brightness-min'];
  const brightnessMax = config['random-brightness-max'];
  const values = {
    'random-scope': pools.length ? pools : [...defaultConfig['random-scope']],
    'random-highcontrast': tristateOptions.find(value => value === config['random-highcontrast'])
      ?? defaultConfig['random-highcontrast'],
    'random-invert': tristateOptions.find(value => value === config['random-invert'])
      ?? defaultConfig['random-invert'],
    'random-saturation-min': typeof saturationMin === 'number' && Number.isFinite(saturationMin)
      ? Math.max(0, Math.min(5, saturationMin)) : defaultConfig['random-saturation-min'],
    'random-saturation-max': typeof saturationMax === 'number' && Number.isFinite(saturationMax)
      ? Math.max(0, Math.min(5, saturationMax)) : defaultConfig['random-saturation-max'],
    'random-brightness-min': typeof brightnessMin === 'number' && Number.isFinite(brightnessMin)
      ? Math.max(-1, Math.min(1, brightnessMin)) : defaultConfig['random-brightness-min'],
    'random-brightness-max': typeof brightnessMax === 'number' && Number.isFinite(brightnessMax)
      ? Math.max(-1, Math.min(1, brightnessMax)) : defaultConfig['random-brightness-max'],
  };
  for (const range of ['saturation', 'brightness'] as const) {
    const min = `random-${range}-min` as const;
    const max = `random-${range}-max` as const;
    if (values[min] > values[max]) [values[min], values[max]] = [values[max], values[min]];
  }
  return values;
}
let neoFeatureActive = false;
let actionRevision = 0;
let randomValues = readConfig({});
interface LastRandomState {
  type: RandomPool;
  sourceKey?: string;
  sourceName?: string;
  color?: string;
  saturation?: number;
  brightness?: number;
  inverted?: boolean;
  highContrast?: boolean;
}
let lastState: LastRandomState | null = null;
let lastMode: ThemeMode | null = null;
function randomHexColor(): string {
  const r = Math.floor(Math.random() * 256);
  const g = Math.floor(Math.random() * 256);
  const b = Math.floor(Math.random() * 256);
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}
function randomHexColorDifferentFrom(previous: string): string {
  let color: string;
  let attempts = 0;
  do {
    color = randomHexColor();
    attempts++;
  } while (color === previous && attempts < 20);
  return color;
}
function randomSaturation(): number {
  const min = randomValues['random-saturation-min'];
  const max = randomValues['random-saturation-max'];
  return Math.round((min + Math.random() * (max - min)) * 100) / 100;
}
function randomSaturationDifferentFrom(previous: number): number {
  const min = randomValues['random-saturation-min'];
  if (min >= randomValues['random-saturation-max']) return min;
  let saturation: number;
  let attempts = 0;
  do {
    saturation = randomSaturation();
    attempts++;
  } while (saturation === previous && attempts < 20);
  return saturation;
}
function randomBrightness(): number {
  const min = randomValues['random-brightness-min'];
  const max = randomValues['random-brightness-max'];
  return Math.round((min + Math.random() * (max - min)) * 100) / 100;
}
function randomBrightnessDifferentFrom(previous: number): number {
  const min = randomValues['random-brightness-min'];
  if (min >= randomValues['random-brightness-max']) return min;
  let brightness: number;
  let attempts = 0;
  do {
    brightness = randomBrightness();
    attempts++;
  } while (brightness === previous && attempts < 20);
  return brightness;
}
function randomPick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}
function randomPickDifferentPreset(arr: Preset[], previousKey: string): Preset {
  const filtered = arr.filter(p => p.key !== previousKey);
  if (filtered.length === 0) return randomPick(arr);
  return randomPick(filtered);
}
function pickHighContrast(sameAsLast: boolean): boolean {
  if (isMobile() || getThemeMode() !== 'light') return false;
  const mode = randomValues['random-highcontrast'];
  const highContrast = mode === 'on' || (mode === 'random' && Math.random() < 0.15);
  if (mode === 'random' && sameAsLast && highContrast === lastState?.highContrast) {
    return !highContrast;
  }
  return highContrast;
}
function pickInvert(sameAsLast: boolean): boolean {
  if (getThemeMode() !== 'dark') return false;
  const mode = randomValues['random-invert'];
  const inverted = mode === 'on' || (mode === 'random' && Math.random() < 0.5);
  if (mode === 'random' && sameAsLast && inverted === lastState?.inverted) {
    return !inverted;
  }
  return inverted;
}
function pickRandomEffects(sameAsLast: boolean): { inverted: boolean; highContrast: boolean } {
  const inverted = pickInvert(sameAsLast);
  const highContrast = pickHighContrast(sameAsLast);
  if (inverted) enableInvert();
  if (highContrast) enableHighContrast();
  return { inverted, highContrast };
}
function buildSettingsHTML(i18n: Record<string, string>): string {
  const scopeSwitches = randomPools.map(pool => `
            <label class="fn__flex" style="color:var(--b3-theme-on-surface);align-items:center">
              <input class="b3-switch" id="neo-random-scope-${pool}" type="checkbox">
              <span class="fn__space"></span>
              <div class="fn__flex-1 config-item__main">${i18n[`randomScope${pool.charAt(0).toUpperCase() + pool.slice(1)}`]}</div>
            </label>`).join('');
  return `<div class="b3-dialog__content">
    <div class="config__tab-container">
      <div class="config-group">
        <div class="config-items">
          <div class="b3-label config-item" style="display:flex;flex-direction:column;align-items:stretch;gap:12px">
            <div class="config-item__main">
              <div class="config-name">${i18n.randomScope}</div>
              <div class="b3-label__text">${i18n.randomScopeTip}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(260px, 1fr));gap:8px 16px;margin-top:8px" role="group" aria-label="${i18n.randomScope}">
              ${scopeSwitches}
            </div>
          </div>
        </div>
      </div>
      <div class="config-group">
        <div class="config-items">
          <div class="b3-label config-item" style="display:flex;flex-direction:column;align-items:stretch;gap:12px">
            <div class="config-item__main">
              <div class="config-name" id="neo-random-saturation-title">${i18n.saturation}</div>
              <div class="b3-label__text">${i18n.randomSaturationRangeTip}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px" role="group" aria-labelledby="neo-random-saturation-title">
              <label style="display:flex;align-items:center;gap:8px;min-width:0;cursor:pointer">
                <span style="white-space:nowrap;color:var(--b3-theme-on-surface)">${i18n.randomRangeMin}</span>
                <div class="b3-tooltips b3-tooltips__n" style="flex:1;min-width:0" id="neo-random-saturation-min-tooltip">
                  <input class="b3-slider" style="width:100%;min-width:0" id="neo-random-saturation-min" min="0" max="5" step="0.01" type="range">
                </div>
              </label>
              <label style="display:flex;align-items:center;gap:8px;min-width:0;cursor:pointer">
                <span style="white-space:nowrap;color:var(--b3-theme-on-surface)">${i18n.randomRangeMax}</span>
                <div class="b3-tooltips b3-tooltips__n" style="flex:1;min-width:0" id="neo-random-saturation-max-tooltip">
                  <input class="b3-slider" style="width:100%;min-width:0" id="neo-random-saturation-max" min="0" max="5" step="0.01" type="range">
                </div>
              </label>
            </div>
          </div>
          <div class="b3-label config-item" style="display:flex;flex-direction:column;align-items:stretch;gap:12px">
            <div class="config-item__main">
              <div class="config-name" id="neo-random-brightness-title">${i18n.brightness}</div>
              <div class="b3-label__text">${i18n.randomBrightnessRangeTip}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px" role="group" aria-labelledby="neo-random-brightness-title">
              <label style="display:flex;align-items:center;gap:8px;min-width:0;cursor:pointer">
                <span style="white-space:nowrap;color:var(--b3-theme-on-surface)">${i18n.randomRangeMin}</span>
                <div class="b3-tooltips b3-tooltips__n" style="flex:1;min-width:0" id="neo-random-brightness-min-tooltip">
                  <input class="b3-slider" style="width:100%;min-width:0" id="neo-random-brightness-min" min="-1" max="1" step="0.01" type="range">
                </div>
              </label>
              <label style="display:flex;align-items:center;gap:8px;min-width:0;cursor:pointer">
                <span style="white-space:nowrap;color:var(--b3-theme-on-surface)">${i18n.randomRangeMax}</span>
                <div class="b3-tooltips b3-tooltips__n" style="flex:1;min-width:0" id="neo-random-brightness-max-tooltip">
                  <input class="b3-slider" style="width:100%;min-width:0" id="neo-random-brightness-max" min="-1" max="1" step="0.01" type="range">
                </div>
              </label>
            </div>
          </div>
        </div>
      </div>
      <div class="config-group">
        <div class="config-items">
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.highContrast}</div>
              <div class="b3-label__text">${i18n.randomHighContrastTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-random-highcontrast">
              ${tristateOptions.map(value =>
                `<option value="${value}">${i18n[`randomHighContrast${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.invertColor}</div>
              <div class="b3-label__text">${i18n.randomInvertTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-random-invert">
              ${tristateOptions.map(value =>
                `<option value="${value}">${i18n[`randomInvert${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
        </div>
      </div>
    </div>
  </div>
  <div class="b3-dialog__action">
    <button class="b3-button b3-button--cancel" id="neo-random-cancel">${i18n.cancel}</button>
    <span class="fn__space"></span>
    <button class="b3-button b3-button--text" id="neo-random-confirm">${i18n.confirm}</button>
  </div>`;
}
function showCurrentStateDialog(): void {
  const plugin = getPlugin();
  if (!plugin) return;
  const i18n = plugin.i18n;
  const mode = getThemeMode();
  const swatch = (color: string): string =>
    `<span style="display:inline-block;width:13px;height:13px;border-radius:50%;background-color:${color};outline:0.5px solid var(--b3-border-color-trans);outline-offset:-0.5px;vertical-align:-1px"></span>`;
  const lines: string[] = [];
  if (!lastState) {
    lines.push(i18n.randomNoState);
  } else {
    if (lastState.type === 'preset' && lastState.sourceKey) {
      const nameKey = `colorScheme${lastState.sourceKey.charAt(0).toUpperCase()}${lastState.sourceKey.slice(1)}`;
      lines.push(`${i18n.colorScheme}${i18n.labelSeparator}${i18n[nameKey]}`);
    } else if ((lastState.type === 'free' || lastState.type === 'library') && lastState.sourceKey) {
      const label = lastState.type === 'library' ? i18n.library : i18n.freePalette;
      lines.push(`${label}${i18n.labelSeparator}${lastState.sourceName!.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}`);
    } else if (lastState.type === 'basecustom') {
      lines.push(`${i18n.basecustom}${i18n.labelSeparator}${swatch(lastState.color ?? '')} ${lastState.color}`);
      if (lastState.saturation !== undefined) {
        lines.push(`${i18n.saturation}${i18n.labelSeparator}${lastState.saturation}`);
      }
      if (lastState.brightness !== undefined) {
        lines.push(`${i18n.brightness}${i18n.labelSeparator}${lastState.brightness}`);
      }
    }
    if (lastState.highContrast) {
      lines.push(`${i18n.highContrast}${i18n.labelSeparator}${i18n.on}`);
    } else if (randomValues['random-highcontrast'] === 'on' && isMobile()) {
      lines.push(`${i18n.highContrast}${i18n.labelSeparator}${i18n.randomHighContrastMobileOff}`);
    } else if (mode === 'dark') {
      lines.push(`${i18n.highContrast}${i18n.labelSeparator}${i18n.randomHighContrastDarkOff}`);
    } else {
      lines.push(`${i18n.highContrast}${i18n.labelSeparator}${i18n.off}`);
    }
    if (lastState.inverted) {
      lines.push(`${i18n.invertColor}${i18n.labelSeparator}${i18n.on}`);
    } else if (mode === 'light') {
      lines.push(`${i18n.invertColor}${i18n.labelSeparator}${i18n.randomInvertLightOff}`);
    } else {
      lines.push(`${i18n.invertColor}${i18n.labelSeparator}${i18n.off}`);
    }
  }
  new Dialog({
    title: `<div class="fn__flex">
    <div class="fn__ellipsis" style="white-space: nowrap">${i18n.randomCurrentState}</div>
  </div>`,
    content: `<div class="b3-dialog__content"><div class="b3-label__text">${lines.join('<br>')}</div></div>`,
  });
}
export async function showRandomSettings(): Promise<void> {
  const isCurrent = createNeoLifecycleGuard();
  const plugin = getPlugin();
  if (!plugin) return;
  await loadConfig();
  if (!isCurrent()) return;
  const initialConfig = readConfig(getConfig());
  const dialog = new Dialog({
    title: buildSettingsTitle(plugin.i18n.randomSettings, plugin.i18n.settingsResetDefault, 'neo-random-reset-default', `
      <span class="fn__space" style="width:8px"></span>
      <button type="button" class="b3-button b3-button--small fn__flex-center" id="neo-random-view-current">${plugin.i18n.randomViewCurrent}</button>
    `),
    content: buildSettingsHTML(plugin.i18n),
  });
  dialog.element.classList.add('neo-settings-dialog');
  const scopeSwitches = randomPools.map(pool => ({
    pool,
    input: dialog.element.querySelector<HTMLInputElement>(`#neo-random-scope-${pool}`)!,
  }));
  const highContrastSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-random-highcontrast')!;
  const invertSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-random-invert')!;
  const saturationMinSlider = dialog.element.querySelector<HTMLInputElement>('#neo-random-saturation-min')!;
  const saturationMaxSlider = dialog.element.querySelector<HTMLInputElement>('#neo-random-saturation-max')!;
  const brightnessMinSlider = dialog.element.querySelector<HTMLInputElement>('#neo-random-brightness-min')!;
  const brightnessMaxSlider = dialog.element.querySelector<HTMLInputElement>('#neo-random-brightness-max')!;
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-random-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-random-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-random-confirm')!;
  dialog.element.querySelector('#neo-random-view-current')?.addEventListener('click', showCurrentStateDialog);
  const updateScope = (): void => {
    const count = scopeSwitches.filter(({ input }) => input.checked).length;
    for (const { input } of scopeSwitches) input.disabled = count === 1 && input.checked;
  };
  for (const { input } of scopeSwitches) {
    input.addEventListener('change', () => {
      if (!scopeSwitches.some(item => item.input.checked)) input.checked = true;
      updateScope();
    });
  }
  const ranges = [[saturationMinSlider, saturationMaxSlider], [brightnessMinSlider, brightnessMaxSlider]];
  const updateTooltips = (): void => {
    for (const [min, max] of ranges) {
      min.parentElement!.setAttribute('aria-label', min.value);
      max.parentElement!.setAttribute('aria-label', max.value);
    }
  };
  for (const [min, max] of ranges) {
    min.addEventListener('input', () => {
      if (min.valueAsNumber > max.valueAsNumber) max.value = min.value;
      updateTooltips();
    });
    max.addEventListener('input', () => {
      if (max.valueAsNumber < min.valueAsNumber) min.value = max.value;
      updateTooltips();
    });
  }
  function setFormValues(config: ModuleConfig): void {
    for (const { pool, input } of scopeSwitches) input.checked = config['random-scope'].includes(pool);
    highContrastSelect.value = config['random-highcontrast'];
    invertSelect.value = config['random-invert'];
    saturationMinSlider.value = String(config['random-saturation-min']);
    saturationMaxSlider.value = String(config['random-saturation-max']);
    brightnessMinSlider.value = String(config['random-brightness-min']);
    brightnessMaxSlider.value = String(config['random-brightness-max']);
    updateScope();
    updateTooltips();
  }
  function getFormValues(): ModuleConfig {
    return readConfig({
      'random-scope': scopeSwitches.filter(({ input }) => input.checked).map(({ pool }) => pool),
      'random-highcontrast': highContrastSelect.value,
      'random-invert': invertSelect.value,
      'random-saturation-min': saturationMinSlider.valueAsNumber,
      'random-saturation-max': saturationMaxSlider.valueAsNumber,
      'random-brightness-min': brightnessMinSlider.valueAsNumber,
      'random-brightness-max': brightnessMaxSlider.valueAsNumber,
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
      const value = nextConfig[key];
      const previous = initialConfig[key];
      if (value === previous || (Array.isArray(value) && Array.isArray(previous)
        && value.length === previous.length && value.every((item, index) => item === previous[index]))) {
        delete patch[key];
      }
    }
    if (Object.keys(patch).length > 0) {
      saveConfig(patch);
      randomValues = readConfig(getConfig());
      if (neoFeatureActive) {
        const mode = getThemeMode();
        const revision = ++actionRevision;
        withViewTransition(() => {
          if (!isCurrent() || !neoFeatureActive || revision !== actionRevision || getThemeMode() !== mode) return;
          applyRandom(getConfig());
        });
      }
    }
    dialog.destroy();
  });
}
export function initRandomSettings(): Promise<void> {
  const isCurrent = createNeoLifecycleGuard();
  return loadConfig().then(() => {
    if (!isCurrent()) return;
    randomValues = readConfig(getConfig());
  });
}
export function destroyRandom(): void {
  neoFeatureActive = false;
  actionRevision += 1;
  const html = document.documentElement;
  html.style.removeProperty('--neo-base');
  html.style.removeProperty('--neo-saturation');
  html.style.removeProperty('--neo-brightness');
  clearCoreColors();
  clearFreePresetCss();
  html.classList.remove('neo-palette-free');
  destroyInvert();
  destroyHighContrast();
  lastState = null;
  lastMode = null;
}
function pickRandomPool(config: Config, mode: ThemeMode): RandomPool | 'default' {
  const candidates = randomValues['random-scope'].filter(pool => {
    if (pool === 'free') return Object.keys(config[`free-presets-${mode}`] ?? {}).length > 0;
    if (pool === 'library') return paletteLibrary[mode].length > 0;
    if (pool === 'preset') return getBuiltinPresets(mode).length > 0;
    return true;
  });
  return candidates.length > 0 ? randomPick(candidates) : 'default';
}
function applyDefaultRandom(): void {
  document.documentElement.classList.add('neo-palette-default');
  lastState = { type: 'preset', sourceKey: 'default', inverted: false, highContrast: false };
}
function applyPresetRandom(mode: ThemeMode): void {
  const html = document.documentElement;
  const available = getBuiltinPresets(mode);
  if (available.length === 0) {
    applyDefaultRandom();
    return;
  }
  const preset = lastState?.type === 'preset' && lastState.sourceKey
    ? randomPickDifferentPreset(available, lastState.sourceKey)
    : randomPick(available);
  html.classList.add(`neo-palette-${preset.key}`);
  const sameAsLast = lastState?.type === 'preset' && lastState.sourceKey === preset.key;
  const { inverted: finalInverted, highContrast: finalHighContrast } = pickRandomEffects(sameAsLast);
  lastState = { type: 'preset', sourceKey: preset.key, inverted: finalInverted, highContrast: finalHighContrast };
}
function applyRandomCoreColors(config: Config, mode: ThemeMode, pool: 'free' | 'library'): void {
  const plugin = getPlugin();
  if (!plugin) return;
  const candidates = pool === 'library'
    ? paletteLibrary[mode].map(item => item.key)
    : Object.keys(config[`free-presets-${mode}`] ?? {});
  if (candidates.length === 0) {
    applyDefaultRandom();
    return;
  }
  const rest = lastState?.type === pool
    ? candidates.filter(key => key !== lastState?.sourceKey)
    : candidates;
  const selected = randomPick(rest.length > 0 ? rest : candidates);
  const libraryItem = pool === 'library'
    ? paletteLibrary[mode].find(item => item.key === selected)
    : undefined;
  const colors = pool === 'library'
    ? libraryItem?.colors
    : getFreePresetColors(config, mode, selected);
  if (!colors) {
    applyDefaultRandom();
    return;
  }
  const name = libraryItem
    ? plugin.i18n[libraryItem.nameKey]
    : selected;
  const sameAsLast = lastState?.type === pool && lastState.sourceKey === selected;
  const { inverted: finalInverted, highContrast: finalHighContrast } = pickRandomEffects(sameAsLast);
  if (finalInverted) {
    applyCoreColors({ ...colors, background: colors.surface, surface: colors.background });
  } else {
    applyCoreColors(colors);
  }
  document.documentElement.classList.add('neo-palette-free');
  if (pool === 'free') applyFreePresetCss(getFreePresetCss(config, mode, selected));
  lastState = { type: pool, sourceKey: selected, sourceName: name, inverted: finalInverted, highContrast: finalHighContrast };
}
function applyBaseCustomRandom(): void {
  const html = document.documentElement;
  html.classList.add('neo-palette-basecustom');
  const color = lastState?.type === 'basecustom' && lastState.color
    ? randomHexColorDifferentFrom(lastState.color)
    : randomHexColor();
  const saturation = lastState?.type === 'basecustom' && lastState.saturation !== undefined
    ? randomSaturationDifferentFrom(lastState.saturation)
    : randomSaturation();
  const brightness = lastState?.type === 'basecustom' && lastState.brightness !== undefined
    ? randomBrightnessDifferentFrom(lastState.brightness)
    : randomBrightness();
  const sameAsLast = lastState?.type === 'basecustom'
    && color === lastState.color
    && saturation === lastState.saturation
    && brightness === lastState.brightness;
  const { inverted: finalInverted, highContrast: finalHighContrast } = pickRandomEffects(sameAsLast);
  html.style.setProperty('--neo-base', color);
  html.style.setProperty('--neo-saturation', String(saturation));
  html.style.setProperty('--neo-brightness', String(brightness));
  lastState = { type: 'basecustom', color, saturation, brightness, inverted: finalInverted, highContrast: finalHighContrast };
}
function applyRandom(config: Config): void {
  actionRevision += 1;
  const html = document.documentElement;
  const mode = getThemeMode();
  if (lastMode !== mode) lastState = null;
  lastMode = mode;
  randomValues = readConfig(config);
  html.classList.remove(
    ...Array.from(html.classList).filter(cls => cls.startsWith('neo-palette-') && cls !== 'neo-palette-random')
  );
  html.style.removeProperty('--neo-base');
  html.style.removeProperty('--neo-saturation');
  html.style.removeProperty('--neo-brightness');
  clearCoreColors();
  clearFreePresetCss();
  destroyInvert();
  destroyHighContrast();
  const pool = pickRandomPool(config, mode);
  if (pool === 'preset') applyPresetRandom(mode);
  else if (pool === 'free' || pool === 'library') applyRandomCoreColors(config, mode, pool);
  else if (pool === 'default') applyDefaultRandom();
  else applyBaseCustomRandom();
}
export function refreshRandom(config: Config): boolean {
  if (!neoFeatureActive) return false;
  applyRandom(config);
  return true;
}
export function initRandom(config: Config): void {
  if (neoFeatureActive) return;
  neoFeatureActive = true;
  applyRandom(config);
}
