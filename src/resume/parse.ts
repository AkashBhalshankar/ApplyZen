import type { Certification, Education, Experience, Profile, Project } from '../shared/schema';
import { profileSchema } from '../shared/schema';

/**
 * Resume text -> profile fields, no AI. Built for Jake's-Resume-style layouts:
 *   Title <gap> Dates / Company <gap> Location / bullets, Name | Tech <gap> Dates, School / Degree <gap> Dates.
 * Contact details, skills and summary are reliable. Experience, education and projects are best effort:
 * odd layouts can mis-split, so the user reviews the result and can use the AI parser for hard cases.
 */

const BULLET = /^[•∙·▪●◦*–—-]\s*/;
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const DATE = `(?:${MONTH}\\s+\\d{4}|\\d{1,2}/\\d{4}|\\d{4})`;
const RANGE = new RegExp(`(${DATE})\\s*(?:--|\\u2013|\\u2014|-|to)\\s*(${DATE}|present|current|now|ongoing|till date)`, 'i');
const TITLE_WORDS = /(engineer|developer|intern|analyst|manager|scientist|lead|consultant|associate|architect|designer|specialist|director|officer|researcher|trainee|programmer|administrator|assistant|executive)/i;
const DEGREE_WORDS = /(bachelor|master|b\.?\s?tech|m\.?\s?tech|b\.?\s?e\b|m\.?\s?e\b|b\.?\s?sc|m\.?\s?sc|b\.?\s?a\b|m\.?\s?a\b|b\.?\s?s\b|m\.?\s?s\b|mba|mca|bca|ph\.?\s?d|diploma|associate|certificate|high school|intermediate|hsc|ssc)/i;

type Section = 'summary' | 'skills' | 'experience' | 'education' | 'projects' | 'certifications' | 'other';
const HEADINGS: Array<[Section, RegExp]> = [
  ['summary', /^(professional\s+|career\s+)?(summary|profile|objective)$|^about( me)?$/i],
  ['skills', /^(technical\s+|key\s+)?skills?( (&|and) tools)?$|^core competenc(y|ies)$|^technologies$|^tools( (&|and) technologies)?$/i],
  ['experience', /^(work\s+|professional\s+|relevant\s+|industry\s+)?experience$|^employment( history)?$|^work history$/i],
  ['education', /^education( (&|and) training)?$|^academics?$|^academic (background|qualifications?)$/i],
  ['projects', /^((academic|personal|selected|key|notable)\s+)?projects?$/i],
  ['certifications', /^(licenses?\s*(&|and)\s*)?(certifications?|certificates?|courses?|licenses?)(\s*(&|and)\s*(licenses?|certifications?|courses?))?$/i],
  ['other', /^(achievements?|awards?|publications?|languages|interests|references|leadership|extracurriculars?|activities|volunteering|honou?rs)(\s+(&|and)\s+\w+)?$/i],
];

function headingOf(line: string): Section | null {
  const t = line.trim().replace(/:$/, '');
  if (!t || t.length > 40) return null;
  for (const [s, re] of HEADINGS) if (re.test(t)) return s;
  return null;
}

function splitSections(lines: string[]): { head: string[]; sections: Map<Section, string[]> } {
  const head: string[] = [];
  const sections = new Map<Section, string[]>();
  let cur: Section | null = null;
  for (const l of lines) {
    const h = headingOf(l);
    if (h) {
      cur = h;
      if (!sections.has(h)) sections.set(h, []);
      continue;
    }
    if (!cur) head.push(l);
    else if (l.trim()) sections.get(cur)!.push(l);
  }
  return { head, sections };
}

const MONTH_NUM: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };

function ym(d: string): string {
  const t = d.trim();
  const m = new RegExp(`^(${MONTH})\\s+(\\d{4})$`, 'i').exec(t);
  if (m) return `${m[2]}-${MONTH_NUM[m[1]!.slice(0, 3).toLowerCase()]}`;
  const n = /^(\d{1,2})\/(\d{4})$/.exec(t);
  if (n) return `${n[2]}-${n[1]!.padStart(2, '0')}`;
  return t;
}
const isNow = (s: string) => /present|current|now|ongoing|till date/i.test(s);

