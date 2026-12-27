import { fetchSyncPost, showMessage } from 'siyuan';
import { getPlugin } from '../main/context';
import { saveConfig, loadConfig, getConfig, type Config } from '../main/data';
import { createNeoLifecycleGuard } from '../main/lifecycle';
import { buildSettingsTitle, Dialog } from '../modules/dialog';
const defaultConfig = {
  'compactmode-editor': true,
} satisfies Config;
type ModuleConfig = Required<Pick<Config, keyof typeof defaultConfig>>;
function readConfig(config: Partial<Record<keyof ModuleConfig, unknown>>): ModuleConfig {
  return {
    'compactmode-editor': typeof config['compactmode-editor'] === 'boolean'
      ? config['compactmode-editor'] : defaultConfig['compactmode-editor'],
  };
}
let pending: symbol | null = null;
export function isCompactModeEditorEnabled(config: Config): boolean {
  return readConfig(config)['compactmode-editor'];
}
function applyEditorSetting(): void {
  document.documentElement.classList.toggle('neo-compactmode-editor-on', isCompactModeEditorEnabled(getConfig()));
}
export async function initCompactMode(): Promise<void> {
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (isCurrent()) applyEditorSetting();
}
export function destroyCompactMode(): void {
  pending = null;
  document.documentElement.classList.remove('neo-compactmode-editor-on');
}
export async function showCompactModeSettings(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (!isCurrent()) return;
  const { i18n } = plugin;
  const initialConfig = readConfig(getConfig());
  const dialog = new Dialog({
    title: buildSettingsTitle(i18n.compactModeSettings, i18n.settingsResetDefault, 'neo-compactmode-reset-default'),
    content: `<div class="b3-dialog__content">
      <div class="config__tab-container">
        <div class="config-group">
          <div class="config-items">
            <label class="fn__flex b3-label config-item">
              <div class="fn__flex-1 config-item__main">
                <div class="config-name">${i18n.compactModeEditor}</div>
                <div class="b3-label__text">${i18n.compactModeEditorTip}</div>
              </div>
              <span class="fn__space"></span>
              <input class="b3-switch fn__flex-center" id="neo-compactmode-editor" type="checkbox">
            </label>
          </div>
        </div>
      </div>
    </div>
    <div class="b3-dialog__action">
      <button class="b3-button b3-button--cancel" id="neo-compactmode-cancel">${i18n.cancel}</button>
      <span class="fn__space"></span>
      <button class="b3-button b3-button--text" id="neo-compactmode-confirm">${i18n.confirm}</button>
    </div>`,
  });
  dialog.element.classList.add('neo-settings-dialog');
  const editorSwitch = dialog.element.querySelector<HTMLInputElement>('#neo-compactmode-editor')!;
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-compactmode-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-compactmode-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-compactmode-confirm')!;
  function setFormValues(config: ModuleConfig): void {
    editorSwitch.checked = config['compactmode-editor'];
  }
  function getFormValues(): ModuleConfig {
    return readConfig({
      'compactmode-editor': editorSwitch.checked,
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
    if (nextConfig['compactmode-editor'] !== initialConfig['compactmode-editor']) {
      saveConfig(nextConfig);
      applyEditorSetting();
    }
    dialog.destroy();
  });
}
export async function onCompactModeClick(): Promise<void> {
  const siyuan = (window as any).siyuan;
  const appearance = siyuan?.config?.appearance;
  if (pending || !appearance || siyuan.config.readonly || siyuan.isPublish) return;
  const isCurrent = createNeoLifecycleGuard();
  const request = Symbol();
  pending = request;
  try {
    const response = await fetchSyncPost('/api/setting/patch', {
      appearance: { compactMode: !appearance.compactMode },
    });
    if (isCurrent() && response.code !== 0) showMessage(response.msg);
  } catch {
    const plugin = getPlugin();
    if (isCurrent() && plugin) showMessage(plugin.i18n.compactModeFailed);
  } finally {
    if (pending === request) pending = null;
  }
}
