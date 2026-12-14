import type { Signals } from './matcher';

export type FillEl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'password', 'search', 'file']);

export function isVisible(el: HTMLElement): boolean {
  if (el.closest('[hidden], [aria-hidden="true"]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  return getComputedStyle(el).visibility !== 'hidden';
}

/** querySelectorAll that also walks open shadow roots (SmartRecruiters and other web-component forms). */
export function deepQueryAll<T extends Element>(sel: string, root: ParentNode = document): T[] {
  const out: T[] = Array.from(root.querySelectorAll<T>(sel));
  // Walk the live list instead of copying every element of a large page into an array.
  const everything = root.querySelectorAll('*');
  for (let i = 0; i < everything.length; i++) {
    const host = everything[i]!;
    if (host.shadowRoot && host.id !== 'applyzen-root') for (const el of deepQueryAll<T>(sel, host.shadowRoot)) out.push(el);
  }
  return out;
}

const shadowHost = (el: Element): Element | null => {
  const r = el.getRootNode();
  return r instanceof ShadowRoot ? r.host : null;
};

export function collectFields(root: ParentNode = document): FillEl[] {
  const all = deepQueryAll<FillEl>('input, textarea, select', root);
  return all.filter((el) => {
    if (el.disabled || (el as HTMLInputElement).readOnly) return false;
    if (el instanceof HTMLInputElement && SKIP_TYPES.has(el.type)) return false;
    if (el.closest('#applyzen-root')) return false;
    return isVisible(el);
  });
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Real label text: has letters, is not a counter like "0 / 200", and is short enough to be a label. */
const looksLikeLabel = (t: string) => /[a-z]{3}/i.test(t) && !/^\d+\s*\/\s*\d+$/.test(t) && t.length >= 4 && t.length < 300;

/** Text of the smallest ancestor that holds only this one form field: its question, without counters or "*". */
function containerLabel(el: Element): string {
  let node: Element | null = el;
  for (let depth = 0; node && depth < 8; depth++) {
    node = node.parentElement ?? shadowHost(node);
    if (!node) break;
    // Cheap light-DOM count first: most ancestors already hold several fields, so skip the shadow walk.
    if (node.querySelectorAll('input, textarea, select').length > 1 || deepQueryAll('input, textarea, select', node).length > 1) return '';
    const raw = node.textContent + ' ' + (node.shadowRoot?.textContent ?? '');
    const t = clean(raw).replace(/\d+\s*\/\s*\d+/g, '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
    if (looksLikeLabel(t)) return t;
  }
  return '';
}

/** Nearest text before an element: previous siblings first, then up the tree and out of shadow roots. */
function nearbyLabel(start: Element): string {
  let node: Element | null = start;
  for (let depth = 0; node && depth < 8; depth++) {
    // A label rendered inside this component's own shadow root.
    const own = node.shadowRoot?.querySelector('label, legend, [class*="label" i]');
    const ownText = own ? clean(own.textContent) : '';
    if (looksLikeLabel(ownText)) return ownText;
    // Slotted into a parent component: look before the slot in that parent's shadow tree.
    for (let prev = node.assignedSlot?.previousElementSibling ?? null; prev; prev = prev.previousElementSibling) {
      const t = clean(prev.textContent);
      if (looksLikeLabel(t)) return t;
    }
    for (let prev = node.previousElementSibling; prev; prev = prev.previousElementSibling) {
      const t = clean(prev.textContent);
      if (looksLikeLabel(t)) return t;
    }
    node = node.parentElement ?? shadowHost(node);
  }
  return '';
}

/**
 * Labels and signals are found by climbing the DOM, which is the slowest part of matching.
 * Cache them for one scan (and never longer than 2 seconds, in case a scan start is missed).
 */
let scanId = 0;
export function newScan(): void { scanId++; }
const memo = <T,>(compute: (el: FillEl) => T) => {
  const cache = new WeakMap<Element, { id: number; at: number; v: T }>();
  return (el: FillEl): T => {
    const hit = cache.get(el);
    if (hit && hit.id === scanId && Date.now() - hit.at < 2000) return hit.v;
    const v = compute(el);
    cache.set(el, { id: scanId, at: Date.now(), v });
    return v;
  };
};

const computeLabel = (el: FillEl): string => labelTextUncached(el);
export const labelText = memo(computeLabel);

function labelTextUncached(el: FillEl): string {
  const parts: string[] = [];
  if (el.id) {
    const l = (el.getRootNode() as Document | ShadowRoot).querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (l) parts.push(clean(l.textContent));
  }
  const wrap = el.closest('label');
  if (wrap) parts.push(clean(wrap.textContent));
  const aria = el.getAttribute('aria-label');
  if (aria) parts.push(clean(aria));
  const by = el.getAttribute('aria-labelledby');
  if (by)
    by.split(/\s+/).forEach((id) => {
      const n = document.getElementById(id);
      if (n) parts.push(clean(n.textContent));
    });
  if ('placeholder' in el && el.placeholder) parts.push(clean(el.placeholder));
  // A label that is only a required marker ("*") is no label: drop it so the fallbacks run.
  for (let i = parts.length - 1; i >= 0; i--) if (!/[a-z]{2}/i.test(parts[i]!)) parts.splice(i, 1);
  if (!parts.length) {
    const own = containerLabel(el);
    if (own) parts.push(own);
  }
  if (!parts.length) {
    // Inside a web component: the label is an attribute on the host, or text just before it.
    const host = shadowHost(el);
    if (host) {
      const attr = host.getAttribute('label') || host.getAttribute('aria-label') || host.getAttribute('placeholder');
      if (attr) parts.push(clean(attr));
      else {
        const t = nearbyLabel(host);
        if (t) parts.push(t);
      }
    }
    if (!parts.length) {
      const t = nearbyLabel(el);
      if (t) parts.push(t);
    }
  }
  if (!parts.length) {
    // Fall back to the nearest preceding text in the field's container (fieldset legend, label div).
    const group = el.closest('fieldset, [role="group"], [role="radiogroup"]');
    const legend = group?.querySelector('legend');
    if (legend) parts.push(clean(legend.textContent));
    else {
      const prev = el.parentElement?.previousElementSibling ?? el.previousElementSibling;
      if (prev && clean(prev.textContent).length < 200) parts.push(clean(prev.textContent));
    }
  }
  return parts.join(' ').toLowerCase();
}

export function signalsOf(el: FillEl): Signals {
  const type = el instanceof HTMLInputElement ? el.type : el.tagName.toLowerCase();
  return {
    autocomplete: (el.getAttribute('autocomplete') ?? '').toLowerCase(),
    type,
    nameId: [el.getAttribute('name'), el.id, el.getAttribute('data-automation-id'), el.getAttribute('data-qa')]
      .filter(Boolean)
      .join(' ')
      .toLowerCase() + ' ' + (shadowHost(el)?.getAttribute('name') ?? ''),
    label: labelText(el),
  };
}

/** Human-readable question text (original case) for open-ended fields. */
export function questionText(el: FillEl): string {
  const raw = labelText(el);
  return raw.replace(/\*/g, '').replace(/\s+/g, ' ').trim();
}

export type Section = 'experience' | 'education' | 'certifications';

const SECTION_TITLES: Record<string, Section> = {
  experience: 'experience', 'work experience': 'experience', 'employment history': 'experience',
  'professional experience': 'experience', 'work history': 'experience', education: 'education',
  certifications: 'certifications', certification: 'certifications', certificates: 'certifications', certificate: 'certifications',
  'licenses & certifications': 'certifications', 'licenses and certifications': 'certifications', 'certifications & licenses': 'certifications', 'certifications and licenses': 'certifications',
};

/** Which form section (Experience / Education) each field sits under, by document order, across shadow roots. */
export function sectionMap(fields: FillEl[]): Map<FillEl, Section> {
  const set = new Set<Element>(fields);
  const out = new Map<FillEl, Section>();
  let current: Section | null = null;
  const walk = (root: ParentNode) => {
    for (const n of Array.from(root.children)) {
      if (n.id === 'applyzen-root') continue;
      if (set.has(n)) {
        if (current) out.set(n as FillEl, current);
      } else {
        // A heading is an element whose own text (or its shadow root's text) is exactly a section title.
        const own = Array.from(n.childNodes).filter((c) => c.nodeType === Node.TEXT_NODE).map((c) => c.textContent).join(' ');
        const shadow = n.shadowRoot && !n.shadowRoot.querySelector('input, textarea, select') ? n.shadowRoot.textContent : '';
        const leaf = !n.children.length ? n.textContent : '';
        for (const raw of [own, shadow, leaf]) {
          const t = clean(raw).toLowerCase().replace(/[*:()]/g, '').replace(/optional/g, '').trim();
          if (t in SECTION_TITLES) current = SECTION_TITLES[t]!;
        }
      }
      if (n.shadowRoot) walk(n.shadowRoot);
      walk(n);
    }
  };
  walk(document.body);
  return out;
}
