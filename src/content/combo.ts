/** Custom dropdowns on non-native forms: role=combobox triggers and button[aria-haspopup=listbox]. Picks a real option, never just types text. */
import type { Profile } from '../shared/schema';
import { fuzzyIndex, norm, setNativeValue } from './filler';
import { matchField, valueFor, type FieldKey } from './matcher';

const KEYS: FieldKey[] = ['country', 'state', 'degree'];
const SELECTOR = 'select, input[role="combobox"], [role="combobox"]:not(input), button[aria-haspopup="listbox"], [aria-haspopup="listbox"]:not(button)';
const OPTIONS = '[role="option"], [role="listbox"] li, [role="menu"] [role="menuitem"]';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const visible = (e: HTMLElement) => e.offsetParent !== null || e.getClientRects().length > 0;

function click(el: HTMLElement) {
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
    el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, composed: true, view: window }));
}

function labelOf(el: HTMLElement): string {
  const parts: (string | null | undefined)[] = [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('name')];
  el.getAttribute('aria-labelledby')?.split(/\s+/).forEach((id) => parts.push(document.getElementById(id)?.textContent));
  if (el.id) parts.push(document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent);
  let p = el.parentElement;
  for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
    const l = p.querySelector('label, legend, [class*="label" i]');
    if (l && !l.contains(el) && l.textContent?.trim()) { parts.push(l.textContent); break; }
  }
  return parts.filter(Boolean).join(' ').toLowerCase().replace(/\s+/g, ' ').trim();
}

function isUnset(el: HTMLElement, label: string): boolean {
  if (el instanceof HTMLInputElement) return !el.value.trim();
  const t = (el.textContent ?? '').trim();
  if (!t) return true;
  return /^(select|choose|please|-+)/i.test(t) || (norm(label).includes(norm(t)) && norm(t).length > 0);
}

function openOptions(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(OPTIONS)).filter((o) => visible(o) && !o.closest('[id^="applyzen-"]'));
}

function choose(opts: HTMLElement[], cands: string[]): HTMLElement | null {
  const vs = cands.map(norm).filter(Boolean);
  const t = (o: HTMLElement) => norm(o.textContent ?? '');
  for (const v of vs) { const hit = opts.find((o) => t(o) === v); if (hit) return hit; }
  for (const v of vs.filter((x) => x.length >= 3)) {
    const hit = opts.find((o) => t(o).startsWith(v)) ?? opts.find((o) => t(o).includes(v));
    if (hit) return hit;
  }
  return opts[fuzzyIndex(opts.map(t), cands[0] ?? '')] ?? null;
}

async function waitOptions(ms = 1200): Promise<HTMLElement[]> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const o = openOptions();
    if (o.length) return o;
    await sleep(60);
  }
  return [];
}

/** Scroll a long list down a page at a time until one of the candidates shows up. */
async function findByScrolling(first: HTMLElement[], cands: string[]): Promise<HTMLElement | null> {
  let opts = first;
  const box = (first[0]?.closest('[role="listbox"], [role="menu"], ul') ?? first[0]?.parentElement) as HTMLElement | null;
  for (let i = 0; i < 40; i++) {
    const hit = choose(opts, cands.slice(0, 1).concat(cands.slice(1)));
    if (hit) return hit;
    if (!box || box.scrollTop + box.clientHeight >= box.scrollHeight - 2) break;
    box.scrollTop += Math.max(60, box.clientHeight - 20);
    await sleep(50);
    opts = openOptions();
  }
  return null;
}

