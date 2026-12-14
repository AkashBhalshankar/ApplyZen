import { describe, expect, it } from 'vitest';
import { analyze, extractKeywords } from '../src/ats/analyze';
import { emptyProfile } from '../src/shared/schema';

const JD = `Machine Learning Engineer
About us
We build things at a fast-paced company.
Responsibilities
Build RAG pipelines and deploy LLM services on AWS.
Requirements
3+ years of experience.
Strong Python and PyTorch. Experience with Kubernetes, Docker and vector databases.
Preferred Qualifications
Familiarity with Kafka.`;

const profile = () => {
  const p = emptyProfile();
  p.yearsExperience = '2';
  p.skills = ['Python', 'Docker'];
  p.experience = [
    { company: 'Acme', title: 'ML Engineer', location: '', start: '', end: '', current: true,
      bullets: ['Built RAG chatbot using LangChain and PyTorch', 'Deployed services on AWS'] },
  ];
  return p;
};

describe('extractKeywords', () => {
  const kws = extractKeywords(JD);
  const get = (t: string) => kws.find((k) => k.term === t);

  it('finds lexicon skills and aliases', () => {
    expect(get('python')).toBeTruthy();
    expect(get('retrieval augmented generation')).toBeTruthy(); // via "RAG"
    expect(get('large language models')).toBeTruthy(); // via "LLM"
    expect(get('vector databases')).toBeTruthy();
  });
  it('does not match java inside javascript', () => {
    const k = extractKeywords('Requirements\nWe use JavaScript daily.');
    expect(k.find((x) => x.term === 'java')).toBeUndefined();
    expect(k.find((x) => x.term === 'javascript')).toBeTruthy();
  });
  it('weights required above preferred', () => {
    expect(get('python')!.section).toBe('required');
    expect(get('kafka')!.section).toBe('preferred');
    expect(get('python')!.weight).toBeGreaterThan(get('kafka')!.weight);
  });
});

describe('analyze', () => {
  it('reports matched, missing and a score', () => {
    const r = analyze(JD, 'Machine Learning Engineer', profile());
    expect(r.matched.map((m) => m.term)).toEqual(expect.arrayContaining(['python', 'pytorch', 'aws']));
    expect(r.missing.map((m) => m.term)).toEqual(expect.arrayContaining(['kubernetes', 'kafka']));
    expect(r.score).toBeGreaterThan(30);
    expect(r.score).toBeLessThan(100);
  });
  it('adding a missing skill raises the score', () => {
    const before = analyze(JD, 'Machine Learning Engineer', profile());
    const p = profile();
    p.skills.push('Kubernetes');
    const after = analyze(JD, 'Machine Learning Engineer', p);
    expect(after.score).toBeGreaterThan(before.score);
    expect(after.missing.find((m) => m.term === 'kubernetes')).toBeUndefined();
  });
  it('flags years gap and skills-only evidence', () => {
    const r = analyze(JD, '', profile());
    expect(r.checks.find((c) => c.label === 'Experience')?.status).toBe('gap');
    expect(r.checks.find((c) => c.label === 'Evidence')).toBeTruthy(); // Docker only in skills
  });
  it('empty profile scores low', () => {
    expect(analyze(JD, 'Machine Learning Engineer', emptyProfile()).score).toBeLessThan(25);
  });
});
