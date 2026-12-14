/** Small tick badges on fields ApplyZen filled. One fixed overlay, repositioned on scroll and resize. */
type Kind = 'filled' | 'review';

interface Badge {
  el: HTMLElement;
  node: HTMLElement;
}

const COLORS: Record<Kind, { bg: string; fg: string }> = {
  filled: { bg: '#2BBF8A', fg: '#ffffff' },
  review: { bg: '#FFD23F', fg: '#1B1A2E' },
};

const TICK = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9.5 18 20 6"/></svg>';
const BANG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><path d="M12 5v9M12 19v.5"/></svg>';

let host: HTMLElement | null = null;
let layer: ShadowRoot | null = null;
let badges: Badge[] = [];
let raf = 0;
let timer: number | undefined;

function ensure() {
  if (host) return;
  host = document.createElement('div');
  host.id = 'applyzen-badges';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646';
  layer = host.attachShadow({ mode: 'open' });
  document.documentElement.appendChild(host);
  const tick = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(place);
  };
  window.addEventListener('scroll', tick, { capture: true, passive: true });
  window.addEventListener('resize', tick, { passive: true });
  timer = window.setInterval(tick, 600); // layout shifts that fire no scroll event
}

function place() {
  const keep: Badge[] = [];
  for (const b of badges) {
    if (!b.el.isConnected) {
      b.node.remove();
      continue;
    }
    const r = b.el.getBoundingClientRect();
    const visible = r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
    b.node.style.display = visible ? 'grid' : 'none';
    if (visible) {
      b.node.style.left = `${Math.min(r.right, innerWidth - 24) - 22}px`;
      b.node.style.top = `${r.top + Math.min(r.height / 2, 24) - 8}px`;
    }
    keep.push(b);
  }
  badges = keep;
}

export function addBadge(el: HTMLElement, text: string, kind: Kind = 'filled') {
  ensure();
  if (badges.some((b) => b.el === el)) return;
  const node = document.createElement('span');
  const c = COLORS[kind];
  node.title = text;
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', text);
  node.innerHTML = kind === 'filled' ? TICK : BANG;
  node.style.cssText = `position:fixed;width:16px;height:16px;border-radius:50%;display:grid;place-items:center;background:${c.bg};color:${c.fg};pointer-events:auto;cursor:default;box-shadow:0 0 0 2px rgba(0,0,0,.18);animation:pop .45s cubic-bezier(.3,1.8,.5,1) both`;
  if (!layer!.querySelector('style')) {
    const st = document.createElement('style');
    st.textContent = '@keyframes pop{from{opacity:0;transform:scale(0)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
    layer!.appendChild(st);
  }
  layer!.appendChild(node);
  badges.push({ el, node });
  place();
}

export function removeBadge(el: HTMLElement) {
  const b = badges.find((x) => x.el === el);
  b?.node.remove();
  badges = badges.filter((x) => x.el !== el);
}

export function clearBadges() {
  badges.forEach((b) => b.node.remove());
  badges = [];
  clearInterval(timer);
  host?.remove();
  host = null;
  layer = null;
}
