import type { Config } from '../main/data';
import { getBrightnessKey, getThemeMode } from './presets';
export const defaultBrightness = 0;
export function initBrightness(config: Config): void {
  const mode = getThemeMode();
  const brightnessKey = getBrightnessKey(mode);
  const brightness = config[brightnessKey] ?? defaultBrightness;
  document.documentElement.style.setProperty('--neo-brightness', String(brightness));
}
export function destroyBrightness(): void {
  document.documentElement.style.removeProperty('--neo-brightness');
}
export function createBrightnessSliderHTML(i18n: Record<string, string>): string {
  const label = i18n.brightness;
  let currentValue = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--neo-brightness').trim());
  if (isNaN(currentValue)) currentValue = defaultBrightness;
  const id = `neo-brightness-slider-${Date.now()}`;
  return `<div aria-label="${label}${i18n.labelSeparator}${currentValue.toFixed(2)}" class="b3-tooltips b3-tooltips__n" id="${id}" style="flex: 1 1 auto; min-width: 0;">
    <input type="range" class="b3-slider fn__block" id="${id}-input" min="-1" max="1" value="${currentValue}" step="0.01" style="box-sizing:border-box;display:block;">
  </div>`;
}
