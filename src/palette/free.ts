import { showMessage } from 'siyuan';
import { buildSettingsTitle, Dialog, createDialogScopeGuard } from '../modules/dialog';
import { openSearchableMenu, showNamedMessage } from '../modules/searchablemenu';
import { getPlugin } from '../main/context';
import { getConfig, loadConfig, saveConfigIfUnchanged, type ConfigSaveResult, type Config, type CoreColorKey, type CoreColors, type FreePreset } from '../main/data';
import { createNeoLifecycleGuard } from '../main/lifecycle';
import { paletteLibrary } from './library';
import { coreColorVariables } from './definitions';
import { getThemeMode, getBuiltinPresets, getCurrentPlan, type ThemeMode } from './presets';
const freeColorFields: ReadonlyArray<readonly [CoreColorKey, string, string, string]> = [
  ['base', 'freeBase', coreColorVariables.base, 'freeBaseTip'],
  ['accent', 'freeAccent', coreColorVariables.accent, 'freeAccentTip'],
  ['background', 'freeBackground', coreColorVariables.background, 'freeBackgroundTip'],
  ['surface', 'freeSurface', coreColorVariables.surface, 'freeSurfaceTip'],
  ['onbackground', 'freeOnBackground', coreColorVariables.onbackground, 'freeOnBackgroundTip'],
];
let freeColorRestoreFrame = 0;
let freeColorRestoreLoadHandler: (() => void) | null = null;
let freeColorsReady = false;
let freePresetStyle: HTMLStyleElement | null = null;
function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
}
function cancelFreeColorRestore(): void {
  if (freeColorRestoreFrame) {
    cancelAnimationFrame(freeColorRestoreFrame);
    freeColorRestoreFrame = 0;
  }
  if (freeColorRestoreLoadHandler) {
    window.removeEventListener('load', freeColorRestoreLoadHandler);
    freeColorRestoreLoadHandler = null;
  }
}
function readPresetColors(preset: string, mode: ThemeMode): Required<CoreColors> {
  const probe = document.createElement('div');
  probe.hidden = true;
  probe.classList.add(`neo-palette-${preset}`, `neo-mode-${mode}`);
  probe.setAttribute('data-theme-mode', mode);
  const sheet = freePresetStyle?.sheet;
  const disabled = sheet?.disabled ?? false;
  if (sheet) sheet.disabled = true;
  document.body.append(probe);
  try {
    const style = getComputedStyle(probe);
    const colors = {} as Required<CoreColors>;
    for (const [key, , variable] of freeColorFields) {
      const value = style.getPropertyValue(variable).trim();
      if (!isValidHexColor(value)) throw new Error();
      colors[key] = value;
    }
    return colors;
  } finally {
    probe.remove();
    if (sheet) sheet.disabled = disabled;
  }
}
function tryReadPresetColors(preset: string, mode: ThemeMode): Required<CoreColors> | null {
  try {
    return readPresetColors(preset, mode);
  } catch {
    return null;
  }
}
function getCurrentPresetName(config: Config, mode: ThemeMode): string {
  const presets = config[`free-presets-${mode}`] ?? {};
  const selected = config[`free-preset-current-${mode}`] ?? '';
  return Object.prototype.hasOwnProperty.call(presets, selected) ? selected : '';
}
function readConfig(config: Config, mode: ThemeMode): Required<CoreColors> | null {
  const colors = getFreePresetColors(config, mode, getCurrentPresetName(config, mode));
  if (colors) return colors;
  return tryReadPresetColors('default', mode);
}
export function getFreePresetColors(config: Config, mode: ThemeMode, name: string): Required<CoreColors> | null {
  const presets = config[`free-presets-${mode}`] ?? {};
  if (!Object.prototype.hasOwnProperty.call(presets, name)) return null;
  const saved = presets[name];
  if (!saved) return null;
  const colors = {} as Required<CoreColors>;
  let fallback: Required<CoreColors> | null | undefined;
  for (const [key] of freeColorFields) {
    const value = saved[key];
    if (isValidHexColor(value)) {
      colors[key] = value;
      continue;
    }
    if (fallback === undefined) {
      fallback = tryReadPresetColors('default', mode);
    }
    if (!fallback) return null;
    colors[key] = fallback[key];
  }
  return colors;
}
export function getFreePresetCss(config: Config, mode: ThemeMode, name: string): string {
  const presets = config[`free-presets-${mode}`] ?? {};
  if (!Object.prototype.hasOwnProperty.call(presets, name)) return '';
  const css = presets[name]?.css;
  return typeof css === 'string' ? css : '';
}
export function clearFreePresetCss(): void {
  freePresetStyle?.remove();
  freePresetStyle = null;
}
export function applyFreePresetCss(css: string): void {
  if (!css.trim()) {
    clearFreePresetCss();
    return;
  }
  if (!freePresetStyle?.isConnected) {
    freePresetStyle = document.createElement('style');
    freePresetStyle.textContent = css;
    document.head.appendChild(freePresetStyle);
  } else if (freePresetStyle.textContent !== css) {
    freePresetStyle.textContent = css;
  }
}
export function clearCoreColors(): void {
  freeColorsReady = false;
  for (const [, , variable] of freeColorFields) {
    document.documentElement.style.removeProperty(variable);
  }
}
export function applyCoreColors(colors: Required<CoreColors>): void {
  for (const [key, , variable] of freeColorFields) {
    document.documentElement.style.setProperty(variable, colors[key]);
  }
}
export function initFree(config: Config): void {
  const mode = getThemeMode();
  const colors = readConfig(config, mode);
  if (!colors) return;
  freeColorsReady = true;
  applyCoreColors(colors);
  applyFreePresetCss(getFreePresetCss(config, mode, getCurrentPresetName(config, mode)));
}
export function scheduleFreeColorRestore(): void {
  if (freeColorsReady || freeColorRestoreFrame || freeColorRestoreLoadHandler) return;
  const isCurrent = createNeoLifecycleGuard();
  const mode = getThemeMode();
  const run = (): void => {
    freeColorRestoreFrame = 0;
    freeColorRestoreLoadHandler = null;
    if (!isCurrent() || getThemeMode() !== mode) return;
    loadConfig().then((latest) => {
      if (!isCurrent() || getThemeMode() !== mode) return;
      if (getCurrentPlan(latest, mode) !== 'free') return;
      initFree(latest);
    }).catch(() => {});
  };
  if (document.readyState === 'complete') {
    freeColorRestoreFrame = requestAnimationFrame(run);
  } else {
    freeColorRestoreLoadHandler = run;
    window.addEventListener('load', run, { once: true });
  }
}
export function destroyFree(): void {
  cancelFreeColorRestore();
  clearCoreColors();
  clearFreePresetCss();
}
function buildSettingsHTML(i18n: Record<string, string>, mode: ThemeMode): string {
  return `<div class="b3-dialog__content">
    <div class="config__tab-container">
      <div class="config-group">
        <div class="config-title">${i18n.freePresetGroupTitle}</div>
        <div class="config-items">
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${mode === 'dark' ? i18n.freePresetSelectDark : i18n.freePresetSelectLight}</div>
              <div class="b3-label__text">${i18n.freePresetSelectTip}</div>
            </div>
            <span class="fn__space"></span>
            <button type="button" class="b3-select fn__flex-center fn__size200 fn__ellipsis" style="text-align:left" id="neo-free-preset-select" aria-label="${mode === 'dark' ? i18n.freePresetSelectDark : i18n.freePresetSelectLight}" aria-haspopup="listbox" aria-expanded="false">&nbsp;</button>
          </label>
        </div>
      </div>
      <div class="config-group">
        <div class="config-title">${i18n.freeColorGroupTitle}</div>
        <div class="config-items">
          ${freeColorFields.map(([key, label, , tip]) => `<div class="fn__flex b3-label config-item">
              <div class="fn__flex-1 config-item__main">
                <div class="config-name">${i18n[label]}</div>
                <div class="b3-label__text">${i18n[tip]}</div>
              </div>
              <span class="fn__space"></span>
              <div class="fn__flex fn__flex-center">
                <input id="neo-free-${key}" class="b3-text-field fn__flex-center" type="color" aria-label="${i18n[label]}">
                <span class="fn__space"></span>
                <input id="neo-free-${key}-value" class="b3-text-field fn__flex-center" type="text" placeholder="#RRGGBB" size="8" spellcheck="false" aria-label="${i18n[label]}">
              </div>
            </div>`).join('')}
        </div>
      </div>
      <div class="config-group">
        <div class="config-title">${i18n.freeCssGroupTitle}</div>
        <div class="config-items">
          <div class="b3-label config-item">
            <div class="b3-label__text">${i18n.freeCssTip}</div>
            <div class="fn__hr--small"></div>
            <textarea id="neo-free-css-input" class="b3-text-field fn__block" rows="8" style="width:100%;box-sizing:border-box;resize:vertical;font-family:var(--b3-font-family-code)" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${i18n.freeCssGroupTitle}"></textarea>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div class="b3-dialog__action">
    <button class="b3-button b3-button--cancel" id="neo-free-cancel">${i18n.close}</button>
    <span class="fn__space"></span>
    <button class="b3-button" id="neo-free-new-preset">${i18n.freeNewPreset}</button>
    <span class="fn__space"></span>
    <button class="b3-button" id="neo-free-update-preset" disabled>${i18n.freeUpdatePreset}</button>
    <span class="fn__space"></span>
    <button class="b3-button b3-button--text" id="neo-free-confirm">${i18n.confirm}</button>
  </div>`;
}
function showReferencePalette(
  mode: ThemeMode,
  onPreview: (colors: Required<CoreColors>) => void,
  onCreate: (colors: Required<CoreColors>, suggestedName: string) => Promise<boolean>,
  onRestore: () => void,
  onClose: (dialog: Dialog) => void,
): Dialog | null {
  const plugin = getPlugin();
  if (!plugin) return null;
  const isScopeCurrent = createDialogScopeGuard('palette');
  const isCurrent = (): boolean => isScopeCurrent() && getThemeMode() === mode;
  const { i18n } = plugin;
  const builtinPresets = getBuiltinPresets(mode);
  const library = [...paletteLibrary[mode]].sort((a, b) =>
    i18n[a.nameKey].localeCompare(i18n[b.nameKey], undefined, { sensitivity: 'base' }));
  let keepPreview = false;
  let referenceMenu: ReturnType<typeof openSearchableMenu> | null = null;
  const dialog = new Dialog({
    scope: 'palette',
    title: i18n.freeReference,
    content: `<div class="b3-dialog__content">
      <div class="config__tab-container">
        <div class="config-group">
          <div class="config-items">
            <label class="fn__flex b3-label config-item">
              <div class="fn__flex-1 config-item__main">
                <div class="config-name">${i18n.colorScheme}</div>
                <div class="b3-label__text">${i18n.freeReferenceTip}</div>
              </div>
              <span class="fn__space"></span>
              <button type="button" class="b3-select fn__flex-center fn__size200 fn__ellipsis" style="text-align:left" id="neo-free-reference-preset" aria-label="${i18n.colorScheme}" aria-haspopup="listbox" aria-expanded="false">&nbsp;</button>
            </label>
          </div>
        </div>
        <div class="config-group">
          <div class="config-items">
            <label class="fn__flex b3-label config-item">
              <div class="fn__flex-1 config-item__main">
                <div class="config-name">${i18n.library}</div>
                <div class="b3-label__text">${i18n.libraryTip}</div>
              </div>
              <span class="fn__space"></span>
              <button type="button" class="b3-select fn__flex-center fn__size200 fn__ellipsis" style="text-align:left" id="neo-free-reference-library" aria-label="${i18n.library}" aria-haspopup="listbox" aria-expanded="false">&nbsp;</button>
            </label>
          </div>
        </div>
      </div>
    </div>
    <div class="b3-dialog__action">
      <button class="b3-button b3-button--cancel" id="neo-free-reference-cancel">${i18n.freeUnsavedBack}</button>
      <span class="fn__space"></span>
      <button class="b3-button b3-button--text" id="neo-free-reference-confirm">${i18n.freeReferenceNewPreset}</button>
    </div>`,
    destroyCallback: () => {
      try {
        referenceMenu?.close();
        if (!keepPreview) onRestore();
      } finally {
        onClose(dialog);
      }
    },
  });
  dialog.element.classList.add('neo-settings-dialog');
  const presetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-free-reference-preset')!;
  const libraryButton = dialog.element.querySelector<HTMLButtonElement>('#neo-free-reference-library')!;
  const createButton = dialog.element.querySelector<HTMLButtonElement>('#neo-free-reference-confirm')!;
  let source: 'preset' | 'library' | null = null;
  let creating = false;
  createButton.disabled = true;
  function getSourceName(): string {
    if (source === 'library') {
      const item = library.find(candidate => candidate.key === libraryButton.value);
      return item ? i18n[item.nameKey] : '';
    }
    if (source === 'preset') {
      const preset = builtinPresets.find(candidate => candidate.key === presetButton.value);
      return preset ? i18n[preset.nameKey] : '';
    }
    return '';
  }
  function getSelectedColors(): Required<CoreColors> | null {
    if (!source) return null;
    if (source === 'library') {
      const item = library.find(candidate => candidate.key === libraryButton.value);
      return item ? { ...item.colors } : null;
    }
    if (!builtinPresets.some(preset => preset.key === presetButton.value)) return null;
    try {
      return readPresetColors(presetButton.value, mode);
    } catch {
      showMessage(i18n.freeReferenceFailed);
      return null;
    }
  }
  function selectSource(next: 'preset' | 'library', key: string): void {
    if (!isCurrent() || !dialog.element.isConnected) return;
    source = next;
    const active = next === 'preset' ? presetButton : libraryButton;
    const inactive = next === 'preset' ? libraryButton : presetButton;
    active.value = key;
    active.textContent = getSourceName();
    inactive.value = '';
    inactive.textContent = '\u00a0';
    const colors = getSelectedColors();
    createButton.disabled = creating || !colors;
    if (colors) onPreview(colors);
  }
  function openReferenceMenu(next: 'preset' | 'library'): void {
    if (!isCurrent() || !dialog.element.isConnected || creating) return;
    referenceMenu?.close();
    const trigger = next === 'preset' ? presetButton : libraryButton;
    const items: ReadonlyArray<{ key: string; nameKey: string }> = next === 'preset' ? builtinPresets : library;
    referenceMenu = openSearchableMenu(
      trigger,
      items.map(item => ({ key: item.key, label: i18n[item.nameKey] })),
      i18n.freeReferenceSearch,
      next === 'preset' ? i18n.colorScheme : i18n.library,
      key => selectSource(next, key),
      () => { referenceMenu = null; },
    );
  }
  presetButton.addEventListener('click', () => openReferenceMenu('preset'));
  libraryButton.addEventListener('click', () => openReferenceMenu('library'));
  dialog.element.querySelector('#neo-free-reference-cancel')?.addEventListener('click', () => dialog.destroy());
  createButton.addEventListener('click', async () => {
    if (!isCurrent() || !dialog.element.isConnected || creating) return;
    const colors = getSelectedColors();
    if (!colors) return;
    creating = true;
    createButton.disabled = true;
    const created = await onCreate(colors, getSourceName());
    if (!isCurrent() || !dialog.element.isConnected) return;
    if (created) {
      keepPreview = true;
      dialog.destroy();
      return;
    }
    creating = false;
    createButton.disabled = false;
  });
  return dialog;
}
function confirmPresetAction(title: string, content: string, action: string, cancel: string): Promise<boolean> {
  return new Promise(resolve => {
    const dialog = new Dialog({
      scope: 'palette',
      title,
      content: `<div class="b3-dialog__content"></div><div class="b3-dialog__action">
        <button class="b3-button b3-button--cancel" id="neo-free-action-cancel">${cancel}</button>
        <span class="fn__space"></span>
        <button class="b3-button b3-button--remove" id="neo-free-action-confirm">${action}</button>
      </div>`,
      destroyCallback: () => resolve(false),
    });
    dialog.element.classList.add('neo-settings-dialog');
    dialog.element.querySelector('.b3-dialog__content')!.textContent = content;
    dialog.element.querySelector('#neo-free-action-cancel')?.addEventListener('click', () => dialog.destroy());
    dialog.element.querySelector('#neo-free-action-confirm')?.addEventListener('click', () => {
      resolve(true);
      dialog.destroy();
    });
  });
}
export async function showFreeSettings(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const isScopeCurrent = createDialogScopeGuard('palette');
  const mode = getThemeMode();
  const isCurrent = (): boolean => isScopeCurrent() && getThemeMode() === mode;
  await loadConfig();
  if (!isCurrent()) return;
  let config = getConfig();
  const presetsKey = mode === 'dark' ? 'free-presets-dark' : 'free-presets-light';
  const currentKey = mode === 'dark' ? 'free-preset-current-dark' : 'free-preset-current-light';
  const { i18n } = plugin;
  let presets = config[presetsKey] ?? {};
  let selected = getCurrentPresetName(config, mode);
  const initialColors = readConfig(config, mode);
  if (!initialColors) return;
  let initialConfig = initialColors;
  const colors = { ...initialConfig };
  let initialCss = getFreePresetCss(config, mode, selected);
  let cssDraft = initialCss;
  let saving = false;
  let presetMenu: ReturnType<typeof openSearchableMenu> | null = null;
  let referenceDialog: Dialog | null = null;
  let referencePreviewActive = false;
  let closePromptOpen = false;
  function hasUnsavedChanges(): boolean {
    return cssDraft !== initialCss || freeColorFields.some(([key]) => colors[key].toLowerCase() !== initialConfig[key].toLowerCase());
  }
  function canPreview(): boolean {
    return isCurrent() && getThemeMode() === mode
      && getCurrentPlan(getConfig(), mode) === 'free';
  }
  const dialog = new Dialog({
    scope: 'palette',
    title: buildSettingsTitle(i18n.freePaletteSettings, i18n.settingsResetDefault, 'neo-free-reset-default', `
      <span class="fn__space" style="width:8px"></span>
      <button type="button" class="b3-button b3-button--small fn__flex-center" id="neo-free-reference">${i18n.freeReferenceView}</button>
    `),
    content: buildSettingsHTML(i18n, mode),
    destroyCallback: () => {
      presetMenu?.close();
      referenceDialog?.destroyImmediately();
      if (canPreview() && hasUnsavedChanges()) initFree(getConfig());
    },
  });
  dialog.element.classList.add('neo-settings-dialog');
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-free-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-free-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-free-confirm')!;
  const presetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-free-preset-select')!;
  const updateButton = dialog.element.querySelector<HTMLButtonElement>('#neo-free-update-preset')!;
  const cssInput = dialog.element.querySelector<HTMLTextAreaElement>('#neo-free-css-input')!;
  cssInput.value = cssDraft;
  cssInput.addEventListener('input', () => {
    if (!isCurrent() || saving) return;
    cssDraft = cssInput.value;
    updateButtonState();
  });
  function updateButtonState(): void {
    updateButton.disabled = saving || !selected || !hasUnsavedChanges();
  }
  function setFormValues(values: Required<CoreColors>, updatePreview = false): void {
    Object.assign(colors, values);
    for (const [key] of freeColorFields) {
      const input = dialog.element.querySelector<HTMLInputElement>(`#neo-free-${key}`);
      if (input) input.value = colors[key];
      const valueInput = dialog.element.querySelector<HTMLInputElement>(`#neo-free-${key}-value`);
      if (valueInput) valueInput.value = colors[key];
    }
    updateButtonState();
    if (updatePreview && canPreview()) applyCoreColors(colors);
  }
  function getFormValues(): FreePreset {
    return cssDraft ? { ...colors, css: cssDraft } : { ...colors };
  }
  function updatePresetButton(): void {
    presetButton.value = selected;
    presetButton.textContent = selected || '\u00a0';
  }
  setFormValues(initialConfig);
  updatePresetButton();
  async function persist(nextPresets: Record<string, FreePreset>, name: string, preserveDraft = false): Promise<ConfigSaveResult> {
    if (!isCurrent() || !dialog.element.isConnected) {
      dialog.destroyImmediately();
      return false;
    }
    if (saving) return false;
    saving = true;
    const controls = dialog.element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement>('input, textarea, select, button');
    controls.forEach(control => { control.disabled = true; });
    const patch: Partial<Config> = {};
    patch[presetsKey] = nextPresets;
    patch[currentKey] = name;
    const expected: Partial<Config> = {};
    expected[presetsKey] = config[presetsKey];
    expected[currentKey] = config[currentKey];
    try {
      const result = await saveConfigIfUnchanged(patch, expected, () => isCurrent() && dialog.element.isConnected);
      if (!result) {
        if (isCurrent()) showMessage(i18n.freePaletteChanged);
        return false;
      }
      if (!isCurrent() || !dialog.element.isConnected) return false;
      config = { ...config, ...patch };
      presets = nextPresets;
      selected = name;
      const refreshed = readConfig(config, mode);
      if (refreshed) initialConfig = refreshed;
      initialCss = getFreePresetCss(config, mode, selected);
      if (!preserveDraft) {
        cssDraft = initialCss;
        cssInput.value = cssDraft;
        if (refreshed) setFormValues(refreshed, true);
      }
      updatePresetButton();
      if (canPreview()) applyFreePresetCss(initialCss);
      return result;
    } catch {
      return false;
    } finally {
      saving = false;
      if (isCurrent() && dialog.element.isConnected) {
        controls.forEach(control => { control.disabled = false; });
        updateButtonState();
      }
    }
  }
  resetButton.addEventListener('click', () => {
    if (!isCurrent() || !dialog.element.isConnected) return;
    if (saving || referenceDialog || closePromptOpen) return;
    const defaultConfig = tryReadPresetColors('default', mode);
    if (defaultConfig) setFormValues(defaultConfig, true);
  });
  dialog.element.querySelector('#neo-free-reference')?.addEventListener('click', () => {
    if (!isCurrent() || !dialog.element.isConnected || saving) return;
    referenceDialog?.destroyImmediately();
    const root = document.documentElement;
    const variables = freeColorFields.map(([, , variable]) => variable);
    const snapshot = variables.map(variable => [
      variable,
      root.style.getPropertyValue(variable),
      root.style.getPropertyPriority(variable),
    ] as const);
    const cssSnapshot = freePresetStyle?.textContent ?? '';
    function restorePreview(): void {
      if (!referencePreviewActive) return;
      referencePreviewActive = false;
      if (!canPreview()) return;
      if (!dialog.element.isConnected) {
        initFree(getConfig());
        return;
      }
      for (const [variable, value, priority] of snapshot) {
        if (value) root.style.setProperty(variable, value, priority);
        else root.style.removeProperty(variable);
      }
      applyFreePresetCss(cssSnapshot);
    }
    if (canPreview()) {
      referencePreviewActive = true;
      clearFreePresetCss();
    }
    referenceDialog = showReferencePalette(
      mode,
      imported => {
        if (!canPreview() || !dialog.element.isConnected) return;
        referencePreviewActive = true;
        applyCoreColors(imported);
      },
      async (imported, suggestedName) => {
        if (hasUnsavedChanges() && !await confirmPresetAction(i18n.freeUnsavedTitle, i18n.freeReferenceUnsavedContent, i18n.freeReferenceUnsavedConfirm, i18n.freeUnsavedBack)) return false;
        const created = await showNewPreset(imported, i18n.freeReferenceNewPreset, suggestedName);
        if (created && !canPreview()) restorePreview();
        return created;
      },
      restorePreview,
      closedDialog => {
        if (referenceDialog === closedDialog) {
          referenceDialog = null;
          referencePreviewActive = false;
        }
      },
    );
  });
  for (const [key, , variable] of freeColorFields) {
    const input = dialog.element.querySelector<HTMLInputElement>(`#neo-free-${key}`)!;
    const valueInput = dialog.element.querySelector<HTMLInputElement>(`#neo-free-${key}-value`)!;
    function updateColor(value: string): void {
      if (!isCurrent() || saving || colors[key] === value) return;
      colors[key] = value;
      updateButtonState();
      if (canPreview()) document.documentElement.style.setProperty(variable, value);
    }
    input.addEventListener('input', () => {
      valueInput.value = input.value;
      updateColor(input.value);
    });
    valueInput.addEventListener('input', () => {
      const value = valueInput.value.trim();
      if (!/^#[\da-f]{6}$/i.test(value)) return;
      input.value = value;
      updateColor(input.value);
    });
    valueInput.addEventListener('blur', () => {
      valueInput.value = colors[key];
    });
  }
  const originalDestroy = dialog.destroy.bind(dialog);
  dialog.destroy = (): void => {
    if (saving || closePromptOpen) return;
    if (!isCurrent() || !hasUnsavedChanges()) {
      originalDestroy();
      return;
    }
    closePromptOpen = true;
    void confirmPresetAction(i18n.freeUnsavedTitle, i18n.freeUnsavedContent, i18n.freeUnsavedExit, i18n.freeUnsavedBack)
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
    if (!selected) { showMessage(i18n.freePresetNotSelected); return; }
    const nextPreset = getFormValues();
    const result = await persist({ ...presets, [selected]: nextPreset }, selected);
    if (result) {
      if (result === 'saved') showNamedMessage(i18n.freePresetUpdated, selected);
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
      i18n.freePresetSearch,
      mode === 'dark' ? i18n.freePresetSelectDark : i18n.freePresetSelectLight,
      async name => {
        if (!name || name === selected) return;
        if (hasUnsavedChanges() && !await confirmPresetAction(i18n.freePresetSwitchTitle, i18n.freePresetSwitchContent, i18n.freePresetSwitchConfirm, i18n.freePresetSwitchCancel)) return;
        await persist(presets, name);
      },
      () => { presetMenu = null; },
      [
        { label: i18n.freeRenamePreset, icon: 'iconEdit', rename: renamePreset },
        { label: i18n.freeDeletePreset, icon: 'iconTrashcan', click: deletePreset },
      ],
    );
  });
  async function deletePreset(name: string): Promise<void> {
    if (!isCurrent() || saving || !Object.prototype.hasOwnProperty.call(presets, name)) return;
    if (!await confirmPresetAction(i18n.freePresetDeleteConfirmTitle, i18n.freePresetDeleteConfirmContent.replace('${name}', () => name), i18n.freeDeletePreset, i18n.cancel)) return;
    const next = { ...presets };
    delete next[name];
    if (await persist(next, name === selected ? '' : selected, name !== selected) === 'saved') {
      showNamedMessage(i18n.freePresetDeleted, name);
    }
  }
  async function renamePreset(oldName: string, name: string): Promise<boolean> {
    if (!isCurrent() || saving || !dialog.element.isConnected || !Object.prototype.hasOwnProperty.call(presets, oldName)) return false;
    name = name.trim();
    if (!name) {
      showMessage(i18n.freePresetNameEmpty);
      return false;
    }
    if (name === oldName) return true;
    const overwrite = Object.prototype.hasOwnProperty.call(presets, name);
    if (overwrite
      && !await confirmPresetAction(i18n.freePresetOverwriteTitle, i18n.freePresetOverwriteContent.replace('${name}', () => name), i18n.confirm, i18n.cancel)) return false;
    const next = Object.fromEntries(Object.entries(presets).filter(([key]) => key !== name).map(([key, value]) => [key === oldName ? name : key, value]));
    const result = await persist(next, selected === oldName ? name : selected, selected !== name || hasUnsavedChanges());
    if (result && overwrite) presetMenu?.close();
    return Boolean(result);
  }
  function showNewPreset(source: Required<CoreColors>, title: string, suggestedName = ''): Promise<boolean> {
    return showPresetName(title, suggestedName, async name => {
      if (Object.prototype.hasOwnProperty.call(presets, name)
        && !await confirmPresetAction(i18n.freePresetOverwriteTitle, i18n.freePresetOverwriteContent.replace('${name}', () => name), i18n.confirm, i18n.cancel)) return false;
      const result = await persist({ ...presets, [name]: { ...source } }, name);
      if (!result) return false;
      if (result === 'saved') showNamedMessage(i18n.freePresetSaved, name);
      return true;
    });
  }
  function showPresetName(title: string, suggestedName: string, onSave: (name: string) => Promise<boolean>): Promise<boolean> {
    return new Promise(resolve => {
      const nameDialog = new Dialog({
        scope: 'palette',
        title,
        content: `<div class="b3-dialog__content"><label class="fn__flex b3-label config-item">
          <div class="fn__flex-1 config-item__main"><div class="config-name">${i18n.freePresetName}</div><div class="b3-label__text">${i18n.freePresetNameTip}</div></div>
          <span class="fn__space"></span><input class="b3-text-field fn__flex-center fn__size200" id="neo-free-preset-name" spellcheck="false">
        </label></div><div class="b3-dialog__action">
          <button class="b3-button b3-button--cancel" id="neo-free-name-cancel">${i18n.cancel}</button><span class="fn__space"></span>
          <button class="b3-button b3-button--text" id="neo-free-name-confirm">${i18n.confirm}</button>
        </div>`,
        destroyCallback: () => resolve(false),
      });
      nameDialog.element.classList.add('neo-settings-dialog');
      const nameInput = nameDialog.element.querySelector<HTMLInputElement>('#neo-free-preset-name')!;
      if (suggestedName) {
        nameInput.value = suggestedName;
        nameInput.select();
      }
      nameInput.focus();
      nameDialog.element.querySelector('#neo-free-name-cancel')?.addEventListener('click', () => nameDialog.destroy());
      const confirmButton = nameDialog.element.querySelector<HTMLButtonElement>('#neo-free-name-confirm')!;
      let submitting = false;
      const destroyNameDialog = nameDialog.destroy.bind(nameDialog);
      nameDialog.destroy = (): void => {
        if (!submitting || !isCurrent()) destroyNameDialog();
      };
      const controls = nameDialog.element.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button');
      const submit = async (): Promise<void> => {
        if (submitting || !isCurrent() || !nameDialog.element.isConnected || !dialog.element.isConnected) return;
        const name = nameInput.value.trim();
        if (!name) { showMessage(i18n.freePresetNameEmpty); return; }
        submitting = true;
        controls.forEach(control => { control.disabled = true; });
        try {
          if (await onSave(name)) {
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
  dialog.element.querySelector('#neo-free-new-preset')?.addEventListener('click', async () => {
    if (!isCurrent() || saving) return;
    if (hasUnsavedChanges()
      && !await confirmPresetAction(i18n.freeUnsavedTitle, i18n.freeNewPresetUnsavedContent, i18n.freeNewPresetUnsavedConfirm, i18n.freeUnsavedBack)) return;
    if (!isCurrent() || !dialog.element.isConnected) return;
    const defaultColors = tryReadPresetColors('default', mode);
    if (defaultColors) void showNewPreset(defaultColors, i18n.freeNewPresetTitle);
  });
}
