import { saveConfig, loadConfig, getConfig, type Config } from '../main/data';
import { getPlugin } from '../main/context';
import { getTextColor, hasMeaningfulSelection } from '../modules/getselection';
import { ensureCss, removeCss } from '../modules/cssloader';
import { featureCss } from '../modules/csschunks';
import { buildSettingsTitle, Dialog } from '../modules/dialog';
import { createNeoLifecycleGuard } from '../main/lifecycle';
type FocusBlockEffect = NonNullable<Config['focusblockindicator-effect']>;
type FocusBlockFilter = NonNullable<Config['focusblockindicator-disabled']>[number];
const focusBlockFilterDefinitions: Record<FocusBlockFilter, { label: string; icon: string; defaultEnabled: boolean }> = {
  table: { label: 'Table', icon: 'iconTable', defaultEnabled: false },
  codeblock: { label: 'CodeBlock', icon: 'iconCode', defaultEnabled: false },
  iframe: { label: 'Iframe', icon: 'iconGlobe', defaultEnabled: false },
  htmlblock: { label: 'HtmlBlock', icon: 'iconHTML5', defaultEnabled: false },
  renderblock: { label: 'RenderBlock', icon: 'iconGraph', defaultEnabled: false },
  mindmap: { label: 'Mindmap', icon: 'iconMindmap', defaultEnabled: false },
  mathblock: { label: 'MathBlock', icon: 'iconMath', defaultEnabled: false },
  database: { label: 'Database', icon: 'iconDatabase', defaultEnabled: false },
  widget: { label: 'Widget', icon: 'iconBoth', defaultEnabled: false },
  videoblock: { label: 'VideoBlock', icon: 'iconVideo', defaultEnabled: false },
  audioblock: { label: 'AudioBlock', icon: 'iconRecord', defaultEnabled: false },
  customblock: { label: 'CustomBlock', icon: 'iconPlugin', defaultEnabled: false },
};
const focusBlockFilters = Object.keys(focusBlockFilterDefinitions) as FocusBlockFilter[];
const effectOptions = ['vertical-line', 'shadow', 'outline', 'background'] as const;
const lineColorOptions = ['accent', 'text'] as const;
const defaultConfig = {
  'focusblockindicator-effect': 'vertical-line',
  'focusblockindicator-line-color': 'accent',
  'focusblockindicator-disabled': focusBlockFilters.filter(filter => !focusBlockFilterDefinitions[filter].defaultEnabled),
} satisfies Config;
type ModuleConfig = Required<Pick<Config, keyof typeof defaultConfig>>;
function readConfig(config: Partial<Record<keyof ModuleConfig, unknown>>): ModuleConfig {
  const disabled = config['focusblockindicator-disabled'];
  return {
    'focusblockindicator-effect': effectOptions.find(value => value === config['focusblockindicator-effect'])
      ?? defaultConfig['focusblockindicator-effect'],
    'focusblockindicator-line-color': lineColorOptions.find(value => value === config['focusblockindicator-line-color'])
      ?? defaultConfig['focusblockindicator-line-color'],
    'focusblockindicator-disabled': Array.isArray(disabled)
      ? focusBlockFilters.filter(filter => disabled.includes(filter)) : [...defaultConfig['focusblockindicator-disabled']],
  };
}
let focusBlockEffect: FocusBlockEffect = defaultConfig['focusblockindicator-effect'];
let focusBlockLineColor: 'accent' | 'text' = defaultConfig['focusblockindicator-line-color'];
let focusBlockDisabled = [...defaultConfig['focusblockindicator-disabled']];
let updateFrame: number | null = null;
let neoFeatureActive = false;
let configRevision = 0;
let activeFocusBlock: Element | null = null;
function usesFocusBlockTextColor(): boolean {
  return focusBlockEffect === 'background' || (focusBlockEffect === 'vertical-line' && focusBlockLineColor === 'text');
}
function applyFocusBlockEffect(): void {
  document.body.classList.toggle('neo-focusblockindicator-effect-shadow', focusBlockEffect === 'shadow');
  document.body.classList.toggle('neo-focusblockindicator-effect-vertical-line', focusBlockEffect === 'vertical-line');
  document.body.classList.toggle('neo-focusblockindicator-effect-outline', focusBlockEffect === 'outline');
  document.body.classList.toggle('neo-focusblockindicator-effect-background', focusBlockEffect === 'background');
  if (!usesFocusBlockTextColor()) {
    document.documentElement?.style.removeProperty('--_focusblockindicator-text-color');
  }
}
function clearAllFocusBlocks(): void {
  activeFocusBlock?.removeAttribute('neo-focusblock');
  activeFocusBlock = null;
  document.querySelectorAll('[neo-focusblock]').forEach((el) => {
    el.removeAttribute('neo-focusblock');
  });
  document.documentElement?.style.removeProperty('--_focusblockindicator-text-color');
}
function updateFocusBlock(block: Element | null, focusNode: Node | null): void {
  if (activeFocusBlock !== block) {
    activeFocusBlock?.removeAttribute('neo-focusblock');
    activeFocusBlock = block;
    activeFocusBlock?.setAttribute('neo-focusblock', '');
  }
  if (!block || !focusNode || !usesFocusBlockTextColor()) {
    document.documentElement?.style.removeProperty('--_focusblockindicator-text-color');
    return;
  }
  const textColor = getTextColor(focusNode, block);
  if (textColor) {
    document.documentElement.style.setProperty('--_focusblockindicator-text-color', textColor);
  } else {
    document.documentElement.style.removeProperty('--_focusblockindicator-text-color');
  }
}
function getFocusNode(selection: Selection | null): Node | null {
  if (!selection || selection.rangeCount === 0) return null;
  const focusNode = selection.focusNode;
  if (!focusNode || !hasMeaningfulSelection(selection)) return focusNode;
  const range = selection.getRangeAt(0);
  if (focusNode !== range.endContainer || selection.focusOffset !== range.endOffset) return focusNode;
  if (focusNode.nodeType === Node.TEXT_NODE && selection.focusOffset > 0) return focusNode;
  const focusElement = focusNode.nodeType === Node.ELEMENT_NODE ? focusNode as Element : focusNode.parentElement;
  const editor = focusElement?.closest('.protyle-wysiwyg');
  if (!editor) return focusNode;
  let node: Node | null = focusNode;
  let offset = selection.focusOffset;
  while (node && editor.contains(node)) {
    if (offset > 0) {
      node = node.childNodes[offset - 1];
    } else {
      if (node === editor) break;
      if (!node.previousSibling) {
        node = node.parentNode;
        continue;
      }
      node = node.previousSibling;
    }
    while (node.lastChild) node = node.lastChild;
    const element: Element | null = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
    const block: Element | null | undefined = element?.closest('[data-node-id]');
    if (block && block !== editor && editor.contains(block)) return node;
    offset = 0;
  }
  return focusNode;
}
function matchesFocusBlockFilter(filter: FocusBlockFilter, block: Element): boolean {
  const type = block.getAttribute('data-type');
  if (filter === 'table') return type === 'NodeTable';
  if (filter === 'iframe') return type === 'NodeIFrame';
  if (filter === 'htmlblock') return type === 'NodeHTMLBlock';
  if (filter === 'mindmap') return type === 'NodeMindmap';
  if (filter === 'mathblock') return type === 'NodeMathBlock';
  if (filter === 'database') return type === 'NodeAttributeView';
  if (filter === 'widget') return type === 'NodeWidget';
  if (filter === 'videoblock') return type === 'NodeVideo';
  if (filter === 'audioblock') return type === 'NodeAudio';
  if (filter === 'customblock') return type === 'NodeCustomBlock';
  if (type !== 'NodeCodeBlock') return false;
  if (filter === 'codeblock') return block.classList.contains('code-block');
  if (filter === 'renderblock') return block.classList.contains('render-node');
  return false;
}
function isFocusBlockDisabled(block: Element): boolean {
  return focusBlockDisabled.some(filter => matchesFocusBlockFilter(filter, block));
}
function getFocusBlock(focusNode: Node | null): Element | null {
  const focusElement = focusNode?.nodeType === Node.ELEMENT_NODE ? focusNode as Element : focusNode?.parentElement;
  const block = focusElement?.closest('[data-node-id]');
  if (!block || block.closest('.mindmap-view__node, .agent-chat, .av__richtext-editor')) return null;
  const target = block.closest('[data-sy-table-cell-inline], [data-sy-table-cell-rich]') ? block.closest('[data-node-id][data-type="NodeTable"]') ?? block : block;
  return isFocusBlockDisabled(target) ? null : target;
}
function applyFocusBlock(): void {
  if (!neoFeatureActive) return;
  const selection = window.getSelection();
  const focusNode = getFocusNode(selection);
  updateFocusBlock(getFocusBlock(focusNode), focusNode);
}
function scheduleFocusBlockUpdate(): void {
  if (!neoFeatureActive || updateFrame !== null) return;
  updateFrame = window.requestAnimationFrame(() => {
    updateFrame = null;
    applyFocusBlock();
  });
}
function startObserving(): void {
  document.addEventListener('selectionchange', scheduleFocusBlockUpdate);
  document.addEventListener('mouseup', scheduleFocusBlockUpdate);
  document.addEventListener('keyup', scheduleFocusBlockUpdate);
  scheduleFocusBlockUpdate();
}
function enableFocusBlockIndicator(): void {
  if (neoFeatureActive) return;
  ensureCss('extension-focusblockindicator', featureCss['extension-focusblockindicator']);
  document.documentElement.classList.add('neo-focusblockindicator');
  neoFeatureActive = true;
  applyFocusBlockEffect();
  startObserving();
}
function stopObserving(): void {
  document.removeEventListener('selectionchange', scheduleFocusBlockUpdate);
  document.removeEventListener('mouseup', scheduleFocusBlockUpdate);
  document.removeEventListener('keyup', scheduleFocusBlockUpdate);
  if (updateFrame !== null) {
    window.cancelAnimationFrame(updateFrame);
    updateFrame = null;
  }
  clearAllFocusBlocks();
}
export function initFocusBlockIndicator(): Promise<void> {
  const revision = ++configRevision;
  const isCurrent = createNeoLifecycleGuard();
  return loadConfig().then(() => {
    if (!isCurrent()) return;
    const config = getConfig();
    const values = readConfig(config);
    focusBlockEffect = values['focusblockindicator-effect'];
    focusBlockLineColor = values['focusblockindicator-line-color'];
    focusBlockDisabled = values['focusblockindicator-disabled'];
    if (neoFeatureActive) {
      applyFocusBlockEffect();
      applyFocusBlock();
    } else if (revision === configRevision && config['focusblockindicator'] === true) {
      enableFocusBlockIndicator();
    }
  });
}
export function onFocusBlockIndicatorClick(): void {
  configRevision += 1;
  if (neoFeatureActive) {
    destroyFocusBlockIndicator();
    saveConfig({ 'focusblockindicator': false });
  } else {
    enableFocusBlockIndicator();
    saveConfig({ 'focusblockindicator': true });
  }
}
function buildSettingsHTML(i18n: Record<string, string>): string {
  const filterSwitches = focusBlockFilters.map(filter => `
            <label class="fn__flex" style="color:var(--b3-theme-on-surface);align-items:center">
              <input class="b3-switch" id="neo-focusblockindicator-disabled-${filter}" type="checkbox">
              <span class="fn__space"></span>
              <svg class="svg"><use xlink:href="#${focusBlockFilterDefinitions[filter].icon}"></use></svg>
              <span class="fn__space"></span>
              <div class="fn__flex-1 config-item__main">${i18n[`focusBlockFilter${focusBlockFilterDefinitions[filter].label}`]}</div>
            </label>`).join('');
  return `<div class="b3-dialog__content">
    <div class="config__tab-container">
      <div class="config-group">
        <div class="config-items">
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.focusBlockEffect}</div>
              <div class="b3-label__text">${i18n.focusBlockEffectTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-focusblockindicator-effect">
              ${effectOptions.map(value =>
                `<option value="${value}">${i18n[`focusBlockEffect${value.split('-').map(part => part[0].toUpperCase() + part.slice(1)).join('')}`]}</option>`
              ).join('')}
            </select>
          </label>
          <label class="fn__flex b3-label config-item" id="neo-focusblockindicator-line-color-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.focusBlockIndicatorLineColor}</div>
              <div class="b3-label__text">${i18n.focusBlockIndicatorLineColorTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-focusblockindicator-line-color">
              ${lineColorOptions.map(value =>
                `<option value="${value}">${i18n[`focusBlockIndicatorLineColor${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
        </div>
      </div>
      <div class="config-group">
        <div class="config-items">
          <div class="b3-label config-item" style="display:flex;flex-direction:column;align-items:stretch;gap:12px">
            <div class="config-item__main">
              <div class="config-name">${i18n.focusBlockFilter}</div>
              <div class="b3-label__text">${i18n.focusBlockFilterTip}</div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(260px, 1fr));gap:8px 16px;margin-top:8px" role="group" aria-label="${i18n.focusBlockFilter}">
              ${filterSwitches}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div class="b3-dialog__action">
    <button class="b3-button b3-button--cancel" id="neo-focusblockindicator-cancel">${i18n.cancel}</button>
    <span class="fn__space"></span>
    <button class="b3-button b3-button--text" id="neo-focusblockindicator-confirm">${i18n.confirm}</button>
  </div>`;
}
export async function showFocusBlockIndicatorSettings(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (!isCurrent()) return;
  const initialConfig = readConfig(getConfig());
  const dialog = new Dialog({
    title: buildSettingsTitle(plugin.i18n.focusBlockIndicatorSettings, plugin.i18n.settingsResetDefault, 'neo-focusblockindicator-reset-default'),
    content: buildSettingsHTML(plugin.i18n),
  });
  dialog.element.classList.add('neo-settings-dialog');
  const effectSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-focusblockindicator-effect')!;
  const lineColorSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-focusblockindicator-line-color')!;
  const filterSwitches = focusBlockFilters.map(filter => ({
    filter,
    input: dialog.element.querySelector<HTMLInputElement>(`#neo-focusblockindicator-disabled-${filter}`)!,
  }));
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-focusblockindicator-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-focusblockindicator-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-focusblockindicator-confirm')!;
  const lineColorItem = dialog.element.querySelector('#neo-focusblockindicator-line-color-item')!;
  const updateVisibility = (): void => {
    lineColorItem.classList.toggle('fn__none', effectSelect.value !== 'vertical-line');
  };
  effectSelect.addEventListener('change', updateVisibility);
  function setFormValues(config: ModuleConfig): void {
    effectSelect.value = config['focusblockindicator-effect'];
    lineColorSelect.value = config['focusblockindicator-line-color'];
    for (const { filter, input } of filterSwitches) input.checked = !config['focusblockindicator-disabled'].includes(filter);
    updateVisibility();
  }
  function getFormValues(): ModuleConfig {
    return readConfig({
      'focusblockindicator-effect': effectSelect.value,
      'focusblockindicator-line-color': lineColorSelect.value,
      'focusblockindicator-disabled': filterSwitches.filter(({ input }) => !input.checked).map(({ filter }) => filter),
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
      focusBlockEffect = patch['focusblockindicator-effect'] ?? focusBlockEffect;
      focusBlockLineColor = patch['focusblockindicator-line-color'] ?? focusBlockLineColor;
      focusBlockDisabled = patch['focusblockindicator-disabled'] ?? focusBlockDisabled;
      if (neoFeatureActive) {
        applyFocusBlockEffect();
        applyFocusBlock();
      }
    }
    dialog.destroy();
  });
}
export function destroyFocusBlockIndicator(): void {
  neoFeatureActive = false;
  configRevision += 1;
  removeCss('extension-focusblockindicator');
  document.documentElement?.classList.remove('neo-focusblockindicator');
  document.body.classList.remove('neo-focusblockindicator-effect-shadow', 'neo-focusblockindicator-effect-vertical-line', 'neo-focusblockindicator-effect-outline', 'neo-focusblockindicator-effect-background');
  document.documentElement?.style.removeProperty('--_focusblockindicator-text-color');
  stopObserving();
}
