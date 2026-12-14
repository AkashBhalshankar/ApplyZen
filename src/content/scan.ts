import { calm } from './motion';
/** Scanner look for a fill: a line sweeps down the page and fields get corner brackets as it passes. */
const SWEEP_MS = 850;
let host: HTMLElement | null = null;
let layer: HTMLElement | null = null;
let timer = 0;

const CSS = `
:host{all:initial}
.sw{position:fixed;left:0;right:0;top:0;height:2px;z-index:2147483645;pointer-events:none;
  background:linear-gradient(90deg,transparent,#3B5BFF 30%,#6C8CFF 50%,#3B5BFF 70%,transparent);
  animation:sw ${SWEEP_MS}ms cubic-bezier(.4,0,.2,1) both}
@keyframes sw{from{transform:translateY(0);opacity:1}to{transform:translateY(100vh);opacity:0}}
.br{position:fixed;z-index:2147483645;pointer-events:none;opacity:0;animation:br .8s cubic-bezier(.2,0,0,1) both}
.br i{position:absolute;width:8px;height:8px;border:2px solid #3B5BFF}
.br i:nth-child(1){left:-4px;top:-4px;border-right:0;border-bottom:0;border-radius:3px 0 0 0}
.br i:nth-child(2){right:-4px;top:-4px;border-left:0;border-bottom:0;border-radius:0 3px 0 0}
.br i:nth-child(3){left:-4px;bottom:-4px;border-right:0;border-top:0;border-radius:0 0 0 3px}
.br i:nth-child(4){right:-4px;bottom:-4px;border-left:0;border-top:0;border-radius:0 0 3px 0}
@keyframes br{0%{opacity:0;transform:scale(1.08)}25%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(1)}}
`;


function ensure(): HTMLElement {
  if (!host) {
    host = document.createElement('div');
    host.id = 'applyzen-scan';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>${CSS}</style>`;
    layer = document.createElement('div');
    root.appendChild(layer);
    document.documentElement.appendChild(host);
  }
  clearTimeout(timer);
  timer = window.setTimeout(() => { host?.remove(); host = null; layer = null; }, 3000);
  return layer!;
}

/** Delay that lines a field up with the sweep line, by how far down the viewport it sits. */
export function scanDelay(el: Element): number {
  const top = el.getBoundingClientRect().top;
  return Math.round(Math.min(Math.max(top, 0) / Math.max(innerHeight, 1), 1) * SWEEP_MS);
}

export function sweep() {
  if (calm()) return;
  const l = ensure();
  const d = document.createElement('div');
  d.className = 'sw';
  l.appendChild(d);
}

export function brackets(el: Element) {
  if (calm()) return;
  const r = el.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight || r.width === 0) return;
  const b = document.createElement('div');
  b.className = 'br';
  b.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;animation-delay:${scanDelay(el)}ms`;
  b.innerHTML = '<i></i><i></i><i></i><i></i>';
  ensure().appendChild(b);
}
