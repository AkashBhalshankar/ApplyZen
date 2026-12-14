import { describe, expect, it } from 'vitest';
import { applyWeave, validateBullet } from '../src/llm/weave';
import { emptyProfile } from '../src/shared/schema';

describe('validateBullet', () => {
  const inputs = ['Deployed API on Kubernetes with 3 replicas', 'ML Engineer'];
  it('accepts a faithful bullet containing the skill', () => {
    expect(validateBullet('Deployed the inference API on Kubernetes with 3 replicas', inputs, 'Kubernetes')).toBeNull();
  });
  it('accepts an alias of the skill', () => {
    expect(validateBullet('Deployed the API on k8s with 3 replicas', inputs, 'Kubernetes')).toBeNull();
  });
  it('rejects invented numbers', () => {
    expect(validateBullet('Deployed on Kubernetes cutting latency 40%', inputs, 'Kubernetes')).toMatch(/numbers/);
  });
  it('rejects a draft that dropped the skill', () => {
    expect(validateBullet('Deployed the API with 3 replicas', inputs, 'Kubernetes')).toMatch(/dropped/);
  });
  it('rejects empty and rambling drafts', () => {
    expect(validateBullet('', inputs, 'Kubernetes')).toBeTruthy();
    expect(validateBullet('word '.repeat(60) + 'Kubernetes', inputs, 'Kubernetes')).toMatch(/long/);
  });
});

describe('applyWeave', () => {
  const base = () => {
    const p = emptyProfile();
    p.skills = ['Python'];
    p.experience = [{ company: 'A', title: 'Eng', location: '', start: '', end: '', current: false, bullets: ['one', 'two'] }];
    return p;
  };
  it('replaces a bullet and adds the skill once', () => {
    const p = applyWeave(base(), { experienceIndex: 0, bulletIndex: 1, text: ' new ', term: 'Kubernetes' });
    expect(p.experience[0]!.bullets).toEqual(['one', 'new']);
    expect(p.skills).toEqual(['Python', 'Kubernetes']);
    expect(applyWeave(p, { experienceIndex: 0, bulletIndex: null, text: 'x', term: 'kubernetes' }).skills).toHaveLength(2);
  });
  it('appends a new bullet and does not mutate the input', () => {
    const b = base();
    const p = applyWeave(b, { experienceIndex: 0, bulletIndex: null, text: 'three', term: 'Python' });
    expect(p.experience[0]!.bullets).toEqual(['one', 'two', 'three']);
    expect(b.experience[0]!.bullets).toHaveLength(2);
  });
});
