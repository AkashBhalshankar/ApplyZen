import type { Education, Experience, Profile } from '../../shared/schema';
import { FillEl, labelText } from '../fields';
import { UndoRecord, fillElement, fuzzyIndex, norm } from '../filler';
import { FieldKey, matchField, sectionValue, valueFor } from '../matcher';

/**
 * Workday adds to the generic pass:
 *  - custom dropdowns (button[aria-haspopup=listbox] + role=option list)
 *  - repeating Work Experience / Education sections (adds rows, fills empty fields only)
 *  - month/year date widgets
 * It never touches passwords, file uploads, Next or Submit.
 * Selectors follow Workday's data-automation-id attributes and are best-effort: Workday tenants vary.
 */

export interface WorkdayHooks {
  onFill(el: HTMLElement, rec: UndoRecord | null, review: boolean): void;
}

export interface WorkdayResult {
  filled: number;
  review: number;
  notes: string[];
}

const AID = (id: string) => `[data-automation-id="${id}"]`;
const CHOICE_KEYS: FieldKey[] = ['needsSponsorship', 'willingToRelocate', 'workAuthorization'];
const DROPDOWN_KEYS: FieldKey[] = ['country', 'state', 'degree', ...CHOICE_KEYS];

export function isWorkday(): boolean {
  return (
    /(myworkdayjobs|myworkdaysite|workday)\.com$/i.test(location.hostname) ||
    !!document.querySelector(`${AID('jobPostingHeader')}, ${AID('bottom-navigation-footer')}, ${AID('applyFlowPage')}`)
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T>(fn: () => T | null | undefined | false, ms = 1500, step = 60): Promise<T | null> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await sleep(step);
  }
  return null;
}

function realClick(el: HTMLElement) {
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
    el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, composed: true, view: window }));
}

function pickByText(options: HTMLElement[], value: string): HTMLElement | null {
  const v = norm(value);
  if (!v) return null;
  const t = (o: HTMLElement) => norm(o.textContent ?? '');
  return (
    options.find((o) => t(o) === v) ??
    options.find((o) => t(o).startsWith(v)) ??
    options.find((o) => t(o).includes(v)) ??
    options[fuzzyIndex(options.map(t), value)] ??
    null
  );
}

// ---------- dropdowns ----------

function dropdownLabel(btn: HTMLElement): string {
  const field = btn.closest('[data-automation-id^="formField"]');
  return [
    field?.querySelector('label')?.textContent,
    btn.getAttribute('aria-label'),
    btn.getAttribute('data-automation-id'),
    field?.getAttribute('data-automation-id'),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

const isUnset = (btn: HTMLElement) => {
  const t = (btn.textContent ?? '').trim().toLowerCase();
  return !t || t === 'select one' || t.startsWith('select one');
};

async function pickFromDropdown(btn: HTMLElement, value: string): Promise<boolean> {
  realClick(btn);
  const list = await waitFor(() => {
    const l = document.querySelector<HTMLElement>('[role="listbox"]');
    return l && l.querySelectorAll('[role="option"]').length ? l : null;
  });
  if (!list) return false;
  const opt = pickByText(Array.from(list.querySelectorAll<HTMLElement>('[role="option"]')), value);
  if (!opt) {
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return false;
  }
  realClick(opt);
  await sleep(120);
  return true;
}

async function fillDropdowns(p: Profile, hooks: WorkdayHooks, out: WorkdayResult) {
  const buttons = Array.from(document.querySelectorAll<HTMLElement>('button[aria-haspopup="listbox"]')).filter(
    (b) => b.offsetParent !== null && isUnset(b),
  );
  for (const btn of buttons) {
    const label = dropdownLabel(btn);
    let value = '';
    let review = false;
    if (/phone device type/.test(label)) value = 'Mobile';
    else {
      const m = matchField({ autocomplete: '', type: 'select', nameId: '', label });
      if (!m || !DROPDOWN_KEYS.includes(m.key)) continue;
      value = valueFor(m.key, p);
      review = CHOICE_KEYS.includes(m.key); // high-impact answers: flag for a look
    }
    if (!value) continue;
    if (await pickFromDropdown(btn, value)) {
      out.filled++;
      if (review) out.review++;
      hooks.onFill(btn, null, review);
    }
  }
}

// ---------- repeating sections ----------

const groupsOf = (prefix: string): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-automation-id]')).filter((e) =>
    new RegExp(`^${prefix}-\\d+$`).test(e.getAttribute('data-automation-id') ?? ''),
  );

function inputIn(root: ParentNode, id: string): FillEl | null {
  const host = root.querySelector<HTMLElement>(AID(id));
  if (!host) return null;
  if (host.matches('input, textarea')) return host as FillEl;
  return host.querySelector<FillEl>('input, textarea');
}

function fillIfEmpty(el: FillEl | null, value: string, hooks: WorkdayHooks, out: WorkdayResult) {
  if (!el || !value || (el as HTMLInputElement).value) return;
  const rec = fillElement(el, value);
  if (rec) {
    out.filled++;
    hooks.onFill(el, rec, false);
  }
}

function fillDate(group: HTMLElement, field: string, ym: string, hooks: WorkdayHooks, out: WorkdayResult) {
  const m = /^(\d{4})-(\d{1,2})$/.exec(ym);
  if (!m) return;
  const box = group.querySelector<HTMLElement>(AID(field));
  if (!box) return;
  fillIfEmpty(inputIn(box, 'dateSectionMonth-input'), m[2]!.padStart(2, '0'), hooks, out);
  fillIfEmpty(inputIn(box, 'dateSectionYear-input'), m[1]!, hooks, out);
}

