import { showMessage, type Plugin } from 'siyuan';
import { getPlugin } from './context';
import { createNeoLifecycleGuard } from './lifecycle';
export const configKey = 'config';
export type CustomImageConfigKey =
  | 'customimage-info'
  | 'customimage-blur'
  | 'customimage-x'
  | 'customimage-y'
  | 'customimage-opacity'
  | 'customimage-effect'
  | 'customimage-background-blend-mode'
  | 'customimage-brightness'
  | 'customimage-saturation'
  | 'customimage-contrast'
  | 'customimage-grayscale'
  | 'customimage-hue-rotate'
  | 'customimage-zlevel'
  | 'customimage-layout-opacity'
  | 'customimage-fill-mode'
  | 'customimage-fill-width'
  | 'customimage-fill-height'
  | 'customimage-fill-unit'
  | 'customimage-fill-repeat';
export type CustomImageValues = Record<CustomImageConfigKey, string>;
export type CustomImageSource = Partial<Record<CustomImageConfigKey, string | number | boolean | null | undefined>>;
export type PresetTextureSettingValue = string | number | boolean;
export type PresetTextureSettings = Record<string, PresetTextureSettingValue>;
export type PresetTextureSettingsMap = Record<string, PresetTextureSettings>;
export type CoreColorKey = 'base' | 'accent' | 'background' | 'surface' | 'onbackground';
export type CoreColors = Partial<Record<CoreColorKey, string>>;
export type FreePreset = CoreColors & { css?: string };
const booleanConfigKeys = [
  'invert-light',
  'invert-dark',
  'highcontrast-light',
  'highcontrast-dark',
  'smoothcaret',
  'fluidcursor',
  'fluidcursor-trail',
  'fluidcursor-wave',
  'listbulletline',
  'listbulletline-draw',
  'focusblockindicator',
  'multicolumnslashmenu',
  'multicolumnslashmenu-arrowkeys',
  'cardsearchlist',
  'element-heading-colored',
  'element-heading-colored-outline',
  'element-heading-level',
  'frostedglass',
  'frostedglass-luminous',
  'verticaltabs',
  'superfusion',
  'superfusion-bannerfade',
  'sidebarmute',
  'compactmode-editor',
  'ide',
] as const;
export interface Config extends Partial<Record<(typeof booleanConfigKeys)[number], boolean>> {
  'basefollowbanner-colorstyle'?: 'default' | 'vivid';
  'basecustom-color-light'?: string;
  'basecustom-color-dark'?: string;
  'saturation-light'?: number;
  'saturation-dark'?: number;
  'brightness-light'?: number;
  'brightness-dark'?: number;
  'free-presets-light'?: Record<string, FreePreset>;
  'free-presets-dark'?: Record<string, FreePreset>;
  'free-preset-current-light'?: string;
  'free-preset-current-dark'?: string;
  'preset-light'?: string;
  'preset-dark'?: string;
  'color-plan-light'?: 'preset' | 'basecustom' | 'basefollowbanner' | 'basefollowsystem' | 'random' | 'free';
  'color-plan-dark'?: 'preset' | 'basecustom' | 'basefollowbanner' | 'basefollowsystem' | 'random' | 'free';
  'random-scope'?: Array<'preset' | 'free' | 'basecustom' | 'library'>;
  'random-highcontrast'?: 'random' | 'on' | 'off';
  'random-invert'?: 'random' | 'on' | 'off';
  'random-saturation-min'?: number;
  'random-saturation-max'?: number;
  'random-brightness-min'?: number;
  'random-brightness-max'?: number;
  'texture-light'?: string;
  'texture-dark'?: string;
  'texture-settings'?: PresetTextureSettingsMap;
  'customimage-presets-light'?: Record<string, CustomImageSource>;
  'customimage-presets-dark'?: Record<string, CustomImageSource>;
  'customimage-preset-current-light'?: string;
  'customimage-preset-current-dark'?: string;
  'smoothcaret-motion'?: 'static' | 'breathing' | 'stretch' | 'trail';
  'smoothcaret-ease'?: 'elegant' | 'shuttle' | 'drift' | 'spring' | 'custom';
  'smoothcaret-ease-duration'?: number;
  'smoothcaret-ease-curve'?: [number, number, number, number];
  'smoothcaret-shape'?: 'bar' | 'block' | 'underline';
  'smoothcaret-style'?: 'default' | 'aurora' | 'rainbow' | 'neon' | 'gilded';
  'fluidcursor-trail-color'?: 'aurora' | 'ink' | 'rainbow' | 'neon' | 'gilded' | 'glass';
  'focusblockindicator-effect'?: 'vertical-line' | 'shadow' | 'outline' | 'background';
  'focusblockindicator-line-color'?: 'accent' | 'text';
  'focusblockindicator-disabled'?: Array<'table' | 'codeblock' | 'iframe' | 'htmlblock' | 'renderblock' | 'mindmap' | 'mathblock' | 'database' | 'widget' | 'videoblock' | 'audioblock' | 'customblock'>;
  'element-link-style'?: 'icon' | 'underline';
  'element-heading-colored-color-style'?: 'soft' | 'default' | 'vivid';
  'element-heading-colored-initial-hue-rule'?: 'theme' | 'fixed' | 'accent';
  'element-heading-colored-initial-hue'?: number;
  'frostedglass-scope'?: 'light' | 'global';
  'verticaltabs-mode'?: 'topLeftOnly' | 'all';
  'verticaltabs-width'?: number;
  'superfusion-parallax'?: 'off' | 'depth' | 'zoom' | 'lock' | 'distance' | 'pullback' | 'reveal' | 'defocus';
  'superfusion-mode'?: 'blur' | 'frostedGlass' | 'liquidGlass';
}
export type ConfigSaveResult = 'saved' | 'temporary' | false;
let configCache: Config = {};
let configFileContent: string | null = null;
let configFileNeedsMigration = false;
const configKeyRevisions = new Map<keyof Config, number>();
let pendingLoadConfig: Promise<Config> | null = null;
let configLoaded = false;
interface ConfigSaveWaiter {
  revision: number;
  resolve: (result: ConfigSaveResult) => void;
  isCurrent: () => boolean;
}
let configRevision = 0;
let persistedConfigRevision = 0;
let configSaveLoop: Promise<void> | null = null;
let configSaveTimer: ReturnType<typeof setTimeout> | null = null;
let configSavePlugin: Plugin | null = null;
let configSaveWaiters: ConfigSaveWaiter[] = [];
function serializeConfig(value: unknown): string {
  return JSON.stringify(value, (_, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]));
  });
}
function getPluginOrNull() {
  return getPlugin();
}
function resolveConfigSaveWaiters(revision: number, result: ConfigSaveResult): void {
  const pendingWaiters: ConfigSaveWaiter[] = [];
  for (const waiter of configSaveWaiters) {
    if (waiter.revision <= revision) {
      waiter.resolve(result);
    } else {
      pendingWaiters.push(waiter);
    }
  }
  configSaveWaiters = pendingWaiters;
}
async function flushConfigSaves(): Promise<void> {
  try {
    while (persistedConfigRevision < configRevision && configSaveTimer === null) {
      let revision = configRevision;
      try {
        await readConfig();
        if (persistedConfigRevision >= configRevision || configSaveTimer !== null) break;
        revision = configRevision;
        const snapshot = { ...configCache };
        const content = serializeConfig(snapshot);
        const plugin = configSavePlugin;
        if (!plugin) throw new Error();
        await plugin.saveData(configKey, snapshot);
        configFileContent = content;
        configFileNeedsMigration = false;
        persistedConfigRevision = revision;
        for (const [key, changedAt] of configKeyRevisions) {
          if (changedAt <= revision) configKeyRevisions.delete(key);
        }
        resolveConfigSaveWaiters(revision, 'saved');
      } catch {
        const plugin = configSavePlugin;
        if (plugin && configSaveWaiters.some(waiter => waiter.revision <= revision && waiter.isCurrent())) {
          showMessage(plugin.i18n.configSaveFailed);
        }
        resolveConfigSaveWaiters(revision, 'temporary');
        if (configRevision <= revision) break;
      }
    }
  } finally {
    configSaveLoop = null;
  }
}
function enqueueConfigSave(plugin: Plugin, keys: Array<keyof Config>, delay = 0): Promise<ConfigSaveResult> {
  configRevision += 1;
  const revision = configRevision;
  keys.forEach(key => configKeyRevisions.set(key, revision));
  configSavePlugin = plugin;
  const result = new Promise<ConfigSaveResult>((resolve) => {
    configSaveWaiters.push({ revision, resolve, isCurrent: createNeoLifecycleGuard() });
  });
  if (configSaveTimer !== null) clearTimeout(configSaveTimer);
  if (delay > 0) configSaveTimer = setTimeout(flushConfigSave, delay);
  else flushConfigSave();
  return result;
}
export function flushConfigSave(): void {
  if (configSaveTimer !== null) {
    clearTimeout(configSaveTimer);
    configSaveTimer = null;
  }
  if (configSaveLoop || configSaveWaiters.length === 0) return;
  configSaveLoop = Promise.resolve().then(flushConfigSaves);
  configSaveLoop.catch(() => {});
}
export function saveConfig(patch: Partial<Config>, delay = 0): Promise<ConfigSaveResult> {
  const plugin = getPluginOrNull();
  if (!plugin) return Promise.resolve(false);
  configCache = { ...configCache, ...patch };
  return enqueueConfigSave(plugin, Object.keys(patch) as Array<keyof Config>, delay);
}
export async function saveConfigIfUnchanged(patch: Partial<Config>, expected: Partial<Config>, canSave?: () => boolean): Promise<ConfigSaveResult> {
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (!isCurrent() || canSave?.() === false) return false;
  if (!configLoaded) throw new Error();
  if (!getPluginOrNull() || (Object.keys(expected) as Array<keyof Config>).some(key => configCache[key] !== expected[key])) return false;
  return saveConfig(patch);
}
export function getConfig(): Config {
  return configCache;
}
function scheduleConfigMigration(plugin: Plugin): void {
  if (configFileNeedsMigration && configSaveWaiters.length === 0) {
    void enqueueConfigSave(plugin, []);
  }
}
function readConfig(): Promise<Config> {
  if (pendingLoadConfig) return pendingLoadConfig;
  const plugin = getPluginOrNull();
  if (!plugin) return Promise.reject(new Error());
  pendingLoadConfig = plugin.loadData<Record<string, unknown> | null>(configKey).then(data => {
    const loaded: Config = { ...data };
    const content = serializeConfig(loaded);
    if (configFileContent === content) {
      scheduleConfigMigration(plugin);
      return configCache;
    }
    if (configFileContent !== null) {
      configKeyRevisions.clear();
      persistedConfigRevision = configRevision;
      resolveConfigSaveWaiters(configRevision, false);
    }
    configFileContent = content;
    configFileNeedsMigration = false;
    for (const key of booleanConfigKeys) {
      const value = data?.[key];
      if (typeof value === 'boolean') continue;
      const legacyValue = typeof value === 'string' ? value.toLowerCase() : undefined;
      if (legacyValue === 'on' || legacyValue === 'off') {
        loaded[key] = legacyValue === 'on';
        configFileNeedsMigration = true;
      } else {
        delete loaded[key];
      }
    }
    for (const key of Object.keys(loaded) as Array<keyof Config>) {
      if (serializeConfig(loaded[key]) === serializeConfig(configCache[key])) {
        Object.assign(loaded, { [key]: configCache[key] });
      }
    }
    for (const key of configKeyRevisions.keys()) {
      if (Object.prototype.hasOwnProperty.call(configCache, key)) {
        Object.assign(loaded, { [key]: configCache[key] });
      } else {
        delete loaded[key];
      }
    }
    configCache = loaded;
    configLoaded = true;
    scheduleConfigMigration(plugin);
    return configCache;
  }).finally(() => { pendingLoadConfig = null; });
  return pendingLoadConfig;
}
export function loadConfig(): Promise<Config> {
  if (configLoaded && configSaveLoop && !pendingLoadConfig) return Promise.resolve(configCache);
  return readConfig().catch(() => configCache);
}
export function deleteConfigKeys(keys: string[]): Promise<ConfigSaveResult> {
  const plugin = getPluginOrNull();
  if (!plugin) return Promise.resolve(false);
  const nextConfig = { ...configCache } as Record<string, unknown>;
  for (const k of keys) {
    delete nextConfig[k];
  }
  configCache = nextConfig as Config;
  return enqueueConfigSave(plugin, keys as Array<keyof Config>);
}
