import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {}, removeListener() {} } } });
const { levelOf, streakOf, dayKey } = await import('../src/shared/game');

const ago = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };
const game = (days: Record<string, number>) => ({ xp: 0, apps: 0, answers: 0, days, badges: {}, q: { day: dayKey(), answers: 0, moves: 0, done: [] }, pending: [] });

describe('levels', () => {
  it('maps xp to a level and progress', () => {
    expect(levelOf(0).name).toBe('Rookie');
    expect(levelOf(120)).toMatchObject({ name: 'Hustler', base: 100, next: 200, pct: 20 });
    expect(levelOf(450).name).toBe('Legend');
  });
});

describe('streak', () => {
  it('counts consecutive days ending today', () => {
    expect(streakOf(game({ [ago(0)]: 1, [ago(1)]: 2, [ago(2)]: 1 })).now).toBe(3);
  });
  it('keeps a streak alive through yesterday', () => {
    expect(streakOf(game({ [ago(1)]: 1, [ago(2)]: 1 })).now).toBe(2);
  });
  it('forgives one quiet day', () => {
    expect(streakOf(game({ [ago(0)]: 1, [ago(2)]: 1, [ago(3)]: 1 })).now).toBe(3);
  });
  it('breaks on two quiet days', () => {
    expect(streakOf(game({ [ago(0)]: 1, [ago(3)]: 1 })).now).toBe(1);
  });
});
