import type { Profile } from '../shared/schema';
import { ALIASES, SKILLS } from './lexicon';

export type Section = 'required' | 'preferred' | 'other';
export type Evidence = 'experience' | 'summary' | 'skills';

export interface Keyword {
  term: string; // lowercase canonical
  display: string;
  weight: number;
  section: Section;
  count: number;
  lexicon: boolean;
}
export interface Matched extends Keyword {
  evidence: Evidence;
}
export interface Check {
  label: string;
  status: 'ok' | 'gap' | 'info';
  detail: string;
}
export interface AtsResult {
  score: number;
  label: 'Low' | 'Fair' | 'Good' | 'Strong';
  keywordScore: number; // 0..1
  titleScore: number | null; // 0..1
  matched: Matched[];
  missing: Keyword[];
  checks: Check[];
  jdTitle: string;
}

const KEYWORD_SHARE = 0.85;
const SKILLS_ONLY_CREDIT = 0.85; // listed in Skills but never shown in experience

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// Term-boundary regex. Letters, digits, + and # count as word characters so "java" never matches "javascript".
const termRe = (forms: string[]) =>
  new RegExp(`(?<![a-z0-9+#])(?:${forms.map((f) => esc(f.toLowerCase())).join('|')})(?![a-z0-9+#])`, 'g');

interface Entry {
  term: string;
  display: string;
  re: RegExp;
}
let ENTRIES: Entry[] | null = null;
const entries = (): Entry[] =>
  (ENTRIES ??= SKILLS.map((display) => {
    const term = display.toLowerCase();
    return { term, display, re: termRe([term, ...(ALIASES[term] ?? [])]) };
  }));