/** Split a line into [left, right] at a tab or a run of 3+ spaces. */
function cols(line: string): [string, string] {
  const parts = line.trim().split(/\t+|\s{3,}/).map((p) => p.trim()).filter(Boolean);
  return [parts[0] ?? '', parts.slice(1).join(' ')];
}

const cleanEdge = (s: string) => s.replace(/[\s|,–—-]+$/g, '').replace(/^[\s|,–—-]+/g, '').trim();

function parseExperience(lines: string[]): Experience[] {
  const out: Experience[] = [];
  let cur: Experience | null = null;
  let needCompany = false;
  let inBullets = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = BULLET.test(line);
    const range = bullet ? null : RANGE.exec(line);
    if (range) {
      const left = cleanEdge(line.slice(0, range.index).replace(/\t+/g, ' '));
      cur = { company: '', title: left, location: '', start: ym(range[1]!), end: isNow(range[2]!) ? '' : ym(range[2]!), current: isNow(range[2]!), bullets: [] };
      out.push(cur);
      needCompany = true;
      inBullets = false;
      continue;
    }
    if (!cur) continue;
    if (bullet) {
      cur.bullets.push(line.replace(BULLET, '').trim());
      inBullets = true;
      needCompany = false;
    } else if (needCompany) {
      const [l, r] = cols(line);
      cur.company = l;
      cur.location = r;
      needCompany = false;
    } else if (inBullets && cur.bullets.length) {
      cur.bullets[cur.bullets.length - 1] += ` ${line}`; // wrapped bullet
    }
  }
  // Jake puts the title first; some layouts put the company first. Swap when it is clearly reversed.
  for (const e of out)
    if (e.company && !TITLE_WORDS.test(e.title) && TITLE_WORDS.test(e.company)) [e.title, e.company] = [e.company, e.title];
  return out.filter((e) => e.title || e.company);
}

function parseEducation(lines: string[]): Education[] {
  const out: Education[] = [];
  let pending: [string, string] | null = null;
  let last: Education | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || BULLET.test(line)) continue;
    const range = RANGE.exec(line);
    if (range) {
      const left = cleanEdge(line.slice(0, range.index).replace(/\t+/g, ' '));
      const e: Education = { school: '', location: '', degree: '', field: '', start: range[1]!.trim(), end: isNow(range[2]!) ? '' : range[2]!.trim(), gpa: '' };
      const gpa = /(?:c?gpa)[:\s]*([\d.]+(?:\s*\/\s*\d+)?)/i.exec(left);
      if (gpa) e.gpa = gpa[1]!.replace(/\s+/g, '');
      const deg = left.replace(/[;,(]?\s*(?:c?gpa)[:\s]*[\d.]+(?:\s*\/\s*\d+)?\)?/i, '').trim();
      if (DEGREE_WORDS.test(deg) || pending) {
        const [d, f] = deg.split(/\s+in\s+/i);
        e.degree = (d ?? '').trim();
        e.field = (f ?? '').trim();
        if (pending) [e.school, e.location] = pending;
      } else {
        e.school = deg; // school line carries the dates, degree follows
      }
      out.push(e);
      last = e;
      pending = null;
      continue;
    }
    const gpa = /(?:c?gpa)[:\s]*([\d.]+)/i.exec(line);
    if (gpa && last && !last.gpa) {
      last.gpa = gpa[1]!;
      continue;
    }
    if (last && !last.degree && DEGREE_WORDS.test(line)) {
      const [d, f] = cols(line)[0].split(/\s+in\s+/i);
      last.degree = (d ?? '').trim();
      last.field = (f ?? '').trim();
      continue;
    }
    pending = cols(line);
  }
  return out.filter((e) => e.school || e.degree);
}

