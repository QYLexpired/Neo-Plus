import { liquidGlassFilters } from './liquidglassfilter';
const svgId = 'neo-svgfilter';
type FilterGroup = keyof typeof liquidGlassFilters;
const glassPreviews = new Set<HTMLElement>();
function setFilterGroup(group: FilterGroup, enabled: boolean): void {
  const id = `${svgId}-${group}`;
  const current = document.getElementById(id);
  if (!enabled) {
    current?.remove();
    return;
  }
  if (current) return;
  const svg = document.getElementById(svgId);
  if (!svg) return;
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  defs.id = id;
  defs.innerHTML = liquidGlassFilters[group];
  svg.appendChild(defs);
}
export function setGlassFilters(enabled: boolean): void {
  setFilterGroup('glass', enabled);
}
export function setGlassPreviewFilter(preview: HTMLElement, enabled: boolean): void {
  if (enabled) glassPreviews.add(preview);
  else glassPreviews.delete(preview);
  setFilterGroup('preview', glassPreviews.size > 0);
}
export function setSuperFusionFilter(enabled: boolean): void {
  setFilterGroup('superfusion', enabled);
}
export function initSvgFilter(): void {
  if (document.getElementById(svgId)) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = svgId;
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML = `<defs>
    <filter id="neo-brutalism-emoji-light" x="-50%" y="-50%" width="200%" height="200%">
      <feColorMatrix in="SourceGraphic" type="matrix" values="0.25 0 0 0 0 0 0.25 0 0 0 0 0 0.25 0 0 0 0 0 1 0" result="darkened"/>
      <feOffset in="darkened" dx="8" dy="10" result="shadow"/>
      <feMerge>
        <feMergeNode in="shadow"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
    <filter id="neo-brutalism-emoji-dark" x="-50%" y="-50%" width="200%" height="200%">
      <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="darkened"/>
      <feOffset in="darkened" dx="8" dy="10" result="shadow"/>
      <feMerge>
        <feMergeNode in="shadow"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>`;
  document.head.appendChild(svg);
}
export function destroySvgFilter(): void {
  glassPreviews.clear();
  document.getElementById(svgId)?.remove();
}
