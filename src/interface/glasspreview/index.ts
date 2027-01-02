import ferry from './baisha/ferry.svg';
import ticket from './baisha/ticket.svg';
import islandMap from './baisha/map.svg';
import postcard from './baisha/postcard.svg';
import form from './bauhaus/form.svg';
import typeStudy from './bauhaus/type.svg';
import chair from './bauhaus/chair.svg';
import building from './bauhaus/building.svg';
import neptune from './neptune/neptune.svg';
import darkSpot from './neptune/darkspot.svg';
import triton from './neptune/triton.svg';
import voyager from './neptune/voyager.svg';
import record from './vinyl/record.svg';
import grooves from './vinyl/grooves.svg';
import stylus from './vinyl/stylus.svg';
import sleeve from './vinyl/sleeve.svg';
import gate from './garden/gate.svg';
import window from './garden/window.svg';
import waterside from './garden/waterside.svg';
import rock from './garden/rock.svg';
type PreviewKey = Extract<
  keyof typeof import('../../../i18n/zh-CN.json') & keyof typeof import('../../../i18n/en.json'),
  `glassPreview${string}`
>;
type TitleKey = {
  [Key in PreviewKey]: `${Key}Text` extends PreviewKey ? Key : never;
}[PreviewKey];
type Section = readonly [image: string, title: TitleKey];
type Theme = readonly [cover: Section, ...sections: Section[]];
const themes = {
  baisha: [
    [ferry, 'glassPreviewBaishaFerry'],
    [ticket, 'glassPreviewBaishaTicket'],
    [islandMap, 'glassPreviewBaishaMap'],
    [postcard, 'glassPreviewBaishaPostcard'],
  ],
  bauhaus: [
    [form, 'glassPreviewBauhausForm'],
    [typeStudy, 'glassPreviewBauhausType'],
    [chair, 'glassPreviewBauhausFurniture'],
    [building, 'glassPreviewBauhausArchitecture'],
  ],
  neptune: [
    [neptune, 'glassPreviewNeptune'],
    [darkSpot, 'glassPreviewNeptuneDarkSpot'],
    [triton, 'glassPreviewNeptuneTriton'],
    [voyager, 'glassPreviewNeptuneVoyager'],
  ],
  vinyl: [
    [record, 'glassPreviewVinyl'],
    [grooves, 'glassPreviewVinylGrooves'],
    [stylus, 'glassPreviewVinylStylus'],
    [sleeve, 'glassPreviewVinylSleeve'],
  ],
  garden: [
    [gate, 'glassPreviewGarden'],
    [window, 'glassPreviewGardenWindow'],
    [waterside, 'glassPreviewGardenWaterside'],
    [rock, 'glassPreviewGardenRock'],
  ],
} as const satisfies Record<string, Theme>;
const previews = Object.values(themes);
export function buildGlassPreviewStory(i18n: Record<string, string>): string {
  const theme: Theme = previews[Math.floor(Math.random() * previews.length)];
  return theme.map(([image, title], index) => `
    <img class="neo-glass-preview-${index === 0 ? 'cover' : 'image'}" data-section="${title}" src="${image.replace(/"/g, '&quot;')}" alt="">
    <strong>${i18n[title]}</strong>
    <p>${i18n[`${title}Text`]}</p>
  `).join('');
}
