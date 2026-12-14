/**
 * Progress system: XP, levels, streak, daily quests and badges.
 * Everything lives in chrome.storage.local under one key, so it stays on this device.
 * XP rewards the habit of applying, so fill XP is capped per day.
 */
const KEY = 'zen-game';

export interface Notice { icon: string; title: string; desc: string }
export interface Game {
  xp: number;
  apps: number;
  answers: number;
  days: Record<string, number>;
  badges: Record<string, number>;
  /** Today's quest progress. Resets when the day changes. */
  q: { day: string; answers: number; moves: number; done: string[] };
  pending: Notice[];
}

export const LEVELS: [string, number][] = [['Rookie', 0], ['Applicant', 50], ['Hustler', 100], ['Closer', 200], ['Legend', 400]];
export const DAILY_FILL_XP_CAP = 100;
export const FILL_XP = 10;
export const MOVE_XP: Record<string, number> = { applied: 25, interview: 100, offer: 500 };
const RANK: Record<string, number> = { filled: 0, applied: 1, interview: 2, offer: 3 };
const QUEST_XP = 15;
const QUEST_BONUS = 25;

export const QUESTS = [
  { id: 'fill', label: 'Fill 5 applications' },
  { id: 'answer', label: 'Save 1 new answer' },
  { id: 'move', label: 'Move or nudge 1 job' },
] as const;

export const BADGES = [
  { id: 'first', icon: '🌱', name: 'First Fill', hint: 'Fill your first application' },
  { id: 'ten', icon: '⚡', name: '10 Fills', hint: 'Fill 10 applications' },
  { id: 'owl', icon: '🦉', name: 'Night Owl', hint: 'Fill after 11pm' },
  { id: 'five', icon: '🏎️', name: 'Five in a Day', hint: 'Fill 5 in one day' },
  { id: 'smith', icon: '📝', name: 'Answer Smith', hint: 'Save 20 answers' },
  { id: 'quests', icon: '🎯', name: 'Quest Master', hint: 'Finish all daily quests' },
  { id: 'streak7', icon: '🔥', name: '7 day streak', hint: 'Apply 7 days in a row' },
  { id: 'magnet', icon: '🧲', name: 'Interview Magnet', hint: 'Move a job to Talking' },
  { id: 'prepared', icon: '📚', name: 'Prepared', hint: 'Finish an interview checklist' },
] as const;

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const cnt = (g: Game, k: string) => g.days[k] ?? 0;
const back = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };

const fresh = (): Game => ({ xp: 0, apps: 0, answers: 0, days: {}, badges: {}, q: { day: dayKey(), answers: 0, moves: 0, done: [] }, pending: [] });

export async function getGame(): Promise<Game> {
  const g = { ...fresh(), ...((await chrome.storage.local.get(KEY))[KEY] ?? {}) } as Game;
  if (g.q.day !== dayKey()) g.q = { day: dayKey(), answers: 0, moves: 0, done: [] };
  return g;
}

export function levelOf(xp: number) {
  let i = 0;
  LEVELS.forEach((l, k) => { if (xp >= l[1]) i = k; });
  const [name, base] = LEVELS[i] ?? LEVELS[0]!;
  const next = LEVELS[i + 1]?.[1] ?? base + 200 * (1 + Math.floor((xp - base) / 200));
  return { index: i, name, base, next, pct: Math.min(100, ((xp - base) / (next - base)) * 100) };
}

/** Consecutive active days ending today (or yesterday). One quiet day is forgiven per 7 days. */
export function streakOf(g: Game): { now: number; best: number; freezeLeft: boolean } {
  const run = (start: number) => {
    let n = 0, lastSkip = -99;
    for (let i = start; i < 400; i++) {
      if (cnt(g, back(i)) > 0) n++;
      else if (i - lastSkip >= 7 && n > 0 && cnt(g, back(i + 1)) > 0) lastSkip = i;
      else break;
    }
    return n;
  };
  const now = run(cnt(g, dayKey()) > 0 ? 0 : 1);
  let best = now, n = 0;
  for (let i = 0; i < 400; i++) { if (cnt(g, back(i)) > 0) { n++; best = Math.max(best, n); } else n = 0; }
  const used = [0, 1, 2, 3, 4, 5, 6].some((i) => !(cnt(g, back(i)) > 0) && cnt(g, back(i + 1)) > 0 && cnt(g, back(i - 1)) > 0);
  return { now, best, freezeLeft: !used };
}

