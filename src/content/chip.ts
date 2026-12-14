/** A small "fill this" chip that follows the focused field. One shadow-DOM node, shown only when a profile value is ready. */
import { calm } from './motion';

const BOLT = '<svg width="11" height="11" viewBox="0 0 24 24" fill="#FFD23F"><path d="M13.5 2 5 13.5h6L10 22l9-12h-6.2z"/></svg>';

let host: HTMLElement | null = null;
let node: HTMLButtonElement | null = null;
let target: HTMLElement | null = null;
let raf = 0;

function ensure() {
  if (host) return;
  host = document.createElement('div');
  host.id = 'applyzen-chip';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483645';
  const root = host.attachShadow({ mode: 'open' });
  const st = document.createElement('style');
  st.textContent = `
    button{position:fixed;display:none;align-items:center;gap:5px;height:22px;padding:0 9px 0 7px;border:0;border-radius:11px;
      background:#3B5BFF;color:#fff;font:600 11px/1 system-ui,sans-serif;cursor:pointer;pointer-events:auto;
      box-shadow:0 2px 8px rgba(20,30,80,.35)}
    button:hover{background:#2F4BE0}
    button:focus-visible{outline:2px solid #FFD23F;outline-offset:2px}
    button.in{animation:pop .22s cubic-bezier(.3,1.6,.5,1) both}
    @keyframes pop{from{opacity:0;transform:translateY(4px) scale(.85)}to{opacity:1;transform:none}}
    @media (prefers-reduced-motion:reduce){button.in{animation:none}}`;
  node = document.createElement('button');
  node.type = 'button';
  node.setAttribute('aria-label', 'Fill this field with ApplyZen');
  root.append(st, node);
  document.documentElement.appendChild(host);
  const tick = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(place);
  };
  window.addEventListener('scroll', tick, { capture: true, passive: true });
  window.addEventListener('resize', tick, { passive: true });
}

function place() {
  if (!node || !target) return;
  if (!target.isConnected) return hideChip();
  const r = target.getBoundingClientRect();
  if (r.width === 0 || r.bottom < 0 || r.top > innerHeight) {
    node.style.display = 'none';
    return;
  }
  const above = r.top > 30;
  node.style.display = 'inline-flex';
  node.style.left = `${Math.max(4, Math.min(r.right - node.offsetWidth, innerWidth - node.offsetWidth - 4))}px`;
  node.style.top = `${above ? r.top - 26 : r.bottom + 4}px`;
}

/** Show the chip on a field. `onClick` runs when it is pressed; focus stays in the field. */
export function showChip(el: HTMLElement, label: string, onClick: () => void) {
  ensure();
  if (!node) return;
  target = el;
  node.innerHTML = `${BOLT}<span>${label}</span>`;
  node.onmousedown = (e) => e.preventDefault();
  node.onclick = () => {
    hideChip();
    onClick();
  };
  node.classList.remove('in');
  if (!calm()) {
    void node.offsetWidth;
    node.classList.add('in');
  }
  node.style.display = 'inline-flex';
  place();
}

export function hideChip() {
  target = null;
  if (node) node.style.display = 'none';
}

export const chipTarget = () => target;
