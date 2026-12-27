import { isMobile } from './env';
let observer: MutationObserver | null = null;
let mask: HTMLElement | null = null;
let content: HTMLElement[] = [];
let panels: HTMLElement[] = [];
function getProgress(panel: HTMLElement): number {
  const transform = panel.style.transform;
  if (!transform.startsWith('translateX(')) return 0;
  const offset = Math.abs(parseFloat(transform.slice(11)));
  if (!Number.isFinite(offset)) return 0;
  return offset === 0 ? 1 : Math.max(0, 1 - offset / window.innerWidth);
}
export function initSidebarBlur(): void {
  if (observer || !isMobile() || !('registerProperty' in CSS) || !CSS.supports('translate', '1px')) return;
  const left = document.getElementById('sidebar');
  const right = document.getElementById('sidebarRight');
  if (!left || !right) return;
  panels = [left, right];
  mask = document.querySelector<HTMLElement>('.side-mask');
  let direction = '';
  content = Array.from(document.querySelectorAll<HTMLElement>('body > #editor, body > #empty, body > #mobileBottomBar'));
  const progress = [-1, -1];
  let swiping = false;
  const applyProgress = (): void => {
    const dragging = panels.some(panel => panel.classList.contains('side-panel--swiping'));
    if (swiping !== dragging) {
      swiping = dragging;
      for (const element of content) {
        element.classList.toggle('neo-sidebarblur-swiping', dragging);
      }
    }
    let changed = false;
    for (let index = 0; index < panels.length; index++) {
      const panel = panels[index];
      const next = getProgress(panel);
      if (progress[index] === next) continue;
      changed = true;
      progress[index] = next;
      panel.style.setProperty('--_sidebarblur-amount', String(1 - next));
    }
    if (!changed) return;
    observer?.takeRecords();
    const next = Math.max(progress[0], progress[1]);
    const side = progress[1] > progress[0] ? 'left' : 'right';
    if (next && direction !== side) {
      direction = side;
      mask?.style.setProperty('--_sidebarblur-direction', side);
    }
    mask?.style.setProperty('--_sidebarblur-amount', String(next));
    const filter = next ? `blur(${next * (5 + 3 * next)}px)` : 'none';
    for (const element of content) {
      element.style.setProperty('--_sidebarblur-content', filter);
    }
  };
  observer = new MutationObserver(applyProgress);
  applyProgress();
  document.body.classList.add('neo-sidebarblur');
  for (const panel of panels) {
    observer.observe(panel, { attributeFilter: ['style', 'class'] });
  }
}
export function destroySidebarBlur(): void {
  observer?.disconnect();
  observer = null;
  mask?.style.removeProperty('--_sidebarblur-direction');
  mask?.style.removeProperty('--_sidebarblur-amount');
  mask = null;
  document.body.classList.remove('neo-sidebarblur');
  for (const element of content) {
    element.classList.remove('neo-sidebarblur-swiping');
    element.style.removeProperty('--_sidebarblur-content');
  }
  content = [];
  for (const panel of panels) {
    panel.style.removeProperty('--_sidebarblur-amount');
  }
  panels = [];
}