/** One certification per line: "AWS Solutions Architect - Amazon, 2023". Bullets and trailing years are stripped. */
function parseCertifications(lines: string[]): Certification[] {
  const out: Certification[] = [];
  for (const raw of lines) {
    const line = raw.replace(BULLET, '').trim();
    if (!line || line.length > 140) continue;
    const date = /\b((?:19|20)\d{2})(?:[-/](\d{1,2}))?\b/.exec(line);
    const rest = line.replace(/[(\[]?\b(?:19|20)\d{2}(?:[-/]\d{1,2})?\b[)\]]?/g, '').replace(/[,;|\s-]+$/g, '').trim();
    const [name, ...issuer] = rest.split(/\s+[-\u2013\u2014|]\s+|,\s+(?=[A-Z])|\s+by\s+|\s+from\s+/i).map((x) => x.trim()).filter(Boolean);
    if (!name || name.length < 3) continue;
    out.push({ name, issuer: issuer.join(', '), date: date ? (date[2] ? `${date[1]}-${date[2].padStart(2, '0')}` : date[1]!) : '', link: '' });
  }
  return out;
}

function parseProjects(lines: string[]): Project[] {
  const out: Project[] = [];
  let cur: Project | null = null;
  let inBullets = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (BULLET.test(line)) {
      if (cur) {
        cur.bullets.push(line.replace(BULLET, '').trim());
        inBullets = true;
      }
      continue;
    }
    const range = RANGE.exec(line);
    const isHeader = !!range || line.includes('|') || !cur || !inBullets;
    if (!isHeader) {
      if (cur && cur.bullets.length) cur.bullets[cur.bullets.length - 1] += ` ${line}`;
      continue;
    }
    const left = range ? line.slice(0, range.index).replace(/\t+/g, ' ') : cols(line)[0];
    const [name, ...tech] = left.split('|').map((p) => p.trim());
    cur = {
      name: cleanEdge(name ?? ''), tech: cleanEdge(tech.join(' | ')), link: '',
      start: range ? ym(range[1]!) : '', end: range ? (isNow(range[2]!) ? '' : ym(range[2]!)) : '', bullets: [],
    };
    out.push(cur);
    inBullets = false;
  }
  return out.filter((p) => p.name);
}