async function ensureRows(
  section: string,
  prefix: string,
  want: number,
  firstFilledId: string,
  out: WorkdayResult,
): Promise<HTMLElement[]> {
  let groups = groupsOf(prefix);
  const first = groups[0];
  if (first && inputIn(first, firstFilledId)?.value) {
    out.notes.push(`${section}: already filled, left alone.`);
    return [];
  }
  const root = document.querySelector<HTMLElement>(AID(`${section}Section`));
  const add = root?.querySelector<HTMLElement>(`${AID('add-button')}, button[aria-label^="Add"]`);
  for (let i = groups.length; i < Math.min(want, 5); i++) {
    if (!add) {
      if (!groups.length) out.notes.push(`${section}: could not find the Add button.`);
      break;
    }
    const before = groupsOf(prefix).length;
    realClick(add);
    if (!(await waitFor(() => groupsOf(prefix).length > before, 2000))) break;
    await sleep(150);
  }
  groups = groupsOf(prefix);
  return groups;
}

async function fillExperience(items: Experience[], hooks: WorkdayHooks, out: WorkdayResult) {
  if (!items.length) return;
  const groups = await ensureRows('workExperience', 'workExperience', items.length, 'jobTitle', out);
  groups.forEach((g, i) => {
    const e = items[i];
    if (!e) return;
    fillIfEmpty(inputIn(g, 'jobTitle'), e.title, hooks, out);
    fillIfEmpty(inputIn(g, 'company'), e.company, hooks, out);
    fillIfEmpty(inputIn(g, 'location'), e.location, hooks, out);
    fillIfEmpty(inputIn(g, 'description'), e.bullets.filter(Boolean).map((b) => `• ${b}`).join('\n'), hooks, out);
    const cur = g.querySelector<HTMLInputElement>(`input${AID('currentlyWorkHere')}`);
    if (cur && e.current && !cur.checked) {
      cur.click();
      out.filled++;
    }
    fillDate(g, 'formField-startDate', e.start, hooks, out);
    if (!e.current) fillDate(g, 'formField-endDate', e.end, hooks, out);
  });
}

async function fillEducation(items: Education[], hooks: WorkdayHooks, out: WorkdayResult) {
  if (!items.length) return;
  const groups = await ensureRows('education', 'education', items.length, 'school', out);
  groups.forEach((g, i) => {
    const e = items[i];
    if (!e) return;
    fillIfEmpty(inputIn(g, 'school'), e.school, hooks, out);
    fillIfEmpty(inputIn(g, 'fieldOfStudy'), e.field, hooks, out);
    fillIfEmpty(inputIn(g, 'gpa'), e.gpa, hooks, out);
    const years = Array.from(g.querySelectorAll<HTMLInputElement>(AID('dateSectionYear-input')));
    const last = years[years.length - 1];
    if (last && years.length >= 2) {
      fillIfEmpty(years[0]!, e.start, hooks, out);
      fillIfEmpty(last, e.end, hooks, out);
    } else fillIfEmpty(last ?? null, e.end, hooks, out);
  });
}

/**
 * Certifications rows. Workday tenants name these fields differently, so fields are matched by their label
 * inside each row. Row groups are "certifications-N".
 */
async function fillCertifications(p: Profile, hooks: WorkdayHooks, out: WorkdayResult) {
  if (!p.certifications.length) return;
  const root = document.querySelector<HTMLElement>(AID('certificationsSection'));
  if (!root) return;
  const groups = await ensureRows('certifications', 'certifications', p.certifications.length, 'certificationName', out);
  groups.forEach((g, i) => {
    for (const el of Array.from(g.querySelectorAll<FillEl>('input, textarea'))) {
      if (el.type === 'hidden' || el.type === 'checkbox' || el.type === 'radio') continue;
      fillIfEmpty(el, sectionValue('certifications', labelText(el), p, i), hooks, out);
    }
  });
}

/**
 * Skills is a type-to-search multi-select: type a skill, pick the matching option, repeat.
 * Skips skills already chosen and stops at 10 so a long profile does not take minutes.
 */
async function fillSkills(p: Profile, hooks: WorkdayHooks, out: WorkdayResult) {
  if (!p.skills.length) return;
  const root = document.querySelector<HTMLElement>(AID('skillsSection'));
  const box = root?.querySelector<HTMLInputElement>(`input${AID('searchBox')}, input[type="text"]`);
  if (!root || !box) return;
  let added = 0;
  for (const skill of p.skills.slice(0, 10)) {
    if (norm(root.textContent ?? '').includes(norm(skill))) continue;
    box.focus();
    if (!fillElement(box, skill)) continue;
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const opt = await waitFor(() => {
      const list = document.querySelector<HTMLElement>('[role="listbox"]');
      return list ? pickByText(Array.from(list.querySelectorAll<HTMLElement>('[role="option"]')), skill) : null;
    }, 1500);
    if (opt) {
      realClick(opt);
      added++;
      await sleep(150);
    }
    if (box.value) fillElement(box, '');
  }
  if (added) {
    out.filled += added;
    hooks.onFill(box, null, false);
  } else out.notes.push('Skills: found the box but no skill matched an option. Add them by hand.');
}

export async function runWorkday(p: Profile, hooks: WorkdayHooks): Promise<WorkdayResult> {
  const out: WorkdayResult = { filled: 0, review: 0, notes: [] };
  await fillDropdowns(p, hooks, out);
  await fillExperience(p.experience, hooks, out);
  await fillEducation(p.education, hooks, out);
  await fillCertifications(p, hooks, out);
  await fillSkills(p, hooks, out);
  return out;
}

/** Identifies the current wizard step so the caller can re-run when it changes. */
export function workdayStepKey(): string {
  const step = document.querySelector(AID('progressBarActiveStep'))?.textContent;
  return `${location.pathname}|${step ?? document.querySelector('h2')?.textContent ?? ''}`;
}
