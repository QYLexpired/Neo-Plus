import { Menu } from 'siyuan';
import { getPlugin } from './context';
import { loadConfig } from './data';
import { bindPaletteSliderReset, createBrightnessSliderHTML, createBaseCustomPickerHTML, createSaturationSliderHTML, defaultBrightness, defaultSaturation, getPresetMenuItems, getBaseCustomColor, onInvertClick, onHighContrastClick, switchToPlan } from '../palette/manager';
import { showBaseFollowBannerSettings } from '../palette/basefollowbanner';
import { showFreeSettings } from '../palette/free';
import { showRandomSettings } from '../palette/random';
import { getTextureMenuItems } from '../texture/manager';
import { onSmoothCaretClick, showSmoothCaretSettings } from '../extension/smoothcaret';
import { onFluidCursorClick, showFluidCursorSettings } from '../extension/fluidcursor';
import { onListBulletLineClick, showListBulletLineSettings } from '../extension/listbulletline';
import { onFocusBlockIndicatorClick, showFocusBlockIndicatorSettings } from '../extension/focusblockindicator';
import { onFrostedGlassClick, showFrostedGlassSettings } from '../interface/frostedglass';
import { onIdeClick } from '../interface/ide';
import { onMulticolumnSlashMenuClick, showMulticolumnSlashMenuSettings } from '../appearance/multicolumnslashmenu';
import { onCardSearchListClick } from '../appearance/cardsearchlist';
import { showElementSettings } from '../appearance/element';
import { onVerticalTabsClick, showVerticalTabsSettings } from '../interface/verticaltabs';
import { onSuperFusionClick, showSuperFusionSettings } from '../interface/superfusion';
import { isDesktopApp, isMobile } from '../modules/env';
import { getThemeMode } from '../modules/thememode';
import { onSidebarMuteClick } from '../interface/sidebarmute';
import { onCompactModeClick, showCompactModeSettings } from '../interface/compactmode';
import { onHideToolbarClick } from '../interface/hidetoolbar';
import { createSettingsMenuLabel } from '../modules/menusettings';
import { createNeoLifecycleGuard } from './lifecycle';
function createPaletteSliderMenuLabel(sliderLabel: string, resetLabel: string): string {
  return `<div class="fn__flex" style="align-items: center; width: 100%; white-space: normal;">
    ${sliderLabel}
    <svg class="b3-menu__icon neo-menu-item-second-icon fn__pointer ariaLabel" aria-label="${resetLabel}" data-neo-slider-reset><use xlink:href="#iconRefresh"></use></svg>
  </div>`;
}
export function buildMenu(
  onClose?: () => void,
): Menu {
  const plugin = getPlugin();
  if (!plugin) {
    throw new Error();
  }
  const { i18n } = plugin;
  let menuActive = true;
  const menu = new Menu('topBarNeoPlus', () => {
    menuActive = false;
    onClose?.();
  });
  menu.addItem({
    type: 'empty',
    label: `<div class="neo-menu-group-title">${i18n.paletteMenuSchemesHeading}</div>`,
  });
  menu.addItem({
    id: 'neo-scheme-button',
    icon: 'iconNeoPalette',
    label: i18n.paletteMenuPresets,
    submenu: getPresetMenuItems(i18n, () => menu.close()),
  });
  const configPromise = loadConfig();
  const isCurrent = createNeoLifecycleGuard();
  menu.addItem({
    id: 'neo-morepalettes-button',
    icon: 'iconNeoOtherSchemes',
    label: i18n.paletteMenuOtherSchemes,
    submenu: [
      {
        id: 'neo-random-button',
        icon: 'iconDices',
        label: createSettingsMenuLabel(
          'random',
          i18n.random,
          i18n.randomSettings,
          showRandomSettings,
        ),
        click: () => {
          switchToPlan('random');
          return true;
        },
      },
      {
        id: 'neo-base-button',
        icon: 'iconNeoBasePalette',
        label: i18n.basePalette,
        submenu: [
          {
            id: 'neo-basecustom-button',
            iconHTML: createBaseCustomPickerHTML(),
            label: i18n.basecustom,
            bind: (element) => {
              configPromise.then((config) => {
                if (!isCurrent() || !menuActive) return;
                const colorInput = element.querySelector<HTMLInputElement>('input[type="color"]');
                if (colorInput) colorInput.value = getBaseCustomColor(config);
              });
            },
            click: () => {
              switchToPlan('basecustom');
              const colorInput = document.querySelector<HTMLInputElement>('[data-id="neo-basecustom-button"] input[type="color"]');
              colorInput?.click();
              return true;
            },
          },
          {
            id: 'neo-basefollowbanner-button',
            icon: '',
            label: createSettingsMenuLabel(
              'basefollowbanner',
              i18n.basefollowbanner,
              i18n.basefollowbannerSettings,
              showBaseFollowBannerSettings,
            ),
            click: () => {
              switchToPlan('basefollowbanner');
              return true;
            },
          },
          ...(isDesktopApp() ? [{
            id: 'neo-basefollowsystem-button',
            icon: '',
            label: i18n.basefollowsystem,
            click: () => {
              switchToPlan('basefollowsystem');
              return true;
            },
          }] : []),
        ],
      },
      {
        id: 'neo-free-button',
        icon: 'iconNeoFreePalette',
        label: createSettingsMenuLabel(
          'free',
          i18n.freePalette,
          i18n.freePaletteSettings,
          showFreeSettings,
        ),
        click: () => {
          switchToPlan('free');
          return true;
        },
      },
    ],
  });
  menu.addSeparator();
  menu.addItem({
    type: 'empty',
    label: `<div class="neo-menu-group-title">${i18n.paletteMenuDetailsHeading}</div>`,
  });
  if (getThemeMode() === 'dark') {
    menu.addItem({
      id: 'neo-invert-button',
      icon: 'iconNeoInvert',
      label: i18n.invertColor,
      click: () => {
        onInvertClick();
        return true;
      },
    });
  } else if (!isMobile()) {
    menu.addItem({
      id: 'neo-highcontrast-button',
      icon: 'iconNeoContrast',
      label: i18n.highContrast,
      click: () => {
        onHighContrastClick();
        return true;
      },
    });
  }
  menu.addItem({
    id: 'neo-saturation-button',
    icon: 'iconNeoSaturation',
    label: createPaletteSliderMenuLabel(createSaturationSliderHTML(i18n), i18n.saturationReset),
    type: 'readonly',
    bind: (element) => {
      if (isMobile()) element.style.paddingInline = '8px';
      bindPaletteSliderReset(element, defaultSaturation);
    },
  });
  menu.addItem({
    id: 'neo-brightness-button',
    icon: 'iconNeoBrightness',
    label: createPaletteSliderMenuLabel(createBrightnessSliderHTML(i18n), i18n.brightnessReset),
    type: 'readonly',
    bind: (element) => {
      if (isMobile()) element.style.paddingInline = '8px';
      bindPaletteSliderReset(element, defaultBrightness);
    },
  });
  menu.addSeparator();
  menu.addItem({
    type: 'empty',
    label: `<div class="neo-menu-group-title">${i18n.appearanceInteractionHeading}</div>`,
  });
  menu.addItem({
    id: 'neo-interface-button',
    icon: 'iconNeoInterface',
    label: i18n.interface,
    submenu: [
      ...(!isMobile() ? [
        {
          id: 'neo-ide-button',
          icon: 'iconNeoIde',
          label: i18n.ide,
          click: () => {
            onIdeClick();
            return true;
          },
        },
        {
          id: 'neo-verticaltabs-button',
          icon: 'iconNeoVerticalTabs',
          label: createSettingsMenuLabel(
            'verticalTabs',
            i18n.verticalTabs,
            i18n.verticaltabsSettings,
            showVerticalTabsSettings,
          ),
          click: () => {
            onVerticalTabsClick();
            return true;
          },
        },
        {
          id: 'neo-hidetoolbar-button',
          icon: 'iconNeoHideToolbar',
          label: i18n.hideToolbar,
          click: () => {
            onHideToolbarClick();
            return true;
          },
        },
        { type: 'separator' as const },
        {
          id: 'neo-superfusion-button',
          icon: 'iconNeoSuperFusion',
          label: createSettingsMenuLabel(
            'superFusion',
            i18n.superFusion,
            i18n.superFusionSettings,
            showSuperFusionSettings,
          ),
          click: () => {
            onSuperFusionClick();
            return true;
          },
        },
        {
          id: 'neo-sidebarmute-button',
          icon: 'iconNeoSidebarMute',
          label: i18n.sidebarMute,
          click: () => {
            onSidebarMuteClick();
            return true;
          },
        },
        {
          id: 'neo-compactmode-button',
          icon: 'iconNeoCompactMode',
          label: createSettingsMenuLabel(
            'compactMode',
            i18n.compactMode,
            i18n.compactModeSettings,
            showCompactModeSettings,
          ),
          click: () => {
            void onCompactModeClick();
            return true;
          },
        },
        { type: 'separator' as const },
      ] : []),
      {
        id: 'neo-frostedglass-button',
        icon: 'iconNeoFrostedGlass',
        label: createSettingsMenuLabel(
          'frostedGlass',
          i18n.frostedGlass,
          i18n.frostedGlassSettings,
          showFrostedGlassSettings,
        ),
        click: () => {
          onFrostedGlassClick();
          return true;
        },
      },
    ],
  });
  menu.addItem({
    id: 'neo-appearance-button',
    icon: 'iconNeoAppearance',
    label: i18n.appearance,
    submenu: [
      ...(!isMobile() ? [
        {
          id: 'neo-multicolumnslashmenu-button',
          icon: 'iconNeoMulticolumnSlashMenu',
          label: createSettingsMenuLabel(
            'multicolumnSlashMenu',
            i18n.multicolumnSlashMenu,
            i18n.multicolumnSlashMenuSettings,
            showMulticolumnSlashMenuSettings,
          ),
          click: () => {
            onMulticolumnSlashMenuClick();
            return true;
          },
        },
        {
          id: 'neo-cardsearchlist-button',
          icon: 'iconNeoCardSearchList',
          label: i18n.cardSearchList,
          click: () => {
            onCardSearchListClick();
            return true;
          },
        },
      ] : []),
      {
        id: 'neo-element-button',
        type: 'readonly',
        iconHTML: '',
        label: `<button type="button" class="b3-button b3-button--outline" style="width: 100%">${i18n.elementSettings}</button>`,
        bind: (element) => {
          element.addEventListener('mouseenter', () => {
            menu.element.querySelectorAll('.b3-menu__item--current').forEach((item) => {
              item.classList.remove('b3-menu__item--current');
            });
          });
          element.querySelector('button')?.addEventListener('click', (event) => {
            event.stopPropagation();
            menu.close();
            showElementSettings();
          });
        },
      },
    ],
  });
  menu.addItem({
    id: 'neo-texture-button',
    icon: 'iconNeoTexture',
    label: i18n.texture,
    submenu: getTextureMenuItems(i18n),
  });
  menu.addItem({
    id: 'neo-extension-button',
    icon: 'iconNeoExtension',
    label: i18n.extension,
    submenu: [
      {
        id: 'neo-listbulletline-button',
        icon: 'iconNeoList',
        label: createSettingsMenuLabel(
          'listBulletLine',
          i18n.listBulletLine,
          i18n.listBulletLineSettings,
          showListBulletLineSettings,
        ),
        click: () => {
          onListBulletLineClick();
          return true;
        },
      },
      {
        id: 'neo-focusblockindicator-button',
        icon: 'iconNeoFocusBlockIndicator',
        label: createSettingsMenuLabel(
          'focusBlockIndicator',
          i18n.focusBlockIndicator,
          i18n.focusBlockIndicatorSettings,
          showFocusBlockIndicatorSettings,
        ),
        click: () => {
          onFocusBlockIndicatorClick();
          return true;
        },
      },
      {
        id: 'neo-smoothcaret-button',
        icon: 'iconNeoSmoothCaret',
        label: createSettingsMenuLabel(
          'smoothCaret',
          i18n.smoothCaret,
          i18n.smoothCaretSettings,
          showSmoothCaretSettings,
        ),
        click: () => {
          onSmoothCaretClick();
          return true;
        },
      },
      ...(!isMobile() ? [
        {
          id: 'neo-fluidcursor-button',
          icon: 'iconNeoFluidCursor',
          label: createSettingsMenuLabel(
            'fluidCursor',
            i18n.fluidCursor,
            i18n.fluidCursorSettings,
            showFluidCursorSettings,
          ),
          click: () => {
            onFluidCursorClick();
            return true;
          },
        },
      ] : []),
    ],
  });
  return menu;
}
