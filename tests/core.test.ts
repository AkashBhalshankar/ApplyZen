import { describe, expect, it } from 'vitest';
import { matchField, sectionValue, valueFor } from '../src/content/matcher';
import { createMasker } from '../src/llm/masking';
import { emptyProfile } from '../src/shared/schema';

const sig = (o: Partial<Parameters<typeof matchField>[0]>) => ({
  autocomplete: '', type: 'text', nameId: '', label: '', ...o,
});

describe('matchField', () => {
  it('prefers autocomplete', () => {
    expect(matchField(sig({ autocomplete: 'given-name' }))).toEqual({ key: 'firstName', confidence: 1 });
  });
  it('matches label text', () => {
    expect(matchField(sig({ label: 'last name *' }))?.key).toBe('lastName');
    expect(matchField(sig({ label: 'will you now or in the future require sponsorship?' }))?.key).toBe('needsSponsorship');
  });
  it('matches Workday automation ids', () => {
    expect(matchField(sig({ nameId: 'legalnamesection_firstname' }))?.key).toBe('firstName');
  });
  it('returns null for open questions', () => {
    expect(matchField(sig({ label: 'why do you want to work here?' }))).toBeNull();
  });
});

describe('valueFor', () => {
  it('derives full name and current company', () => {
    const p = emptyProfile();
    p.firstName = 'Ada'; p.lastName = 'Lovelace';
    p.experience = [{ company: 'Acme', title: 'Eng', location: '', start: '', end: '', current: true, bullets: [] }];
    expect(valueFor('fullName', p)).toBe('Ada Lovelace');
    expect(valueFor('currentCompany', p)).toBe('Acme');
  });
});

describe('masker', () => {
  const p = emptyProfile();
  p.firstName = 'Ada'; p.lastName = 'Lovelace'; p.email = 'ada@x.io'; p.phone = '+91 98765 43210';
  p.experience = [{ company: 'Acme Corp', title: 'Eng', location: '', start: '', end: '', current: false, bullets: [] }];

  it('removes PII and restores it', () => {
    const m = createMasker(p);
    const masked = m.mask('Ada Lovelace at Acme Corp, mail ada@x.io or call +91 98765 43210');
    expect(masked).not.toMatch(/Ada|Lovelace|Acme|ada@x\.io|98765/);
    expect(m.unmask(masked)).toBe('Ada Lovelace at Acme Corp, mail ada@x.io or call +91 98765 43210');
  });
  it('masks unknown emails and links by regex', () => {
    const m = createMasker(p);
    expect(m.mask('see https://evil.com/a and bob@y.com')).not.toMatch(/evil|bob@/);
  });
});

describe('certifications', () => {
  const p = { ...emptyProfile(), certifications: [{ name: 'AWS Solutions Architect', issuer: 'Amazon', date: '2023-05', link: 'ABC123' }] };
  it('answers a free-text certifications field', () => {
    expect(matchField({ autocomplete: '', type: 'text', nameId: '', label: 'list your certifications' })?.key).toBe('certifications');
    expect(valueFor('certifications', p)).toBe('AWS Solutions Architect, Amazon');
  });
  it('fills certification section labels', () => {
    expect(sectionValue('certifications', 'Certification', p)).toBe('AWS Solutions Architect');
    expect(sectionValue('certifications', 'Issued by', p)).toBe('Amazon');
    expect(sectionValue('certifications', 'Issued date', p)).toBe('05/2023');
    expect(sectionValue('certifications', 'Credential ID', p)).toBe('ABC123');
  });
});

describe('resume certifications', () => {
  it('reads a certifications section', async () => {
    const { parseResumeText } = await import('../src/resume/parse');
    const out = parseResumeText('Akash B\nakash@example.com\n\nCertifications\n- AWS Solutions Architect - Amazon, 2023\n- Google Data Analytics Certificate (2022)\n\nSkills\nPython');
    expect(out.certifications?.[0]).toMatchObject({ name: 'AWS Solutions Architect', issuer: 'Amazon', date: '2023' });
    expect(out.certifications?.[1]?.name).toBe('Google Data Analytics Certificate');
  });
});

describe('skills', () => {
  it('answers a skills field with the profile list', () => {
    const p = { ...emptyProfile(), skills: ['Python', 'SQL', 'FastAPI'] };
    expect(matchField({ autocomplete: '', type: 'text', nameId: '', label: 'key skills' })?.key).toBe('skills');
    expect(valueFor('skills', p)).toBe('Python, SQL, FastAPI');
  });
});

describe('salary fields', () => {
  it('matches monthly USD labels', async () => {
    const { matchField, ctcFor } = await import('../src/content/matcher');
    const sig = (label: string) => ({ autocomplete: '', type: 'text', nameId: '', label });
    expect(matchField(sig('current monthly salary in usd'))?.key).toBe('currentCtc');
    expect(matchField(sig('expected monthly salary in usd'))?.key).toBe('expectedCtc');
    expect(ctcFor('expected monthly salary in usd', '1020000')).toBe('1000');
    expect(ctcFor('current salary', '600000')).toBe('600000');
  });
});

describe('answer limits', () => {
  it('cuts to the word limit at a sentence', async () => {
    const { fitLimit } = await import('../src/llm/answer');
    const long = 'I built a resume parser that cut review time by half. It shipped to ten teams. Then I wrote the docs and ran training for everyone.';
    const out = fitLimit(long, 20);
    expect(out.split(/\s+/).length).toBeLessThanOrEqual(20);
    expect(out.endsWith('.')).toBe(true);
    expect(fitLimit('short answer', 30)).toBe('short answer');
  });
});
