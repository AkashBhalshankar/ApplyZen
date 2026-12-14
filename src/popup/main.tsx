import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, animate, motion } from 'motion/react';
import { useTilt } from '../ui/tilt';
import { Icon } from '../ui/icons';
import { Logo } from '../ui/logo';
import { initLevelTint, LevelBar, Quests, useGame, useNotices } from '../ui/game';
import { Toaster } from '../ui/toast';
import '../ui/styles.css';
import { initTheme } from '../ui/theme';
import { getApps, getKeys, getProfile, hasVault, isVaultLocked, unlock } from '../shared/storage';

initTheme();
initLevelTint();

const DAILY_GOAL = 5;

type Phase = 'idle' | 'working' | 'done' | 'error';

const UNSUPPORTED = 'ApplyZen cannot run on this page. Open the job application in a normal browser tab.';

/** One plain sentence for any failure to reach the page. */
function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/cannot access|extensions gallery|manifest must request|chrome:\/\//i.test(m)) return UNSUPPORTED;
  if (/receiving end|context invalidated/i.test(m)) return 'Tab needs a refresh, then try again';
  return m;
}

/** Send to the page. If no content script is there (tab opened before install, http page), inject it once and retry. */
async function sendToTab(tabId: number, msg: unknown) {
  try {
    return await chrome.tabs.sendMessage(tabId, msg);
  } catch (e) {
    if (!(e as Error).message.includes('Receiving end')) throw e;
    const files = chrome.runtime.getManifest().content_scripts?.[0]?.js ?? [];
    await chrome.scripting.executeScript({ target: { tabId }, files });
    await new Promise((r) => setTimeout(r, 400));
    return await chrome.tabs.sendMessage(tabId, msg);
  }
}

/** Number that eases up from 0 to its value. */
function CountUp({ to }: { to: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const c = animate(0, to, { duration: 0.8, ease: [0.2, 0, 0, 1], onUpdate: (v) => setN(Math.round(v)) });
    return () => c.stop();
  }, [to]);
  return <span className="tabular-nums">{n}</span>;
}

type Match = { score: number; label: string; matched: number; missing: number };

/** Score ring for the job on the current tab, drawn from the same analysis the panel uses. */
function MatchCard({ m, onOpen }: { m: Match; onOpen: () => void }) {
  const C = 2 * Math.PI * 22;
  return (
    <button onClick={onOpen} className="glass !bg-(--tint) p-3 w-full flex items-center gap-3 text-left transition-colors hover:brightness-95" aria-label="Open the full match breakdown">
      <span className="relative w-14 h-14 shrink-0">
        <svg width="56" height="56" viewBox="0 0 56 56" className="-rotate-90">
          <circle cx="28" cy="28" r="22" fill="none" stroke="var(--surface)" strokeWidth="5" />
          <motion.circle cx="28" cy="28" r="22" fill="none" stroke={m.score < 50 ? '#FF6B5B' : m.score < 75 ? '#E0A800' : '#2BBF8A'} strokeWidth="5" strokeLinecap="round"
            strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - m.score / 100) }}
            transition={{ duration: 0.6, ease: [0.2, 0, 0, 1] }} />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-sm font-medium"><CountUp to={m.score} /></span>
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{m.label} match</span>
        <span className="block text-xs t2">{m.matched} keywords matched, {m.missing} missing</span>
      </span>
    </button>
  );
}

const open = (hash: string) => chrome.tabs.create({ url: chrome.runtime.getURL(`src/options/index.html${hash}`) });

function Tick({ done }: { done: boolean }) {
  return done ? (
    <span className="w-5 h-5 rounded-full grid place-items-center bg-(--grad) text-(--accent-ink) shrink-0">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12.5 9.5 18 20 6" /></svg>
    </span>
  ) : (
    <span className="w-5 h-5 rounded-full border border-(--muted) shrink-0" />
  );
}

