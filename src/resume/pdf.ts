import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFFont, PDFName, PDFPage, PDFString, rgb } from 'pdf-lib';
import { Keyword, keywordHits } from '../ats/analyze';
import { SKILL_GROUPS } from '../ats/lexicon';
import { fromB64 } from '../shared/bytes';
import type { Profile } from '../shared/schema';
import boldUrl from './fonts/KaTeX_Main-Bold.ttf?inline';
import italUrl from './fonts/KaTeX_Main-Italic.ttf?inline';
import regUrl from './fonts/KaTeX_Main-Regular.ttf?inline';

/**
 * One-page resume in the style of Overleaf's "Jake's Resume": Computer Modern type (KaTeX_Main, MIT/OFL),
 * bold name and uppercase section titles with a rule (single glyph runs, so ATS text extraction stays clean), bold title with right-aligned dates, italic company line,
 * small round bullets, and a grouped Technical Skills block.
 * It matches the look closely but is not a LaTeX render: spacing is approximated.
 *
 * Tailoring only REORDERS and drops the least relevant bullets or projects until everything fits on one page.
 * It never rewrites or adds text. Text stays real and selectable, so ATS parsers can read it.
 */

export interface TailorStats {
  skillsMoved: number;
  bulletsKept: number;
  bulletsDropped: number;
  projectsDropped: number;
  pages: number;
  scale: number;
}

const W = 612; // US Letter, as in the template
const H = 792;
const M = 36; // 0.5in margins
const CW = W - 2 * M;
const ENTRY_INDENT = 10.8; // 0.15in
const DOT_X = 19;
const TEXT_X = 27;
const INK = rgb(0, 0, 0);

type FKey = 'reg' | 'bold' | 'ital';
interface Run {
  text: string;
  font: FKey;
  size: number;
  link?: string;
  underline?: boolean;
}
interface Op {
  page: number;
  kind: 'text' | 'rule' | 'dot';
  x: number;
  y: number; // distance from page top (baseline for text)
  x2?: number;
  text?: string;
  font?: FKey;
  size?: number;
  link?: string;
  underline?: boolean;
}

interface Fonts {
  reg: PDFFont;
  bold: PDFFont;
  ital: PDFFont;
  chars: Set<number>;
}

const dataBytes = (url: string) => fromB64(url.slice(url.indexOf(',') + 1));

async function loadFonts(doc: PDFDocument): Promise<Fonts> {
  doc.registerFontkit(fontkit);
  const reg = await doc.embedFont(dataBytes(regUrl), { subset: true });
  const bold = await doc.embedFont(dataBytes(boldUrl), { subset: true });
  const ital = await doc.embedFont(dataBytes(italUrl), { subset: true });
  return { reg, bold, ital, chars: new Set(reg.getCharacterSet()) };
}

// ---------- data model ----------

