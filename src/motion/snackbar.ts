import { createNeoLifecycleGuard } from '../main/lifecycle';
const exitClass = 'neo-snackbar-exit-active';
const radialClass = 'neo-snackbar-exit-radial';
const hidden = 'b3-snackbar--hide';
const shown = 'b3-snackbars--show';
const padding = 10;
const maxMotions = 4;
const dissolveDuration = 180;
const radialDuration = 210;
const canvasInset = 88;
const snapshotTimeout = 80;
const properties = [
  'display', 'box-sizing', 'width', 'height', 'padding', 'margin', 'border', 'border-radius',
  'background-color', 'color', 'font-family', 'font-size', 'font-weight',
  'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-decoration', 'white-space',
  'word-break', 'overflow-wrap', 'vertical-align', 'direction', 'gap', 'align-items', 'justify-content',
];
type Origin = { x: number; y: number };
type Click = Origin & { time: number; rect: DOMRect };
type Grain = {
  x: number;
  y: number;
  delay: number;
  life: number;
  dx: number;
  dy: number;
  flowX: number;
  flowY: number;
  size: number;
  pushX: number;
  pushY: number;
};
type Layer = {
  context: CanvasRenderingContext2D;
  source: HTMLCanvasElement;
  start: number;
  scale: number;
};
type Burst = Layer & {
  grains: Grain[];
  radius: number;
  radial: boolean;
  radialExponent: number;
  windRate: number;
};
type Motion = {
  timeout?: number;
  image: HTMLImageElement;
  burst?: Burst;
};
const motions = new Map<HTMLElement, Motion>();
let messageRoot: HTMLElement | null = null;
let clicks = new WeakMap<Element, Click>();
let observer: MutationObserver | null = null;
let frame: number | null = null;
function copyContent(node: Element): HTMLElement {
  const copy = document.createElement(node.localName === 'br' ? 'br' : 'span');
  const style = getComputedStyle(node);
  for (const name of properties) copy.style.setProperty(name, style.getPropertyValue(name));
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) copy.append(child.textContent ?? '');
    else if (child instanceof HTMLElement) copy.append(copyContent(child));
  }
  return copy;
}
function snapshot(content: HTMLElement, width: number, height: number, scale: number): string {
  const copy = copyContent(content);
  Object.assign(copy.style, {
    position: 'absolute', left: padding + 'px', top: padding + 'px', margin: '0',
    backgroundColor: 'transparent', borderColor: 'transparent',
  });
  const serializer = new XMLSerializer();
  let xml = serializer.serializeToString(copy);
  const icon = content.parentElement?.querySelector<SVGSVGElement>('.b3-snackbar__error');
  const use = icon?.querySelector('use');
  const href = use?.getAttribute('href') ?? use?.getAttribute('xlink:href');
  const symbol = href?.startsWith('#') ? document.getElementById(href.slice(1)) : null;
  if (icon && symbol) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const style = getComputedStyle(icon);
    svg.setAttribute('viewBox', symbol.getAttribute('viewBox') ?? '0 0 1024 1024');
    Object.assign(svg.style, {
      position: 'absolute', left: `calc(${style.left} + ${padding}px)`, top: `calc(${style.top} + ${padding}px)`,
      width: style.width, height: style.height, color: style.color,
    });
    for (const name of ['fill', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']) {
      svg.setAttribute(name, symbol.getAttribute(name) ?? style.getPropertyValue(name));
    }
    for (const child of symbol.children) svg.append(child.cloneNode(true));
    xml += serializer.serializeToString(svg);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}"><foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function handleClick(event: MouseEvent): void {
  if (!(event.target instanceof Element)) return;
  const item = event.target.closest('.b3-snackbar');
  if (!item) return;
  clicks.delete(item);
  if (event.detail === 0) return;
  const rect = item.querySelector('.b3-snackbar__content')?.getBoundingClientRect();
  if (!rect) return;
  clicks.set(item, {
    x: event.clientX - rect.left + padding,
    y: event.clientY - rect.top + padding,
    rect, time: performance.now(),
  });
}
function createLayer(image: HTMLImageElement, rect: DOMRect, scale: number, zIndex: string, start: number): Layer | null {
  const source = document.createElement('canvas');
  source.width = image.naturalWidth;
  source.height = image.naturalHeight;
  const texture = source.getContext('2d');
  if (!texture) return null;
  texture.drawImage(image, 0, 0);
  const canvas = document.createElement('canvas');
  const width = source.width / scale;
  const height = source.height / scale;
  canvas.width = (width + canvasInset * 2) * scale;
  canvas.height = (height + canvasInset * 2) * scale;
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'fixed', pointerEvents: 'none', zIndex,
    left: rect.left - padding - canvasInset + 'px', top: rect.top - padding - canvasInset + 'px',
    width: canvas.width / scale + 'px', height: canvas.height / scale + 'px',
  });
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.setTransform(scale, 0, 0, scale, canvasInset * scale, canvasInset * scale);
  return { context, source, scale, start };
}
function createBurst(layer: Layer, origin?: Origin): Burst {
  const width = layer.source.width / layer.scale;
  const height = layer.source.height / layer.scale;
  const radius = origin ? Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y)) : width;
  const grains: Grain[] = [];
  const radialExponent = 1.4 + Math.random() * 0.5;
  const windPhase = Math.random() * Math.PI * 2;
  const windRate = (Math.random() < 0.5 ? -1 : 1) * (0.005 + Math.random() * 0.004);
  const windStrength = 7 + Math.random() * 6;
  const gustAngle = Math.random() * Math.PI * 2;
  const gustX = Math.cos(gustAngle) * (origin ? 13 : 7);
  const gustY = Math.sin(gustAngle) * 14;
  const density = Math.min(0.45, 3400 / (width * height));
  for (let y = padding; y < height - padding; y++) {
    for (let x = padding; x < width - padding; x++) {
      if (Math.random() > density) continue;
      const rx = x - (origin?.x ?? 0);
      const ry = y - (origin?.y ?? 0);
      const distance = origin ? Math.hypot(rx, ry) : x;
      const progress = Math.min(1, distance / radius);
      const arrival = origin ? radialDuration * progress ** (1 / radialExponent) : progress * dissolveDuration;
      const delay = Math.max(0, arrival - Math.random() * 12);
      const speed = Math.random() ** 1.4;
      const impulse = origin ? (14 + speed * 33) * (1 - 0.6 * progress) / Math.max(1, distance) : 0;
      const phase = windPhase + x / 30 + y / 21 + (Math.random() - 0.5) * 0.55;
      grains.push({
        x, y, delay, pushX: rx * impulse, pushY: ry * impulse,
        size: 0.68 + Math.random() ** 2 * 0.92,
        life: 280 + Math.random() * 240,
        dx: gustX + (origin ? Math.random() * 24 - 6 : 8 + speed * 71),
        dy: gustY + (origin ? Math.random() * 42 - 18 : Math.random() * 76 - 34),
        flowX: windStrength * Math.cos(phase),
        flowY: windStrength * Math.sin(phase),
      });
    }
  }
  return { ...layer, grains, radius, radial: !!origin, radialExponent, windRate };
}
function drawExit(item: HTMLElement, burst: Burst, now: number): boolean {
  const { context, source, grains, radius, radial, radialExponent, windRate, start, scale } = burst;
  const elapsed = Math.max(0, now - start);
  context.clearRect(-canvasInset, -canvasInset, context.canvas.width / scale, context.canvas.height / scale);
  if (item.isConnected) {
    const edge = radial
      ? radius * Math.min(1, elapsed / radialDuration) ** radialExponent
      : (radius + 12) * Math.min(1, elapsed / dissolveDuration) - 6;
    item.style.setProperty('--_snackbar-edge', edge + 'px');
  }
  const windAngle = elapsed * windRate;
  const windX = Math.cos(windAngle);
  const windY = Math.sin(windAngle);
  let alive = false;
  for (const grain of grains) {
    const t = (elapsed - grain.delay) / grain.life;
    if (t >= 1) continue;
    alive = true;
    if (t < 0) continue;
    const drift = t * (1.7 - 0.7 * t);
    const push = radial ? 1 - (1 - t) ** 4 : 0;
    const wind = t * t * (3 - 2 * t);
    const curlX = wind * (grain.flowX * windX - grain.flowY * windY);
    const curlY = wind * (grain.flowY * windX + grain.flowX * windY);
    const side = grain.size * (1 - 0.7 * t * t);
    context.globalAlpha = 1 - t * t * (2 - t);
    context.drawImage(source, grain.x * scale, grain.y * scale, scale, scale,
      grain.x + grain.pushX * push + grain.dx * drift + curlX,
      grain.y + grain.pushY * push - grain.dy * drift + curlY, side, side);
  }
  return alive;
}
function clearMotion(item: HTMLElement): void {
  const motion = motions.get(item);
  if (!motion) return;
  clearTimeout(motion.timeout);
  motion.image.onload = motion.image.onerror = null;
  motion.image.removeAttribute('src');
  motion.burst?.context.canvas.remove();
  item.classList.remove(exitClass, radialClass);
  for (const key of ['x', 'y', 'edge', 'height']) {
    item.style.removeProperty('--_snackbar-' + key);
  }
  motions.delete(item);
  if (!motions.size && frame !== null) {
    cancelAnimationFrame(frame);
    frame = null;
  }
}
function render(now: number): void {
  frame = null;
  let running = false;
  for (const [item, motion] of motions) {
    if (!motion.burst) continue;
    if (drawExit(item, motion.burst, now)) running = true;
    else clearMotion(item);
  }
  if (running) frame = requestAnimationFrame(render);
}
function startExit(item: HTMLElement, root: HTMLElement): void {
  if (motions.has(item) || motions.size >= maxMotions || document.hidden) return;
  const content = item.querySelector<HTMLElement>('.b3-snackbar__content');
  if (!content || content.querySelector('img, svg, canvas, video, iframe, input, style, script')) return;
  const started = performance.now();
  const click = clicks.get(item);
  clicks.delete(item);
  const origin = click && started - click.time < 100 ? click : undefined;
  item.classList.add(exitClass);
  const rect = origin?.rect ?? content.getBoundingClientRect();
  if (!rect.width || !rect.height || rect.width * rect.height > 90000 ||
      rect.right <= 0 || rect.left >= innerWidth || rect.bottom <= 0 || rect.top >= innerHeight ||
      content.textContent.length > 4096 || content.getElementsByTagName('*').length > 80) {
    item.classList.remove(exitClass);
    return;
  }
  if (origin) {
    item.style.setProperty('--_snackbar-x', origin.x + 'px');
    item.style.setProperty('--_snackbar-y', origin.y + 'px');
    item.classList.add(radialClass);
  }
  item.style.setProperty('--_snackbar-height', rect.height + 'px');
  const width = Math.ceil(rect.width) + padding * 2;
  const height = Math.ceil(rect.height) + padding * 2;
  const scale = devicePixelRatio > 1 ? 2 : 1;
  const image = new Image();
  const isCurrent = createNeoLifecycleGuard();
  const motion: Motion = { image };
  motions.set(item, motion);
  const abort = () => {
    if (isCurrent() && motions.get(item) === motion) clearMotion(item);
  };
  motion.timeout = window.setTimeout(abort, snapshotTimeout);
  image.onerror = abort;
  image.onload = () => {
    if (!isCurrent() || motions.get(item) !== motion) return;
    clearTimeout(motion.timeout);
    image.onload = image.onerror = null;
    if (!item.isConnected || performance.now() - started > snapshotTimeout) return clearMotion(item);
    try {
      const layer = createLayer(image, rect, scale, getComputedStyle(root).zIndex, started);
      if (!layer) return clearMotion(item);
      motion.burst = createBurst(layer, origin);
      document.body.append(layer.context.canvas);
      if (frame === null) frame = requestAnimationFrame(render);
    } catch {
      clearMotion(item);
    }
  };
  try {
    image.src = snapshot(content, width, height, scale);
  } catch {
    clearMotion(item);
  }
}
export function initSnackbar(): void {
  if (observer) return;
  const root = document.getElementById('message');
  if (!root) return;
  messageRoot = root;
  root.addEventListener('click', handleClick, true);
  observer = new MutationObserver(records => {
    const visible = root.classList.contains(shown);
    for (const record of records) {
      const item = record.target;
      if (!(item instanceof HTMLElement)) continue;
      const previous = record.oldValue?.split(/\s+/);
      if (item === root) {
        if (!visible && previous?.includes(shown)) {
          root.querySelectorAll<HTMLElement>('.b3-snackbar').forEach(el => startExit(el, root));
        } else if (visible && !previous?.includes(shown)) {
          for (const el of motions.keys()) {
            if (root.contains(el) && !el.classList.contains(hidden)) clearMotion(el);
          }
        }
      } else if (item.classList.contains('b3-snackbar')) {
        if (item.classList.contains(hidden) && !previous?.includes(hidden)) startExit(item, root);
        else if (visible && !item.classList.contains(hidden) && previous?.includes(hidden)) clearMotion(item);
      }
    }
  });
  observer.observe(root, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
}
export function destroySnackbar(): void {
  messageRoot?.removeEventListener('click', handleClick, true);
  messageRoot = null;
  clicks = new WeakMap();
  observer?.disconnect();
  observer = null;
  for (const item of motions.keys()) clearMotion(item);
}
