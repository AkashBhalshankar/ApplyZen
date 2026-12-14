import * as legacy from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { mergeParsed, parseResumeText } from '../src/resume/parse';
import { pdfTextWith } from '../src/resume/pdftext';
import { buildResumePdf } from '../src/resume/pdf';
import { emptyProfile } from '../src/shared/schema';

const TEXT = `Ada Lovelace
ada@example.com | +91 98765 43210 | linkedin.com/in/ada-l | github.com/adal | https://ada.dev
SUMMARY
Machine learning engineer with five years of experience building production LLM systems.
SKILLS
Languages: Python, SQL, TypeScript
Tools: Docker, AWS • PyTorch
EXPERIENCE
ML Engineer, Acme`;

describe('parseResumeText', () => {
  const r = parseResumeText(TEXT);
  it('reads contact details and name', () => {
    expect(r.email).toBe('ada@example.com');
    expect(r.phone).toBe('+91 98765 43210');
    expect(r.linkedin).toContain('linkedin.com/in/ada-l');
    expect(r.github).toContain('github.com/adal');
    expect(r.website).toBe('https://ada.dev');
    expect([r.firstName, r.lastName]).toEqual(['Ada', 'Lovelace']);
  });
  it('reads skills and summary sections only', () => {
    expect(r.skills).toEqual(['Python', 'SQL', 'TypeScript', 'Docker', 'AWS', 'PyTorch']);
    expect(r.summary).toMatch(/production LLM systems/);
  });
});

describe('skills wrapped across lines', () => {
  it('keeps a wrapped skill name together', () => {
    const t = ['SKILLS', 'Python, Microsoft Entra', 'ID, Microsoft Graph, SQL'].join(String.fromCharCode(10));
    expect(parseResumeText(t).skills).toEqual(['Python', 'Microsoft Entra ID', 'Microsoft Graph', 'SQL']);
  });
});

describe('mergeParsed', () => {
  it('never overwrites what the user already wrote', () => {
    const p = emptyProfile();
    p.firstName = 'Ada'; p.email = 'mine@x.io'; p.skills = ['python'];
    const { profile, changed } = mergeParsed(p, { email: 'other@x.io', phone: '123', skills: ['Python', 'SQL'] });
    expect(profile.email).toBe('mine@x.io');
    expect(profile.phone).toBe('123');
    expect(profile.skills).toEqual(['python', 'SQL']);
    expect(changed).toEqual(expect.arrayContaining(['phone', 'skills (+1)']));
  });
  it('takes experience only when the profile has none', () => {
    const exp = [{ company: 'A', title: 'T', location: '', start: '', end: '', current: false, bullets: [] }];
    expect(mergeParsed(emptyProfile(), { experience: exp }).profile.experience).toHaveLength(1);
    const p = emptyProfile(); p.experience = [...exp, ...exp];
    expect(mergeParsed(p, { experience: exp }).profile.experience).toHaveLength(2);
  });
});

const JAKE = [
  'Akash Sample',
  'a@example.com | +91 90000 00000 | Hyderabad, Telangana, India | linkedin.com/in/sample | github.com/sample',
  'SUMMARY',
  'AI Engineer with 2 years of experience building production LLM agent pipelines and RAG workflows.',
  'EDUCATION',
  'Pune University	Pune, India',
  'Bachelor of Engineering in Computer Engineering; GPA: 8.4	Aug 2019 – May 2023',
  'EXPERIENCE',
  'AI Engineer	Jun 2023 – Present',
  'Acme AI	Hyderabad, India',
  '• Built a RAG chatbot with LangChain serving 2k daily users',
  '• Cut review effort by 50% using a multi-agent workflow that routes documents to',
  'specialised reviewers',
  'Software Intern	Jan 2023 – May 2023',
  'Beta Labs	Remote',
  '• Wrote FastAPI services',
  'PROJECTS',
  'Gitlytics | Python, Flask, React	Jun 2022 – Present',
  '• Analytics dashboard for git repos',
  'Tiny Tool | Rust',
  '• CLI for renaming files',
  'TECHNICAL SKILLS',
  'Languages: Python, Java, SQL',
  'Frameworks: FastAPI, React',
].join('\n');