interface Ranked {
  text: string;
  rel: number;
  order: number;
}
interface ExpItem { title: string; dates: string; company: string; location: string; bullets: Ranked[] }
interface ProjItem { name: string; tech: string; link: string; dates: string; rel: number; bullets: Ranked[] }
interface EduItem { school: string; location: string; degree: string; dates: string }
interface SkillRow { label: string; items: string[] }
interface Model {
  name: string;
  contact: Array<{ text: string; link?: string }>;
  summary: string;
  edu: EduItem[];
  exp: ExpItem[];
  proj: ProjItem[];
  skills: SkillRow[];
  skillsMoved: number;
  totalBullets: number;
  totalProjects: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(ym: string): string {
  const m = /^(\d{4})-(\d{1,2})$/.exec(ym.trim());
  return m ? `${MONTHS[Number(m[2]) - 1] ?? ''} ${m[1]}`.trim() : ym.trim();
}
const range = (a: string, b: string, current = false) => {
  const s = fmtDate(a);
  const e = current || (!b && s) ? 'Present' : fmtDate(b);
  return [s, e].filter(Boolean).join(' – ');
};

const rel = (text: string, kws: Keyword[]) => keywordHits(text, kws).reduce((n, k) => n + k.weight, 0);

function rank(bullets: string[], kws: Keyword[]): Ranked[] {
  return bullets
    .map((b) => b.trim())
    .filter(Boolean)
    .map((text, order) => ({ text, rel: rel(text, kws), order }))
    .sort((a, b) => b.rel - a.rel || a.order - b.order);
}

export function groupSkills(skills: string[], kws: Keyword[]): { rows: SkillRow[]; moved: number } {
  const lookup = new Map<string, string>();
  for (const [label, names] of SKILL_GROUPS) for (const n of names) lookup.set(n, label);
  const groups = new Map<string, string[]>();
  let moved = 0;
  const matched = (s: string) => kws.length > 0 && keywordHits(s, kws).length > 0;
  for (const s of [...skills.filter(matched), ...skills.filter((x) => !matched(x))]) {
    const label = lookup.get(s.toLowerCase().trim()) ?? 'Other';
    groups.set(label, [...(groups.get(label) ?? []), s]);
    if (matched(s)) moved++;
  }
  const order = [...SKILL_GROUPS.map(([l]) => l), 'Other'];
  return { rows: order.filter((l) => groups.has(l)).map((label) => ({ label, items: groups.get(label)! })), moved };
}

/** Kept for callers that only need the skills order. */
export function orderSkills(skills: string[], kws: Keyword[]): { ordered: string[]; moved: number } {
  const { rows, moved } = groupSkills(skills, kws);
  return { ordered: rows.flatMap((r) => r.items), moved };
}

const display = (u: string) => u.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
const href = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

function buildModel(p: Profile, kws: Keyword[]): Model {
  const contact: Model['contact'] = [];
  if (p.email) contact.push({ text: p.email, link: `mailto:${p.email}` });
  if (p.phone) contact.push({ text: p.phone });
  const place = [p.city, p.state, p.country].filter(Boolean).join(', ');
  if (place) contact.push({ text: place });
  for (const u of [p.linkedin, p.github, p.website]) if (u) contact.push({ text: display(u), link: href(u) });

  const { rows, moved } = groupSkills(p.skills, kws);
  const proj = p.projects
    .filter((x) => x.name.trim())
    .map((x) => ({
      name: x.name.trim(), tech: x.tech.trim(), link: x.link.trim(), dates: range(x.start, x.end),
      bullets: rank(x.bullets, kws),
      rel: rel([x.name, x.tech, ...x.bullets].join(' '), kws),
    }))
    .sort((a, b) => b.rel - a.rel);
  const exp = p.experience.map((e) => ({
    title: e.title.trim() || e.company.trim(), dates: range(e.start, e.end, e.current),
    company: e.title.trim() ? e.company.trim() : '', location: e.location.trim(), bullets: rank(e.bullets, kws),
  }));
  const edu = p.education.map((e) => ({
    school: e.school.trim(), location: e.location.trim(),
    degree: [[e.degree, e.field].filter(Boolean).join(' in '), e.gpa ? `GPA: ${e.gpa}` : ''].filter(Boolean).join('; '),
    dates: e.start && e.end ? `${e.start} – ${e.end}` : e.end || e.start,
  }));
  return {
    name: `${p.firstName} ${p.lastName}`.trim() || 'Your Name',
    contact, summary: p.summary.trim(), edu, exp, proj, skills: rows, skillsMoved: moved,
    totalBullets: exp.reduce((n, e) => n + e.bullets.length, 0) + proj.reduce((n, x) => n + x.bullets.length, 0),
    totalProjects: proj.length,
  };
}

// ---------- layout ----------

interface Keep {
  exp: number[]; // bullets shown per experience entry
  proj: number[]; // bullets shown per project
  projects: number; // projects shown
}

class Layout {
  ops: Op[] = [];
  y = M;
  page = 0;
  constructor(private f: Fonts, public s: number) {}

