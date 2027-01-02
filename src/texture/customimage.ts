import { openAssetPicker, showMessage } from 'siyuan';
import { buildSettingsTitle, Dialog, createDialogScopeGuard } from '../modules/dialog';
import { openSearchableMenu, showNamedMessage } from '../modules/searchablemenu';
import { getPlugin } from '../main/context';
import {
  saveConfigIfUnchanged,
  loadConfig,
  getConfig,
  type ConfigSaveResult,
  type Config,
  type CustomImageConfigKey,
  type CustomImageValues,
  type CustomImageSource,
} from '../main/data';
import { getThemeMode } from '../modules/thememode';
interface CustomImageCssBinding {
  cssVar: string;
  dependsOn?: readonly CustomImageConfigKey[];
  toCss: (raw: string, values: Readonly<CustomImageValues>) => string;
}
interface CustomImageNumericRule {
  min: number;
  max?: number;
  step: number;
}
interface CustomImageField {
  configKey: CustomImageConfigKey;
  defaultRaw: string;
  css: readonly CustomImageCssBinding[];
  numeric?: CustomImageNumericRule;
  inputId: string;
  tooltipId: string;
  event: 'input' | 'change';
  tooltipSuffix: string;
}
type CustomImageInput = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
interface CustomImageFieldDom {
  field: CustomImageField;
  input: CustomImageInput | null;
  tooltip: HTMLElement | null;
}
function isCssFunction(raw: string): boolean {
  if (!/^[\w-]+\(/.test(raw)) return false;
  let depth = 0;
  for (const ch of raw.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '')) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (depth < 0) return false;
  }
  return depth === 0;
}
function isColorValue(raw: string): boolean {
  if (!raw) return false;
  if (/^#[0-9a-fA-F]{3,8}$/.test(raw)) return true;
  if (isCssFunction(raw)) return false;
  return typeof CSS !== 'undefined' && CSS.supports('color', raw);
}
function splitTopLevel(raw: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  let quote = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(raw.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(raw.slice(start));
  return parts;
}
function toInfoValue(raw: string | undefined): string {
  if (!raw) return 'none';
  const v = raw.trim().replace(/;+$/, '');
  if (!v) return 'none';
  const parts = splitTopLevel(v)
    .map(p => p.trim())
    .filter(p => p.length > 0);
  if (parts.length === 0) return 'none';
  return parts
    .map(seg => {
      if (isColorValue(seg)) return seg;
      if (isCssFunction(seg)) return seg;
      if (/^(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')$/.test(seg)) return `url(${seg})`;
      const url = seg.replace(/["\\\n\r\f]/g, ch => `\\${ch.charCodeAt(0).toString(16)} `);
      return `url("${url}")`;
    })
    .join(', ');
}
const zlevelMap: Record<string, string> = { backdrop: '-99', content: '1', topmost: '99' };
const fieldDefs: CustomImageField[] = [
  { configKey: 'customimage-info', defaultRaw: '', css: [
    { cssVar: '--_customimage-info', toCss: raw => toInfoValue(raw) },
  ], inputId: 'neo-customimage-path', tooltipId: '', event: 'input', tooltipSuffix: '' },
  { configKey: 'customimage-blur', defaultRaw: '0', css: [
    { cssVar: '--_customimage-blur', toCss: raw => raw + 'px' },
  ], numeric: { min: 0, max: 50, step: 1 }, inputId: 'neo-customimage-blur', tooltipId: 'neo-customimage-blur-tooltip', event: 'input', tooltipSuffix: 'px' },
  { configKey: 'customimage-x', defaultRaw: '50', css: [
    { cssVar: '--_customimage-x', toCss: raw => raw + '%' },
  ], numeric: { min: 0, max: 100, step: 1 }, inputId: 'neo-customimage-x', tooltipId: 'neo-customimage-x-tooltip', event: 'input', tooltipSuffix: '%' },
  { configKey: 'customimage-y', defaultRaw: '50', css: [
    { cssVar: '--_customimage-y', toCss: raw => raw + '%' },
  ], numeric: { min: 0, max: 100, step: 1 }, inputId: 'neo-customimage-y', tooltipId: 'neo-customimage-y-tooltip', event: 'input', tooltipSuffix: '%' },
  { configKey: 'customimage-opacity', defaultRaw: '0.12', css: [
    { cssVar: '--_customimage-opacity', toCss: raw => raw },
  ], numeric: { min: 0, max: 0.8, step: 0.01 }, inputId: 'neo-customimage-opacity', tooltipId: 'neo-customimage-opacity-tooltip', event: 'input', tooltipSuffix: '' },
  { configKey: 'customimage-effect', defaultRaw: 'normal', css: [
    { cssVar: '--_customimage-effect', toCss: raw => raw },
  ], inputId: 'neo-customimage-effect', tooltipId: '', event: 'change', tooltipSuffix: '' },
  { configKey: 'customimage-background-blend-mode', defaultRaw: 'normal', css: [
    { cssVar: '--_customimage-background-blend-mode', toCss: raw => raw },
  ], inputId: 'neo-customimage-background-blend-mode', tooltipId: '', event: 'change', tooltipSuffix: '' },
  { configKey: 'customimage-brightness', defaultRaw: '1', css: [
    { cssVar: '--_customimage-brightness', toCss: raw => raw },
  ], numeric: { min: 0.5, max: 1.5, step: 0.01 }, inputId: 'neo-customimage-brightness', tooltipId: 'neo-customimage-brightness-tooltip', event: 'input', tooltipSuffix: '' },
  { configKey: 'customimage-saturation', defaultRaw: '1', css: [
    { cssVar: '--_customimage-saturation', toCss: raw => raw },
  ], numeric: { min: 0, max: 2, step: 0.01 }, inputId: 'neo-customimage-saturation', tooltipId: 'neo-customimage-saturation-tooltip', event: 'input', tooltipSuffix: '' },
  { configKey: 'customimage-contrast', defaultRaw: '1', css: [
    { cssVar: '--_customimage-contrast', toCss: raw => raw },
  ], numeric: { min: 0, max: 2, step: 0.01 }, inputId: 'neo-customimage-contrast', tooltipId: 'neo-customimage-contrast-tooltip', event: 'input', tooltipSuffix: '' },
  { configKey: 'customimage-grayscale', defaultRaw: '0', css: [
    { cssVar: '--_customimage-grayscale', toCss: raw => raw },
  ], numeric: { min: 0, max: 1, step: 0.01 }, inputId: 'neo-customimage-grayscale', tooltipId: 'neo-customimage-grayscale-tooltip', event: 'input', tooltipSuffix: '' },
  { configKey: 'customimage-hue-rotate', defaultRaw: '0', css: [
    { cssVar: '--_customimage-hue-rotate', toCss: raw => raw + 'deg' },
  ], numeric: { min: 0, max: 360, step: 1 }, inputId: 'neo-customimage-hue-rotate', tooltipId: 'neo-customimage-hue-rotate-tooltip', event: 'input', tooltipSuffix: 'deg' },
  { configKey: 'customimage-zlevel', defaultRaw: 'topmost', css: [
    { cssVar: '--_customimage-zlevel', toCss: raw => zlevelMap[raw] ?? zlevelMap.topmost },
  ], inputId: 'neo-customimage-zlevel', tooltipId: '', event: 'change', tooltipSuffix: '' },
  { configKey: 'customimage-layout-opacity', defaultRaw: '0.9', css: [
    { cssVar: '--_customimage-layout-opacity', dependsOn: ['customimage-zlevel'], toCss: (raw, values) => values['customimage-zlevel'] === 'backdrop' ? raw : '1' },
  ], numeric: { min: 0.5, max: 1, step: 0.01 }, inputId: 'neo-customimage-layout-opacity', tooltipId: 'neo-customimage-layout-opacity-tooltip', event: 'input', tooltipSuffix: '' },
  { configKey: 'customimage-fill-mode', defaultRaw: 'scale', css: [
    { cssVar: '--_customimage-repeat', dependsOn: ['customimage-fill-repeat'], toCss: (raw, values) => {
      if (raw === 'tile') return 'repeat';
      if (raw === 'custom') return values['customimage-fill-repeat'] === 'true' ? 'repeat' : 'no-repeat';
      return 'no-repeat';
    } },
    { cssVar: '--_customimage-size', dependsOn: ['customimage-fill-width', 'customimage-fill-height', 'customimage-fill-unit'], toCss: (raw, values) => {
      if (raw === 'tile') return 'auto';
      if (raw === 'custom') {
        const width = values['customimage-fill-width'];
        const height = values['customimage-fill-height'];
        const unit = values['customimage-fill-unit'];
        return `${width}${unit} ${height}${unit}`;
      }
      return 'cover';
    } },
  ], inputId: 'neo-customimage-fill-mode', tooltipId: '', event: 'change', tooltipSuffix: '' },
  { configKey: 'customimage-fill-width', defaultRaw: '1', css: [], numeric: { min: 1, step: 1 }, inputId: 'neo-customimage-fill-width', tooltipId: '', event: 'input', tooltipSuffix: '' },
  { configKey: 'customimage-fill-height', defaultRaw: '1', css: [], numeric: { min: 1, step: 1 }, inputId: 'neo-customimage-fill-height', tooltipId: '', event: 'input', tooltipSuffix: '' },
  { configKey: 'customimage-fill-unit', defaultRaw: 'px', css: [], inputId: 'neo-customimage-fill-unit', tooltipId: '', event: 'change', tooltipSuffix: '' },
  { configKey: 'customimage-fill-repeat', defaultRaw: 'false', css: [], inputId: 'neo-customimage-fill-repeat', tooltipId: '', event: 'change', tooltipSuffix: '' },
];
const defaultConfig = Object.freeze(Object.fromEntries(
  fieldDefs.map(field => [field.configKey, field.defaultRaw]),
) as CustomImageValues);
function normalizeFieldValue(field: CustomImageField, raw: CustomImageSource[CustomImageConfigKey]): string {
  let value: string;
  if (typeof raw === 'string' && raw !== '') value = raw;
  else if (typeof raw === 'number' && Number.isFinite(raw)) value = String(raw);
  else if (typeof raw === 'boolean') value = String(raw);
  else return field.defaultRaw;
  if (!field.numeric) return value;
  const numericValue = Number(value.trim());
  if (!Number.isFinite(numericValue)) return field.defaultRaw;
  return String(Math.min(field.numeric.max ?? Number.POSITIVE_INFINITY, Math.max(field.numeric.min, numericValue)));
}
function normalizeCustomImageValues(source?: CustomImageSource | null): CustomImageValues {
  const values = { ...defaultConfig };
  for (const field of fieldDefs) {
    values[field.configKey] = normalizeFieldValue(field, source?.[field.configKey]);
  }
  return values;
}
function readInputValue(input: CustomImageInput): string {
  return input instanceof HTMLInputElement && input.type === 'checkbox'
    ? (input.checked ? 'true' : 'false')
    : input.value;
}
function writeInputValue(input: CustomImageInput, value: string): void {
  if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = value === 'true';
  else input.value = value;
}
let neoFeatureActive = false;
let textureLayer: HTMLElement | null = null;
let imagePreviewOwner: symbol | null = null;
let imagePreviewRevision = 0;
function getFieldStyle(key: CustomImageConfigKey): CSSStyleDeclaration | undefined {
  return key === 'customimage-layout-opacity' ? document.documentElement.style : textureLayer?.style;
}
function applyCustomImageCss(values: CustomImageValues, changedKey?: CustomImageConfigKey): void {
  for (const field of fieldDefs) {
    for (const binding of field.css) {
      if (changedKey && field.configKey !== changedKey && !binding.dependsOn?.includes(changedKey)) continue;
      getFieldStyle(field.configKey)?.setProperty(binding.cssVar, binding.toCss(values[field.configKey], values));
    }
  }
}
export function enableCustomImage(layer: HTMLElement, config?: CustomImageSource | null): void {
  if (neoFeatureActive) return;
  textureLayer = layer;
  document.documentElement.classList.add('neo-texture-customimage');
  neoFeatureActive = true;
  applyCustomImageCss(normalizeCustomImageValues(config));
}
export function destroyCustomImage(): void {
  imagePreviewOwner = null;
  neoFeatureActive = false;
  document.documentElement.classList.remove('neo-texture-customimage');
  for (const field of fieldDefs) {
    for (const binding of field.css) getFieldStyle(field.configKey)?.removeProperty(binding.cssVar);
  }
  textureLayer = null;
}
type ThemeMode = ReturnType<typeof getThemeMode>;
function getCurrentPresetName(config: Config, mode: ThemeMode): string {
  const presets = config[`customimage-presets-${mode}`] ?? {};
  const selected = config[`customimage-preset-current-${mode}`] ?? '';
  return Object.prototype.hasOwnProperty.call(presets, selected) ? selected : '';
}
function readConfig(config: Config, mode: ThemeMode): CustomImageValues {
  const presets = config[`customimage-presets-${mode}`] ?? {};
  return normalizeCustomImageValues(presets[getCurrentPresetName(config, mode)]);
}
interface SliderConfig {
  id: string;
  tooltipId: string;
  i18nKey: string;
  i18nTipKey: string;
  tipKey?: string;
  min: number;
  max: number;
  step: number;
  val: number | string;
  tooltipSuffix: string;
}
function getSliderConfig(key: string): SliderConfig | null {
  const field = fieldDefs.find(f => f.configKey === key);
  const numeric = field?.numeric;
  if (!field || !numeric || numeric.max === undefined) return null;
  const i18nKey = key === 'customimage-x' ? 'customimagePositionX'
    : key === 'customimage-y' ? 'customimagePositionY'
    : 'customimage' + key.replace('customimage-', '').replace(/(^\w|-\w)/g, s => s.replace('-', '').toUpperCase());
  const tipKey = key === 'customimage-layout-opacity' ? 'customimageLayoutOpacityTip' : undefined;
  const val = field.defaultRaw;
  return {
    id: 'neo-' + key,
    tooltipId: 'neo-' + key + '-tooltip',
    i18nKey,
    i18nTipKey: 'customDefaultValue',
    tipKey,
    min: numeric.min, max: numeric.max, step: numeric.step, val,
    tooltipSuffix: field.tooltipSuffix,
  };
}
function t(i18n: Record<string, string>, key: string): string {
  return i18n[key];
}
function sliderHTML(i18n: Record<string, string>, sc: SliderConfig): string {
  const tip = sc.tipKey ? `<span class="neo-config-name-tip" data-tip-key="${sc.tipKey}" data-tip-title="${sc.i18nKey}">${t(i18n, 'customimagePathTipToggle')}</span>` : '';
  return `<label class="fn__flex b3-label config-item">
    <div class="fn__flex-1 config-item__main">
      <div class="config-name">${t(i18n, sc.i18nKey)}${tip}</div>
      <div class="b3-label__text">${t(i18n, 'customDefaultValue')}${sc.val}${sc.tooltipSuffix}</div>
    </div>
    <span class="fn__space"></span>
    <div class="b3-tooltips b3-tooltips__n fn__flex-center" id="${sc.tooltipId}" aria-label="${sc.val}${sc.tooltipSuffix}">
      <input class="b3-slider fn__size200" id="${sc.id}" max="${sc.max}" min="${sc.min}" step="${sc.step}" type="range" value="${sc.val}">
    </div>
  </label>`;
}
function textFieldHTML(i18n: Record<string, string>, id: string, i18nKey: string, i18nTipKey: string, multiline = false): string {
  if (multiline) {
    const tipTitleKey = i18nKey + 'TipTitle';
    return `<div class="b3-label config-item" data-config-item-id="${id}">
    <div class="fn__block">
        <div class="config-name">${t(i18n, i18nKey)}<span class="neo-config-name-tip" data-tip-key="${i18nTipKey}" data-tip-title="${tipTitleKey}">${t(i18n, 'customimagePathTipToggle')}</span></div>
        <div class="fn__hr--small"></div>
        <div class="fn__flex">
          <button type="button" class="block__icon block__icon--show fn__flex-center ariaLabel" id="neo-customimage-asset" aria-label="${t(i18n, 'customimageAsset')}">
            <svg aria-hidden="true"><use xlink:href="#iconImage"></use></svg>
          </button>
          <span class="fn__space"></span>
          <textarea class="b3-text-field fn__block fn__flex-1" style="min-width: 0" id="${id}" spellcheck="false"></textarea>
        </div>
    </div>
</div>`;
  }
  return `<label class="fn__flex b3-label config-item">
    <div class="fn__flex-1 config-item__main">
      <div class="config-name">${t(i18n, i18nKey)}</div>
      <div class="b3-label__text">${t(i18n, i18nTipKey)}</div>
    </div>
    <span class="fn__space"></span>
    <input class="b3-text-field fn__flex-center fn__size200" id="${id}" spellcheck="false">
  </label>`;
}
function effectSelectHTML(i18n: Record<string, string>, id: string, i18nKey: string): string {
  const defaultValue = defaultConfig['customimage-effect'];
  const opts = ['normal', 'multiply', 'luminosity', 'screen', 'color', 'overlay', 'soft-light', 'color-burn', 'color-dodge']
    .map(v => `<option value="${v}"${v === defaultValue ? ' selected' : ''}>${t(i18n, `customimageEffect${v.charAt(0).toUpperCase() + v.slice(1).replace(/-(\w)/g, (_, c) => c.toUpperCase())}`)}</option>`)
    .join('');
  return `<label class="fn__flex b3-label config-item">
    <div class="fn__flex-1 config-item__main">
      <div class="config-name">${t(i18n, i18nKey)}<span class="neo-config-name-tip" data-tip-key="customimageEffectTip" data-tip-title="customimageEffect">${t(i18n, 'customimagePathTipToggle')}</span></div>
      <div class="b3-label__text">${t(i18n, 'customDefaultValue')}${t(i18n, 'customimageEffectNormal')}</div>
    </div>
    <span class="fn__space"></span>
    <select class="b3-select fn__flex-center fn__size200" id="${id}">${opts}</select>
  </label>`;
}
function blendModeSelectHTML(i18n: Record<string, string>, id: string, i18nKey: string): string {
  const defaultValue = defaultConfig['customimage-background-blend-mode'];
  const opts = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity']
    .map(v => `<option value="${v}"${v === defaultValue ? ' selected' : ''}>${t(i18n, `customimageBackgroundBlendMode${v.charAt(0).toUpperCase() + v.slice(1).replace(/-(\w)/g, (_, c) => c.toUpperCase())}`)}</option>`)
    .join('');
  return `<label class="fn__flex b3-label config-item">
    <div class="fn__flex-1 config-item__main">
      <div class="config-name">${t(i18n, i18nKey)}</div>
      <div class="b3-label__text">${t(i18n, 'customDefaultValue')}${t(i18n, 'customimageBackgroundBlendModeNormal')}</div>
    </div>
    <span class="fn__space"></span>
    <select class="b3-select fn__flex-center fn__size200" id="${id}">${opts}</select>
  </label>`;
}
function zlevelSelectHTML(i18n: Record<string, string>, id: string, i18nKey: string): string {
  const defaultValue = defaultConfig['customimage-zlevel'];
  const opts = ['backdrop', 'content', 'topmost']
    .map(v => `<option value="${v}"${v === defaultValue ? ' selected' : ''}>${t(i18n, `customimageZLevel${v.charAt(0).toUpperCase() + v.slice(1)}`)}</option>`)
    .join('');
  const layoutOpacitySlider = sliderHTML(i18n, getSliderConfig('customimage-layout-opacity')!);
  return `<label class="fn__flex b3-label config-item">
    <div class="fn__flex-1 config-item__main">
      <div class="config-name">${t(i18n, i18nKey)}<span class="neo-config-name-tip" data-tip-key="customimageZLevelTip" data-tip-title="customimageZLevel">${t(i18n, 'customimagePathTipToggle')}</span></div>
      <div class="b3-label__text">${t(i18n, 'customDefaultValue')}${t(i18n, 'customimageZLevelTopmost')}</div>
    </div>
    <span class="fn__space"></span>
    <select class="b3-select fn__flex-center fn__size200" id="${id}">${opts}</select>
  </label>
  <div class="fn__none" id="neo-customimage-layout-opacity-wrap">
    ${layoutOpacitySlider}
  </div>`;
}
function fillModeSelectHTML(i18n: Record<string, string>, id: string, i18nKey: string): string {
  const defaultValue = defaultConfig['customimage-fill-mode'];
  const opts = ['scale', 'tile', 'custom']
    .map(v => `<option value="${v}"${v === defaultValue ? ' selected' : ''}>${t(i18n, `customimageFillMode${v.charAt(0).toUpperCase() + v.slice(1)}`)}</option>`)
    .join('');
  return `<label class="fn__flex b3-label config-item">
    <div class="fn__flex-1 config-item__main">
      <div class="config-name">${t(i18n, i18nKey)}<span class="neo-config-name-tip" data-tip-key="customimageFillModeTip" data-tip-title="customimageFillMode">${t(i18n, 'customimagePathTipToggle')}</span></div>
      <div class="b3-label__text">${t(i18n, 'customDefaultValue')}${t(i18n, 'customimageFillModeScale')}</div>
    </div>
    <span class="fn__space"></span>
    <select class="b3-select fn__flex-center fn__size200" id="${id}">${opts}</select>
  </label>
  <div class="b3-label config-item fn__none" id="neo-customimage-fill-custom">
    <div class="fn__block">
      <div class="config-name">${t(i18n, 'customimageCustomFillTitle')}</div>
      <div class="fn__hr--small"></div>
      <div class="fn__flex config-wrap">
        <div class="fn__block">
          <div class="b3-label__text">${t(i18n, 'customimageCustomFillUnit')}</div>
        </div>
        <span class="fn__space"></span>
        <select class="b3-select fn__flex-center fn__size200" id="neo-customimage-fill-unit">
          ${['px', '%', 'em', 'rem', 'vh', 'vw'].map(unit => `<option value="${unit}"${unit === defaultConfig['customimage-fill-unit'] ? ' selected' : ''}>${unit}</option>`).join('')}
        </select>
      </div>
      <div class="fn__hr--small"></div>
      <div class="fn__flex config-wrap">
        <div class="fn__block">
          <div class="b3-label__text">${t(i18n, 'customimageCustomFillWidth')}</div>
        </div>
        <span class="fn__space"></span>
        <input class="b3-text-field fn__flex-center fn__size200" type="number" min="1" step="1" value="${defaultConfig['customimage-fill-width']}" id="neo-customimage-fill-width">
      </div>
      <div class="fn__hr--small"></div>
      <div class="fn__flex config-wrap">
        <div class="fn__block">
          <div class="b3-label__text">${t(i18n, 'customimageCustomFillHeight')}</div>
        </div>
        <span class="fn__space"></span>
        <input class="b3-text-field fn__flex-center fn__size200" type="number" min="1" step="1" value="${defaultConfig['customimage-fill-height']}" id="neo-customimage-fill-height">
      </div>
      <div class="fn__hr--small"></div>
      <div class="fn__flex config-wrap">
        <div class="fn__block">
          <div class="b3-label__text">${t(i18n, 'customimageCustomFillRepeat')}</div>
        </div>
        <span class="fn__space"></span>
        <input class="b3-switch fn__flex-center" type="checkbox" id="neo-customimage-fill-repeat"${defaultConfig['customimage-fill-repeat'] === 'true' ? ' checked' : ''}>
      </div>
    </div>
  </div>`;
}
function buildSettingsHTML(i18n: Record<string, string>, mode: ThemeMode): string {
  const basicSliderKeys = ['customimage-blur'];
  const basicSliders = basicSliderKeys.map(k => sliderHTML(i18n, getSliderConfig(k)!)).join('');
  const opacitySlider = sliderHTML(i18n, getSliderConfig('customimage-opacity')!);
  const effectSelect = effectSelectHTML(i18n, 'neo-customimage-effect', 'customimageEffect');
  const blendModeSelect = blendModeSelectHTML(i18n, 'neo-customimage-background-blend-mode', 'customimageBackgroundBlendMode');
  const moreSliderKeys = ['customimage-hue-rotate', 'customimage-brightness', 'customimage-saturation', 'customimage-contrast', 'customimage-grayscale'];
  const moreSliders = moreSliderKeys.map(k => sliderHTML(i18n, getSliderConfig(k)!)).join('');
  const positionSliderKeys = ['customimage-x', 'customimage-y'];
  const positionSliders = positionSliderKeys.map(k => sliderHTML(i18n, getSliderConfig(k)!)).join('');
  return `<div class="b3-dialog__content">
  <div class="config__tab-container">
    ${neoFeatureActive ? '' : `
    <div class="fn__flex neo-customimage-notice" style="justify-content:center;align-items:center;gap:8px;text-align:center;color:var(--b3-theme-on-surface);font-size:0.9em">
      <span>${t(i18n, 'customimagePreviewDisabled')}</span>
      <button type="button" class="b3-button b3-button--text" id="neo-customimage-enable" style="font-weight:bold">${t(i18n, 'customimageEnable')}</button>
    </div>`}
    <div class="config-group">
      <div class="config-title">${t(i18n, 'presetGroupTitle')}</div>
      <div class="config-items">
        <label class="fn__flex b3-label config-item">
          <div class="fn__flex-1 config-item__main">
            <div class="config-name">${t(i18n, mode === 'dark' ? 'presetSelectDark' : 'presetSelectLight')}</div>
            <div class="b3-label__text">${t(i18n, 'presetSelectTip')}</div>
          </div>
          <span class="fn__space"></span>
          <button type="button" class="b3-select fn__flex-center fn__size200 fn__ellipsis" style="text-align:left" id="neo-customimage-preset-select" aria-label="${t(i18n, mode === 'dark' ? 'presetSelectDark' : 'presetSelectLight')}" aria-haspopup="listbox" aria-expanded="false">&nbsp;</button>
        </label>
      </div>
    </div>
    <div class="config-group">
      <div class="config-title">${t(i18n, 'customimageImageInfo')}</div>
      <div class="config-items">
        ${textFieldHTML(i18n, 'neo-customimage-path', 'customimagePath', 'customimagePathTip', true)}
      </div>
    </div>
    <div class="config-group">
      <div class="config-title">${t(i18n, 'customimageBasicParams')}</div>
      <div class="config-items">
        ${zlevelSelectHTML(i18n, 'neo-customimage-zlevel', 'customimageZLevel')}
        ${effectSelect}
        ${fillModeSelectHTML(i18n, 'neo-customimage-fill-mode', 'customimageFillMode')}
        ${opacitySlider}
        ${basicSliders}
      </div>
    </div>
    <div class="config-group">
      <div class="config-title">${t(i18n, 'customimageMoreParams')}</div>
      <div class="config-items">
        ${positionSliders}
        ${blendModeSelect}
        ${moreSliders}
      </div>
    </div>
  </div>
</div>
<div class="b3-dialog__action">
  <button class="b3-button b3-button--cancel" id="neo-customimage-cancel">${t(i18n, 'close')}</button>
  <span class="fn__space"></span>
  <button class="b3-button" id="neo-customimage-new-preset">${t(i18n, 'presetNew')}</button>
  <span class="fn__space"></span>
  <button class="b3-button" id="neo-customimage-update-preset" disabled>${t(i18n, 'presetUpdate')}</button>
  <span class="fn__space"></span>
  <button class="b3-button b3-button--text" id="neo-customimage-confirm">${t(i18n, 'confirm')}</button>
</div>`;
}
function confirmPresetAction(title: string, content: string, action: string, cancel: string): Promise<boolean> {
  return new Promise(resolve => {
    const dialog = new Dialog({
      scope: 'texture',
      title,
      content: `<div class="b3-dialog__content"></div><div class="b3-dialog__action">
        <button class="b3-button b3-button--cancel" id="neo-customimage-action-cancel">${cancel}</button>
        <span class="fn__space"></span>
        <button class="b3-button b3-button--remove" id="neo-customimage-action-confirm">${action}</button>
      </div>`,
      destroyCallback: () => resolve(false),
    });
    dialog.element.classList.add('neo-settings-dialog');
    dialog.element.querySelector('.b3-dialog__content')!.textContent = content;
    dialog.element.querySelector('#neo-customimage-action-cancel')?.addEventListener('click', () => dialog.destroy());
    dialog.element.querySelector('#neo-customimage-action-confirm')?.addEventListener('click', () => {
      resolve(true);
      dialog.destroy();
    });
  });
}
export async function showCustomImageSettings(enableTexture: () => void): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const isScopeCurrent = createDialogScopeGuard('texture');
  const mode = getThemeMode();
  const isCurrent = (): boolean => isScopeCurrent() && getThemeMode() === mode;
  await loadConfig();
  if (!isCurrent()) return;
  let config = getConfig();
  const presetsKey = mode === 'dark' ? 'customimage-presets-dark' : 'customimage-presets-light';
  const currentKey = mode === 'dark' ? 'customimage-preset-current-dark' : 'customimage-preset-current-light';
  const { i18n } = plugin;
  let presets = config[presetsKey] ?? {};
  let selected = getCurrentPresetName(config, mode);
  let initialConfig = readConfig(config, mode);
  let saving = false;
  let pickingAsset = false;
  let pathRevision = 0;
  let presetMenu: ReturnType<typeof openSearchableMenu> | null = null;
  let closePromptOpen = false;
  const owner = Symbol();
  const initialRevision = imagePreviewRevision;
  function canPreview(): boolean {
    return isCurrent() && getThemeMode() === mode && neoFeatureActive;
  }
  const dialog = new Dialog({
    scope: 'texture',
    title: buildSettingsTitle(i18n.customimageSettings, i18n.settingsResetDefault, 'neo-customimage-reset-preset'),
    content: buildSettingsHTML(i18n, mode),
    destroyCallback: () => {
      presetMenu?.close();
      if (imagePreviewOwner !== owner) return;
      imagePreviewOwner = null;
      imagePreviewRevision += 1;
      if (canPreview()) applyCustomImageCss(readConfig(getConfig(), mode));
    },
  });
  dialog.element.classList.add('neo-settings-dialog');
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-customimage-reset-preset')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-customimage-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-customimage-confirm')!;
  const presetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-customimage-preset-select')!;
  const updateButton = dialog.element.querySelector<HTMLButtonElement>('#neo-customimage-update-preset')!;
  const assetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-customimage-asset')!;
  const pathInput = dialog.element.querySelector<HTMLTextAreaElement>('#neo-customimage-path')!;
  const fieldDom: CustomImageFieldDom[] = fieldDefs.map(f => ({
    field: f,
    input: dialog.element.querySelector('#' + f.inputId) as CustomImageInput | null,
    tooltip: f.tooltipId ? dialog.element.querySelector('#' + f.tooltipId) as HTMLElement | null : null,
  }));
  const draft = { ...initialConfig };
  const customFillKeys: CustomImageConfigKey[] = [
    'customimage-fill-width', 'customimage-fill-height', 'customimage-fill-unit', 'customimage-fill-repeat',
  ];
  function previewDraft(changedKey?: CustomImageConfigKey): void {
    if (!canPreview() || !dialog.element.isConnected) return;
    if (imagePreviewOwner !== owner) {
      if (imagePreviewOwner || initialRevision !== imagePreviewRevision) changedKey = undefined;
      imagePreviewOwner = owner;
    }
    imagePreviewRevision += 1;
    applyCustomImageCss(draft, changedKey);
  }
  function getFormValues(): Partial<CustomImageValues> {
    const preset: Partial<CustomImageValues> = { ...draft };
    if (preset['customimage-fill-mode'] !== 'custom') {
      for (const key of customFillKeys) delete preset[key];
    }
    return preset;
  }
  function hasUnsavedChanges(): boolean {
    const custom = draft['customimage-fill-mode'] === 'custom';
    return fieldDefs.some(({ configKey }) => draft[configKey] !== initialConfig[configKey]
      && (custom || !customFillKeys.includes(configKey)));
  }
  function updateButtonState(): void {
    updateButton.disabled = saving || !selected || !hasUnsavedChanges();
  }
  const customFillWrap = dialog.element.querySelector('#neo-customimage-fill-custom') as HTMLElement | null;
  const updateFillCustomVisibility = (mode: string): void => {
    customFillWrap?.classList.toggle('fn__none', mode !== 'custom');
  };
  const layoutOpacityWrap = dialog.element.querySelector('#neo-customimage-layout-opacity-wrap') as HTMLElement | null;
  const updateLayoutOpacityVisibility = (level: string): void => {
    layoutOpacityWrap?.classList.toggle('fn__none', level !== 'backdrop');
  };
  function setFormValues(values: CustomImageValues, updatePreview = false): void {
    pathRevision += 1;
    for (const { field, input, tooltip } of fieldDom) {
      if (!input) continue;
      const value = values[field.configKey];
      writeInputValue(input, value);
      draft[field.configKey] = normalizeFieldValue(field, readInputValue(input));
      if (tooltip) tooltip.setAttribute('aria-label', value + field.tooltipSuffix);
    }
    updateFillCustomVisibility(values['customimage-fill-mode']);
    updateLayoutOpacityVisibility(values['customimage-zlevel']);
    updateButtonState();
    if (updatePreview) previewDraft();
  }
  function updatePresetButton(): void {
    presetButton.value = selected;
    presetButton.textContent = selected || '\u00a0';
  }
  async function persist(nextPresets: Record<string, CustomImageSource>, name: string, preserveDraft = false): Promise<ConfigSaveResult> {
    if (!isCurrent() || !dialog.element.isConnected) {
      dialog.destroyImmediately();
      return false;
    }
    if (saving) return false;
    const revision = imagePreviewRevision;
    const switching = !preserveDraft && name !== selected;
    saving = true;
    const controls = dialog.element.querySelectorAll<CustomImageInput | HTMLButtonElement>('input, textarea, select, button');
    controls.forEach(control => { control.disabled = true; });
    const patch: Partial<Config> = {};
    patch[presetsKey] = nextPresets;
    patch[currentKey] = name;
    const expected: Partial<Config> = {};
    expected[presetsKey] = config[presetsKey];
    expected[currentKey] = config[currentKey];
    try {
      const result = await saveConfigIfUnchanged(patch, expected, () => isCurrent() && dialog.element.isConnected);
      if (!isCurrent() || !dialog.element.isConnected) return false;
      const latest = getConfig();
      if (!result || latest[presetsKey] !== nextPresets || latest[currentKey] !== name) {
        showMessage(i18n.customimagePresetsChanged);
        return false;
      }
      config = latest;
      presets = nextPresets;
      selected = name;
      initialConfig = readConfig(config, mode);
      updatePresetButton();
      if (!preserveDraft) {
        const preview = !imagePreviewOwner || imagePreviewOwner === owner || (switching && revision === imagePreviewRevision);
        setFormValues(initialConfig, preview);
      }
      return result;
    } catch {
      return false;
    } finally {
      saving = false;
      if (isCurrent() && dialog.element.isConnected) {
        controls.forEach(control => { control.disabled = false; });
        updateButtonState();
        assetButton.disabled = pickingAsset;
      }
    }
  }
  setFormValues(initialConfig);
  updatePresetButton();
  for (const { field, input, tooltip } of fieldDom) {
    if (!input) continue;
    input.addEventListener(field.event, () => {
      if (input === pathInput) pathRevision += 1;
      const v = readInputValue(input);
      if (tooltip && field.tooltipSuffix !== undefined) tooltip.setAttribute('aria-label', v + field.tooltipSuffix);
      if (field.configKey === 'customimage-fill-mode') updateFillCustomVisibility(v);
      if (field.configKey === 'customimage-zlevel') updateLayoutOpacityVisibility(v);
      const value = normalizeFieldValue(field, v);
      if (draft[field.configKey] === value) return;
      draft[field.configKey] = value;
      updateButtonState();
      previewDraft(field.configKey);
    });
  }
  async function handleAssetClick(): Promise<void> {
    if (!isCurrent() || saving || pickingAsset || !dialog.element.isConnected) return;
    const revision = imagePreviewRevision;
    const originalPathRevision = pathRevision;
    pickingAsset = true;
    assetButton.disabled = true;
    try {
      const result = await openAssetPicker({
        exts: ['png', 'jpg', 'jpeg', 'jpe', 'jfif', 'pjp', 'pjpeg', 'webp', 'gif', 'apng', 'svg', 'avif', 'bmp'],
      });
      if (!isCurrent() || !dialog.element.isConnected || saving || !result || pathRevision !== originalPathRevision) return;
      const path = result.path;
      pathInput.value = /[,()"'\\\n\r\f]/.test(path)
        ? `"${path.replace(/["\\\n\r\f]/g, ch => `\\${ch.charCodeAt(0).toString(16)} `)}"`
        : path;
      if (imagePreviewOwner === owner || revision === imagePreviewRevision) {
        pathInput.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        draft['customimage-info'] = pathInput.value;
        updateButtonState();
      }
    } catch {
      if (isCurrent() && dialog.element.isConnected) showMessage(i18n.customimageAssetPickerFailed);
    } finally {
      pickingAsset = false;
      if (isCurrent() && dialog.element.isConnected) {
        assetButton.disabled = saving;
        if (!saving && revision === imagePreviewRevision) assetButton.focus({ preventScroll: true });
      }
    }
  }
  assetButton.addEventListener('click', handleAssetClick);
  dialog.element.querySelector('#neo-customimage-enable')?.addEventListener('click', () => {
    if (!isCurrent() || !dialog.element.isConnected || saving || pickingAsset || closePromptOpen) return;
    enableTexture();
    if (!canPreview()) return;
    previewDraft();
    dialog.element.querySelector('.neo-customimage-notice')?.remove();
    presetButton.focus({ preventScroll: true });
  });
  resetButton.addEventListener('click', () => {
    if (!isCurrent() || !dialog.element.isConnected || saving || pickingAsset || closePromptOpen) return;
    setFormValues({ ...defaultConfig, 'customimage-info': draft['customimage-info'] }, true);
  });
  dialog.element.querySelectorAll<HTMLElement>('[data-tip-key]').forEach(btnEl => {
    btnEl.addEventListener('click', () => {
      const tipKey = btnEl.dataset.tipKey;
      const titleKey = btnEl.dataset.tipTitle;
      if (!tipKey) return;
      new Dialog({
        scope: 'texture',
        title: titleKey ? t(i18n, titleKey) : '',
        content: `<div class="b3-dialog__content"><div class="b3-label__text">${t(i18n, tipKey)}</div></div>`,
      });
    });
  });
  const originalDestroy = dialog.destroy.bind(dialog);
  dialog.destroy = (): void => {
    if (saving || closePromptOpen) return;
    if (!isCurrent() || !hasUnsavedChanges()) {
      originalDestroy();
      return;
    }
    closePromptOpen = true;
    void confirmPresetAction(i18n.presetUnsavedTitle, i18n.presetUnsavedContent, i18n.presetUnsavedExit, i18n.back)
      .then(discard => {
        closePromptOpen = false;
        if (discard) originalDestroy();
      });
  };
  cancelButton.addEventListener('click', () => dialog.destroy());
  async function updatePreset(closeDialog = false): Promise<void> {
    if (!isCurrent() || !dialog.element.isConnected) {
      dialog.destroyImmediately();
      return;
    }
    if (saving) return;
    if (!hasUnsavedChanges()) {
      if (closeDialog) dialog.destroy();
      return;
    }
    if (!selected) { showMessage(i18n.presetNotSelected); return; }
    const result = await persist({ ...presets, [selected]: getFormValues() }, selected);
    if (result) {
      if (result === 'saved') showNamedMessage(i18n.presetUpdated, selected);
      if (closeDialog) dialog.destroy();
    }
  }
  updateButton.addEventListener('click', () => {
    if (!updateButton.disabled) void updatePreset();
  });
  confirmButton.addEventListener('click', () => {
    void updatePreset(true);
  });
  presetButton.addEventListener('click', () => {
    if (!isCurrent() || saving) return;
    presetMenu?.close();
    presetMenu = openSearchableMenu(
      presetButton,
      Object.keys(presets).map(name => ({ key: name, label: name })),
      i18n.presetSearch,
      mode === 'dark' ? i18n.presetSelectDark : i18n.presetSelectLight,
      async name => {
        if (!name || name === selected) return;
        if (hasUnsavedChanges() && !await confirmPresetAction(i18n.presetUnsavedTitle, i18n.presetSwitchContent, i18n.presetSwitchConfirm, i18n.back)) return;
        await persist(presets, name);
      },
      () => { presetMenu = null; },
      [
        { label: i18n.presetRename, icon: 'iconEdit', rename: renamePreset },
        { label: i18n.presetDelete, icon: 'iconTrashcan', click: deletePreset },
      ],
    );
  });
  async function deletePreset(name: string): Promise<void> {
    if (!isCurrent() || saving || !Object.prototype.hasOwnProperty.call(presets, name)) return;
    if (!await confirmPresetAction(i18n.presetDeleteConfirmTitle, i18n.presetDeleteConfirmContent.replace('${name}', () => name), i18n.presetDelete, i18n.cancel)) return;
    const next = { ...presets };
    delete next[name];
    if (await persist(next, name === selected ? '' : selected, name !== selected) === 'saved') {
      showNamedMessage(i18n.presetDeleted, name);
    }
  }
  async function renamePreset(oldName: string, name: string): Promise<boolean> {
    if (!isCurrent() || saving || !dialog.element.isConnected || !Object.prototype.hasOwnProperty.call(presets, oldName)) return false;
    name = name.trim();
    if (!name) {
      showMessage(i18n.presetNameEmpty);
      return false;
    }
    if (name === oldName) return true;
    const overwrite = Object.prototype.hasOwnProperty.call(presets, name);
    if (overwrite
      && !await confirmPresetAction(i18n.presetOverwriteTitle, i18n.presetOverwriteContent.replace('${name}', () => name), i18n.confirm, i18n.cancel)) return false;
    const next = Object.fromEntries(Object.entries(presets).filter(([key]) => key !== name).map(([key, value]) => [key === oldName ? name : key, value]));
    const result = await persist(next, selected === oldName ? name : selected, selected !== name || hasUnsavedChanges());
    if (result && overwrite) presetMenu?.close();
    return Boolean(result);
  }
  function showNewPreset(): Promise<boolean> {
    return new Promise(resolve => {
      const nameDialog = new Dialog({
        scope: 'texture',
        title: i18n.presetNew,
        content: `<div class="b3-dialog__content"><label class="fn__flex b3-label config-item">
          <div class="fn__flex-1 config-item__main"><div class="config-name">${i18n.presetName}</div><div class="b3-label__text">${i18n.presetNameTip}</div></div>
          <span class="fn__space"></span><input class="b3-text-field fn__flex-center fn__size200" id="neo-customimage-preset-name" spellcheck="false">
        </label></div><div class="b3-dialog__action">
          <button class="b3-button b3-button--cancel" id="neo-customimage-name-cancel">${i18n.cancel}</button><span class="fn__space"></span>
          <button class="b3-button b3-button--text" id="neo-customimage-name-confirm">${i18n.confirm}</button>
        </div>`,
        destroyCallback: () => resolve(false),
      });
      nameDialog.element.classList.add('neo-settings-dialog');
      const nameInput = nameDialog.element.querySelector<HTMLInputElement>('#neo-customimage-preset-name')!;
      nameInput.focus();
      nameDialog.element.querySelector('#neo-customimage-name-cancel')?.addEventListener('click', () => nameDialog.destroy());
      const confirmButton = nameDialog.element.querySelector<HTMLButtonElement>('#neo-customimage-name-confirm')!;
      let submitting = false;
      const destroyNameDialog = nameDialog.destroy.bind(nameDialog);
      nameDialog.destroy = (): void => {
        if (!submitting || !isCurrent()) destroyNameDialog();
      };
      const controls = nameDialog.element.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button');
      const submit = async (): Promise<void> => {
        if (submitting || !isCurrent() || !nameDialog.element.isConnected || !dialog.element.isConnected) return;
        const name = nameInput.value.trim();
        if (!name) { showMessage(i18n.presetNameEmpty); return; }
        submitting = true;
        controls.forEach(control => { control.disabled = true; });
        try {
          if (Object.prototype.hasOwnProperty.call(presets, name)
            && !await confirmPresetAction(i18n.presetOverwriteTitle, i18n.presetOverwriteContent.replace('${name}', () => name), i18n.confirm, i18n.cancel)) return;
          const result = await persist({ ...presets, [name]: {} }, name);
          if (result) {
            if (result === 'saved') showNamedMessage(i18n.presetSaved, name);
            resolve(true);
            destroyNameDialog();
          }
        } finally {
          submitting = false;
          if (isCurrent() && nameDialog.element.isConnected) {
            controls.forEach(control => { control.disabled = false; });
          }
        }
      };
      confirmButton.addEventListener('click', () => { void submit(); });
    });
  }
  dialog.element.querySelector('#neo-customimage-new-preset')?.addEventListener('click', async () => {
    if (!isCurrent() || saving) return;
    if (hasUnsavedChanges()
      && !await confirmPresetAction(i18n.presetUnsavedTitle, i18n.presetNewUnsavedContent, i18n.presetNewUnsavedConfirm, i18n.back)) return;
    if (!isCurrent() || !dialog.element.isConnected) return;
    void showNewPreset();
  });
}
