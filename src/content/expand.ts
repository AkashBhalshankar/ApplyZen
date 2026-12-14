import type { Profile } from '../shared/schema';
import { Section, collectFields, deepQueryAll, sectionMap } from './fields';

const WORDS: Record<Section, RegExp> = {
  experience: /experience|employment|work history|job|position/i,
  education: /education|school|degree|university|qualification/i,
  certifications: /certif|licen[sc]e/i,
};

const textOf = (el: Element) =>
  `${el.getAttribute('aria-label') ?? ''} ${el.textContent ?? ''} ${el.shadowRoot?.textContent ?? ''}`.replace(/\s+/g, ' ').trim();

/** The "Add experience" / "Add education" button. Only ever an add button, never Next or Submit. */
function findAddButton(section: Section): HTMLElement | null {
  const cands = deepQueryAll<HTMLElement>('button, [role="button"], spl-button, oc-button, a[role="button"]');
  for (const c of cands) {
    if (c.closest('#applyzen-root')) continue;
    const t = textOf(c).toLowerCase();
    if (t.length > 80 || !/^\+?\s*(add|\+)\b|\badd\b.*\b(entry|another|new)\b|^add\b/.test(t) && !/\badd\b/.test(t)) continue;
    if (/submit|next|continue|apply/.test(t)) continue;
    // The label may be only "Add": then the section heading must be in the same block.
    const named = WORDS[section].test(t);
    const inBlock = !named && WORDS[section].test((c.closest('[data-test], section, fieldset, form > div') as HTMLElement | null)?.getAttribute('data-test') ?? '');
    if (!named && !inBlock) continue;
    // Prefer the real inner <button> so the click lands on it.
    const inner = c.shadowRoot?.querySelector('button') ?? c.querySelector('button');
    return (inner as HTMLElement | null) ?? c;
  }
  return null;
}

const clicked = new WeakSet<HTMLElement>();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** If the profile has a job or school but the form shows no fields for it, click Add and wait for the fields. */
export async function expandSections(profile: Profile): Promise<string[]> {
  const notes: string[] = [];
  const need: Section[] = [];
  if (profile.experience.length) need.push('experience');
  if (profile.education.length) need.push('education');
  if (profile.certifications.length) need.push('certifications');
  for (const section of need) {
    const fields = collectFields();
    if ([...sectionMap(fields).values()].includes(section)) continue;
    const btn = findAddButton(section);
    if (!btn || clicked.has(btn)) continue;
    clicked.add(btn);
    const before = collectFields().length;
    btn.click();
    for (let i = 0; i < 8 && collectFields().length <= before; i++) await wait(250);
    notes.push(`Clicked Add for ${section}.`);
  }
  return notes;
}
