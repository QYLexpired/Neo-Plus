import { isMobile } from '../modules/env';
import { ensureCss, removeCss } from '../modules/cssloader';
import { featureCss } from '../modules/csschunks';
import { saveConfig, loadConfig, getConfig, type Config } from '../main/data';
import { getPlugin } from '../main/context';
import { buildSettingsTitle, Dialog } from '../modules/dialog';
import { createNeoLifecycleGuard } from '../main/lifecycle';
import { getThemeMode } from '../modules/thememode';
type WaveRefraction = {
  element: HTMLDivElement;
  filter: SVGFilterElement;
  image: SVGFEImageElement;
  displacements: SVGFEDisplacementMapElement[] | null;
  frame: number;
  isCurrent: () => boolean;
};
type WaveDisplacementMap = { url: string; loaded: boolean; ready: Promise<boolean>; cancel: () => void };
type FluidCursorWave = { x: number; y: number; startTime: number; scale: number; strength: number; refraction: WaveRefraction | null };
type WaveRing = { radius: number; slope: number; normal: number; mapNormal: number };
type WaveGeometryPoint = { offset: number; ring: WaveRing; x: number; y: number; edge: number };
type FluidCursorTrailPoint = { x: number; y: number; angle: number; pressure: number; turn: number };
type FluidCursorTrailEdgePoint = { x: number; y: number };
type FluidCursorRainbowPoint = { x: number; y: number; distance: number };
let animationFrameId: number | null = null;
let resizeHandler: (() => void) | null = null;
let mouseMoveHandler: ((e: MouseEvent) => void) | null = null;
let mouseDownHandler: ((e: MouseEvent) => void) | null = null;
let mouseUpHandler: ((e: MouseEvent) => void) | null = null;
let mouseLeaveHandler: (() => void) | null = null;
let waveBlurHandler: (() => void) | null = null;
let hideCursorTimeout: number | null = null;
let points: FluidCursorTrailPoint[] = [];
let mouse = { x: -100, y: -100 };
let lastTime = 0;
let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let isFirstMouseMove = true;
let isMouseDown = false;
let isShrinking = false;
let shrinkStartTime = 0;
let waves: FluidCursorWave[] = [];
const wavePresses = new Map<number, number>();
let waveSurface: HTMLCanvasElement | null = null;
let waveContext: CanvasRenderingContext2D | null = null;
let wavePixels: ImageData | null = null;
let waveRings: WaveRing[] = [];
let waveGeometry: WaveGeometryPoint[] = [];
let waveColorSource = '';
let waveColorValues: Uint8ClampedArray | null = null;
const pendingDisplacementMaps = new Set<WaveDisplacementMap>();
let waveFilters: SVGSVGElement | null = null;
let waveFilterDefinitions: SVGDefsElement | null = null;
let waveMapSurface: HTMLCanvasElement | null = null;
let waveMapContext: CanvasRenderingContext2D | null = null;
let waveMapPixels: ImageData | null = null;
const waveMaps = new Map<number, WaveDisplacementMap>();
let waveSequence = 0;
let currentHueOffset = 0;
let targetHueOffset = 0;
let cachedDisplayColor = '#f44336';
let cachedBaseColor = '';
let rainbowSurface: HTMLCanvasElement | null = null;
let rainbowContext: CanvasRenderingContext2D | null = null;
let rainbowColorSource = '';
let rainbowColorPrefix = '';
let rainbowColors: string[] = [];
let gildedSurface: HTMLCanvasElement | null = null;
let gildedPattern: CanvasPattern | null = null;
let gildedColorSource = '';
let lastColorFetchTime = 0;
const colorRefreshInterval = 500;
const trailResetInterval = 200;
const trailSegments = 10;
const trailSteps = 4;
const trailSamples = trailSegments * trailSteps + 1;
function createTrailEdge(): FluidCursorTrailEdgePoint[] {
  return Array.from({ length: trailSamples }, () => ({ x: 0, y: 0 }));
}
const trailLeft = createTrailEdge();
const trailRight = createTrailEdge();
const neonLeft = createTrailEdge();
const neonRight = createTrailEdge();
const trailCenters = Array.from({ length: trailSamples }, () => ({ x: 0, y: 0, distance: 0 }));
const neonDistances = new Float64Array(trailSamples);
const waveDuration = 1;
const waveRadius = 36;
const waveMapFrames = 30;
const waveDispersion = 0.16;
const waveSpecularBase = 0.9165;
const waveReflectionBase = waveSpecularBase ** 24;
const trailColorOptions = ['aurora', 'ink', 'rainbow', 'neon', 'gilded', 'glass'] as const;
const defaultConfig = {
  'fluidcursor-trail': true,
  'fluidcursor-trail-color': 'aurora',
  'fluidcursor-wave': true,
} satisfies Config;
type ModuleConfig = Required<Pick<Config, keyof typeof defaultConfig>>;
function readConfig(config: Partial<Record<keyof ModuleConfig, unknown>>): ModuleConfig {
  return {
    'fluidcursor-trail': typeof config['fluidcursor-trail'] === 'boolean'
      ? config['fluidcursor-trail'] : defaultConfig['fluidcursor-trail'],
    'fluidcursor-trail-color': trailColorOptions.find(value => value === config['fluidcursor-trail-color'])
      ?? defaultConfig['fluidcursor-trail-color'],
    'fluidcursor-wave': typeof config['fluidcursor-wave'] === 'boolean'
      ? config['fluidcursor-wave'] : defaultConfig['fluidcursor-wave'],
  };
}
let trailOn: boolean = defaultConfig['fluidcursor-trail'];
let trailColor: NonNullable<Config['fluidcursor-trail-color']> = defaultConfig['fluidcursor-trail-color'];
let waveOn: boolean = defaultConfig['fluidcursor-wave'];
let syncFluidCursorOptions: (() => void) | null = null;
let neoFeatureActive = false;
let configRevision = 0;
function clearHideCursorTimeout(): void {
  if (hideCursorTimeout === null) return;
  clearTimeout(hideCursorTimeout);
  hideCursorTimeout = null;
}
function getCursorColor(): string {
  const computedStyle = getComputedStyle(document.documentElement);
  const color = computedStyle.getPropertyValue('--b3-theme-base').trim();
  return color || '#6a85e3';
}
function refreshBaseColor(force: boolean = false): string {
  const now = performance.now();
  if (force || !cachedBaseColor || now - lastColorFetchTime >= colorRefreshInterval) {
    cachedBaseColor = getCursorColor();
    lastColorFetchTime = now;
  }
  return cachedBaseColor;
}
function updateDisplayColor(): void {
  if (trailColor === 'ink') {
    cachedDisplayColor = getComputedStyle(document.documentElement).getPropertyValue('--b3-theme-on-background').trim();
    return;
  }
  const baseColor = refreshBaseColor();
  if (trailColor === 'rainbow' || trailColor === 'neon' || trailColor === 'gilded' || trailColor === 'glass') {
    cachedDisplayColor = baseColor;
    return;
  }
  cachedDisplayColor = `oklch(from ${baseColor} l c calc(h + ${currentHueOffset}))`;
}
function randomCursorColor(): void {
  if (trailColor !== 'aurora') return;
  const modeRand = Math.random();
  let randomHue: number;
  if (modeRand < 0.10) {
    const rand = Math.random();
    if (rand < 0.8) {
      randomHue = Math.floor(Math.random() * 31) - 15;
    } else if (rand < 0.9) {
      const sign = Math.random() < 0.5 ? -1 : 1;
      randomHue = sign * (Math.floor(Math.random() * 31) + 30);
    } else {
      const sign = Math.random() < 0.5 ? -1 : 1;
      randomHue = sign * (Math.floor(Math.random() * 91) + 90);
    }
    currentHueOffset = randomHue;
    targetHueOffset = randomHue;
  } else {
    const rand = Math.random();
    if (rand < 0.6) {
      randomHue = Math.floor(Math.random() * 31) - 15;
    } else if (rand < 0.8) {
      const sign = Math.random() < 0.5 ? -1 : 1;
      randomHue = sign * (Math.floor(Math.random() * 31) + 30);
    } else {
      const sign = Math.random() < 0.5 ? -1 : 1;
      randomHue = sign * (Math.floor(Math.random() * 91) + 90);
    }
    targetHueOffset = randomHue;
  }
}
function getTrailAngleDelta(from: number, to: number): number {
  const angle = (to - from) * 2;
  return Math.atan2(Math.sin(angle), Math.cos(angle)) / 2;
}
function advanceFluidCursorTrail(deltaTime: number, shrinkProgress: number, targetPressure: number): void {
  if (points.length < 2 || deltaTime <= 0) return;
  const head = points[0];
  const dx = mouse.x - head.x;
  const dy = mouse.y - head.y;
  const timeFactor = Math.min(deltaTime * 60, 3);
  const turnEase = 1 - Math.exp(-deltaTime / 0.04);
  const neckX = head.x - points[1].x;
  const neckY = head.y - points[1].y;
  const neckLength = Math.hypot(dx, dy) * Math.hypot(neckX, neckY);
  const headTurn = neckLength > 0.25 ? (1 - Math.max(-1, Math.min(1, (dx * neckX + dy * neckY) / neckLength))) / 2 : 0;
  head.turn += (headTurn - head.turn) * turnEase;
  if (!isShrinking) {
    if (dx * dx + dy * dy > 0.04) {
      const direction = Math.atan2(dy, dx) * 2;
      const angle = Math.atan2(1.6 + Math.sin(direction), Math.cos(direction)) / 2;
      head.angle += getTrailAngleDelta(head.angle, angle) * (1 - Math.exp(-deltaTime / 0.065));
    }
    head.pressure += (targetPressure - head.pressure) * (1 - Math.exp(-deltaTime / 0.055));
  }
  const headEase = 1 - Math.pow(1 - 0.9, timeFactor);
  head.x += dx * headEase;
  head.y += dy * headEase;
  const settle = 1 - 0.2 * shrinkProgress * shrinkProgress * (3 - 2 * shrinkProgress);
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index];
    const previous = points[index - 1];
    const next = points[index + 1];
    const dx = previous.x - point.x;
    const dy = previous.y - point.y;
    let turn = 0;
    if (next) {
      const tailX = point.x - next.x;
      const tailY = point.y - next.y;
      const length = Math.hypot(dx, dy) * Math.hypot(tailX, tailY);
      if (length > 0.25) turn = (1 - Math.max(-1, Math.min(1, (dx * tailX + dy * tailY) / length))) / 2;
    }
    point.turn += (Math.max(turn, head.turn) - point.turn) * turnEase;
    const tailEase = 1 - Math.pow(1 - 0.4, timeFactor / ((1 + point.turn * 0.3) * settle));
    point.x += dx * tailEase;
    point.y += dy * tailEase;
    if (!isShrinking) {
      point.angle += getTrailAngleDelta(point.angle, previous.angle) * tailEase;
      point.pressure += (previous.pressure - point.pressure) * tailEase;
    }
  }
}
const glassFactors = Array.from({ length: 3 }, (_, i) => (0.12 + i * 0.035) / trailSamples);
function glassFilterState(filter: SVGFilterElement, sign: number, group: number) {
  const offsets = Array.from(filter.querySelectorAll('feOffset'), (offset, i) => {
    const channel = group === 2 && i === 1 ? 2 : i;
    return { x: offset.dx, y: offset.dy, k: sign * glassFactors[channel], channel, lastX: NaN, lastY: NaN };
  });
  return { url: `url("#${filter.id}")`, offsets };
}
// Group 0 shares RGB. Group 1 keeps R separate, group 2 keeps B separate.
// Group 3 always uses the original three-channel filter.
function createSharedGlassFilter(svg: SVGSVGElement, sign: number, group: number) {
  const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
  filter.id = 'neo-trail-glass-' + (sign > 0 ? 'left-' : 'right-') + group;
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  const green = group === 2 ? 1 : 0;
  filter.innerHTML = group === 0 ? '<feOffset in="SourceGraphic"/>' : `
    <feOffset in="SourceGraphic"/>
    <feColorMatrix values="1 0 0 0 0  0 ${green} 0 0 0  0 0 0 0 0  0 0 0 1 0" result="first"/>
    <feOffset in="SourceGraphic"/>
    <feColorMatrix values="0 0 0 0 0  0 ${1 - green} 0 0 0  0 0 1 0 0  0 0 0 1 0" result="second"/>
    <feBlend in="first" in2="second" mode="screen"/>`;
  svg.appendChild(filter);
  return glassFilterState(filter, sign, group);
}
function createGlassLens(host: HTMLCanvasElement) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'fixed';
  const sides = [1, -1].map(sign => {
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
    filter.id = 'neo-trail-glass-' + (sign > 0 ? 'left' : 'right');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    filter.innerHTML = `
      <feOffset in="SourceGraphic"/>
      <feColorMatrix values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red"/>
      <feOffset in="SourceGraphic"/>
      <feColorMatrix values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="green"/>
      <feOffset in="SourceGraphic"/>
      <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blue"/>
      <feBlend in="red" in2="green" mode="screen" result="rg"/>
      <feBlend in="rg" in2="blue" mode="screen"/>`;
    svg.appendChild(filter);
    const layer = document.createElement('div');
    layer.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:999999;contain:strict;';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.backdropFilter = `url("#${filter.id}")`;
    const filters: ReturnType<typeof glassFilterState>[] = [];
    filters[3] = glassFilterState(filter, sign, 3);
    return { sign, layer, filters, active: 3 };
  });
  // Keep per-frame style changes out of document-wide mutation observers.
  const root = document.createElement('div');
  root.style.display = 'contents';
  root.setAttribute('aria-hidden', 'true');
  root.attachShadow({ mode: 'closed' }).append(svg, ...sides.map(side => side.layer));
  host.before(root);
  return { root, svg, sides, width: 0, height: 0, visible: true };
}
let glassLens: ReturnType<typeof createGlassLens> | null = null;
let glassSupported: boolean | undefined;
function releaseGlassTrail(): void {
  glassLens?.root.remove();
  glassLens = null;
}
// Leave space around the clip to avoid resizing both backdrop layers on every frame.
// Shrink with hysteresis so a short trail cannot retain a large backing area.
function glassExtent(size: number, current: number): number {
  return size > current || size + 160 < current ? Math.ceil((size + 32) / 96) * 96 : current;
}
function glassPoint(x: number, y: number): string {
  return Math.round(x * 100) / 100 + ' ' + Math.round(y * 100) / 100 + ' ';
}
// Chromium rasterizes feOffset at device-pixel positions. Keep fractional
// offsets on other engines and near half-pixel ties, where rounding can differ.
const glassShift = new Float64Array(6);
const glassChromium = typeof navigator !== 'undefined' && navigator.userAgent.includes('Chrome/');
function glassChannelGroup(dx: number, dy: number): number {
  const ratio = window.devicePixelRatio;
  // Fractional raster scales can sample differently when the layer translates.
  if (!glassChromium || (ratio !== 1 && ratio !== 2) || (window.visualViewport?.scale ?? 1) !== 1) return 3;
  for (let i = 0; i < glassFactors.length; i++) {
    const k = glassFactors[i];
    const x = Math.round(dx * k * 100) * ratio;
    const y = Math.round(dy * k * 100) * ratio;
    const px = Math.round(x / 100), py = Math.round(y / 100);
    if (Math.abs(x - px * 100) >= 49 || Math.abs(y - py * 100) >= 49) return 3;
    glassShift[i * 2] = px * 100 / ratio;
    glassShift[i * 2 + 1] = py * 100 / ratio;
  }
  const rg = glassShift[0] === glassShift[2] && glassShift[1] === glassShift[3];
  const gb = glassShift[2] === glassShift[4] && glassShift[3] === glassShift[5];
  // Bit 0 separates R from G; bit 1 separates G from B.
  return (rg ? 0 : 1) + (gb ? 0 : 2);
}
function updateGlassLens(scale: number, minX: number, minY: number, maxX: number, maxY: number): void {
  const x = Math.floor(minX) - 10, y = Math.floor(minY) - 10;
  const width = Math.ceil(maxX) + 10 - x, height = Math.ceil(maxY) + 10 - y;
  // Bound the filter cost on long diagonal jumps. Canvas highlights stay continuous.
  if (canvas && scale > 0.2 && width * height < 180000 &&
      (glassSupported ??= CSS.supports('backdrop-filter', 'url("#neo-trail-glass-left")'))) {
    const lens = glassLens ??= createGlassLens(canvas);
    let w = glassExtent(width, lens.width), h = glassExtent(height, lens.height);
    // Do not let the spare capacity push a fast sweep over the filter budget.
    if (w * h > 180000) {
      w = width;
      h = height;
    }
    const translation = `${x}px ${y}px`;
    // Average the cross sections for the two opposing RGB offsets.
    let dx = 0, dy = 0, center = '';
    for (let i = trailSamples - 1; i >= 0; i--) {
      const a = trailLeft[i], b = trailRight[i];
      dx += a.x - b.x;
      dy += a.y - b.y;
      center += glassPoint((a.x + b.x) / 2 - x, (a.y + b.y) / 2 - y);
    }
    const group = glassChannelGroup(dx, dy);
    if (group === 0 && !glassShift[0] && !glassShift[1]) {
      hideGlassLens();
      return;
    }
    for (const side of lens.sides) {
      const { sign, layer, filters } = side;
      const filter = filters[group] ??= createSharedGlassFilter(lens.svg, sign, group);
      if (side.active !== group) {
        layer.style.backdropFilter = filter.url;
        side.active = group;
      }
      const edge = sign > 0 ? trailLeft : trailRight;
      let d = 'M';
      for (const p of edge) d += glassPoint(p.x - x, p.y - y);
      const style = layer.style;
      if (!lens.visible) style.visibility = '';
      style.translate = translation;
      if (w !== lens.width) style.width = w + 'px';
      if (h !== lens.height) style.height = h + 'px';
      style.clipPath = `path("${d}${center}Z")`;
      for (const offset of filter.offsets) {
        // Keep both original signed offsets for the full three-channel path.
        const mx = group === 3 ? Math.round(dx * offset.k * 100) : sign * glassShift[offset.channel * 2];
        const my = group === 3 ? Math.round(dy * offset.k * 100) : sign * glassShift[offset.channel * 2 + 1];
        if (mx !== offset.lastX) {
          offset.x.baseVal = mx / 100;
          offset.lastX = mx;
        }
        if (my !== offset.lastY) {
          offset.y.baseVal = my / 100;
          offset.lastY = my;
        }
      }
    }
    lens.width = w;
    lens.height = h;
    lens.visible = true;
  } else hideGlassLens();
}
function hideGlassLens(): void {
  if (glassLens?.visible) {
    for (const side of glassLens.sides) side.layer.style.visibility = 'hidden';
    glassLens.visible = false;
  }
}
function drawGlassTrail(c: CanvasRenderingContext2D, scale: number, minX: number, minY: number, maxX: number, maxY: number): void {
  updateGlassLens(scale, minX, minY, maxX, maxY);
  const dark = getThemeMode() === 'dark';
  c.save();
  c.globalAlpha = 0.085;
  c.fill();
  c.clip();
  c.lineJoin = 'round';
  c.lineWidth = 2.9 * scale;
  c.globalAlpha = dark ? 0.36 : 0.60;
  c.strokeStyle = `oklch(from ${cachedDisplayColor} clamp(0.45, l, 0.62) c h)`;
  c.stroke();
  c.lineWidth = 1.25 * scale;
  c.globalAlpha = dark ? 0.42 : 0.88;
  c.strokeStyle = dark ? `oklch(from ${cachedDisplayColor} 0.81 calc(c * 0.44) h)` : 'white';
  c.stroke();
  // Project a fixed light direction onto each cross section of the ribbon.
  c.beginPath();
  for (let i = 0; i < trailLeft.length; i++) {
    const a = trailLeft[i], b = trailRight[i];
    const dx = a.x - b.x, dy = a.y - b.y;
    const t = 0.5 + 0.36 * (0.52 * dx - 0.87 * dy) / Math.max(0.01, Math.hypot(dx, dy));
    c.lineTo(b.x + t * dx, b.y + t * dy);
  }
  c.strokeStyle = `oklch(from ${cachedDisplayColor} ${dark ? 0.76 : 0.69} calc(c * 0.82) h)`;
  c.globalAlpha = dark ? 0.16 : 0.24;
  c.lineWidth = 0.82 * scale;
  c.stroke();
  c.restore();
}
function releaseGildedTrail(): void {
  if (gildedSurface) {
    if (ctx) ctx.fillStyle = cachedDisplayColor;
    gildedSurface.width = 0;
    gildedSurface.height = 0;
  }
  gildedSurface = null;
  gildedPattern = null;
  gildedColorSource = '';
}
function drawGildedTrail(c: CanvasRenderingContext2D): void {
  if (gildedColorSource !== cachedDisplayColor || !gildedPattern) {
    if (!gildedSurface) gildedSurface = document.createElement('canvas');
    const size = 256;
    gildedSurface.width = size;
    gildedSurface.height = size;
    const context = gildedSurface.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    for (let index = 0; index < 128; index += 1) {
      const tone = index / 127;
      const chroma = (0.9 + 0.2 * Math.sin(tone * Math.PI)) * (1 - 0.68 * tone ** 6);
      context.fillStyle = `oklch(from ${cachedDisplayColor} clamp(0.12, calc(clamp(0.38, l, 0.78) - 0.24 + ${tone * 0.62}), 0.98) calc(c * ${chroma}) h)`;
      context.fillRect(index, 0, 1, 1);
    }
    const colors = context.getImageData(0, 0, 128, 1).data;
    const pixels = context.createImageData(size, size);
    function grain(x: number, y: number): number {
      let value = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
      value = Math.imul(value ^ value >>> 13, 1274126177);
      return ((value ^ value >>> 16) >>> 0) / 4294967295;
    }
    for (let y = 0; y < size; y += 1) {
      const v = y / size * Math.PI * 2;
      for (let x = 0; x < size; x += 1) {
        const u = x / size * Math.PI * 2;
        const fine = grain(x, y);
        const facet = grain((x >> 1) + 257, (y >> 1) + 97);
        const light = 0.52 + 0.1 * Math.sin(u + 0.5 * Math.sin(v)) + 0.06 * Math.cos(v - 0.4 * Math.sin(u));
        const tone = light + (fine - 0.5) * 0.65 + (facet - 0.5) * 0.3 + (fine > 0.95 ? 0.2 : 0);
        const color = Math.max(0, Math.min(127, Math.round(tone * 127))) * 4;
        const offset = (y * size + x) * 4;
        pixels.data[offset] = colors[color];
        pixels.data[offset + 1] = colors[color + 1];
        pixels.data[offset + 2] = colors[color + 2];
        pixels.data[offset + 3] = 255;
      }
    }
    context.putImageData(pixels, 0, 0);
    gildedPattern = c.createPattern(gildedSurface, 'repeat');
    gildedPattern?.setTransform(new DOMMatrix().scale(0.5));
    gildedColorSource = cachedDisplayColor;
  }
  if (!gildedPattern) return;
  c.fillStyle = gildedPattern;
  c.fill();
}
function releaseRainbowTrail(): void {
  if (rainbowSurface) {
    if (ctx) ctx.fillStyle = cachedDisplayColor;
    rainbowSurface.width = 0;
    rainbowSurface.height = 0;
  }
  rainbowSurface = null;
  rainbowContext = null;
  rainbowColorSource = '';
  rainbowColorPrefix = '';
  rainbowColors = [];
}
function resolveRainbowColor(context: CanvasRenderingContext2D, expression: string): string {
  function readColor(value: string): string {
    context.fillStyle = '#000';
    context.fillStyle = value;
    return context.fillStyle;
  }
  const channels = /^oklch\(([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+)\)$/;
  const serialized = readColor(expression);
  const components = channels.exec(serialized);
  if (!components) return expression;
  const lightness = (Math.floor(Number(components[1]) * 1024) - 1) / 1024;
  const chroma = (Math.floor(Number(components[2]) * 1024) - 1) / 1024;
  const hue = (Math.floor(Number(components[3]) * 128) - 1) / 128;
  function readResidual(color: string): string {
    return readColor(`oklch(from ${color} calc((l - ${lightness}) * 256) calc((c - ${chroma}) * 256) calc((h - ${hue}) * 8192))`);
  }
  const residual = readResidual(expression);
  const digits = channels.exec(residual);
  if (!digits) return expression;
  const l = Math.fround(lightness + Number(digits[1]) / 256);
  const c = Math.fround(chroma + Number(digits[2]) / 256);
  const h = Math.fround(hue + Number(digits[3]) / 8192);
  const resolved = `oklch(${l} ${c} ${h})`;
  return readColor(resolved) === serialized && readResidual(resolved) === residual ? resolved : expression;
}
function prepareRainbowColors(context: CanvasRenderingContext2D, color: string): void {
  if (rainbowColorSource === color) return;
  const end = `oklch(from ${color} l c calc(h + 120))`;
  const prefix = `color-mix(in oklch increasing hue, ${color}, `;
  const original = `${prefix}${end} `;
  context.save();
  try {
    const resolvedEnd = resolveRainbowColor(context, end);
    rainbowColorPrefix = `${prefix}${resolvedEnd} `;
    rainbowColors = Array.from({ length: 121 }, (_, index) => {
      const expression = `${original}${index / 120 * 100}%)`;
      return resolvedEnd === end ? expression : resolveRainbowColor(context, expression);
    });
    rainbowColorSource = color;
  } finally {
    context.restore();
  }
}
function getRainbowTrailColor(progress: number): string {
  return `${rainbowColorPrefix}${progress * 100}%)`;
}
function drawRainbowTrail(c: CanvasRenderingContext2D, centers: FluidCursorRainbowPoint[], scale: number, minX: number, minY: number, maxX: number, maxY: number): void {
  const length = centers[centers.length - 1]?.distance ?? 0;
  if (length < 0.0001) return;
  const padding = 8 * scale + 2;
  const left = Math.max(0, Math.floor(minX - padding));
  const top = Math.max(0, Math.floor(minY - padding));
  const right = Math.min(window.innerWidth, Math.ceil(maxX + padding));
  const bottom = Math.min(window.innerHeight, Math.ceil(maxY + padding));
  if (right <= left || bottom <= top) return;
  const resolution = canvas ? canvas.width / window.innerWidth : 1;
  const width = Math.ceil((right - left) * resolution);
  const height = Math.ceil((bottom - top) * resolution);
  const capacityWidth = Math.ceil(width / 32) * 32;
  const capacityHeight = Math.ceil(height / 32) * 32;
  if (!rainbowSurface) {
    rainbowSurface = document.createElement('canvas');
    rainbowSurface.width = capacityWidth;
    rainbowSurface.height = capacityHeight;
    rainbowContext = rainbowSurface.getContext('2d');
  }
  if (!rainbowContext) return;
  if (rainbowSurface.width < capacityWidth) rainbowSurface.width = capacityWidth;
  if (rainbowSurface.height < capacityHeight) rainbowSurface.height = capacityHeight;
  prepareRainbowColors(rainbowContext, cachedDisplayColor);
  const context = rainbowContext;
  context.setTransform(resolution, 0, 0, resolution, -left * resolution, -top * resolution);
  context.clearRect(left - 2, top - 2, width / resolution + 4, height / resolution + 4);
  context.fillStyle = cachedDisplayColor;
  context.fillRect(left, top, width / resolution, height / resolution);
  context.lineCap = 'round';
  context.lineWidth = padding * 2;
  let previousProgress = 1;
  let previousColor = rainbowColors[rainbowColors.length - 1];
  for (let index = centers.length - 1; index > 0; index -= 1) {
    const start = centers[index];
    const end = centers[index - 1];
    if (start.distance - end.distance < 0.0001) continue;
    const startProgress = end.distance / length;
    const endProgress = start.distance / length;
    const colorSteps = rainbowColors.length - 1;
    const gradient = context.createLinearGradient(end.x, end.y, start.x, start.y);
    const startColor = getRainbowTrailColor(startProgress);
    gradient.addColorStop(0, startColor);
    for (let colorIndex = Math.floor(startProgress * colorSteps) + 1; colorIndex < endProgress * colorSteps; colorIndex += 1) {
      const offset = (colorIndex / colorSteps - startProgress) / (endProgress - startProgress);
      gradient.addColorStop(offset, rainbowColors[colorIndex]);
    }
    gradient.addColorStop(1, endProgress === previousProgress ? previousColor : getRainbowTrailColor(endProgress));
    previousProgress = startProgress;
    previousColor = startColor;
    context.strokeStyle = gradient;
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
  }
  const pattern = c.createPattern(rainbowSurface, 'no-repeat');
  if (!pattern) return;
  pattern.setTransform(new DOMMatrix().translate(left, top).scale(1 / resolution));
  c.fillStyle = pattern;
  c.fill();
}
function traceFluidCursorTrail(c: CanvasRenderingContext2D, left: readonly FluidCursorTrailEdgePoint[], right: readonly FluidCursorTrailEdgePoint[], count = left.length): void {
  if (count === 0) return;
  c.beginPath();
  c.moveTo(left[0].x, left[0].y);
  for (let index = 1; index < count; index += 1) c.lineTo(left[index].x, left[index].y);
  for (let index = count - 1; index >= 0; index -= 1) c.lineTo(right[index].x, right[index].y);
  c.closePath();
}
function drawNeonTrail(c: CanvasRenderingContext2D, left: readonly FluidCursorTrailEdgePoint[], right: readonly FluidCursorTrailEdgePoint[], scale: number): void {
  const pixelScale = c.getTransform().a;
  const alpha = c.globalAlpha;
  c.save();
  c.shadowOffsetX = 0;
  c.shadowOffsetY = 0;
  c.fillStyle = `oklch(from ${cachedDisplayColor} clamp(0.8, calc(l + 0.18), 0.96) c h)`;
  c.shadowColor = `oklch(from ${cachedDisplayColor} clamp(0.72, calc(l + 0.1), 0.9) c h)`;
  c.shadowBlur = 14 * scale * pixelScale;
  c.globalAlpha = alpha * 0.8;
  c.fill();
  c.shadowBlur = 5.5 * scale * pixelScale;
  c.globalAlpha = alpha;
  c.fill();
  c.shadowBlur = 0;
  c.shadowColor = 'transparent';
  c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--b3-theme-background').trim();
  const inset = 0.18;
  const distances = neonDistances;
  for (let index = 1; index < left.length; index += 1) {
    const dx = (left[index].x + right[index].x - left[index - 1].x - right[index - 1].x) / 2;
    const dy = (left[index].y + right[index].y - left[index - 1].y - right[index - 1].y) / 2;
    distances[index] = distances[index - 1] + Math.hypot(dx, dy);
  }
  const length = distances[distances.length - 1];
  const cap = Math.min(1.5 * scale, length * 0.18);
  let coreCount = 0;
  function addCorePoint(index: number, progress: number): void {
    const leftX = left[index - 1].x + (left[index].x - left[index - 1].x) * progress;
    const leftY = left[index - 1].y + (left[index].y - left[index - 1].y) * progress;
    const rightX = right[index - 1].x + (right[index].x - right[index - 1].x) * progress;
    const rightY = right[index - 1].y + (right[index].y - right[index - 1].y) * progress;
    neonLeft[coreCount].x = leftX + (rightX - leftX) * inset;
    neonLeft[coreCount].y = leftY + (rightY - leftY) * inset;
    neonRight[coreCount].x = rightX + (leftX - rightX) * inset;
    neonRight[coreCount].y = rightY + (leftY - rightY) * inset;
    coreCount += 1;
  }
  for (let index = 1; index < left.length; index += 1) {
    const start = distances[index - 1];
    const end = distances[index];
    if (end <= cap || start >= length - cap || end - start < 0.0001) continue;
    if (coreCount === 0) addCorePoint(index, (Math.max(start, cap) - start) / (end - start));
    addCorePoint(index, (Math.min(end, length - cap) - start) / (end - start));
  }
  traceFluidCursorTrail(c, neonLeft, neonRight, coreCount);
  c.fill();
  const tipRadius = 3.5 * scale;
  const tipVisibility = Math.min(1, length / (8 * scale)) ** 3;
  const tipColor = `oklch(from ${cachedDisplayColor} clamp(0.8, calc(l + 0.18), 0.96) c h`;
  c.globalAlpha = alpha * tipVisibility;
  c.lineWidth = scale;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.shadowColor = `oklch(from ${cachedDisplayColor} clamp(0.72, calc(l + 0.1), 0.9) c h)`;
  c.shadowBlur = 3 * scale * pixelScale;
  function strokeTip(from: number, end: number, step: number): void {
    const x = (left[end].x + right[end].x) / 2;
    const y = (left[end].y + right[end].y) / 2;
    const gradient = c.createRadialGradient(x, y, 0, x, y, tipRadius);
    gradient.addColorStop(0, `${tipColor} / 1)`);
    gradient.addColorStop(0.6, `${tipColor} / 0.7)`);
    gradient.addColorStop(1, `${tipColor} / 0)`);
    c.strokeStyle = gradient;
    c.beginPath();
    c.moveTo(left[from].x, left[from].y);
    for (let index = from + step; index !== end; index += step) c.lineTo(left[index].x, left[index].y);
    c.lineTo(left[end].x, left[end].y);
    for (let index = end; index !== from; index -= step) c.lineTo(right[index].x, right[index].y);
    c.lineTo(right[from].x, right[from].y);
    c.stroke();
  }
  let headEnd = 1;
  while (headEnd < distances.length - 1 && distances[headEnd] < tipRadius + scale) headEnd += 1;
  strokeTip(headEnd, 0, -1);
  c.restore();
}
type MarkCursorArea = (left: number, top: number, right: number, bottom: number) => void;
function drawFluidCursorTrail(c: CanvasRenderingContext2D, scale: number, markArea: MarkCursorArea): void {
  if (points.length <= trailSegments || scale <= 0) return releaseGlassTrail();
  const segmentCount = trailSegments;
  let length = 0;
  for (let index = 0; index < segmentCount; index += 1) {
    length += Math.hypot(points[index + 1].x - points[index].x, points[index + 1].y - points[index].y);
  }
  if (length < 0.0001) return releaseGlassTrail();
  const tipLength = Math.min(8 * scale, length * 0.16);
  const widthScale = trailColor === 'glass' ? scale * 1.8 : scale;
  const majorRadius = 3.9 * widthScale;
  const minorRadius = 2.8 * widthScale;
  const left = trailLeft;
  const right = trailRight;
  const rainbowPoints = trailColor === 'rainbow' ? trailCenters : null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let tangentX = -Math.cos(points[0].angle);
  let tangentY = -Math.sin(points[0].angle);
  let distanceFromHead = 0;
  let previousX = points[0].x;
  let previousY = points[0].y;
  for (let index = 0; index < segmentCount; index += 1) {
    const control = points[index];
    const previous = points[Math.max(0, index - 1)];
    const next = points[index + 1];
    const startX = index === 0 ? control.x : (previous.x + control.x) / 2;
    const startY = index === 0 ? control.y : (previous.y + control.y) / 2;
    const endX = (control.x + next.x) / 2;
    const endY = (control.y + next.y) / 2;
    const startAngleDelta = index === 0 ? 0 : getTrailAngleDelta(control.angle, previous.angle) / 2;
    const endAngleDelta = getTrailAngleDelta(control.angle, next.angle) / 2;
    const startPressure = index === 0 ? control.pressure : (previous.pressure + control.pressure) / 2;
    const endPressure = (control.pressure + next.pressure) / 2;
    for (let step = index === 0 ? 0 : 1; step <= trailSteps; step += 1) {
      const t = step / trailSteps;
      const inverse = 1 - t;
      const x = inverse * inverse * startX + 2 * inverse * t * control.x + t * t * endX;
      const y = inverse * inverse * startY + 2 * inverse * t * control.y + t * t * endY;
      distanceFromHead += Math.hypot(x - previousX, y - previousY);
      previousX = x;
      previousY = y;
      let dx = inverse * (control.x - startX) + t * (endX - control.x);
      let dy = inverse * (control.y - startY) + t * (endY - control.y);
      let distance = Math.hypot(dx, dy);
      if (distance < 0.0001) {
        dx = endX - startX;
        dy = endY - startY;
        distance = Math.hypot(dx, dy);
      }
      if (distance >= 0.0001) {
        tangentX = dx / distance;
        tangentY = dy / distance;
      }
      const normalX = -tangentY;
      const normalY = tangentX;
      const angle = control.angle + inverse * inverse * startAngleDelta + t * t * endAngleDelta;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const majorNormal = normalX * cosine + normalY * sine;
      const minorNormal = -normalX * sine + normalY * cosine;
      const radius = Math.hypot(majorRadius * majorNormal, minorRadius * minorNormal);
      const progress = (index + t) / segmentCount;
      const pressure = inverse * inverse * startPressure + 2 * inverse * t * control.pressure + t * t * endPressure;
      const taper = (1 - progress) ** 0.85 * Math.min(1, distanceFromHead / tipLength) * pressure;
      const majorOffset = majorRadius * majorRadius * majorNormal / radius * taper;
      const minorOffset = minorRadius * minorRadius * minorNormal / radius * taper;
      const offsetX = cosine * majorOffset - sine * minorOffset;
      const offsetY = sine * majorOffset + cosine * minorOffset;
      const sample = index * trailSteps + step;
      left[sample].x = x + offsetX;
      left[sample].y = y + offsetY;
      right[sample].x = x - offsetX;
      right[sample].y = y - offsetY;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      if (rainbowPoints) {
        rainbowPoints[sample].x = x;
        rainbowPoints[sample].y = y;
        rainbowPoints[sample].distance = distanceFromHead;
      }
    }
  }
  const padding = trailColor === 'neon' ? 48 : 10;
  markArea(minX - padding, minY - padding, maxX + padding, maxY + padding);
  c.fillStyle = cachedDisplayColor;
  traceFluidCursorTrail(c, left, right);
  if (rainbowPoints) drawRainbowTrail(c, rainbowPoints, scale, minX, minY, maxX, maxY);
  else if (trailColor === 'glass') drawGlassTrail(c, scale, minX, minY, maxX, maxY);
  else if (trailColor === 'gilded') drawGildedTrail(c);
  else if (trailColor === 'neon') drawNeonTrail(c, left, right, scale);
  else c.fill();
}
function getWaterWaveColors(): readonly [string, string] {
  const style = getComputedStyle(document.documentElement);
  const foreground = style.getPropertyValue('--b3-theme-on-background').trim();
  const background = style.getPropertyValue('--b3-theme-background').trim();
  return getThemeMode() === 'dark' ? [foreground, background] : [background, foreground];
}
function createWaterRefraction(x: number, y: number, scale: number, isCurrent: () => boolean): WaveRefraction | null {
  if (!waveOn || !canvas || !CSS.supports('backdrop-filter', 'url("#neo-fluidcursor-wave-filter")')) return null;
  const namespace = 'http://www.w3.org/2000/svg';
  if (!waveFilterDefinitions) {
    waveFilters = document.createElementNS(namespace, 'svg');
    waveFilters.classList.add('neo-fluidcursor-filters');
    waveFilters.dataset.name = 'neo-fluidcursor';
    waveFilters.setAttribute('width', '0');
    waveFilters.setAttribute('height', '0');
    waveFilters.setAttribute('aria-hidden', 'true');
    waveFilterDefinitions = document.createElementNS(namespace, 'defs');
    waveFilters.appendChild(waveFilterDefinitions);
    document.body.appendChild(waveFilters);
  }
  const filter = document.createElementNS(namespace, 'filter');
  filter.id = `neo-fluidcursor-wave-filter-${++waveSequence}`;
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  filter.setAttribute('x', '0');
  filter.setAttribute('y', '0');
  filter.setAttribute('width', '100%');
  filter.setAttribute('height', '100%');
  const image = document.createElementNS(namespace, 'feImage');
  const radius = waveRadius * scale;
  image.setAttribute('x', '0');
  image.setAttribute('y', '0');
  image.setAttribute('width', (radius * 2).toString());
  image.setAttribute('height', (radius * 2).toString());
  image.setAttribute('preserveAspectRatio', 'none');
  image.setAttribute('result', 'map');
  filter.appendChild(image);
  const channelMatrices = [
    '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
    '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
    '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
  ];
  const displacements: SVGFEDisplacementMapElement[] = [];
  const channelResults: string[] = [];
  channelMatrices.forEach((matrix, index) => {
    const displacement = document.createElementNS(namespace, 'feDisplacementMap');
    const displacedResult = `displaced-${index}`;
    const channelResult = `channel-${index}`;
    displacement.setAttribute('in', 'SourceGraphic');
    displacement.setAttribute('in2', 'map');
    displacement.setAttribute('scale', '0');
    displacement.setAttribute('xChannelSelector', 'R');
    displacement.setAttribute('yChannelSelector', 'G');
    displacement.setAttribute('result', displacedResult);
    const isolation = document.createElementNS(namespace, 'feColorMatrix');
    isolation.setAttribute('in', displacedResult);
    isolation.setAttribute('type', 'matrix');
    isolation.setAttribute('values', matrix);
    isolation.setAttribute('result', channelResult);
    filter.append(displacement, isolation);
    displacements.push(displacement);
    channelResults.push(channelResult);
  });
  const redGreen = document.createElementNS(namespace, 'feBlend');
  redGreen.setAttribute('in', channelResults[0]);
  redGreen.setAttribute('in2', channelResults[1]);
  redGreen.setAttribute('mode', 'screen');
  redGreen.setAttribute('result', 'red-green');
  const combine = document.createElementNS(namespace, 'feBlend');
  combine.setAttribute('in', 'red-green');
  combine.setAttribute('in2', channelResults[2]);
  combine.setAttribute('mode', 'screen');
  filter.append(redGreen, combine);
  waveFilterDefinitions.appendChild(filter);
  const element = document.createElement('div');
  element.classList.add('neo-fluidcursor-refraction');
  element.setAttribute('aria-hidden', 'true');
  element.style.width = `${radius * 2}px`;
  element.style.height = `${radius * 2}px`;
  element.style.translate = `${x - radius}px ${y - radius}px`;
  element.style.backdropFilter = `url("#${filter.id}")`;
  canvas.before(element);
  return { element, filter, image, displacements, frame: -1, isCurrent };
}
function removeWaterWave(wave: FluidCursorWave): void {
  wave.refraction?.element.remove();
  wave.refraction?.filter.remove();
  wave.refraction = null;
  removeUnusedWaterFilters();
}
function removeUnusedWaterFilters(): void {
  if (waveFilterDefinitions?.childElementCount) return;
  waveFilters?.remove();
  waveFilters = null;
  waveFilterDefinitions = null;
}
function updateWaterRefraction(wave: FluidCursorWave, frame: number, map: WaveDisplacementMap): void {
  const refraction = wave.refraction;
  if (!refraction) return;
  const scale = wave.scale;
  const strength = wave.strength;
  if (refraction.frame === frame) return;
  refraction.frame = frame;
  const apply = (): void => {
    if (!waveOn || !refraction.isCurrent() || !refraction.element.isConnected || !refraction.filter.isConnected || refraction.frame !== frame) return;
    refraction.image.setAttribute('href', map.url);
    if (!refraction.displacements) return;
    const displacementScale = 6 * scale * strength;
    const spread = waveDispersion;
    const dispersionFactors = [1 - spread, 1, 1 + spread];
    refraction.displacements.forEach((displacement, index) => {
      displacement.setAttribute('scale', (displacementScale * dispersionFactors[index]).toFixed(2));
    });
    refraction.displacements = null;
  };
  if (map.loaded) {
    apply();
  } else {
    void map.ready.then(loaded => {
      if (loaded) apply();
    });
  }
}
function createWaterDisplacementMap(surface: HTMLCanvasElement): WaveDisplacementMap {
  const url = surface.toDataURL();
  const image = new Image();
  let active = true;
  const map: WaveDisplacementMap = {
    url,
    loaded: false,
    ready: Promise.resolve(false),
    cancel: () => {
      active = false;
      image.removeAttribute('src');
      pendingDisplacementMaps.delete(map);
    },
  };
  image.src = url;
  pendingDisplacementMaps.add(map);
  map.ready = image.decode().then(() => {
    if (!active) return false;
    map.loaded = true;
    return true;
  }, () => false).finally(() => pendingDisplacementMaps.delete(map));
  return map;
}
function releaseWaterWaves(): void {
  wavePresses.clear();
  waves.forEach(removeWaterWave);
  for (const map of [...pendingDisplacementMaps]) map.cancel();
  for (const map of waveMaps.values()) map.cancel();
  waveMaps.clear();
  waves = [];
  waveMapSurface = null;
  waveMapContext = null;
  waveMapPixels = null;
  waveSurface = null;
  waveContext = null;
  wavePixels = null;
  waveGeometry = [];
  waveRings = [];
  waveColorSource = '';
  waveColorValues = null;
}
function updateWaveRings(progress: number, waveStrength: number, needsMap: boolean): void {
  const age = progress * waveDuration;
  const strength = Math.sin(Math.min(1, age / 0.08) * Math.PI / 2) * (1 - progress) ** 1.1;
  const front = 3 + progress * 33;
  for (const ring of waveRings) {
    const radius = ring.radius;
    const distance = radius - front;
    const envelope = Math.exp(-distance * distance / 90);
    const phase = distance * 0.52;
    const slope = (0.52 * Math.cos(phase) - distance / 45 * Math.sin(phase)) * envelope * strength * 1.7;
    const waveSlope = slope * waveStrength;
    ring.slope = slope;
    ring.normal = 1 / Math.sqrt(1 + waveSlope * waveSlope);
    if (needsMap) ring.mapNormal = 1 / Math.sqrt(1 + slope * slope);
  }
}
function getWaveHighlight(specular: number): number {
  const square = specular * specular;
  const fourth = square * square;
  const eighth = fourth * fourth;
  return Math.max(0, eighth * eighth * eighth - waveReflectionBase);
}
function getWaveAlpha(light: number, shadowStrength: number, edge: number, colorAlpha: number): number {
  return Math.min(0.32, Math.abs(light) * (light > 0 ? 1 : shadowStrength)) * edge * colorAlpha;
}
function drawWaterWave(c: CanvasRenderingContext2D, wave: FluidCursorWave, age: number, colors: readonly [string, string]): void {
  if (!waveSurface) {
    waveSurface = document.createElement('canvas');
    waveSurface.width = waveRadius * 2;
    waveSurface.height = waveRadius * 2;
    waveContext = waveSurface.getContext('2d');
    if (!waveContext) return;
    wavePixels = waveContext.createImageData(waveSurface.width, waveSurface.height);
    const rings = new Map<number, WaveRing>();
    for (let y = 0; y < waveSurface.height; y += 1) {
      for (let x = 0; x < waveSurface.width; x += 1) {
        const dx = x + 0.5 - waveRadius;
        const dy = y + 0.5 - waveRadius;
        const radius = Math.hypot(dx, dy);
        if (radius >= waveRadius) continue;
        const edge = Math.min(1, (waveRadius - radius) / 5);
        let ring = rings.get(radius);
        if (!ring) {
          ring = { radius, slope: 0, normal: 1, mapNormal: 1 };
          rings.set(radius, ring);
          waveRings.push(ring);
        }
        waveGeometry.push({
          offset: (y * waveSurface.width + x) * 4,
          ring,
          x: dx / radius,
          y: dy / radius,
          edge: edge * edge * (3 - 2 * edge),
        });
      }
    }
  }
  if (!waveContext || !wavePixels) return;
  const frame = Math.min(waveMapFrames, Math.floor(age / waveDuration * waveMapFrames));
  const needsMap = wave.refraction !== null && !waveMaps.has(frame);
  if (needsMap && !waveMapSurface) {
    waveMapSurface = document.createElement('canvas');
    waveMapSurface.width = waveRadius * 2;
    waveMapSurface.height = waveRadius * 2;
    waveMapContext = waveMapSurface.getContext('2d');
    if (waveMapContext) {
      waveMapPixels = waveMapContext.createImageData(waveMapSurface.width, waveMapSurface.height);
      for (let index = 0; index < waveMapPixels.data.length; index += 4) {
        waveMapPixels.data[index] = 128;
        waveMapPixels.data[index + 1] = 128;
        waveMapPixels.data[index + 2] = 128;
        waveMapPixels.data[index + 3] = 255;
      }
    }
  }
  const colorSource = colors.join('\n');
  if (!waveColorValues || waveColorSource !== colorSource) {
    waveContext.clearRect(0, 0, 2, 1);
    for (let index = 0; index < colors.length; index += 1) {
      waveContext.fillStyle = colors[index];
      waveContext.fillRect(index, 0, 1, 1);
    }
    waveColorValues = waveContext.getImageData(0, 0, 2, 1).data;
    waveColorSource = colorSource;
  }
  const progress = Math.min(1, age / waveDuration);
  const shadowStrength = 0.45 + (getThemeMode() === 'light' ? Math.max(0, 1.5 - wave.strength) * 0.4 : 0);
  const pixels = wavePixels.data;
  updateWaveRings(progress, wave.strength, needsMap);
  for (const point of waveGeometry) {
    const slope = point.ring.slope;
    if (needsMap && waveMapPixels) {
      const normalScale = point.ring.mapNormal;
      waveMapPixels.data[point.offset] = 128 - slope * point.x * normalScale * point.edge * 127;
      waveMapPixels.data[point.offset + 1] = 128 - slope * point.y * normalScale * point.edge * 127;
    }
    const waveSlope = slope * wave.strength;
    const normalScale = point.ring.normal;
    const nx = -waveSlope * point.x * normalScale;
    const ny = -waveSlope * point.y * normalScale;
    const nz = normalScale;
    const diffuse = nx * -0.45 + ny * -0.6 + nz * 0.66 - 0.66;
    const specular = nx * -0.24 + ny * -0.32 + nz * waveSpecularBase;
    const hasHighlight = specular > waveSpecularBase;
    const reflection = hasHighlight ? getWaveHighlight(specular) : 0;
    let light = diffuse * 0.65 + reflection * 0.18;
    let colorOffset = light > 0 ? 0 : 4;
    let alpha = getWaveAlpha(light, shadowStrength, point.edge, waveColorValues[colorOffset + 3]);
    if (hasHighlight && (Math.abs(light) < 1e-10 || Math.abs(alpha - Math.floor(alpha) - 0.5) < 1e-9)) {
      light = diffuse * 0.65 + Math.max(0, specular ** 24 - waveReflectionBase) * 0.18;
      colorOffset = light > 0 ? 0 : 4;
      alpha = getWaveAlpha(light, shadowStrength, point.edge, waveColorValues[colorOffset + 3]);
    }
    pixels[point.offset] = waveColorValues[colorOffset];
    pixels[point.offset + 1] = waveColorValues[colorOffset + 1];
    pixels[point.offset + 2] = waveColorValues[colorOffset + 2];
    pixels[point.offset + 3] = Math.round(alpha);
  }
  waveContext.putImageData(wavePixels, 0, 0);
  c.save();
  c.globalAlpha = 1;
  const radius = waveRadius * wave.scale;
  c.drawImage(waveSurface, wave.x - radius, wave.y - radius, radius * 2, radius * 2);
  c.restore();
  if (needsMap && waveMapSurface && waveMapContext && waveMapPixels) {
    waveMapContext.putImageData(waveMapPixels, 0, 0);
    waveMaps.set(frame, createWaterDisplacementMap(waveMapSurface));
  }
  const map = waveMaps.get(frame);
  if (wave.refraction && map) updateWaterRefraction(wave, frame, map);
}
function startFluidCursor(): void {
  if (canvas || (!trailOn && !waveOn)) return;
  const isCurrent = createNeoLifecycleGuard();
  const existingCanvas = document.getElementById('neo-fluidcursor-canvas');
  if (existingCanvas) {
    existingCanvas.remove();
  }
  canvas = document.createElement('canvas');
  canvas.id = 'neo-fluidcursor-canvas';
  Object.assign(canvas.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    pointerEvents: 'none',
    zIndex: '999999',
    opacity: '1',
  });
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  const activeCanvas = canvas;
  function isActive(): boolean {
    return neoFeatureActive && isCurrent() && canvas === activeCanvas && activeCanvas.isConnected;
  }
  isMouseDown = false;
  lastColorFetchTime = 0;
  mouse = { x: -100, y: -100 };
  points = [];
  isFirstMouseMove = true;
  isShrinking = false;
  shrinkStartTime = 0;
  waves = [];
  const dirtyAreas: number[] = [];
  function markArea(left: number, top: number, right: number, bottom: number): void {
    dirtyAreas.push(left, top, right - left, bottom - top);
  }
  function clearAreas(): void {
    if (!ctx) return;
    for (let i = 0; i < dirtyAreas.length; i += 4) {
      ctx.clearRect(dirtyAreas[i], dirtyAreas[i + 1], dirtyAreas[i + 2], dirtyAreas[i + 3]);
    }
    dirtyAreas.length = 0;
  }
  function resize(): void {
    if (!isActive() || !canvas) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const deviceScale = window.devicePixelRatio || 1;
    const maxCanvasPixels = 12_000_000;
    const maxScale = Math.max(1, Math.sqrt(maxCanvasPixels / (width * height)));
    const renderScale = Math.min(deviceScale, maxScale);
    dirtyAreas.length = 0;
    canvas.width = Math.round(width * renderScale);
    canvas.height = Math.round(height * renderScale);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx?.setTransform(renderScale, 0, 0, renderScale, 0, 0);
  }
  resizeHandler = resize;
  resize();
  let resetTrailOnMove = false;
  let lastTrailInputTime = 0;
  let targetTrailPressure = 1.1;
  function resumeAnimation(): void {
    if (!isActive()) return;
    if (animationFrameId !== null) return;
    if (!canvas || !ctx) return;
    lastTime = performance.now();
    animationFrameId = window.requestAnimationFrame(animate);
  }
  function getMouseEventTime(e: MouseEvent): number {
    const now = performance.now();
    return Number.isFinite(e.timeStamp) && e.timeStamp >= 0 && e.timeStamp <= now ? e.timeStamp : now;
  }
  // Extend one deadline during motion instead of allocating a timer per mouse event.
  let hideTime = 0;
  function checkHideCursor(): void {
    if (!isActive()) return;
    hideCursorTimeout = null;
    if (isFirstMouseMove || points.length === 0) {
      isShrinking = false;
      return;
    }
    const remaining = hideTime - performance.now();
    if (remaining > 0) {
      hideCursorTimeout = window.setTimeout(checkHideCursor, Math.ceil(remaining));
      return;
    }
    isShrinking = true;
    shrinkStartTime = hideTime;
    resumeAnimation();
  }
  function scheduleHideCursor(startTime = performance.now()): void {
    if (isFirstMouseMove || points.length === 0) return;
    const next = startTime + 200;
    if (next < hideTime) clearHideCursorTimeout();
    hideTime = next;
    if (hideCursorTimeout === null) {
      hideCursorTimeout = window.setTimeout(checkHideCursor, Math.max(0, Math.ceil(hideTime - performance.now())));
    }
  }
  mouseMoveHandler = (e: MouseEvent) => {
    if (!isActive()) return;
    if (trailOn) {
      const eventTime = getMouseEventTime(e);
      if (performance.now() - eventTime > trailResetInterval) return;
      if (isFirstMouseMove || resetTrailOnMove) {
        resetTrailOnMove = false;
        points = [];
        isFirstMouseMove = false;
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        targetTrailPressure = 1.1;
        for (let i = 0; i < 24; i++) {
          points.push({ x: mouse.x, y: mouse.y, angle: Math.PI / 4, pressure: targetTrailPressure, turn: 0 });
        }
      } else {
        const distance = Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y);
        if (distance > 0 && eventTime > lastTrailInputTime) {
          const speed = distance / Math.max((eventTime - lastTrailInputTime) / 1000, 0.001);
          targetTrailPressure = 0.8 + 0.85 / (1 + (speed / 700) ** 2);
        }
        mouse.x = e.clientX;
        mouse.y = e.clientY;
      }
      lastTrailInputTime = eventTime;
      randomCursorColor();
      isShrinking = false;
      scheduleHideCursor(eventTime);
      resumeAnimation();
    }
  };
  window.addEventListener('resize', resizeHandler);
  mouseDownHandler = (e: MouseEvent) => {
    if (!isActive()) return;
    const eventTime = getMouseEventTime(e);
    if (trailOn) {
      isMouseDown = true;
      isShrinking = false;
      if (performance.now() - eventTime <= trailResetInterval) {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
      }
    }
    if (waveOn && performance.now() - eventTime <= trailResetInterval) {
      wavePresses.set(e.button, eventTime);
    }
    clearHideCursorTimeout();
    if (trailOn) resumeAnimation();
  };
  mouseUpHandler = (e: MouseEvent) => {
    if (!isActive()) return;
    const eventTime = getMouseEventTime(e);
    const pressTime = wavePresses.get(e.button);
    wavePresses.delete(e.button);
    if (waveOn && pressTime !== undefined && eventTime >= pressTime && performance.now() - eventTime <= waveDuration * 1000) {
      const force = Math.min(1, (eventTime - pressTime) / 900);
      const scale = 2 / 3 + force;
      waves.push({
        x: e.clientX,
        y: e.clientY,
        startTime: eventTime,
        scale,
        strength: 0.5 + force,
        refraction: createWaterRefraction(e.clientX, e.clientY, scale, isActive),
      });
      if (waves.length > 12) {
        const oldest = waves.shift();
        if (oldest) removeWaterWave(oldest);
      }
      resumeAnimation();
    }
    isMouseDown = false;
    if (trailOn && !isShrinking && waves.length === 0 && hideCursorTimeout === null) {
      scheduleHideCursor();
    }
  };
  window.addEventListener('mousedown', mouseDownHandler, { capture: true, passive: true });
  window.addEventListener('mouseup', mouseUpHandler, { capture: true, passive: true });
  waveBlurHandler = () => wavePresses.clear();
  mouseLeaveHandler = () => {
    if (!isActive()) return;
    clearHideCursorTimeout();
    isShrinking = false;
    points = [];
    isFirstMouseMove = true;
    wavePresses.clear();
    resumeAnimation();
  };
  function animate(currentTime: number): void {
    if (!isActive() || !canvas || !ctx) return;
    const c = ctx;
    const deltaTime = Math.max(0, (currentTime - lastTime) / 1000);
    lastTime = currentTime;
    if (deltaTime * 1000 > trailResetInterval) {
      resetTrailOnMove = true;
      points.forEach(point => {
        point.x = mouse.x;
        point.y = mouse.y;
      });
    }
    const timeFactor = Math.min(deltaTime * 60, 3);
    if (trailOn) {
      if (trailColor === 'aurora') {
        const diff = targetHueOffset - currentHueOffset;
        if (Math.abs(diff) > 0.5) {
          currentHueOffset += diff * 0.08 * timeFactor;
        } else {
          currentHueOffset = targetHueOffset;
        }
      }
      updateDisplayColor();
    }
    clearAreas();
    let trailScale = 1;
    if (trailOn) {
      if (!isFirstMouseMove) {
        if (isShrinking) {
          const elapsed = (currentTime - shrinkStartTime) / 1000;
          const shrinkProgress = Math.max(0, Math.min(elapsed / 0.35, 1));
          trailScale = 1 - shrinkProgress * shrinkProgress * (3 - 2 * shrinkProgress);
          advanceFluidCursorTrail(deltaTime, shrinkProgress, targetTrailPressure);
          if (shrinkProgress >= 1) {
            isShrinking = false;
            points = [];
            isFirstMouseMove = true;
          }
        } else {
          advanceFluidCursorTrail(deltaTime, 0, targetTrailPressure);
        }
      }
    }
    if (waveOn && waves.length > 0) {
      const colors = getWaterWaveColors();
      waves = waves.filter(wave => {
        const age = Math.max(0, (currentTime - wave.startTime) / 1000);
        if (age >= waveDuration) {
          removeWaterWave(wave);
          return false;
        }
        const radius = waveRadius * wave.scale + 2;
        markArea(wave.x - radius, wave.y - radius, wave.x + radius, wave.y + radius);
        drawWaterWave(c, wave, age, colors);
        return true;
      });
      if (waves.length === 0 && trailOn && !isShrinking && !isMouseDown) {
        scheduleHideCursor();
      }
    }
    if (trailOn) drawFluidCursorTrail(c, trailScale, markArea);
    let trailMoving = false;
    if (trailOn && !isFirstMouseMove) {
      for (let i = 0; i < points.length; i++) {
        const dx = points[i].x - mouse.x;
        const dy = points[i].y - mouse.y;
        if (dx * dx + dy * dy > 2.25) {
          trailMoving = true;
          break;
        }
      }
    }
    if (waves.length > 0 || isShrinking || trailMoving) {
      animationFrameId = window.requestAnimationFrame(animate);
    } else {
      animationFrameId = null;
    }
  }
  let attachedTrail = false;
  let attachedWave = false;
  syncFluidCursorOptions = () => {
    if (!isActive()) return;
    if (trailOn !== attachedTrail) {
      if (trailOn) {
        if (trailColor !== 'ink') refreshBaseColor(true);
        randomCursorColor();
        if (mouseMoveHandler) window.addEventListener('mousemove', mouseMoveHandler, { capture: true, passive: true });
        if (mouseLeaveHandler) document.addEventListener('mouseleave', mouseLeaveHandler);
      } else {
        if (mouseMoveHandler) window.removeEventListener('mousemove', mouseMoveHandler, true);
        if (mouseLeaveHandler) document.removeEventListener('mouseleave', mouseLeaveHandler);
        clearHideCursorTimeout();
        points = [];
        isFirstMouseMove = true;
        isShrinking = false;
        isMouseDown = false;
      }
      attachedTrail = trailOn;
    }
    if (waveOn !== attachedWave) {
      if (waveOn) {
        if (waveBlurHandler) window.addEventListener('blur', waveBlurHandler);
      } else {
        if (waveBlurHandler) window.removeEventListener('blur', waveBlurHandler);
        releaseWaterWaves();
      }
      attachedWave = waveOn;
    }
    if (ctx && trailOn && trailColor === 'rainbow') prepareRainbowColors(ctx, refreshBaseColor());
    clearAreas();
    resumeAnimation();
  };
  syncFluidCursorOptions();
}
function stopFluidCursor(): void {
  syncFluidCursorOptions = null;
  const existingCanvas = document.getElementById('neo-fluidcursor-canvas');
  if (existingCanvas) {
    existingCanvas.remove();
  }
  if (animationFrameId !== null) {
    window.cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
  clearHideCursorTimeout();
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler);
    resizeHandler = null;
  }
  if (mouseMoveHandler) {
    window.removeEventListener('mousemove', mouseMoveHandler, true);
    mouseMoveHandler = null;
  }
  if (mouseDownHandler) {
    window.removeEventListener('mousedown', mouseDownHandler, true);
    mouseDownHandler = null;
  }
  if (mouseUpHandler) {
    window.removeEventListener('mouseup', mouseUpHandler, true);
    mouseUpHandler = null;
  }
  if (mouseLeaveHandler) {
    document.removeEventListener('mouseleave', mouseLeaveHandler);
    mouseLeaveHandler = null;
  }
  if (waveBlurHandler) {
    window.removeEventListener('blur', waveBlurHandler);
    waveBlurHandler = null;
  }
  points = [];
  mouse = { x: 0, y: 0 };
  lastTime = 0;
  lastColorFetchTime = 0;
  cachedBaseColor = '';
  releaseGlassTrail();
  releaseGildedTrail();
  releaseRainbowTrail();
  releaseWaterWaves();
  waveFilters?.remove();
  waveFilters = null;
  waveFilterDefinitions = null;
  isFirstMouseMove = true;
  isMouseDown = false;
  isShrinking = false;
  shrinkStartTime = 0;
  canvas = null;
  ctx = null;
}
export function destroyFluidCursor(): void {
  neoFeatureActive = false;
  configRevision += 1;
  stopFluidCursor();
  removeCss('extension-fluidcursor');
  const htmlEl = document.documentElement;
  if (htmlEl) {
    htmlEl.classList.remove('neo-fluidcursor');
  }
}
function enableFluidCursor(): void {
  if (neoFeatureActive) return;
  ensureCss('extension-fluidcursor', featureCss['extension-fluidcursor']);
  document.documentElement.classList.add('neo-fluidcursor');
  neoFeatureActive = true;
  startFluidCursor();
}
function applyFluidCursorOptions(nextTrailOn: boolean, nextWaveOn: boolean, nextTrailColor: typeof trailColor): void {
  const colorChanged = trailColor !== nextTrailColor;
  trailOn = nextTrailOn;
  waveOn = nextWaveOn;
  trailColor = nextTrailColor;
  if (!trailOn || trailColor !== 'glass') releaseGlassTrail();
  if (!trailOn || trailColor !== 'gilded') releaseGildedTrail();
  if (!trailOn || trailColor !== 'rainbow') releaseRainbowTrail();
  if (!neoFeatureActive) return;
  if (colorChanged && trailOn && canvas) {
    if (trailColor !== 'ink') refreshBaseColor(true);
    updateDisplayColor();
  }
  if (!trailOn && !waveOn) stopFluidCursor();
  else if (canvas) syncFluidCursorOptions?.();
  else startFluidCursor();
}
function buildSettingsHTML(i18n: Record<string, string>): string {
  return `<div class="b3-dialog__content">
    <div class="config__tab-container">
      <div class="config-group">
        <div class="config-items">
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.fluidCursorTrail}</div>
              <div class="b3-label__text">${i18n.fluidCursorTrailTip}</div>
            </div>
            <span class="fn__space"></span>
            <input class="b3-switch fn__flex-center" id="neo-fluidcursor-trail" type="checkbox">
          </label>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.fluidCursorTrailColor}</div>
              <div class="b3-label__text">${i18n.fluidCursorTrailColorTip}</div>
            </div>
            <span class="fn__space"></span>
            <select class="b3-select fn__flex-center fn__size200" id="neo-fluidcursor-trail-color">
              ${trailColorOptions.map(value =>
                `<option value="${value}">${i18n[`fluidCursorTrailColor${value.charAt(0).toUpperCase() + value.slice(1)}`]}</option>`
              ).join('')}
            </select>
          </label>
          <label class="fn__flex b3-label config-item">
            <div class="fn__flex-1 config-item__main">
              <div class="config-name">${i18n.fluidCursorWave}</div>
              <div class="b3-label__text">${i18n.fluidCursorWaveTip}</div>
            </div>
            <span class="fn__space"></span>
            <input class="b3-switch fn__flex-center" id="neo-fluidcursor-wave" type="checkbox">
          </label>
        </div>
      </div>
    </div>
  </div>
  <div class="b3-dialog__action">
    <button class="b3-button b3-button--cancel" id="neo-fluidcursor-cancel">${i18n.cancel}</button>
    <span class="fn__space"></span>
    <button class="b3-button b3-button--text" id="neo-fluidcursor-confirm">${i18n.confirm}</button>
  </div>`;
}
export async function showFluidCursorSettings(): Promise<void> {
  const plugin = getPlugin();
  if (!plugin) return;
  const isCurrent = createNeoLifecycleGuard();
  await loadConfig();
  if (!isCurrent()) return;
  const initialConfig = readConfig(getConfig());
  const dialog = new Dialog({
    title: buildSettingsTitle(plugin.i18n.fluidCursorSettings, plugin.i18n.settingsResetDefault, 'neo-fluidcursor-reset-default'),
    content: buildSettingsHTML(plugin.i18n),
  });
  dialog.element.classList.add('neo-settings-dialog');
  const trailSwitch = dialog.element.querySelector<HTMLInputElement>('#neo-fluidcursor-trail')!;
  const trailColorSelect = dialog.element.querySelector<HTMLSelectElement>('#neo-fluidcursor-trail-color')!;
  const waveSwitch = dialog.element.querySelector<HTMLInputElement>('#neo-fluidcursor-wave')!;
  const resetButton = dialog.element.querySelector<HTMLButtonElement>('#neo-fluidcursor-reset-default')!;
  const cancelButton = dialog.element.querySelector<HTMLButtonElement>('#neo-fluidcursor-cancel')!;
  const confirmButton = dialog.element.querySelector<HTMLButtonElement>('#neo-fluidcursor-confirm')!;
  const colorItem = trailColorSelect.closest('.config-item');
  const updateVisibility = (): void => {
    colorItem?.classList.toggle('fn__none', !trailSwitch.checked);
  };
  trailSwitch.addEventListener('change', updateVisibility);
  function setFormValues(config: ModuleConfig): void {
    trailSwitch.checked = config['fluidcursor-trail'];
    trailColorSelect.value = config['fluidcursor-trail-color'];
    waveSwitch.checked = config['fluidcursor-wave'];
    updateVisibility();
  }
  function getFormValues(): ModuleConfig {
    return readConfig({
      'fluidcursor-trail': trailSwitch.checked,
      'fluidcursor-trail-color': trailColorSelect.value,
      'fluidcursor-wave': waveSwitch.checked,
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
      if (nextConfig[key] === initialConfig[key]) delete patch[key];
    }
    if (Object.keys(patch).length > 0) {
      saveConfig(patch);
      applyFluidCursorOptions(
        patch['fluidcursor-trail'] ?? trailOn,
        patch['fluidcursor-wave'] ?? waveOn,
        patch['fluidcursor-trail-color'] ?? trailColor
      );
    }
    dialog.destroy();
  });
}
export function initFluidCursor(): Promise<void> | void {
  if (isMobile()) return;
  const revision = ++configRevision;
  const isCurrent = createNeoLifecycleGuard();
  return loadConfig().then(() => {
    if (!isCurrent()) return;
    const config = getConfig();
    const values = readConfig(config);
    applyFluidCursorOptions(values['fluidcursor-trail'], values['fluidcursor-wave'], values['fluidcursor-trail-color']);
    if (!neoFeatureActive && revision === configRevision && config['fluidcursor'] === true) {
      enableFluidCursor();
    }
  });
}
export function onFluidCursorClick(): void {
  if (isMobile()) return;
  configRevision += 1;
  if (neoFeatureActive) {
    destroyFluidCursor();
    saveConfig({ 'fluidcursor': false });
  } else {
    saveConfig({ 'fluidcursor': true });
    enableFluidCursor();
  }
}