async function pick(el: HTMLElement, cands: string[]): Promise<boolean> {
  const value = cands[0] ?? '';
  const input = el instanceof HTMLInputElement ? el : el.querySelector<HTMLInputElement>('input');
  click(el);
  if (input) {
    input.focus({ preventScroll: true });
    setNativeValue(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  let opts = await waitOptions();
  if (!opts.length && input) {
    // Some widgets list options only after a short search; retry with the first word.
    setNativeValue(input, value.split(/\s+/)[0] ?? value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    opts = await waitOptions(900);
  }
  const hit = choose(opts, cands) ?? (await findByScrolling(opts, cands));
  if (!hit) {
    if (input) {
      setNativeValue(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return false;
  }
  hit.scrollIntoView({ block: 'nearest' });
  click(hit);
  await sleep(120);
  return true;
}

// ---------- month and year pickers in Experience / Education rows ----------

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
type Part = 'month' | 'year';
type When = 'start' | 'end';
type Sec = 'experience' | 'education';

const shown = (el: HTMLElement) =>
  el instanceof HTMLSelectElement ? el.selectedOptions[0]?.text ?? '' : el instanceof HTMLInputElement ? el.placeholder : el.textContent ?? '';

function datePart(el: HTMLElement): Part | null {
  const own = `${el.getAttribute('aria-label') ?? ''} ${shown(el)} ${el instanceof HTMLSelectElement ? el.options[0]?.text ?? '' : ''}`.toLowerCase();
  if (/\bmonth\b/.test(own)) return 'month';
  if (/\byear\b/.test(own)) return 'year';
  return null;
}

function dateWhen(el: HTMLElement): When | null {
  let p = el.parentElement;
  for (let i = 0; i < 7 && p; i++, p = p.parentElement) {
    const t = (p.textContent ?? '').toLowerCase();
    const s = /start date|from date|\bfrom\b/.test(t);
    const e = /end date|to date|\bto\b/.test(t);
    if (s && !e) return 'start';
    if (e && !s) return 'end';
    if (s && e) return null;
  }
  return null;
}

/** The last section heading above the element, in document order. */
function dateSection(el: HTMLElement): Sec | null {
  let found: Sec | null = null;
  for (const h of Array.from(document.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, legend, [role="heading"]'))) {
    if (!(h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
    const t = h.textContent ?? '';
    if (/experience|employment|work history/i.test(t)) found = 'experience';
    else if (/education|academic|qualification/i.test(t)) found = 'education';
    else if (/certif|licen|skill|personal|address|contact/i.test(t)) found = null;
  }
  return found;
}

function dateCandidates(part: Part, raw: string): string[] {
  const m = /^(\d{4})(?:-(\d{1,2}))?/.exec(raw.trim());
  if (!m) return [];
  if (part === 'year') return [m[1]!];
  if (!m[2]) return [];
  const n = Number(m[2]);
  const name = MONTH_NAMES[n - 1];
  return name ? [name, name.slice(0, 3), String(n).padStart(2, '0'), String(n)] : [];
}

async function fillDates(p: Profile, skip: (el: HTMLElement) => boolean): Promise<HTMLElement[]> {
  const done: HTMLElement[] = [];
  const row: Record<Sec, number> = { experience: -1, education: -1 };
  const seen: Record<Sec, Set<string>> = { experience: new Set(), education: new Set() };
  const els = Array.from(document.querySelectorAll<HTMLElement>(SELECTOR)).filter(
    (e) => visible(e) && !e.closest('[id^="applyzen-"]') && !skip(e),
  );
  for (const el of els) {
    const part = datePart(el);
    const when = part ? dateWhen(el) : null;
    const sec = when ? dateSection(el) : null;
    if (!part || !when || !sec) continue;
    const key = `${when}-${part}`;
    if (row[sec] < 0 || seen[sec].has(key)) { row[sec]++; seen[sec].clear(); }
    seen[sec].add(key);
    const rec = p[sec][row[sec]];
    if (!rec) continue;
    if (when === 'end' && ('current' in rec ? rec.current : false)) continue;
    const cands = dateCandidates(part, rec[when]);
    if (!cands.length) continue;
    if (el instanceof HTMLSelectElement) {
      if (el.selectedIndex > 0 && el.value) continue;
      const v = cands.map(norm);
      const opt = Array.from(el.options).find((o) => v.includes(norm(o.text)) || v.includes(norm(o.value)));
      if (!opt) continue;
      el.value = opt.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      done.push(el);
    } else if (/^(select|choose|please|-+)|\.\.\.$|^(month|year)\b/i.test(shown(el).trim()) || !shown(el).trim()) {
      if (await pick(el, cands)) done.push(el);
    }
  }
  return done;
}

/** Fill unset custom dropdowns for country, state and degree. Returns the elements it filled. */
export async function fillCombos(p: Profile, skip: (el: HTMLElement) => boolean = () => false): Promise<HTMLElement[]> {
  const done: HTMLElement[] = await fillDates(p, skip);
  const els = Array.from(document.querySelectorAll<HTMLElement>(SELECTOR)).filter(
    (e) => visible(e) && !(e instanceof HTMLSelectElement) && !done.includes(e) && !e.closest('[id^="applyzen-"]') && !skip(e),
  );
  for (const el of els) {
    const label = labelOf(el);
    if (!isUnset(el, label)) continue;
    const m = matchField({ autocomplete: '', type: 'select', nameId: '', label });
    if (!m || !KEYS.includes(m.key)) continue;
    const value = valueFor(m.key, p);
    if (value && (await pick(el, [value]))) done.push(el);
  }
  return done;
}

export const isCombo = (el: Element) => el.matches(SELECTOR);
