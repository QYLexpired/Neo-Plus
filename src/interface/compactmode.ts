import { fetchSyncPost, showMessage } from 'siyuan';
import { getPlugin } from '../main/context';
import { getConfig, loadConfig, saveConfig, type Config } from '../main/data';
import { createNeoLifecycleGuard } from '../main/lifecycle';
import { Dialog } from '../modules/dialog';
let pending: symbol | null = null;
export function isCompactModeEditorEnabled(config: Config): boolean {
  return (config['compactmode-editor'] ?? true) === true;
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
  const initialEditor = isCompactModeEditorEnabled(getConfig());
  const { i18n } = plugin;
  const dialog = new Dialog({
    title: i18n.compactModeSettings,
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
  const editor = dialog.element.querySelector<HTMLInputElement>('#neo-compactmode-editor');
  if (editor) editor.checked = initialEditor;
  dialog.element.querySelector('#neo-compactmode-cancel')?.addEventListener('click', () => dialog.destroy());
  dialog.element.querySelector('#neo-compactmode-confirm')?.addEventListener('click', () => {
    if (isCurrent() && dialog.element.isConnected && editor && editor.checked !== initialEditor) {
      saveConfig({ 'compactmode-editor': editor.checked });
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