  /** Characters the embedded font cannot draw are dropped; accents are stripped to base letters. */
  clean(t: string): string {
    const base = t.normalize('NFD').replace(/\p{M}/gu, '').replace(/[\t ]/g, ' ');
    let out = '';
    for (const ch of base) if (ch === ' ' || this.f.chars.has(ch.codePointAt(0)!)) out += ch;
    return out;
  }
  width(text: string, font: FKey, size: number) {
    return this.f[font].widthOfTextAtSize(text, size);
  }
  private need(h: number) {
    if (this.y + h > H - M) {
      this.page++;
      this.y = M;
    }
  }
  gap(n: number) {
    this.y += n * this.s;
  }

  /** Greedy word wrap of styled runs. */
  private wrap(runs: Run[], maxW: number): Run[][] {
    const lines: Run[][] = [[]];
    let w = 0;
    for (const r of runs) {
      for (const tok of this.clean(r.text).split(/(?<= )/)) {
        if (!tok) continue;
        const tw = this.width(tok, r.font, r.size);
        if (w + tw > maxW + 0.01 && w > 0 && tok.trim()) {
          lines.push([]);
          w = 0;
        }
        const line = lines[lines.length - 1]!;
        const last = line[line.length - 1];
        if (last && last.font === r.font && last.size === r.size && last.link === r.link && last.underline === r.underline)
          last.text += tok;
        else line.push({ ...r, text: tok });
        w += tw;
      }
    }
    // Trim only the line's outer edges: spaces between runs ("Languages: " + items) must survive.
    return lines
      .map((l) => l.map((r, i) => (i === l.length - 1 ? { ...r, text: r.text.replace(/ +$/, '') } : r)))
      .map((l) => (l[0] ? [{ ...l[0], text: l[0].text.replace(/^ +/, '') }, ...l.slice(1)] : l))
      .filter((l) => l.some((r) => r.text));
  }

  private put(runs: Run[], x: number, baseline: number) {
    let cx = x;
    for (const r of runs) {
      this.ops.push({ page: this.page, kind: 'text', x: cx, y: baseline, text: r.text, font: r.font, size: r.size, link: r.link, underline: r.underline });
      cx += this.width(r.text, r.font, r.size);
    }
  }
  private runsWidth(runs: Run[]) {
    return runs.reduce((n, r) => n + this.width(r.text, r.font, r.size), 0);
  }

  centered(runs: Run[], leading: number) {
    const lines = this.wrap(runs, CW);
    for (const l of lines) {
      this.need(leading);
      const size = Math.max(...l.map((r) => r.size));
      this.put(l, M + (CW - this.runsWidth(l)) / 2, this.y + size * 0.8);
      this.y += leading;
    }
  }

  /** left text with optional right-aligned text on the same line. */
  row(left: Run[], right: Run[], leading: number, x = M + ENTRY_INDENT) {
    this.need(leading);
    const size = Math.max(...left.map((r) => r.size), ...right.map((r) => r.size), 0);
    const base = this.y + size * 0.8;
    const rw = this.runsWidth(right);
    const lw = CW - (x - M) - (rw ? rw + 8 : 0);
    const [first, ...rest] = this.wrap(left, lw);
    if (first) this.put(first, x, base);
    if (right.length) this.put(right, W - M - rw, base);
    this.y += leading;
    for (const l of rest) {
      this.need(leading);
      this.put(l, x, this.y + size * 0.8);
      this.y += leading;
    }
  }

  section(title: string) {
    const s = this.s;
    this.need(30 * s);
    this.y += 9 * s;
    // One uppercase run, not real small caps: split glyph runs break text extraction in ATS parsers.
    const runs: Run[] = [{ text: this.clean(title.toUpperCase()), font: 'reg', size: 11.5 * s }];
    this.put(runs, M, this.y + 11.5 * s * 0.8);
    this.y += 14 * s;
    this.ops.push({ page: this.page, kind: 'rule', x: M, x2: W - M, y: this.y });
    this.y += 4 * s;
  }

  bullet(text: string) {
    const s = this.s;
    const size = 10 * s;
    const lines = this.wrap([{ text, font: 'reg', size }], CW - TEXT_X);
    lines.forEach((l, i) => {
      this.need(12 * s);
      const base = this.y + size * 0.8;
      // A real bullet glyph (not a drawn circle) so text extraction and ATS parsers see a list item.
      if (i === 0) this.put([{ text: '∙', font: 'reg', size: size * 1.3 }], M + DOT_X - 2.4, base);
      this.put(l, M + TEXT_X, base);
      this.y += 12 * s;
    });
  }