/** Apply one change, then settle quests, badges and level-ups in a single write. */
let chain: Promise<unknown> = Promise.resolve();
function mutate(fn: (g: Game) => void): Promise<void> {
  const run = async () => {
    const g = await getGame();
    const before = levelOf(g.xp).index;
    fn(g);
    const today = dayKey();
    const unlock = (id: string) => {
      if (g.badges[id]) return;
      g.badges[id] = Date.now();
      const b = BADGES.find((x) => x.id === id)!;
      g.pending.push({ icon: b.icon, title: 'Badge unlocked', desc: b.name });
    };
    const state = { fill: (g.days[today] ?? 0) >= 5, answer: g.q.answers >= 1, move: g.q.moves >= 1 };
    for (const q of QUESTS) {
      if (state[q.id] && !g.q.done.includes(q.id)) {
        g.q.done.push(q.id);
        g.xp += QUEST_XP;
        g.pending.push({ icon: '🎯', title: 'Quest done', desc: `${q.label}, +${QUEST_XP} XP` });
      }
    }
    if (g.q.done.length === QUESTS.length && !g.q.done.includes('bonus')) {
      g.q.done.push('bonus');
      g.xp += QUEST_BONUS;
      unlock('quests');
      g.pending.push({ icon: '🎉', title: 'All quests done', desc: `+${QUEST_BONUS} bonus XP` });
    }
    if (g.apps >= 1) unlock('first');
    if (g.apps >= 10) unlock('ten');
    if ((g.days[today] ?? 0) >= 5) unlock('five');
    if (g.answers >= 20) unlock('smith');
    if (streakOf(g).now >= 7) unlock('streak7');
    const after = levelOf(g.xp);
    if (after.index > before) g.pending.push({ icon: '🚀', title: 'Level up', desc: `You are now ${after.name}` });
    g.pending = g.pending.slice(-10);
    await chrome.storage.local.set({ [KEY]: g });
  };
  chain = chain.then(run, run);
  return chain as Promise<void>;
}

/** A job was filled for the first time. */
export const onNewApp = () => mutate((g) => {
  const t = dayKey();
  g.apps += 1;
  const n = (g.days[t] = (g.days[t] ?? 0) + 1);
  if (n * FILL_XP <= DAILY_FILL_XP_CAP) g.xp += FILL_XP;
  const h = new Date().getHours();
  if (h >= 23 || h < 4) { if (!g.badges.owl) { g.badges.owl = Date.now(); g.pending.push({ icon: '🦉', title: 'Badge unlocked', desc: 'Night Owl' }); } }
});

export const onAnswerSaved = () => mutate((g) => { g.answers += 1; g.q.answers += 1; });

/** A tracker card moved. Only forward moves earn XP. */
export const onMove = (from: string, to: string) => mutate((g) => {
  const gain = MOVE_XP[to];
  if (!gain || (RANK[to] ?? -1) <= (RANK[from] ?? -1)) return;
  g.xp += gain;
  g.q.moves += 1;
  if (to === 'interview' && !g.badges.magnet) { g.badges.magnet = Date.now(); g.pending.push({ icon: '🧲', title: 'Badge unlocked', desc: 'Interview Magnet' }); }
});

/** A follow-up message was copied for a stale job. */
export const onNudge = () => mutate((g) => { g.xp += 10; g.q.moves += 1; });

/** Every item of an interview checklist is done. */
export const onPrepDone = () => mutate((g) => {
  g.xp += 50;
  if (!g.badges.prepared) { g.badges.prepared = Date.now(); g.pending.push({ icon: '📚', title: 'Badge unlocked', desc: 'Prepared' }); }
  g.pending.push({ icon: '📚', title: 'Interview ready', desc: '+50 XP' });
});

/** Read and clear the notices waiting to be shown. */
export async function drainNotices(): Promise<Notice[]> {
  const g = await getGame();
  const out = g.pending;
  if (out.length) await mutate((x) => { x.pending = []; });
  return out;
}

export function watchGame(cb: (g: Game) => void): () => void {
  void getGame().then(cb);
  const on = (c: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === 'local' && c[KEY]) void getGame().then(cb); };
  chrome.storage.onChanged.addListener(on);
  return () => chrome.storage.onChanged.removeListener(on);
}

export const weekRecap = (g: Game) => {
  let total = 0, best = ['', 0] as [string, number];
  for (let i = 7; i < 14; i++) { const k = back(i); const n = g.days[k] ?? 0; total += n; if (n > best[1]) best = [k, n]; }
  return { total, best };
};
