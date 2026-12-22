import { saveConfig, loadConfig, getConfig, type Config } from '../main/data';
import { Dialog } from '../modules/dialog';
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
let randomScope: RandomPool[] = [...randomPools];
let randomHighContrast: 'random' | 'on' | 'off' = 'random';
let randomInvert: 'random' | 'on' | 'off' = 'random';
let randomSaturationMin: number = 0;
let randomSaturationMax: number = 5;
let randomBrightnessMin: number = -1;
let randomBrightnessMax: number = 1;
let neoFeatureActive = false;
let actionRevision = 0;
function clampSaturation(value: number): number {
  return Math.min(5, Math.max(0, value));
}
function clampBrightness(value: number): number {
  return Math.min(1, Math.max(-1, value));
}
function normalizeRandomScope(value: unknown): RandomPool[] {
  const selected = Array.isArray(value) ? value : [];
  const pools = randomPools.filter(pool => selected.includes(pool));
  return pools.length > 0 ? pools : [...randomPools];
}
function normalizeRandomTristate(value: unknown): 'random' | 'on' | 'off' {
  return value === 'on' || value === 'off' ? value : 'random';
}
function readSaturationRange(config: Config): { min: number; max: number } {
  const rawMin = config['random-saturation-min'];
  const rawMax = config['random-saturation-max'];
  const min = typeof rawMin === 'number' && !Number.isNaN(rawMin) ? clampSaturation(rawMin) : 0;
  const max = typeof rawMax === 'number' && !Number.isNaN(rawMax) ? clampSaturation(rawMax) : 5;
  return min <= max ? { min, max } : { min: max, max: min };
}
function readBrightnessRange(config: Config): { min: number; max: number } {
  const rawMin = config['random-brightness-min'];
  const rawMax = config['random-brightness-max'];
  const min = typeof rawMin === 'number' && !Number.isNaN(rawMin) ? clampBrightness(rawMin) : -1;
  const max = typeof rawMax === 'number' && !Number.isNaN(rawMax) ? clampBrightness(rawMax) : 1;
  return min <= max ? { min, max } : { min: max, max: min };
}
function readRandomSettings(config: Config) {
  const saturation = readSaturationRange(config);
  const brightness = readBrightnessRange(config);
  return {
    scope: normalizeRandomScope(config['random-scope']),
    highContrast: normalizeRandomTristate(config['random-highcontrast']),
    invert: normalizeRandomTristate(config['random-invert']),
    saturationMin: saturation.min,
    saturationMax: saturation.max,
    brightnessMin: brightness.min,
    brightnessMax: brightness.max,
  };
}
function applyRandomSettings(config: Config): void {
  const settings = readRandomSettings(config);
  randomScope = settings.scope;
  randomHighContrast = settings.highContrast;
  randomInvert = settings.invert;
  randomSaturationMin = settings.saturationMin;
  randomSaturationMax = settings.saturationMax;
  randomBrightnessMin = settings.brightnessMin;
  randomBrightnessMax = settings.brightnessMax;
}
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
  return Math.round((randomSaturationMin + Math.random() * (randomSaturationMax - randomSaturationMin)) * 100) / 100;
}
function randomSaturationDifferentFrom(previous: number): number {
  if (randomSaturationMin >= randomSaturationMax) {
    return randomSaturationMin;
  }
  let saturation: number;
  let attempts = 0;
  do {
    saturation = randomSaturation();
    attempts++;
  } while (saturation === previous && attempts < 20);
  return saturation;
}
function randomBrightness(): number {
  return Math.round((randomBrightnessMin + Math.random() * (randomBrightnessMax - randomBrightnessMin)) * 100) / 100;
}
function randomBrightnessDifferentFrom(previous: number): number {
  if (randomBrightnessMin >= randomBrightnessMax) {
    return randomBrightnessMin;
  }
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
  const highContrast = randomHighContrast === 'on' || (randomHighContrast === 'random' && Math.random() < 0.15);
  if (randomHighContrast === 'random' && sameAsLast && highContrast === lastState?.highContrast) {
    return !highContrast;
  }
  return highContrast;
}
function pickInvert(sameAsLast: boolean): boolean {
  if (getThemeMode() !== 'dark') return false;
  const inverted = randomInvert === 'on' || (randomInvert === 'random' && Math.random() < 0.5);
  if (randomInvert === 'random' && sameAsLast && inverted === lastState?.inverted) {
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
function buildSettingsHTML(i18n: Record<string, string>, settings: ReturnType<typeof readRandomSettings>): string {
  const scopeSwitches = randomPools.map(pool => `
            <label class="fn__flex" style="color:var(--b3-theme-on-surface);align-items:center">
              <input class="b3-switch" id="neo-random-scope-${pool}" type="checkbox">
              <span class="fn__space"></span>
              <div class="fn__flex-1 config-item__main">${i18n[`randomScope${pool.charAt(0).toUpperCase() + pool.slice(1)}`]}</div>
            </label>`).join('');
  const highContrastOptions = ['random', 'on', 'off']
    .map(v => `<option value="${v}">${i18n[`randomHighContrast${v.charAt(0).toUpperCase() + v.slice(1)}`]}</option>`)
    .join('');
  const invertOptions = ['random', 'on', 'off']
    .map(v => `<option value="${v}">${i18n[`randomInvert${v.charAt(0).toUpperCase() + v.slice(1)}`]}</option>`)
    .join('');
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
                <div class="b3-tooltips b3-tooltips__n" style="flex:1;min-width:0" id="neo-random-saturation-min-tooltip" aria-label="${settings.saturationMin}">
                  <input class="b3-slider" style="width:100%;min-width:0" id="neo-random-saturation-min" min="0" max="5" step="0.01" type="range" value="${settings.saturationMin}">
                </div>
              </label>
              <label style="display:flex;align-items:center;gap:8px;min-width:0;cursor:pointer">
                <span style="white-space:nowrap;color:var(--b3-theme-on-surface)">${i18n.randomRangeMax}</span>
                <div class="b3-tooltips b3-tooltips__n" style="flex:1;min-width:0" id="neo-random-saturation-max-tooltip" aria-label="${settings.saturationMax}">
                  <input class="b3-slider" style="width:100%;min-width:0" id="neo-random-saturation-max" min="0" max="5" step="0.01" type="range" value="${settings.saturationMax}">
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
                <div class="b3-tooltips b3-tooltips__n" style="flex:1;min-width:0" id="neo-random-brightness-min-tooltip" aria-label="${settings.brightnessMin}">
                  <input class="b3-slider" style="width:100%;min-width:0" id="neo-random-brightness-min" min="-1" max="1" step="0.01" type="range" value="${settings.brightnessMin}">
                </div>
              </label>
              <label style="display:flex;align-items:center;gap:8px;min-width:0;cursor:pointer">
                <span style="white-space:nowrap;color:var(--b3-theme-on-surface)">${i18n.randomRangeMax}</span>
                <div class="b3-tooltips b3-tooltips__n" style="flex:1;min-width:0" id="neo-random-brightness-max-tooltip" aria-label="${settings.brightnessMax}">
                  <input class="b3-slider" style="width:100%;min-width:0" id="neo-random-brightness-max" min="-1" max="1" step="0.01" type="range" value="${settings.brightnessMax}">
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
              <div class="config-name">${i18n.randomHighContrast}</div>
              <div class="b3-label__text">${i18n.randomHighContrastTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-random-highcontrast">
              ${highContrastOptions}
            </select>
          </label>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.randomInvert}</div>
              <div class="b3-label__text">${i18n.randomInvertTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-random-invert">
              ${invertOptions}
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
      lines.push(`${i18n.colorScheme}：${i18n[nameKey]}`);
    } else if ((lastState.type === 'free' || lastState.type === 'library') && lastState.sourceKey) {
      const label = lastState.type === 'library' ? i18n.library : i18n.freePalette;
      lines.push(`${label}：${lastState.sourceName!.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}`);
    } else if (lastState.type === 'basecustom') {
      lines.push(`${i18n.basecustom}：${swatch(lastState.color ?? '')} ${lastState.color}`);
      if (lastState.saturation !== undefined) {
        lines.push(`${i18n.saturation}：${lastState.saturation}`);
      }
      if (lastState.brightness !== undefined) {
        lines.push(`${i18n.brightness}：${lastState.brightness}`);
      }
    }
    if (lastState.highContrast) {
      lines.push(`${i18n.highContrast}：${i18n.on}`);
    } else if (randomHighContrast === 'on' && isMobile()) {
      lines.push(`${i18n.highContrast}：${i18n.randomHighContrastMobileOff}`);
    } else if (mode === 'dark') {
      lines.push(`${i18n.highContrast}：${i18n.randomHighContrastDarkOff}`);
    } else {
      lines.push(`${i18n.highContrast}：${i18n.off}`);
    }
    if (lastState.inverted) {
      lines.push(`${i18n.invertColor}：${i18n.on}`);
    } else if (mode === 'light') {
      lines.push(`${i18n.invertColor}：${i18n.randomInvertLightOff}`);
    } else {
      lines.push(`${i18n.invertColor}：${i18n.off}`);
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
  const initial = readRandomSettings(getConfig());
  const dialog = new Dialog({
    title: `<div class="fn__flex">
    <div class="fn__ellipsis" style="white-space: nowrap">${plugin.i18n.randomSettings}</div>
    <div class="fn__space"></div>
    <button class="b3-button b3-button--small fn__flex-center" id="neo-random-reset-default">${plugin.i18n.randomResetDefault}</button>
    <span class="fn__space" style="width:8px"></span>
    <button class="b3-button b3-button--small fn__flex-center" id="neo-random-view-current">${plugin.i18n.randomViewCurrent}</button>
  </div>`,
    content: buildSettingsHTML(plugin.i18n, initial),
  });
  dialog.element.classList.add('neo-settings-dialog');
  dialog.element.querySelector('#neo-random-view-current')?.addEventListener('click', showCurrentStateDialog);
  const scopeSwitches = randomPools.map(pool => ({
    pool,
    input: dialog.element.querySelector(`#neo-random-scope-${pool}`) as HTMLInputElement,
  }));
  const updateScopeSwitches = (): void => {
    const selected = scopeSwitches.filter(({ input }) => input.checked);
    for (const { input } of scopeSwitches) {
      input.disabled = selected.length === 1 && input.checked;
    }
  };
  for (const { pool, input } of scopeSwitches) {
    input.checked = initial.scope.includes(pool);
    input.addEventListener('change', () => {
      if (!scopeSwitches.some(({ input }) => input.checked)) input.checked = true;
      updateScopeSwitches();
    });
  }
  updateScopeSwitches();
  const highContrastSelect = dialog.element.querySelector('#neo-random-highcontrast') as HTMLSelectElement;
  if (highContrastSelect) highContrastSelect.value = initial.highContrast;
  const invertSelect = dialog.element.querySelector('#neo-random-invert') as HTMLSelectElement;
  if (invertSelect) invertSelect.value = initial.invert;
  const saturationMinSlider = dialog.element.querySelector('#neo-random-saturation-min') as HTMLInputElement;
  const saturationMinTooltip = dialog.element.querySelector('#neo-random-saturation-min-tooltip') as HTMLElement;
  const saturationMaxSlider = dialog.element.querySelector('#neo-random-saturation-max') as HTMLInputElement;
  const saturationMaxTooltip = dialog.element.querySelector('#neo-random-saturation-max-tooltip') as HTMLElement;
  if (saturationMinSlider) {
    saturationMinSlider.value = String(initial.saturationMin);
    saturationMinSlider.addEventListener('input', () => {
      if (saturationMinTooltip) saturationMinTooltip.setAttribute('aria-label', saturationMinSlider.value);
      if (saturationMaxSlider && parseFloat(saturationMinSlider.value) > parseFloat(saturationMaxSlider.value)) {
        saturationMaxSlider.value = saturationMinSlider.value;
        if (saturationMaxTooltip) saturationMaxTooltip.setAttribute('aria-label', saturationMaxSlider.value);
      }
    });
  }
  if (saturationMaxSlider) {
    saturationMaxSlider.value = String(initial.saturationMax);
    saturationMaxSlider.addEventListener('input', () => {
      if (saturationMaxTooltip) saturationMaxTooltip.setAttribute('aria-label', saturationMaxSlider.value);
      if (saturationMinSlider && parseFloat(saturationMaxSlider.value) < parseFloat(saturationMinSlider.value)) {
        saturationMinSlider.value = saturationMaxSlider.value;
        if (saturationMinTooltip) saturationMinTooltip.setAttribute('aria-label', saturationMinSlider.value);
      }
    });
  }
  const brightnessMinSlider = dialog.element.querySelector('#neo-random-brightness-min') as HTMLInputElement;
  const brightnessMinTooltip = dialog.element.querySelector('#neo-random-brightness-min-tooltip') as HTMLElement;
  const brightnessMaxSlider = dialog.element.querySelector('#neo-random-brightness-max') as HTMLInputElement;
  const brightnessMaxTooltip = dialog.element.querySelector('#neo-random-brightness-max-tooltip') as HTMLElement;
  if (brightnessMinSlider) {
    brightnessMinSlider.value = String(initial.brightnessMin);
    brightnessMinSlider.addEventListener('input', () => {
      if (brightnessMinTooltip) brightnessMinTooltip.setAttribute('aria-label', brightnessMinSlider.value);
      if (brightnessMaxSlider && parseFloat(brightnessMinSlider.value) > parseFloat(brightnessMaxSlider.value)) {
        brightnessMaxSlider.value = brightnessMinSlider.value;
        if (brightnessMaxTooltip) brightnessMaxTooltip.setAttribute('aria-label', brightnessMaxSlider.value);
      }
    });
  }
  if (brightnessMaxSlider) {
    brightnessMaxSlider.value = String(initial.brightnessMax);
    brightnessMaxSlider.addEventListener('input', () => {
      if (brightnessMaxTooltip) brightnessMaxTooltip.setAttribute('aria-label', brightnessMaxSlider.value);
      if (brightnessMinSlider && parseFloat(brightnessMaxSlider.value) < parseFloat(brightnessMinSlider.value)) {
        brightnessMinSlider.value = brightnessMaxSlider.value;
        if (brightnessMinTooltip) brightnessMinTooltip.setAttribute('aria-label', brightnessMinSlider.value);
      }
    });
  }
  dialog.element.querySelector('#neo-random-reset-default')?.addEventListener('click', () => {
    for (const { input } of scopeSwitches) input.checked = true;
    updateScopeSwitches();
    if (highContrastSelect) highContrastSelect.value = 'random';
    if (invertSelect) invertSelect.value = 'random';
    if (saturationMinSlider) {
      saturationMinSlider.value = '0';
      if (saturationMinTooltip) saturationMinTooltip.setAttribute('aria-label', '0');
    }
    if (saturationMaxSlider) {
      saturationMaxSlider.value = '5';
      if (saturationMaxTooltip) saturationMaxTooltip.setAttribute('aria-label', '5');
    }
    if (brightnessMinSlider) {
      brightnessMinSlider.value = '-1';
      if (brightnessMinTooltip) brightnessMinTooltip.setAttribute('aria-label', '-1');
    }
    if (brightnessMaxSlider) {
      brightnessMaxSlider.value = '1';
      if (brightnessMaxTooltip) brightnessMaxTooltip.setAttribute('aria-label', '1');
    }
  });
  dialog.element.querySelector('#neo-random-cancel')?.addEventListener('click', () => dialog.destroy());
  dialog.element.querySelector('#neo-random-confirm')?.addEventListener('click', () => {
    if (!isCurrent() || !dialog.element.isConnected) {
      dialog.destroy();
      return;
    }
    const scope = normalizeRandomScope(scopeSwitches.filter(({ input }) => input.checked).map(({ pool }) => pool));
    const saturation = readSaturationRange({
      'random-saturation-min': Number(saturationMinSlider?.value),
      'random-saturation-max': Number(saturationMaxSlider?.value),
    });
    const brightness = readBrightnessRange({
      'random-brightness-min': Number(brightnessMinSlider?.value),
      'random-brightness-max': Number(brightnessMaxSlider?.value),
    });
    const highContrast = normalizeRandomTristate(highContrastSelect?.value);
    const invert = normalizeRandomTristate(invertSelect?.value);
    const patch: Partial<Config> = {};
    if (scope.length !== initial.scope.length || scope.some((pool, index) => pool !== initial.scope[index])) patch['random-scope'] = scope;
    if (highContrast !== initial.highContrast) patch['random-highcontrast'] = highContrast;
    if (invert !== initial.invert) patch['random-invert'] = invert;
    if (saturation.min !== initial.saturationMin) patch['random-saturation-min'] = saturation.min;
    if (saturation.max !== initial.saturationMax) patch['random-saturation-max'] = saturation.max;
    if (brightness.min !== initial.brightnessMin) patch['random-brightness-min'] = brightness.min;
    if (brightness.max !== initial.brightnessMax) patch['random-brightness-max'] = brightness.max;
    if (Object.keys(patch).length > 0) {
      saveConfig(patch);
      applyRandomSettings(getConfig());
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
    applyRandomSettings(getConfig());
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
  const candidates = randomScope.filter(pool => {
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
  applyRandomSettings(config);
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
function enableRandom(config: Config): void {
  if (neoFeatureActive) return;
  neoFeatureActive = true;
  applyRandom(config);
}
export function initRandom(config: Config): void {
  enableRandom(config);
}