const HEADINGS: Array<[Section, RegExp]> = [
  ['preferred', /(preferred|nice to have|bonus|good to have|a plus|desired|extra credit)/i],
  ['required', /(requirement|qualification|must have|you('| wi)ll need|looking for|you have|minimum|who you are|what you bring|skills?\s*(and|&)\s*experience)/i],
  ['other', /(responsibilit|you('| wi)ll do|about (the|us|you)|benefits|perks|overview|company|why join)/i],
];

function headingOf(line: string): Section | null {
  const t = line.trim();
  if (t.length === 0 || t.length > 60 || /[.!?]$/.test(t)) return null;
  for (const [s, re] of HEADINGS) if (re.test(t)) return s;
  return null;
}

const CUE =
  /(?:experience (?:with|in|of)|proficien(?:t|cy) (?:in|with)|knowledge of|familiar(?:ity)? with|expertise in|skilled in|understanding of|hands-on (?:experience )?(?:with|in)|exposure to)\s+([^.;\n]{3,140})/gi;

const EDGE_STOP = new Set(['a', 'an', 'the', 'of', 'in', 'with', 'to', 'and', 'or', 'using', 'such', 'as', 'like', 'any', 'strong', 'good', 'solid', 'working', 'deep', 'basic', 'excellent', 'proven', 'related', 'relevant', 'various', 'other', 'etc', 'including', 'e.g', 'ie', 'our', 'your', 'their', 'both', 'at', 'least', 'more', 'years', 'year']);
const NOISE = new Set(['team', 'teams', 'work', 'ability', 'skills', 'skill', 'experience', 'environment', 'role', 'company', 'candidate', 'plus', 'fast', 'paced', 'preferred', 'required', 'degree', 'bachelor', 'master', 'bachelors', 'masters', 'phd', 'field', 'job', 'position', 'opportunity', 'business', 'people', 'tools', 'technologies', 'technology', 'concepts', 'principles', 'practices', 'best']);

function candidatePhrases(line: string): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(CUE)) {
    for (const raw of (m[1] ?? '').split(/,|\band\b|\bor\b|\/|;|\(|\)|:|•/i)) {
      const words = raw.toLowerCase().replace(/[^a-z0-9+#.\- ]/g, ' ').split(/\s+/).filter(Boolean);
      while (words.length && EDGE_STOP.has(words[0]!)) words.shift();
      while (words.length && EDGE_STOP.has(words[words.length - 1]!)) words.pop();
      if (!words.length || words.length > 4) continue;
      if (words.some((w) => NOISE.has(w))) continue;
      const phrase = words.join(' ');
      if (phrase.length < 3 || /^\d/.test(phrase)) continue;
      out.push(phrase);
    }
  }
  return out;
}

/** A phrase that already contains a lexicon skill is counted under that skill, not as a new keyword. */
function coveredByLexicon(phrase: string, lex: Entry[]): boolean {
  return lex.some((e) => [...phrase.matchAll(e.re)].length > 0);
}

const SECTION_MULT: Record<Section, number> = { required: 1.5, other: 1, preferred: 0.5 };

export function extractKeywords(jd: string): Keyword[] {
  const lines = jd.split(/\n+/);
  let section: Section = 'other';
  interface Acc { display: string; lexicon: boolean; counts: Record<Section, number> }
  const acc = new Map<string, Acc>();
  const bump = (term: string, display: string, lexicon: boolean, sec: Section, n = 1) => {
    const a = acc.get(term) ?? { display, lexicon, counts: { required: 0, preferred: 0, other: 0 } };
    a.counts[sec] += n;
    acc.set(term, a);
  };

  const lex = entries();
  for (const line of lines) {
    const h = headingOf(line);
    if (h) {
      section = h;
      continue;
    }
    const low = line.toLowerCase();
    for (const e of lex) {
      e.re.lastIndex = 0;
      const n = [...low.matchAll(e.re)].length;
      if (n) bump(e.term, e.display, true, section, n);
    }
    for (const p of candidatePhrases(line)) {
      if (!coveredByLexicon(p, lex)) bump(p, p, false, section);
    }
  }

  const out: Keyword[] = [];
  for (const [term, a] of acc) {
    const c = a.counts;
    const count = c.required + c.preferred + c.other;
    const section: Section = c.required ? 'required' : c.other ? 'other' : 'preferred';
    if (!a.lexicon && count < 2 && section !== 'required') continue; // drop one-off noisy phrases
    const base = a.lexicon ? 1 : 0.6;
    const weight = base * SECTION_MULT[section] * (1 + 0.25 * Math.min(count - 1, 3));
    out.push({ term, display: a.display, weight, section, count, lexicon: a.lexicon });
  }
  return out.sort((x, y) => y.weight - x.weight).slice(0, 40);
}

interface ResumeText {
  experience: string;
  summary: string;
  skills: string;
  titles: string[];
  all: string;
}

export function resumeText(p: Profile): ResumeText {
  const experience = [
    ...p.experience.map((e) => [e.title, ...e.bullets].join('\n')),
    ...p.projects.map((x) => [x.name, x.tech, ...x.bullets].join('\n')),
  ]
    .join('\n')
    .toLowerCase();
  const summary = [p.summary, ...p.education.map((e) => `${e.degree} ${e.field}`)].join('\n').toLowerCase();
  const skills = p.skills.join('\n').toLowerCase();
  return {
    experience,
    summary,
    skills,
    titles: p.experience.map((e) => e.title.toLowerCase()).filter(Boolean),
    all: `${experience}\n${summary}\n${skills}`,
  };
}

/** Keywords from `kws` that appear in `text` (alias aware). Used to rank bullets and skills. */
export function keywordHits(text: string, kws: Keyword[]): Keyword[] {
  const low = text.toLowerCase();
  return kws.filter((k) => [...low.matchAll(termRe(formsFor(k)))].length > 0);
}

function formsFor(k: Keyword): string[] {
  return [k.term, ...(ALIASES[k.term] ?? [])];
}

function evidenceOf(k: Keyword, r: ResumeText): Evidence | null {
  const re = termRe(formsFor(k));
  if (re.test(r.experience)) return 'experience';
  re.lastIndex = 0;
  if (re.test(r.summary)) return 'summary';
  re.lastIndex = 0;
  if (re.test(r.skills)) return 'skills';
  return null;
}

const SENIORITY = new Set(['senior', 'junior', 'sr', 'jr', 'lead', 'staff', 'principal', 'associate', 'intern', 'trainee', 'entry', 'level', 'i', 'ii', 'iii', 'iv', 'the', 'and', 'for', 'of', 'at', 'in', 'remote', 'hybrid']);
const tokens = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9+# ]/g, ' ').split(/\s+/).filter((w) => w.length >= 2 && !SENIORITY.has(w));

function titleScore(jdTitle: string, r: ResumeText): number | null {
  const jt = [...new Set(tokens(jdTitle))];
  if (!jt.length) return null;
  const titleToks = new Set(r.titles.flatMap(tokens));
  const inTitles = jt.filter((t) => titleToks.has(t)).length / jt.length;
  const allToks = new Set(tokens(r.all));
  const inAll = jt.filter((t) => allToks.has(t)).length / jt.length;
  return Math.min(1, Math.max(inTitles * 1.5, inAll * 0.8));
}

function yearsCheck(jd: string, p: Profile): Check | null {
  const nums = [...jd.matchAll(/(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?(?:years?|yrs?)\b/gi)].map((m) => Number(m[1]));
  if (!nums.length) return null;
  const need = Math.max(...nums.filter((n) => n < 25));
  if (!Number.isFinite(need)) return null;
  const have = parseFloat(p.yearsExperience);
  if (Number.isNaN(have)) return { label: 'Experience', status: 'info', detail: `Posting mentions ${need}+ years. Add your years in Profile to compare.` };
  return have >= need
    ? { label: 'Experience', status: 'ok', detail: `You have ${have} yrs, posting asks ${need}+.` }
    : { label: 'Experience', status: 'gap', detail: `You have ${have} yrs, posting asks ${need}+. Apply anyway only if the rest fits.` };
}

export function analyze(jd: string, jdTitle: string, p: Profile): AtsResult {
  const kws = extractKeywords(jd);
  const r = resumeText(p);
  const matched: Matched[] = [];
  const missing: Keyword[] = [];
  let total = 0;
  let got = 0;
  for (const k of kws) {
    total += k.weight;
    const ev = evidenceOf(k, r);
    if (ev) {
      got += k.weight * (ev === 'skills' ? SKILLS_ONLY_CREDIT : 1);
      matched.push({ ...k, evidence: ev });
    } else missing.push(k);
  }
  const keywordScore = total ? got / total : 0;
  const ts = titleScore(jdTitle, r);
  const blended = ts === null ? keywordScore : KEYWORD_SHARE * keywordScore + (1 - KEYWORD_SHARE) * ts;
  const score = Math.round(blended * 100);
  const checks: Check[] = [];
  const yc = yearsCheck(jd, p);
  if (yc) checks.push(yc);
  const skillsOnly = matched.filter((m) => m.evidence === 'skills').length;
  if (skillsOnly)
    checks.push({
      label: 'Evidence',
      status: 'info',
      detail: `${skillsOnly} skill(s) appear only in your Skills list. Mention them in an experience bullet for full credit.`,
    });
  return {
    score,
    label: score >= 75 ? 'Strong' : score >= 60 ? 'Good' : score >= 40 ? 'Fair' : 'Low',
    keywordScore,
    titleScore: ts,
    matched,
    missing,
    checks,
    jdTitle,
  };
}
