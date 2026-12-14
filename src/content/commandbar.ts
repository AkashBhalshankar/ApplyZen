import type { QAItem } from '../shared/schema';
import { setNativeValue } from './filler';

/** Alt+/ on a page: search saved answers and paste one into the field you were in. */
export function openCommandBar(items: QAItem[], target: HTMLInputElement | HTMLTextAreaElement | null) {
  document.getElementById('applyzen-cmd')?.remove();
  const host = document.createElement('div');
  host.id = 'applyzen-cmd';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    *{box-sizing:border-box;font-family:system-ui,"Segoe UI",sans-serif}
    .bk{position:fixed;inset:0;z-index:2147483647;background:rgba(8,12,22,.5);display:grid;place-items:start center;padding-top:14vh}
    .box{width:min(520px,92vw);background:#121a33;color:#f2f5ff;border:1px solid rgba(160,185,255,.14);border-radius:16px;box-shadow:0 20px 48px rgba(0,0,0,.5);overflow:hidden}
    input{width:100%;background:none;border:0;border-bottom:1px solid rgba(160,185,255,.14);color:inherit;font-size:15px;padding:16px;outline:none}
    ul{list-style:none;margin:0;padding:8px;max-height:320px;overflow:auto}
    li{padding:8px 12px;border-radius:8px;cursor:pointer}
    li b{display:block;font-size:13px;font-weight:500}
    li span{display:block;font-size:12px;color:#b7c2e3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    li.on{background:#243059}
    .empty{padding:16px;font-size:13px;color:#7f8db3}
    .hint{padding:8px 16px;font-size:11px;color:#7f8db3;border-top:1px solid rgba(160,185,255,.14)}
  </style>
  <div class="bk"><div class="box" role="dialog" aria-label="Saved answers">
    <input placeholder="Search your saved answers" aria-label="Search saved answers"><ul></ul>
    <div class="hint">Enter pastes into the field, Esc closes</div></div></div>`;
  const input = root.querySelector('input')!;
  const list = root.querySelector('ul')!;
  let shown: QAItem[] = [];
  let sel = 0;
  const close = () => { host.remove(); target?.focus(); };
  const pick = (it: QAItem | undefined) => {
    if (it && target) {
      setNativeValue(target, it.answer);
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }
    close();
  };
  const render = () => {
    const q = input.value.trim().toLowerCase();
    shown = items.filter((i) => !q || i.question.toLowerCase().includes(q) || i.answer.toLowerCase().includes(q)).slice(0, 30);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    list.replaceChildren(...shown.map((it, i) => {
      const li = document.createElement('li');
      li.className = i === sel ? 'on' : '';
      const b = document.createElement('b'); b.textContent = it.question;
      const s = document.createElement('span'); s.textContent = it.answer;
      li.append(b, s);
      li.addEventListener('mousedown', (e) => { e.preventDefault(); pick(it); });
      return li;
    }));
    if (!shown.length) {
      const d = document.createElement('div');
      d.className = 'empty';
      d.textContent = items.length ? 'No match' : 'No saved answers yet. Add some in Settings, Answers.';
      list.replaceChildren(d);
    }
  };
  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter') pick(shown[sel]);
    else if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, shown.length - 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); render(); e.preventDefault(); }
  });
  root.querySelector('.bk')!.addEventListener('mousedown', (e) => { if (e.target === e.currentTarget) close(); });
  render();
  document.documentElement.appendChild(host);
  input.focus();
}