function parseSkills(lines: string[]): string[] {
  // A new group starts at a "Label: items" line. Other lines are word-wrapped continuations of the group above.
  const groups: string[] = [];
  for (const l of lines) {
    const t = l.trim();
    if (!t) continue;
    if (!groups.length || /^[\w &/+#-]{2,30}:\s/.test(t)) groups.push(t);
    else groups[groups.length - 1] += ` ${t}`;
  }
  const skills = groups
    .flatMap((g) => g.replace(/^[\w &/+#-]{2,30}:\s*/, '').split(/[,|;•·]|\s{3,}|	/))
    .map((s) => s.replace(/^[-•*\s]+|[.\s]+$/g, '').trim())
    .filter((s) => s.length >= 2 && s.length <= 40 && s.split(' ').length <= 4);
  return [...new Set(skills)].slice(0, 80);
}

function parseLocation(head: string[], out: Partial<Profile>) {
  for (const seg of head.join(' | ').split('|').map((s) => s.trim())) {
    if (!seg || /@|https?:|www\.|linkedin|github|\d{5,}/i.test(seg)) continue;
    const parts = seg.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2 || parts.length > 3 || !parts.every((p) => /^[\p{L} .'-]{2,30}$/u.test(p))) continue;
    out.city = parts[0];
    if (parts.length === 3) {
      out.state = parts[1];
      out.country = parts[2];
    } else if (/india|usa|united states|u\.s\.|uk|united kingdom|canada|germany|australia|singapore|uae|france|netherlands/i.test(parts[1]!)) out.country = parts[1];
    else out.state = parts[1];
    return;
  }
}

export function parseResumeText(text: string): Partial<Profile> {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/[  ]+$/g, ''));
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  const { head, sections } = splitSections(lines);
  const out: Partial<Profile> = {};

  const email = text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0];
  if (email) out.email = email;
  const phone = text.match(/(?<!\w)(\+?\d[\d\s().-]{8,}\d)(?!\w)/)?.[1]?.trim();
  if (phone && phone.replace(/\D/g, '').length >= 10) out.phone = phone;
  const linkedin = text.match(/(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/[\w%-]+\/?/i)?.[0];
  if (linkedin) out.linkedin = linkedin;
  const github = text.match(/(?:https?:\/\/)?github\.com\/[\w-]+\/?/i)?.[0];
  if (github) out.github = github;
  const site = [...text.matchAll(/https?:\/\/[^\s)|,]+/gi)].map((m) => m[0]).find((u) => !/linkedin\.com|github\.com/i.test(u))
    ?? text.match(/(?<![\w@/.])(?:[a-z0-9-]+\.)+(?:com|dev|io|me|in|org|net|ai)(?:\/[^\s|,]*)?/i)?.[0];
  if (site && site !== email?.split('@')[1] && !/linkedin|github/i.test(site)) out.website = /^https?:/i.test(site) ? site : `https://${site}`;

  const nameLine = nonEmpty.slice(0, 4).find((l) => /^[\p{L}][\p{L}.'’ -]{1,48}$/u.test(l) && l.split(' ').length <= 4 && !headingOf(l));
  if (nameLine) {
    const parts = nameLine.split(' ');
    out.firstName = parts[0]!;
    out.lastName = parts.slice(1).join(' ');
  }
  parseLocation(head.filter((l) => l.trim() && l.trim() !== nameLine), out);

  const skills = parseSkills(sections.get('skills') ?? []);
  if (skills.length) out.skills = skills;

  const summary = (sections.get('summary') ?? []).join(' ').replace(/\s+/g, ' ').trim();
  if (summary.length >= 30) {
    out.summary = summary.slice(0, 900);
    const yrs = /(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)/i.exec(summary);
    if (yrs) out.yearsExperience = yrs[1]!;
  }

  const exp = parseExperience(sections.get('experience') ?? []);
  if (exp.length) out.experience = exp;
  const edu = parseEducation(sections.get('education') ?? []);
  if (edu.length) out.education = edu;
  const proj = parseProjects(sections.get('projects') ?? []);
  if (proj.length) out.projects = proj;
  const certs = parseCertifications(sections.get('certifications') ?? []);
  if (certs.length) out.certifications = certs;
  return out;
}

/** Fill only what is empty. Lists are appended or kept: never overwrite what the user wrote. */
export function mergeParsed(p: Profile, parsed: Partial<Profile>): { profile: Profile; changed: string[] } {
  const next: Profile = { ...p };
  const changed: string[] = [];
  const strKeys = Object.keys(profileSchema.shape).filter(
    (k) => typeof (p as Record<string, unknown>)[k] === 'string',
  ) as Array<keyof Profile & string>;

  for (const k of strKeys) {
    const v = (parsed as Record<string, unknown>)[k];
    if (typeof v === 'string' && v.trim() && !String((p as Record<string, unknown>)[k] ?? '').trim()) {
      (next as Record<string, unknown>)[k] = v.trim();
      changed.push(k);
    }
  }
  if (parsed.skills?.length) {
    const have = new Set(p.skills.map((s) => s.toLowerCase()));
    const add = parsed.skills.filter((s) => !have.has(s.toLowerCase()));
    if (add.length) {
      next.skills = [...p.skills, ...add];
      changed.push(`skills (+${add.length})`);
    }
  }
  for (const k of ['experience', 'education', 'projects', 'certifications'] as const) {
    const incoming = parsed[k] as unknown[] | undefined;
    if (!(p[k] as unknown[]).length && incoming?.length) {
      (next as Record<string, unknown>)[k] = incoming;
      changed.push(`${k} (${incoming.length})`);
    }
  }
  return { profile: next, changed };
}