  /** Paragraph of runs flush to the entry indent. */
  para(runs: Run[], leading: number) {
    for (const l of this.wrap(runs, CW - ENTRY_INDENT)) {
      this.need(leading);
      const size = Math.max(...l.map((r) => r.size));
      this.put(l, M + ENTRY_INDENT, this.y + size * 0.8);
      this.y += leading;
    }
  }
}

function layoutModel(m: Model, keep: Keep, f: Fonts, s: number): Layout {
  const L = new Layout(f, s);
  const R = (text: string, font: FKey, size: number, o: Partial<Run> = {}): Run => ({ text, font, size: size * s, ...o });

  L.centered([R(m.name, 'bold', 24.88)], 27 * s);
  L.gap(1);
  const contactRuns: Run[] = [];
  m.contact.forEach((c, i) => {
    if (i) contactRuns.push(R(' | ', 'reg', 10));
    contactRuns.push(R(c.text, 'reg', 10, c.link ? { link: c.link, underline: true } : {}));
  });
  L.centered(contactRuns, 12 * s);

  if (m.summary) {
    L.section('Summary');
    L.para([R(m.summary, 'reg', 10)], 12 * s);
  }

  if (m.edu.length) {
    L.section('Education');
    for (const e of m.edu) {
      L.row([R(e.school, 'bold', 10.95)], [R(e.location, 'ital', 10)], 13 * s);
      if (e.degree || e.dates) L.row([R(e.degree, 'ital', 10)], [R(e.dates, 'ital', 10)], 12 * s);
      L.gap(2);
    }
  }

  if (m.exp.length) {
    L.section('Experience');
    m.exp.forEach((e, i) => {
      L.row([R(e.title, 'bold', 10.95)], [R(e.dates, 'ital', 10)], 13 * s);
      if (e.company || e.location) L.row([R(e.company, 'ital', 10)], [R(e.location, 'ital', 10)], 12 * s);
      e.bullets.slice(0, keep.exp[i] ?? 0).forEach((b) => L.bullet(b.text));
      L.gap(3);
    });
  }

  const projects = m.proj.slice(0, keep.projects);
  if (projects.length) {
    L.section('Projects');
    projects.forEach((x, i) => {
      const left: Run[] = [R(x.name, 'bold', 10.95, x.link ? { link: href(x.link), underline: true } : {})];
      if (x.tech) left.push(R(' | ', 'reg', 10.95), R(x.tech, 'ital', 10.95));
      L.row(left, [R(x.dates, 'ital', 10)], 13 * s);
      x.bullets.slice(0, keep.proj[i] ?? 0).forEach((b) => L.bullet(b.text));
      L.gap(3);
    });
  }

  if (m.skills.length) {
    L.section('Technical Skills');
    for (const row of m.skills)
      L.para([R(`${row.label}: `, 'bold', 10), R(row.items.join(', '), 'reg', 10)], 12 * s);
  }
  return L;
}

const pagesOf = (L: Layout) => L.page + 1;

/** Shrink type slightly, then drop the least relevant bullets and projects, until one page. */
function fit(m: Model, f: Fonts): { layout: Layout; keep: Keep } {
  const keep: Keep = {
    exp: m.exp.map((e, i) => Math.min(e.bullets.length, i === 0 ? 5 : 4)),
    proj: m.proj.map((x) => Math.min(x.bullets.length, 3)),
    projects: Math.min(m.proj.length, 4),
  };
  for (const s of [1, 0.97, 0.94, 0.91, 0.88]) {
    const L = layoutModel(m, keep, f, s);
    if (pagesOf(L) === 1) return { layout: L, keep };
  }
  const s = 0.88;
  for (const floor of [2, 1]) {
    for (;;) {
      const L = layoutModel(m, keep, f, s);
      if (pagesOf(L) === 1) return { layout: L, keep };
      // Least relevant visible bullet among entries still above the floor.
      let best: { kind: 'exp' | 'proj'; i: number; rel: number } | null = null;
      m.exp.forEach((e, i) => {
        const n = keep.exp[i]!;
        if (n > floor && (!best || e.bullets[n - 1]!.rel < best.rel)) best = { kind: 'exp', i, rel: e.bullets[n - 1]!.rel };
      });
      m.proj.slice(0, keep.projects).forEach((x, i) => {
        const n = keep.proj[i]!;
        if (n > floor && (!best || x.bullets[n - 1]!.rel < best.rel)) best = { kind: 'proj', i, rel: x.bullets[n - 1]!.rel };
      });
      if (best) {
        const b = best as { kind: 'exp' | 'proj'; i: number };
        keep[b.kind][b.i]!--;
        continue;
      }
      if (floor === 2 && keep.projects > 1) {
        keep.projects--;
        continue;
      }
      break;
    }
  }
  return { layout: layoutModel(m, keep, f, s), keep }; // could not fit: stays multi-page
}

// ---------- drawing ----------

function addLink(doc: PDFDocument, page: PDFPage, rect: number[], url: string) {
  const ref = doc.context.register(
    doc.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
    }),
  );
  const annots = page.node.Annots();
  if (annots) annots.push(ref);
  else page.node.set(PDFName.of('Annots'), doc.context.obj([ref]));
}