function ChecklistRow({ r, next }: { r: { done: boolean; icon: string; label: string; hint: string; go: string }; next: boolean }) {
  const tilt = useTilt(4);
  return (
    <motion.button {...tilt} onClick={() => void open(r.go)}
      className={`w-full flex items-center gap-3 text-left rounded-lg px-2 py-2 transition-colors hover:bg-(--raised) ${next ? 'bg-(--raised)' : ''}`}>
      <Tick done={r.done} />
      <span className="min-w-0">
        <span className={`block text-sm ${r.done ? 't2 line-through' : ''}`}>{r.label}</span>
        {!r.done && <span className="block text-xs tm">{r.hint}</span>}
      </span>
      <span className="ml-auto tm"><Icon name={r.icon} /></span>
    </motion.button>
  );
}

/** First-run setup: three steps, each ticked when done. The AI key is optional. */
function Checklist({ setup }: { setup: { resume: boolean; profile: boolean; key: boolean } }) {
  const rows = [
    { done: setup.resume, icon: 'upload', label: 'Drop your resume', hint: 'Fills your details for you', go: '#resume' },
    { done: setup.profile, icon: 'user', label: 'Check your details', hint: 'Fix anything it missed', go: '#profile' },
    { done: setup.key, icon: 'key', label: 'Add a free AI key', hint: 'Optional. Writes the open answers', go: '#ai' },
  ];
  const next = rows.find((r) => !r.done);
  return (
    <div className="glass p-3 space-y-1">
      <div className="text-xs t2 pb-1">Set up, {rows.filter((r) => r.done).length} of {rows.length}</div>
      {rows.map((r) => <ChecklistRow key={r.label} r={r} next={r === next} />)}
    </div>
  );
}

