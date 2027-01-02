import { getPlugin } from './context';
export function initNeoIcons(): void {
  const plugin = getPlugin();
  if (!plugin) return;
  const addIcons = plugin.addIcons.bind(plugin);
  addIcons(`<symbol id="iconNeo" viewBox="5 5 22 22">
<path fill="currentColor" d="M6.325 10.214161C6.325 9.614161 6.325 8.914161 6.675 8.564161C7.025 8.214161 7.725 8.214161 8.325 8.214161L9.625 8.214161C9.835 8.214161 10.08 8.214161 10.314974 8.262699C10.549947 8.311237 10.774895 8.408312 10.967707 8.49152L18.589586 11.780728C18.97521 11.947143 19.425105 12.141294 19.650053 12.48337C19.875 12.825445 19.875 13.315445 19.875 13.735445L19.875 13.79202C19.875 14.66202 19.875 15.67702 19.409038 15.983435C18.943075 16.289849 18.01115 15.887679 17.212357 15.542962L13.354904 13.878285C12.445932 13.48602 11.385466 13.028378 10.855233 13.377057C10.325 13.725736 10.325 14.880736 10.325 15.870736L10.325 21.785839C10.325 22.385839 10.325 23.085839 9.975 23.435839C9.625 23.785839 8.925 23.785839 8.325 23.785839L8.325 23.785839C7.725 23.785839 7.025 23.785839 6.675 23.435839C6.325 23.085839 6.325 22.385839 6.325 21.785839L6.325 10.214161ZM25.675 21.785839C25.675 22.385839 25.675 23.085839 25.325 23.435839C24.975 23.785839 24.275 23.785839 23.675 23.785839L22.375 23.785839C22.165 23.785839 21.92 23.785839 21.685026 23.737301C21.450053 23.688763 21.225105 23.591688 21.032293 23.50848L13.410414 20.219272C13.02479 20.052857 12.574895 19.858706 12.349947 19.51663C12.125 19.174555 12.125 18.684555 12.125 18.264555L12.125 18.20798C12.125 17.33798 12.125 16.32298 12.590962 16.016565C13.056925 15.710151 13.98885 16.112321 14.787643 16.457038L18.645096 18.121715C19.554068 18.51398 20.614534 18.971622 21.144767 18.622943C21.675 18.274264 21.675 17.119264 21.675 16.129264L21.675 10.214161C21.675 9.614161 21.675 8.914161 22.025 8.564161C22.375 8.214161 23.075 8.214161 23.675 8.214161L23.675 8.214161C24.275 8.214161 24.975 8.214161 25.325 8.564161C25.675 8.914161 25.675 9.614161 25.675 10.214161L25.675 21.785839Z"></path>
</symbol>`);
  const addLineIcon = (id: string, shapes: string): void => {
    addIcons(`<symbol id="${id}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${shapes}</symbol>`);
  };
  addLineIcon('iconNeoInvert', `
    <path d="M5.5 15V9H2l6.5-7L15 9h-3v6H9l6.5 7 6.5-7h-3.5V9"/>`);
  addLineIcon('iconNeoPalette', `
    <rect x="3" y="3" width="6" height="18" rx="2"/>
    <path d="M9 10l5-5q1-1 2 0l2.5 2.5q1 1 0 2L8 20M15 13h4q2 0 2 2v4q0 2-2 2H6M6 17h.1"/>`);
  addLineIcon('iconNeoOtherSchemes', `
    <circle cx="18.5" cy="6.5" r="3"/>
    <circle cx="5.5" cy="17.5" r="3"/>
    <path d="M2.5 6.5h13M8.5 17.5h13"/>`);
  addLineIcon('iconNeoPaletteLibrary', `
    <rect x="3.5" y="4.5" width="8.5" height="15" rx="1.5"/>
    <path d="M7.75 4.5v15M3.5 9H12"/>
    <rect x="15.5" y="4.5" width="4.25" height="15" rx="1.25" transform="rotate(-9 17.625 12)"/>`);
  addLineIcon('iconNeoBasePalette', `
    <path d="M5 2c0 10 14 10 14 20M19 2C19 12 5 12 5 22M6 6h12M6 18h12"/>`);
  addLineIcon('iconNeoFreePalette', `
    <path d="M12 3a9 9 0 1 0 9 9M10 14l1-4 8-8 3 3-8 8z"/>`);
  addLineIcon('iconNeoSaturation', `
    <path d="M12 2C10 6 4 10 4 14a8 8 0 0 0 16 0C20 10 14 6 12 2ZM4.25 13q3.875-2.5 7.75 0t7.75 0"/>`);
  addLineIcon('iconNeoBrightness', `
    <path d="M9 18c0-4-4.5-4-4.5-8.5a7.5 7.5 0 1 1 15 0C19.5 14 15 14 15 18zM10 22h4M12 18v-6L9.5 9.5M12 12l2.5-2.5"/>`);
  addLineIcon('iconNeoTexture', `
    <path d="M2.5 9l6.5-6.5M2.5 16.5l14-14M7.5 21.5l14-14M15 21.5l6.5-6.5"/>`);
  addLineIcon('iconNeoAppearance', `
    <path d="m8 13 9.5-10a2.5 2.5 0 0 1 3.5 3.5L11 16M8 13c-5-1-3 5-6 7 5 2 10 0 9-4z"/>`);
  addLineIcon('iconNeoMulticolumnSlashMenu', `
    <rect x="3.5" y="4" width="6.5" height="16.5" rx="1.75"/>
    <rect x="14" y="4" width="6.5" height="13" rx="1.75"/>`);
  addLineIcon('iconNeoCardSearchList', `
    <rect x="3" y="3" width="7" height="7" rx="1.75"/>
    <rect x="13.75" y="3" width="7" height="7" rx="1.75"/>
    <rect x="3" y="13.75" width="7" height="7" rx="1.75"/>
    <circle cx="17.25" cy="17.25" r="3.75"/>
    <path d="M19.9 19.9 22.25 22.25"/>`);
  addLineIcon('iconNeoInterface', `
    <rect x="2.5" y="3.5" width="19" height="13.5" rx="2.5"/>
    <path d="M12 17v4M8 21h8"/>`);
  addLineIcon('iconNeoExtension', `
    <path d="m12 2 2 3.7 4.2.6-3 3 .7 4.2-3.9-2-3.9 2 .7-4.2-3-3 4.2-.6Z"/>
    <path d="M7 7.5C-1 11.5 2.5 21 12 21S25 11.5 17 7.5"/>`);
  addLineIcon('iconNeoSmoothCaret', `
    <path d="M5.5 2q6.5 0 6.5 5 0-5 6.5-5M12 7v10M5.5 22q6.5 0 6.5-5 0 5 6.5 5"/>`);
  addLineIcon('iconNeoFluidCursor', `
    <path d="M2.5 17c0-10.5 14-10.5 14-4 0 4-5 5-7 3M3.5 9C8-1 21.5 2.5 21.5 12q0 7-8 9"/>`);
  addLineIcon('iconNeoList', `
    <circle cx="4.25" cy="4.5" r="2.25"/>
    <circle cx="10.5" cy="19" r="2.25"/>
    <path d="M9.5 4.5h12M4.25 6.75V15a4 4 0 0 0 4 4M16 19h5.5"/>`);
  addLineIcon('iconNeoFocusBlockIndicator', `
    <path d="M2 8l4 4-4 4M10 12h12"/>
    <path opacity=".72" d="M10 3.5h12M10 20.5h12"/>`);
  addLineIcon('iconNeoGlass', `
    <rect x="3" y="3" width="18" height="18" rx="3"/>
    <path d="M7 13l6-6M11 16l5-5"/>`);
  addLineIcon('iconNeoGlassClear', `
    <rect x="1.75" y="3.75" width="15.5" height="12.5" rx="2.5"/>
    <rect x="5.75" y="8.25" width="16.5" height="12" rx="6"/>`);
  addLineIcon('iconNeoGlassFrosted', `
    <g fill="currentColor" stroke="none">
      <path d="M4.25 2.9h10.5a3.35 3.35 0 0 1 3.35 3.2q-.9-.2-1.85-.2h-4.5a8.35 8.35 0 0 0-8 10.75A3.35 3.35 0 0 1 .9 13.5V6.25A3.35 3.35 0 0 1 4.25 2.9Z"/>
      <rect x="4.9" y="7.4" width="18.2" height="13.7" rx="6.85"/>
    </g>`);
  addLineIcon('iconNeoVerticalTabs', `
    <path d="M5 6V5.5q0-2 2-2h10q2 0 2 2V6M5 18v.5q0 2 2 2h10q2 0 2-2V18"/>
    <rect x="3" y="9" width="18" height="6" rx="2"/>`);
  addLineIcon('iconNeoContrast', `
    <path d="M2.5 13h19M5 17h14M8.5 21h7M3.5 9.5a9 9 0 0 1 17 0"/>`);
  addLineIcon('iconNeoSuperFusion', `
    <path d="M3.25 3.75V6.5Q3.25 12 8.75 12h6.5q5.5 0 5.5-5.5V3.75M3.25 20.25V17.5Q3.25 12 8.75 12M20.75 20.25V17.5q0-5.5-5.5-5.5"/>`);
  addLineIcon('iconNeoCustomImage', `
    <path d="M10 4H5.5A2.5 2.5 0 0 0 3 6.5v12A2.5 2.5 0 0 0 5.5 21h13a2.5 2.5 0 0 0 2.5-2.5V13M14 6h8m-4-4v8M3 18l5-6q1-1.2 2 0l7 9"/>`);
  addLineIcon('iconNeoSidebarMute', `
    <rect x="3" y="4" width="18" height="16" rx="2.5"/>
    <path d="M9.5 4v16"/>
    <path opacity=".48" d="M6.25 8h.01M6.25 12h.01M6.25 16h.01"/>`);
  addLineIcon('iconNeoCompactMode', `
    <path d="M3 3v4h18V3M3 21v-4h18v4M6 12h12"/>`);
  addLineIcon('iconNeoIde', `
    <rect x="3" y="4" width="18" height="16" rx="2.5"/>
    <path d="M9 4v16M9 14.5h12"/>`);
  addLineIcon('iconNeoHideToolbar', `
    <rect x="2.5" y="3.5" width="19" height="5" rx="2"/>
    <path d="M4 12v5.5q0 3 3 3h10q3 0 3-3V12"/>`);
}
export function destroyNeoIcons(): void {
  const svg = document.querySelector('svg[data-name="Neo-Plus"]');
  if (svg) {
    svg.remove();
  }
}