function draw(doc: PDFDocument, L: Layout, f: Fonts) {
  const pages: PDFPage[] = [];
  const pageOf = (n: number) => {
    while (pages.length <= n) pages.push(doc.addPage([W, H]));
    return pages[n]!;
  };
  for (const op of L.ops) {
    const page = pageOf(op.page);
    if (op.kind === 'rule') {
      page.drawLine({ start: { x: op.x, y: H - op.y }, end: { x: op.x2!, y: H - op.y }, thickness: 0.4, color: INK });
    } else if (op.kind === 'dot') {
      page.drawCircle({ x: op.x, y: H - op.y, size: 1.5, color: INK });
    } else if (op.text) {
      const font = f[op.font!];
      const y = H - op.y;
      page.drawText(op.text, { x: op.x, y, size: op.size!, font, color: INK });
      const w = font.widthOfTextAtSize(op.text, op.size!);
      if (op.underline) page.drawLine({ start: { x: op.x, y: y - 1.5 }, end: { x: op.x + w, y: y - 1.5 }, thickness: 0.4, color: INK });
      if (op.link) addLink(doc, page, [op.x, y - 2, op.x + w, y + op.size! * 0.9], op.link);
    }
  }
  if (!pages.length) pageOf(0);
}

export async function buildResumePdf(p: Profile, kws: Keyword[] = []): Promise<{ bytes: Uint8Array; stats: TailorStats }> {
  const doc = await PDFDocument.create();
  const fullName = `${p.firstName} ${p.lastName}`.trim();
  doc.setTitle(`${fullName} Resume`.trim());
  doc.setAuthor(fullName);
  const f = await loadFonts(doc);
  const model = buildModel(p, kws);
  const { layout, keep } = fit(model, f);
  draw(doc, layout, f);

  const keptBullets = keep.exp.reduce((a, b) => a + b, 0) + keep.proj.slice(0, keep.projects).reduce((a, b) => a + b, 0);
  const droppedProjectBullets = model.proj.slice(keep.projects).reduce((n, x) => n + x.bullets.length, 0);
  return {
    bytes: await doc.save(),
    stats: {
      skillsMoved: model.skillsMoved,
      bulletsKept: keptBullets,
      bulletsDropped: model.totalBullets - keptBullets - droppedProjectBullets,
      projectsDropped: model.totalProjects - keep.projects,
      pages: layout.page + 1,
      scale: layout.s,
    },
  };
}

export function resumeFilename(p: Profile, jdTitle = ''): string {
  const slug = (s: string) => s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
  return [slug(p.firstName), slug(p.lastName), 'Resume', slug(jdTitle)].filter(Boolean).join('_') + '.pdf';
}
