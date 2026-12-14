import type { Profile } from '../shared/schema';

export interface Masker {
  mask(text: string): string;
  unmask(text: string): string;
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Replace PII with stable placeholders before text leaves the browser, restore it in replies. */
export function createMasker(p: Profile): Masker {
  const map = new Map<string, string>(); // placeholder -> original
  const rev = new Map<string, string>(); // lowercase original -> placeholder
  const counters: Record<string, number> = {};

  const ph = (kind: string, original: string) => {
    const k = original.toLowerCase();
    const hit = rev.get(k);
    if (hit) return hit;
    counters[kind] = (counters[kind] ?? 0) + 1;
    const tag = `[${kind}_${counters[kind]}]`;
    map.set(tag, original);
    rev.set(k, tag);
    return tag;
  };

  const known: Array<[string, string]> = [];
  const add = (kind: string, v: string | undefined) => {
    const t = (v ?? '').trim();
    if (t.length >= 2) known.push([kind, t]);
  };
  add('NAME', `${p.firstName} ${p.lastName}`);
  add('NAME', p.firstName);
  add('NAME', p.lastName);
  add('EMAIL', p.email);
  add('PHONE', p.phone);
  add('ADDRESS', p.address);
  add('CITY', p.city);
  add('LINK', p.linkedin);
  add('LINK', p.github);
  add('LINK', p.website);
  p.experience.forEach((e) => add('COMPANY', e.company));
  p.education.forEach((e) => add('SCHOOL', e.school));
  known.sort((a, b) => b[1].length - a[1].length); // longest first

  return {
    mask(text) {
      let out = text;
      for (const [kind, v] of known) out = out.replace(new RegExp(escRe(v), 'gi'), () => ph(kind, v));
      out = out
        .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, (m) => ph('EMAIL', m))
        .replace(/https?:\/\/[^\s)]+/g, (m) => ph('LINK', m))
        .replace(/(?<!\w)\+?\d[\d\s().-]{8,}\d/g, (m) => ph('PHONE', m));
      return out;
    },
    unmask(text) {
      return text.replace(/\[?([A-Z]+_\d+)\]?/g, (m, id) => map.get(`[${id}]`) ?? m);
    },
  };
}