describe('Jake-style parsing', () => {
  const r = parseResumeText(JAKE);
  it('reads header, location and years', () => {
    expect([r.firstName, r.lastName]).toEqual(['Akash', 'Sample']);
    expect([r.city, r.state, r.country]).toEqual(['Hyderabad', 'Telangana', 'India']);
    expect(r.yearsExperience).toBe('2');
  });
  it('reads experience with wrapped bullets', () => {
    expect(r.experience).toHaveLength(2);
    expect(r.experience![0]).toMatchObject({ title: 'AI Engineer', company: 'Acme AI', location: 'Hyderabad, India', start: '2023-06', current: true });
    expect(r.experience![0]!.bullets).toEqual([
      'Built a RAG chatbot with LangChain serving 2k daily users',
      'Cut review effort by 50% using a multi-agent workflow that routes documents to specialised reviewers',
    ]);
    expect(r.experience![1]).toMatchObject({ title: 'Software Intern', company: 'Beta Labs', start: '2023-01', end: '2023-05', current: false });
  });
  it('reads education', () => {
    expect(r.education).toEqual([
      { school: 'Pune University', location: 'Pune, India', degree: 'Bachelor of Engineering', field: 'Computer Engineering', start: 'Aug 2019', end: 'May 2023', gpa: '8.4' },
    ]);
  });
  it('reads projects with and without dates', () => {
    expect(r.projects).toHaveLength(2);
    expect(r.projects![0]).toMatchObject({ name: 'Gitlytics', tech: 'Python, Flask, React', start: '2022-06', end: '' });
    expect(r.projects![1]).toMatchObject({ name: 'Tiny Tool', tech: 'Rust', bullets: ['CLI for renaming files'] });
  });
  it('swaps a reversed company/title pair', () => {
    const t = ['EXPERIENCE', 'Acme Corp	Jan 2020 – Jan 2021', 'Data Analyst	Pune', '• Did things'].join('\n');
    expect(parseResumeText(t).experience![0]).toMatchObject({ title: 'Data Analyst', company: 'Acme Corp' });
  });
});

describe('round trip', () => {
  it('our own Jake PDF parses back to the same profile', async () => {
    const p = emptyProfile();
    Object.assign(p, { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', city: 'Pune', state: 'Maharashtra', country: 'India', skills: ['Python', 'SQL'], summary: 'ML engineer with 3 years of experience building things that work in production.' });
    p.experience = [{ company: 'Acme', title: 'ML Engineer', location: 'Pune', start: '2022-01', end: '', current: true, bullets: ['Built things', 'Shipped more things'] }];
    p.education = [{ school: 'Pune University', location: 'Pune', degree: 'B.E.', field: 'Computer Engineering', start: '2019', end: '2023', gpa: '8.4' }];
    p.projects = [{ name: 'Tool', tech: 'Rust, Go', link: '', start: '2023-01', end: '2023-06', bullets: ['A CLI'] }];
    const { bytes } = await buildResumePdf(p, []);
    const r = parseResumeText(await pdfTextWith(legacy as never, bytes));
    expect([r.firstName, r.lastName, r.email]).toEqual(['Ada', 'Lovelace', 'ada@example.com']);
    expect(r.experience![0]).toMatchObject({ title: 'ML Engineer', company: 'Acme', location: 'Pune', start: '2022-01', current: true });
    expect(r.experience![0]!.bullets).toEqual(['Built things', 'Shipped more things']);
    expect(r.education![0]).toMatchObject({ school: 'Pune University', degree: 'B.E.', field: 'Computer Engineering', gpa: '8.4' });
    expect(r.projects![0]).toMatchObject({ name: 'Tool', tech: 'Rust, Go', bullets: ['A CLI'] });
    expect(r.skills).toEqual(['Python', 'SQL']);
  });
});
