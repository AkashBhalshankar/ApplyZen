import type { FillEl } from './fields';

export interface UndoRecord {
  el: FillEl;
  prev: string;
  prevChecked?: boolean;
}

function fire(el: HTMLElement, types: string[]) {
  for (const t of types) el.dispatchEvent(new Event(t, { bubbles: true, composed: true }));
}

/** Use the native setter so React/Angular controlled inputs register the change. */
export function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
}

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function edits(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

/** Index of the one option within a typo or two of the value ("Telanagana" -> "Telangana"), or -1 when none or tied. */
export function fuzzyIndex(texts: string[], value: string): number {
  const v = norm(value);
  if (v.length < 5) return -1;
  const limit = v.length >= 9 ? 3 : 2;
  let best = -1;
  let bestD = limit + 1;
  let tie = false;
  texts.forEach((t, i) => {
    const n = norm(t);
    if (Math.abs(n.length - v.length) > limit) return;
    const d = edits(n, v);
    if (d < bestD) { bestD = d; best = i; tie = false; }
    else if (d === bestD) tie = true;
  });
  return bestD <= limit && !tie ? best : -1;
}

function pickOption(sel: HTMLSelectElement, value: string): HTMLOptionElement | null {
  const v = norm(value);
  if (!v) return null;
  const opts = Array.from(sel.options).filter((o) => o.value !== '' || o.text.trim() !== '');
  return (
    opts.find((o) => norm(o.text) === v || norm(o.value) === v) ??
    opts.find((o) => norm(o.text).startsWith(v) || v.startsWith(norm(o.text)) && norm(o.text).length > 2) ??
    opts.find((o) => norm(o.text).includes(v)) ??
    opts[fuzzyIndex(opts.map((o) => o.text), value)] ??
    null
  );
}

/** Returns an UndoRecord when something changed, else null. */
export function fillElement(el: FillEl, value: string): UndoRecord | null {
  if (!value) return null;

  if (el instanceof HTMLSelectElement) {
    const opt = pickOption(el, value);
    if (!opt || el.value === opt.value) return null;
    const rec: UndoRecord = { el, prev: el.value };
    el.value = opt.value;
    fire(el, ['input', 'change']);
    return rec;
  }

  if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
    return null; // handled by fillChoice
  }

  const input = el as HTMLInputElement | HTMLTextAreaElement;
  if (input.value === value) return null;
  const rec: UndoRecord = { el, prev: input.value };
  input.focus({ preventScroll: true });
  setNativeValue(input, value);
  fire(input, ['input', 'change', 'blur']);
  return rec;
}

/** Pick the radio in a group whose own label matches yes/no-style value. */
export function fillChoice(group: HTMLInputElement[], value: string, labelOf: (el: HTMLInputElement) => string): UndoRecord | null {
  const v = norm(value);
  if (!v) return null;
  const target =
    group.find((r) => norm(labelOf(r)) === v) ??
    group.find((r) => norm(labelOf(r)).startsWith(v));
  if (!target || target.checked) return null;
  const rec: UndoRecord = { el: target, prev: '', prevChecked: false };
  target.click();
  return rec;
}

export function undo(rec: UndoRecord) {
  const el = rec.el;
  if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox')) {
    if (el.checked !== !!rec.prevChecked) el.click();
    return;
  }
  if (el instanceof HTMLSelectElement) {
    el.value = rec.prev;
    fire(el, ['input', 'change']);
    return;
  }
  setNativeValue(el as HTMLInputElement | HTMLTextAreaElement, rec.prev);
  fire(el, ['input', 'change']);
}
