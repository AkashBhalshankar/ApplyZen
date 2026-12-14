import { PDFDocument } from 'pdf-lib';
import * as legacy from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { extractKeywords } from '../src/ats/analyze';
import { buildResumePdf, groupSkills, orderSkills, resumeFilename } from '../src/resume/pdf';
import { pdfTextWith } from '../src/resume/pdftext';
import { emptyProfile, Profile } from '../src/shared/schema';

const JD = 'Requirements\nStrong Python and PyTorch. Experience with Kubernetes and AWS.';
const kws = extractKeywords(JD);

const bullets = (n: number, tag: string) =>
  Array.from({ length: n }, (_, i) => `${tag} bullet ${i + 1}: built and shipped a production service handling real traffic with monitoring, tests and clear documentation for the team`);

const heavy = (): Profile => {
  const p = emptyProfile();
  Object.assign(p, {
    firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', phone: '+91 98765 43210',
    city: 'Pune', country: 'India', linkedin: 'https://www.linkedin.com/in/ada-l', github: 'https://github.com/adal',
    website: 'https://ada.dev', summary: 'ML engineer with experience building production LLM systems and data pipelines.',
    skills: ['Python', 'Java', 'SQL', 'PyTorch', 'LangChain', 'FastAPI', 'Docker', 'AWS', 'Kubernetes', 'PostgreSQL', 'Git', 'Excel', 'Communication'],
  });
  p.education = [{ school: 'Pune University', location: 'Pune, India', degree: 'B.E.', field: 'Computer Engineering', start: '2019', end: '2023', gpa: '8.4' }];
  p.experience = [0, 1, 2].map((i) => ({
    company: `Company ${i}`, title: `Engineer ${i}`, location: 'Pune', start: `20${20 + i}-01`, end: i === 2 ? '' : `20${21 + i}-01`,
    current: i === 2, bullets: i === 2 ? [...bullets(5, 'Trained PyTorch models on AWS'), 'Deployed Kubernetes services'] : bullets(6, `Role ${i}`),
  }));
  p.projects = [0, 1, 2, 3, 4].map((i) => ({
    name: `Project ${i}`, tech: 'Python, FastAPI', link: '', start: '2023-01', end: '2023-06', bullets: bullets(4, `Proj ${i}`),
  }));
  return p;
};

describe('skills', () => {
  it('groups skills Jake-style and moves JD matches first', () => {
    const { rows, moved } = groupSkills(['Excel', 'Python', 'Communication', 'AWS', 'Docker', 'PyTorch'], kws);
    expect(rows.map((r) => r.label)).toEqual(['Languages', 'Frameworks & Libraries', 'Cloud & DevOps', 'Tools & Practices', 'Other']);
    expect(moved).toBe(3);
    expect(rows.find((r) => r.label === 'Cloud & DevOps')!.items).toEqual(['AWS', 'Docker']);
    expect(orderSkills(['Excel', 'Python'], kws).ordered).toEqual(['Python', 'Excel']);
  });
});

describe('buildResumePdf', () => {
  it('always fits one page and drops only low-relevance content', async () => {
    const { bytes, stats } = await buildResumePdf(heavy(), kws);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    expect(stats.pages).toBe(1);
    expect(stats.bulletsDropped).toBeGreaterThan(0);
    expect(stats.scale).toBeGreaterThanOrEqual(0.88);
    // The JD-relevant bullets survive the cut.
    const text = await pdfTextWith(legacy as never, bytes);
    expect(text).toContain('Trained PyTorch models on AWS');
    expect(text).not.toContain('Role 0 bullet 6'); // lowest-relevance filler goes first
  });

  it('writes real, parseable text with Jake-style sections', async () => {
    const { bytes } = await buildResumePdf(heavy(), kws);
    const text = await pdfTextWith(legacy as never, bytes);
    expect(text).toMatch(/ADA LOVELACE/i);
    for (const h of ['EDUCATION', 'EXPERIENCE', 'PROJECTS', 'TECHNICAL SKILLS'])
      expect(text.replace(/\s+/g, '')).toContain(h.replace(/\s+/g, ''));
    expect(text).toContain('ada@example.com');
    expect(text).toContain('Languages:');
  });

  it('a short profile keeps everything and stays one page', async () => {
    const p = heavy();
    p.experience = p.experience.slice(0, 1);
    p.experience[0]!.bullets = ['Built a thing'];
    p.projects = [];
    const { stats } = await buildResumePdf(p, []);
    expect(stats.pages).toBe(1);
    expect(stats.bulletsDropped).toBe(0);
    expect(stats.scale).toBe(1);
  });

  it('survives accents and non-Latin text', async () => {
    const p = heavy();
    p.firstName = 'Åkash \u0905é';
    p.experience[0]!.bullets = ['Built \u201csmart\u201d tools \u2014 fast \u2026 \u4e2d\u6587 caf\u00e9'];
    await expect(buildResumePdf(p, kws)).resolves.toBeTruthy();
  });

  it('makes a safe filename', () => {
    expect(resumeFilename(heavy(), 'Sr. ML Engineer / GenAI')).toBe('Ada_Lovelace_Resume_Sr_ML_Engineer_GenAI.pdf');
  });
});