function Popup() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [msg, setMsg] = useState('');
  const [locked, setLocked] = useState(false);
  const [pass, setPass] = useState('');
  const [setup, setSetup] = useState<{ resume: boolean; profile: boolean; key: boolean } | null>(null);
  const [apps, setApps] = useState(0);
  const [week, setWeek] = useState(0);
  const [today, setToday] = useState(0);
  const [match, setMatch] = useState<Match | null>(null);
  const [prog, setProg] = useState('');

  const refresh = async () => {
    const isLocked = await isVaultLocked();
    setLocked(isLocked);
    const all = await getApps();
    setApps(all.length);
    const now = Date.now();
    const day = new Date(); day.setHours(0, 0, 0, 0);
    setWeek(all.filter((a) => now - a.date < 7 * 864e5).length);
    setToday(all.filter((a) => a.date >= day.getTime()).length);
    if (!isLocked) {
      const p = await getProfile();
      const k = await getKeys();
      setSetup({
        resume: !!(p.firstName && p.email),
        profile: !!(p.firstName && p.lastName && p.email && p.phone && p.experience.length && p.education.length),
        key: Object.keys(k).length > 0,
      });
    }
  };
  useEffect(() => {
    void refresh();
    void hasVault();
    // Match score for the job on this tab. Silent when the page has no posting or no script.
    void (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id || !tab.url?.startsWith('http')) return;
        const r = await chrome.tabs.sendMessage(tab.id, { type: 'ATS_SCORE' });
        if (r?.ok) setMatch(r as Match);
      } catch { /* no content script here */ }
    })();
  }, []);

  async function fill() {
    setPhase('working');
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !tab.url?.startsWith('http')) throw new Error(UNSUPPORTED);
      await sendToTab(tab.id, { type: 'FILL_PAGE' });
      // Poll the page for a live count until the pass finishes.
      let last = { running: true, filled: 0, total: 0 };
      for (let i = 0; i < 80 && last.running; i++) {
        await new Promise((r) => setTimeout(r, 250));
        try { last = await chrome.tabs.sendMessage(tab.id, { type: 'FILL_STATUS' }); } catch { break; }
        setProg(last.total ? `${last.filled} of ${last.total} fields` : `${last.filled} filled`);
      }
      setPhase('done');
      setProg(`${last.filled} filled`);
      setMsg('Quick look, then hit submit');
      setTimeout(() => window.close(), 1600);
    } catch (e) {
      setPhase('error');
      setMsg(friendly(e));
    }
  }

  async function check() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !tab.url?.startsWith('http')) throw new Error(UNSUPPORTED);
      await sendToTab(tab.id, { type: 'ATS_SCAN' });
      window.close();
    } catch (e) {
      setMsg(friendly(e));
    }
  }

  async function doUnlock() {
    if (await unlock(pass)) {
      setPass('');
      void refresh();
    } else setMsg('Wrong passphrase');
  }

  const game = useGame();
  const [greeting, setGreeting] = useState(() => { const h = new Date().getHours(); return h < 12 ? 'Good morning, ready to apply' : h < 18 ? 'Good afternoon' : 'Good evening'; });
  useEffect(() => { const t = setTimeout(() => setGreeting('Fill fast, you submit'), 4000); return () => clearTimeout(t); }, []);
  useNotices();
  const label = { idle: 'Fill it for me', working: prog ? `On it, ${prog}` : 'On it', done: prog ? `Done, ${prog}` : 'Done', error: 'Try again' }[phase];

  return (
    <div>
      <Toaster />
      <div className="hero relative">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2.5">
          <Logo size={36} />
          <div><div className="text-xl font-semibold tracking-tight leading-tight">ApplyZen</div><div className="text-xs opacity-80 leading-tight">{greeting}</div></div>
        </div>
        <button className="hero-btn" aria-label="Settings" title="Settings" onClick={() => chrome.runtime.openOptionsPage()}>
          <Icon name="settings" size={18} />
        </button>
      </div>
      {game && <div className="mt-3"><LevelBar g={game} /></div>}
      </div>
      <div className="px-4 pb-4 space-y-3 -mt-9 relative">
      {locked ? (
        <div className="glass p-3 space-y-2">
          <div className="text-sm">Vault locked</div>
          <input className="inp" type="password" placeholder="Passphrase" value={pass}
            onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && doUnlock()} />
          <button className="btn btn-pri w-full" onClick={doUnlock}>Unlock</button>
        </div>
      ) : (
        <>
          <motion.button
            whileTap={{ scale: 0.98 }}
            className="btn btn-pri w-full !py-3 !text-sm relative overflow-hidden"
            disabled={phase === 'working'}
            onClick={fill}
          >
            {phase === 'working' && (
              <motion.span className="absolute inset-0 bg-white/30" initial={{ x: '-100%' }}
                animate={{ x: '100%' }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} />
            )}
            <span className="relative flex items-center justify-center gap-2"><Icon name="bolt" size={18} />{label}</span>
          </motion.button>
          {match ? <MatchCard m={match} onOpen={check} /> : <button className="btn w-full flex items-center justify-center gap-2" onClick={check}><Icon name="target" />Check job match</button>}
          <div className="text-xs tm text-center">Shortcut <kbd className="font-mono text-[11px] bg-(--raised) border border-(--line) rounded px-1.5 py-0.5 t2">Alt+Shift+F</kbd></div>
        </>
      )}

      <AnimatePresence>
        {msg && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="text-xs text-center tw">{msg}</motion.div>
        )}
      </AnimatePresence>

      {game && <Quests g={game} />}
      {setup && !(setup.resume && setup.profile && setup.key) && <Checklist setup={setup} />}
      {(week > 0 || apps > 0) && (
        <div className="grid grid-cols-3 gap-2">
          <div className="tile" style={{ background: 'var(--tile1)' }}><b><CountUp to={week} /></b><i className="dot" style={{ background: '#3B5BFF' }} />this week</div>
          <div className="tile" style={{ background: 'var(--tile2)' }}><b><CountUp to={today} />{today >= DAILY_GOAL ? '' : `/${DAILY_GOAL}`}</b><i className="dot" style={{ background: '#FFD23F' }} />{today >= DAILY_GOAL ? 'goal hit' : 'today'}</div>
          <div className="tile" style={{ background: 'var(--tile3)' }}><b><CountUp to={apps} /></b><i className="dot" style={{ background: '#2BBF8A' }} />tracked</div>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 pt-1">
        <button className="btn pill" onClick={() => void open('#profile')}><Icon name="user" size={14} /><span>Profile</span></button>
        <button className="btn pill" onClick={() => void open('#answers')}><Icon name="chat" size={14} /><span>Answers</span></button>
        <button className="btn pill" onClick={() => void open('#tracker')}><Icon name="board" size={14} /><span>Tracker</span><span className="pill-n"><CountUp to={apps} /></span></button>
      </div>
      <button className="w-full text-xs t2 hover:text-(--text) transition-colors" onClick={() => chrome.runtime.openOptionsPage()}>All settings</button>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Popup /></StrictMode>);
