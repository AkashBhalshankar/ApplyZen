import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { BADGES, QUESTS, dayKey, drainNotices, getGame, levelOf, streakOf, watchGame, weekRecap, type Game } from '../shared/game';
import { toast } from './toast';

/** Level colours: light accent, dark accent, hero gradient ends. The whole app re-tints as you level up. */
const TINTS: [string, string, string, string][] = [
  ['#3B5BFF', '#6C8CFF', '#DCE5FF', '#EEF2FF'],
  ['#0E9F9A', '#2DD4CF', '#CDEFEC', '#E8F8F6'],
  ['#7C4DFF', '#A78BFF', '#E2D8FF', '#F2EDFF'],
  ['#FF6B5B', '#FF8A7A', '#FFDDD8', '#FFF0ED'],
  ['#D99A00', '#FFC83D', '#FFE7A0', '#FFF5D4'],
];

/** Set the level colour variables on this page and keep them current. */
export function initLevelTint(): void {
  const r = document.documentElement.style;
  watchGame((g) => {
    const t = TINTS[Math.min(levelOf(g.xp).index, TINTS.length - 1)] ?? TINTS[0]!;
    r.setProperty('--lv-l', t[0]); r.setProperty('--lv-d', t[1]); r.setProperty('--hl', t[2]); r.setProperty('--hr', t[3]);
  });
  addEventListener('scroll', (e) => {
    const t = e.target as HTMLElement | Document;
    const y = t instanceof HTMLElement ? t.scrollTop : scrollY;
    r.setProperty('--py', `${-y * 0.4}px`);
  }, { passive: true, capture: true });
}

export function useGame(): Game | null {
  const [g, setG] = useState<Game | null>(null);
  useEffect(() => watchGame(setG), []);
  return g;
}

/** Show badge, quest and level-up notices that were earned while this page was closed. */
export function useNotices(): void {
  const g = useGame();
  const n = g?.pending.length ?? 0;
  useEffect(() => {
    if (!n) return;
    void drainNotices().then((list) => list.forEach((x, i) => setTimeout(() => toast(`${x.title}: ${x.desc}`, x.icon), i * 700)));
  }, [n]);
}

/** Level badge, XP bar and streak flame for the popup header. */
export function LevelBar({ g }: { g: Game }) {
  const l = levelOf(g.xp);
  const s = streakOf(g);
  return (
    <div>
      <div className="flex items-center gap-2.5 text-xs">
        <span className="rounded-full px-2.5 py-0.5 font-semibold whitespace-nowrap" style={{ background: '#FFD23F', color: '#1B1A2E' }}>Lv {l.index + 1} {l.name}</span>
        <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--hero-btn)' }}>
          <motion.div className="h-full rounded-full" style={{ background: 'var(--lv)' }} initial={{ width: 0 }} animate={{ width: `${l.pct}%` }} transition={{ duration: 0.8, ease: [0.2, 0, 0, 1] }} />
        </div>
        <span className="tabular-nums opacity-80 whitespace-nowrap">{g.xp} / {l.next} XP</span>
      </div>
      {s.now > 0 && <div className="absolute right-16 top-4 flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--hero-btn)' }}><span className="flame">🔥</span>{s.now}</div>}
    </div>
  );
}

export function Quests({ g }: { g: Game }) {
  const today = g.days[dayKey()] ?? 0;
  const state: Record<string, boolean> = { fill: g.q.done.includes('fill') || today >= 5, answer: g.q.done.includes('answer'), move: g.q.done.includes('move') };
  const n = QUESTS.filter((q) => state[q.id]).length;
  return (
    <div className="glass p-3 space-y-1.5">
      <div className="flex justify-between text-xs font-semibold"><span>Daily quests</span><span className="tm font-medium">{n} of {QUESTS.length}</span></div>
      {QUESTS.map((q) => (
        <div key={q.id} className="flex items-center gap-2.5 text-[13px] py-1">
          <span className="w-5 h-5 rounded-[7px] grid place-items-center shrink-0 border transition-all" style={state[q.id] ? { background: '#2BBF8A', borderColor: '#2BBF8A' } : { borderColor: 'var(--muted)' }}>
            {state[q.id] && <svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 6.5l2.5 2.5L10 3" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          </span>
          <span className={state[q.id] ? 'tm line-through' : ''}>{q.id === 'fill' ? `Fill 5 applications (${Math.min(today, 5)}/5)` : q.label}</span>
          <span className="ml-auto text-[11px] font-semibold ta">+15</span>
        </div>
      ))}
    </div>
  );
}

/** Settings > Progress: level, streak calendar, badges and last week's recap. */
export function ProgressTab() {
  const g = useGame();
  if (!g) return null;
  const l = levelOf(g.xp);
  const s = streakOf(g);
  const r = weekRecap(g);
  const cells = Array.from({ length: 28 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (27 - i));
    return g.days[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`] ?? 0;
  });
  const shade = ['var(--line)', '#FFE9A8', '#FFD23F', '#FF9A3F', '#FF6B5B'];
  const bestDay = r.best[1] ? new Date(r.best[0] + 'T00:00').toLocaleDateString(undefined, { weekday: 'long' }) : '';
  const copy = () => { void navigator.clipboard.writeText(`ApplyZen last week: ${r.total} applications${bestDay ? `, best day ${bestDay} (${r.best[1]})` : ''}. Level ${l.index + 1} ${l.name}, ${s.now} day streak.`); toast('Recap copied'); };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="hero !p-4 rounded-[18px]">
          <div className="text-xl font-semibold">Lv {l.index + 1} {l.name}</div>
          <div className="text-xs opacity-75 mb-3">{l.next - g.xp} XP to the next level</div>
          <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--hero-btn)' }}><div className="h-full rounded-full" style={{ width: `${l.pct}%`, background: 'var(--lv)' }} /></div>
        </div>
        <div className="rounded-[18px] p-4" style={{ background: 'var(--raised)' }}>
          <div className="text-xl font-semibold">🔥 {s.now} day streak</div>
          <div className="text-xs t2">Best {s.best} days{s.freezeLeft ? ', 1 rest day free this week' : ''}</div>
          <div className="grid gap-1 mt-3" style={{ gridTemplateColumns: 'repeat(14, 1fr)' }}>
            {cells.map((n, i) => <i key={i} className="aspect-square rounded-[5px]" style={{ background: shade[Math.min(n, 4)] }} />)}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2.5">
        {BADGES.map((b) => {
          const on = !!g.badges[b.id];
          return (
            <div key={b.id} title={b.hint} className="glass !rounded-2xl p-3 text-center text-[11px] t2" style={on ? undefined : { opacity: 0.55, filter: 'grayscale(1)' }}>
              <div className="w-10 h-10 rounded-[14px] mx-auto mb-1.5 grid place-items-center text-xl" style={{ background: 'var(--tint)' }}>{b.icon}</div>
              <b className="block text-xs font-semibold" style={{ color: 'var(--text)' }}>{b.name}</b>{on ? 'Unlocked' : b.hint}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-4 rounded-[18px] p-4 text-sm" style={{ border: '1px dashed var(--muted)' }}>
        <div><div className="text-2xl font-semibold tabular-nums">{r.total}</div><div className="text-xs t2">applications last week</div></div>
        <div className="flex-1 text-xs t2">{bestDay ? `Best day ${bestDay}, ${r.best[1]} filled.` : 'No applications last week.'} {g.xp} XP total.</div>
        <button className="btn text-xs" onClick={copy}>Copy recap</button>
      </div>
    </div>
  );
}
