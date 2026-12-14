import { collectFields } from './fields';

/** Small round button on job and application pages, so the toolbar icon is not the only way in. */
const HOST_ID = 'applyzen-launcher';
const DISMISS_KEY = 'applyzen-launcher-off';

const CSS = `
:host{all:initial}
.wrap{position:fixed;right:20px;bottom:20px;z-index:2147483646;display:flex;align-items:center;gap:4px}
.go{width:48px;height:48px;border-radius:50%;border:1px solid rgba(177,201,239,.3);cursor:pointer;
  background:url(ICON) center/cover;box-shadow:0 8px 24px rgba(0,0,0,.35);
  transition:transform .15s cubic-bezier(.2,0,0,1),box-shadow .15s}
.go:hover{transform:translateY(-2px);box-shadow:0 12px 28px rgba(0,0,0,.4)}
.go:active{transform:scale(.96)}
.go:focus-visible,.x:focus-visible{outline:2px solid #8FA8FF;outline-offset:2px}
.x{width:20px;height:20px;border-radius:50%;border:0;cursor:pointer;background:#ffffff;color:#5B5873;font-size:12px;line-height:1;opacity:0;transition:opacity .15s;padding:0}
.wrap:hover .x,.x:focus-visible{opacity:1}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

let host: HTMLElement | null = null;
let hideTimer: number | undefined;

export function mountLauncher(onClick: () => void) {
  if (host || sessionStorage.getItem(DISMISS_KEY)) return;
  host = document.createElement('div');
  host.id = HOST_ID;
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>${CSS.replace('ICON', chrome.runtime.getURL('public/icons/48.png'))}</style>
    <div class="wrap"><button class="x" aria-label="Hide ApplyZen button">×</button><button class="go" aria-label="Fill this page with ApplyZen" title="Fill this page"></button></div>`;
  root.querySelector('.go')!.addEventListener('click', onClick);
  root.querySelector('.x')!.addEventListener('click', () => {
    sessionStorage.setItem(DISMISS_KEY, '1');
    clearInterval(hideTimer);
    host?.remove();
  });
  document.documentElement.appendChild(host);
  // The full panel replaces the button while it is open.
  hideTimer = window.setInterval(() => {
    if (host) host.style.display = document.getElementById('applyzen-root') ? 'none' : '';
  }, 800);
}

/** True when the page has enough visible form controls (shadow DOM included) to be worth offering a fill. */
export function looksLikeForm(): boolean {
  return collectFields().length >= 3;
}
