import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Confetti } from '../ui/confetti';
import { Empty } from '../ui/empty';
import { toast } from '../ui/toast';
import { useTilt } from '../ui/tilt';
import { onMove, onNudge, onPrepDone } from '../shared/game';
import { deleteApp, getApps, getProfile, getQA, putApp } from '../shared/storage';
import type { Application, QAItem } from '../shared/schema';

const STATUSES = ['filled', 'applied', 'interview', 'offer', 'rejected'] as const;
type Status = (typeof STATUSES)[number];
const STAGE_LABEL: Record<Status, string> = { filled: 'Drafted', applied: 'Sent', interview: 'Talking', offer: 'Offer', rejected: 'Nope' };
const STAGE_COLOR: Record<Status, string> = { filled: '#8A87A0', applied: '#3B5BFF', interview: '#FFD23F', offer: '#2BBF8A', rejected: '#FF6B5B' };

const DAY = 86_400_000;
const STALE_DAYS = 7;
const daysSince = (a: Application) => Math.floor((Date.now() - (a.movedAt ?? a.date)) / DAY);
const waiting = (a: Application) => a.status === 'filled' || a.status === 'applied';
export const isStale = (a: Application) => waiting(a) && daysSince(a) >= STALE_DAYS;

/** Green while fresh, amber in the middle, coral once a job needs a nudge. */
const heat = (d: number) => (d < 4 ? '#2BBF8A' : d < STALE_DAYS ? '#E0A800' : '#FF6B5B');

const PREP = [
  { id: 'research', label: 'Research the company' },
  { id: 'questions', label: 'Prepare 3 questions to ask' },
  { id: 'setup', label: 'Test camera, mic and link' },
  { id: 'answers', label: 'Review your saved answers' },
] as const;

function countdown(at?: number): string {
  if (!at) return '';
  const ms = at - Date.now();
  if (ms < -DAY) return 'passed';
  if (ms < 0) return 'now';
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / 3_600_000);
  return d > 0 ? `in ${d}d ${h}h` : h > 0 ? `in ${h}h` : 'in under an hour';
}

const toLocalInput = (t?: number) => {
  if (!t) return '';
  const d = new Date(t - new Date(t).getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

/** Furthest stage any job has reached, as a path that fills in as jobs move forward. */
function StagePath({ apps }: { apps: Application[] }) {
  const path = STATUSES.slice(0, 4);
  const reached = Math.max(0, ...apps.map((a) => path.indexOf(a.status as (typeof path)[number])));
  return (
    <div className="flex items-center px-1 pb-5" aria-label="Furthest stage reached">
      {path.map((st, i) => (
        <div key={st} className="flex items-center flex-1 last:flex-none">
          <div className="relative">
            <span className="w-6 h-6 rounded-full grid place-items-center text-[11px] font-semibold border-2 transition-colors"
              style={i <= reached ? { background: STAGE_COLOR[st], borderColor: STAGE_COLOR[st], color: '#1B1A2E' } : { borderColor: 'var(--line)', color: 'var(--muted)', background: 'var(--raised)' }}>{i + 1}</span>
            <span className="absolute top-7 left-1/2 -translate-x-1/2 text-[10px] tm whitespace-nowrap">{STAGE_LABEL[st]}</span>
          </div>
          {i < path.length - 1 && (
            <span className="flex-1 h-1 mx-1 rounded-full overflow-hidden" style={{ background: 'var(--line)' }}>
              <motion.span className="block h-full" style={{ background: 'var(--lv)' }} initial={{ width: 0 }} animate={{ width: i < reached ? '100%' : 0 }} transition={{ duration: 0.5 }} />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Short polite follow-up. Plain template, so nothing leaves the device. */
async function followUp(a: Application): Promise<string> {
  let name = '';
  try { const p = await getProfile(); name = `${p.firstName} ${p.lastName}`.trim(); } catch { /* locked vault: sign off without a name */ }
  const when = new Date(a.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  const where = a.company ? ` at ${a.company}` : ` (${a.host})`;
  return `Hi,\n\nI applied for the ${a.title || 'open'} role${where} on ${when} and wanted to follow up. I am still very interested and happy to share anything that would help your review.\n\nThanks for your time,\n${name}`.trimEnd();
}

function TrackerCard({ a, move, remove, nudge, open }: { a: Application; move: (id: string, s: Status) => void; remove: () => void; nudge: () => void; open: () => void }) {
  const tilt = useTilt(5);
  const d = daysSince(a);
  const stale = isStale(a);
  return (
    <motion.div layout draggable {...tilt}
      onDragStart={(e) => (e as unknown as DragEvent).dataTransfer?.setData('text/plain', a.id)}
      style={{ ...tilt.style, borderLeft: `3px solid ${STAGE_COLOR[a.status]}` }}
      className="rounded-lg bg-(--raised) border border-(--line) p-2 text-xs space-y-1.5 cursor-grab active:cursor-grabbing active:rotate-2 active:shadow-lg">
      <div className="truncate font-medium text-sm">{a.title || a.host}</div>
      <a className="ta truncate block" href={a.url} target="_blank" rel="noreferrer">{a.host}</a>
      {waiting(a) && (
        <div title={`${d} day${d === 1 ? '' : 's'} without a move`}>
          <div className="flex justify-between tm"><span>{d === 0 ? 'Today' : `${d}d waiting`}</span>{stale && <span className="tw font-semibold">Time to nudge</span>}</div>
          <div className="h-1 rounded-full overflow-hidden mt-1" style={{ background: 'var(--line)' }}>
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, (d / 10) * 100)}%`, background: heat(d) }} />
          </div>
        </div>
      )}
      {a.status === 'interview' && a.interviewAt && <div className="tm">Interview {countdown(a.interviewAt)}</div>}
      {(a.contact || a.salary || a.next) && <div className="tm truncate">{[a.contact, a.salary, a.next].filter(Boolean).join(' · ')}</div>}
      <div className="flex items-center gap-1">
        <select aria-label="Stage" className="inp !py-0.5 !px-1 !text-xs" value={a.status} onChange={(e) => move(a.id, e.target.value as Status)}>
          {STATUSES.map((x) => <option key={x} value={x}>{STAGE_LABEL[x]}</option>)}
        </select>
        <button className="btn !px-2 !py-0.5 text-xs" aria-label="Notes and contact" title="Notes and contact" onClick={open}>{a.notes || a.contact || a.salary || a.next ? '✎' : '+'}</button>
        <button className="btn !px-2 !py-0.5 text-xs" aria-label="Remove" onClick={remove}>×</button>
      </div>
      {stale && <button className="btn btn-pri w-full !py-1 text-xs" onClick={nudge}>Nudge</button>}
    </motion.div>
  );
}

/** Interview mode: date, countdown, checklist and the saved answers closest to this job. */
function PrepCard({ a, answers, save }: { a: Application; answers: QAItem[]; save: (next: Application) => Promise<void> }) {
  const done = a.prep ?? [];
  const pct = (done.length / PREP.length) * 100;
  const words = useMemo(() => new Set((a.title || '').toLowerCase().split(/\W+/).filter((w) => w.length > 3)), [a.title]);
  const picks = useMemo(() => {
    const score = (q: QAItem) => [...words].filter((w) => `${q.question} ${q.answer}`.toLowerCase().includes(w)).length;
    return [...answers].sort((x, y) => score(y) - score(x) || y.updatedAt - x.updatedAt).slice(0, 3);
  }, [answers, words]);
  const toggle = async (id: string) => {
    const next = done.includes(id) ? done.filter((x) => x !== id) : [...done, id];
    await save({ ...a, prep: next });
    if (next.length === PREP.length && done.length < PREP.length) await onPrepDone();
  };
  return (
    <div className="glass p-4 space-y-3" style={{ borderColor: STAGE_COLOR.interview }}>
      <div className="flex items-center gap-3 flex-wrap">
        <span className="w-10 h-10 rounded-2xl grid place-items-center text-xl shrink-0" style={{ background: STAGE_COLOR.interview }}>🎤</span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold truncate">Interview mode: {a.title || a.host}</div>
          <div className="text-xs t2">{a.interviewAt ? `Interview ${countdown(a.interviewAt)}` : 'Pick the date to start the countdown'}</div>
        </div>
        <input type="datetime-local" aria-label="Interview date and time" className="inp !w-auto text-xs" value={toLocalInput(a.interviewAt)}
          onChange={(e) => void save({ ...a, interviewAt: e.target.value ? new Date(e.target.value).getTime() : undefined })} />
      </div>
      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--line)' }}>
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: pct === 100 ? '#2BBF8A' : 'var(--lv)' }} />
      </div>
      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1">
        {PREP.map((p) => (
          <label key={p.id} className="flex items-center gap-2.5 text-sm py-1 cursor-pointer">
            <input type="checkbox" className="sr-only" checked={done.includes(p.id)} onChange={() => void toggle(p.id)} />
            <span className="w-5 h-5 rounded-[7px] grid place-items-center shrink-0 border transition-all"
              style={done.includes(p.id) ? { background: '#2BBF8A', borderColor: '#2BBF8A' } : { borderColor: 'var(--muted)' }}>
              {done.includes(p.id) && <svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 6.5l2.5 2.5L10 3" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            </span>
            <span className={done.includes(p.id) ? 'tm line-through' : ''}>{p.label}</span>
          </label>
        ))}
      </div>
      {picks.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs t2 font-semibold">Your answers to rehearse</div>
          {picks.map((q) => (
            <button key={q.id} className="w-full text-left rounded-xl p-2.5 text-xs transition-colors hover:bg-(--tint)" style={{ background: 'var(--raised)' }}
              onClick={() => { void navigator.clipboard.writeText(q.answer); toast('Answer copied'); }}>
              <span className="block font-semibold truncate">{q.question}</span>
              <span className="block t2 line-clamp-2">{q.answer}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}


const FIELD = 'inp text-sm';

/** Recruiter, salary, next step and a free note for one job. */
function DetailsModal({ a, save, close }: { a: Application; save: (n: Application) => Promise<void>; close: () => void }) {
  const [d, setD] = useState({ contact: a.contact ?? '', salary: a.salary ?? '', next: a.next ?? '', notes: a.notes ?? '' });
  const commit = async () => { await save({ ...a, contact: d.contact.trim() || undefined, salary: d.salary.trim() || undefined, next: d.next.trim() || undefined, notes: d.notes.trim() || undefined }); toast('Details saved'); close(); };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center p-4" style={{ background: 'rgba(27,26,46,.45)' }} onClick={close}>
      <motion.div initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} className="glass p-5 w-full max-w-md space-y-3" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Job details">
        <div className="font-semibold truncate">{a.title || a.host}</div>
        <label className="block"><span className="lbl">Recruiter or contact</span><input className={FIELD} value={d.contact} onChange={(e) => setD({ ...d, contact: e.target.value })} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="lbl">Salary</span><input className={FIELD} value={d.salary} onChange={(e) => setD({ ...d, salary: e.target.value })} /></label>
          <label className="block"><span className="lbl">Next step</span><input className={FIELD} value={d.next} onChange={(e) => setD({ ...d, next: e.target.value })} /></label>
        </div>
        <label className="block"><span className="lbl">Notes</span><textarea className={`${FIELD} min-h-24`} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} /></label>
        <div className="flex gap-2 justify-end"><button className="btn" onClick={close}>Cancel</button><button className="btn btn-pri" onClick={() => void commit()}>Save</button></div>
      </motion.div>
    </motion.div>
  );
}

/** Track a job you applied to outside ApplyZen. */
function QuickAdd({ add, close }: { add: (a: Application) => Promise<void>; close: () => void }) {
  const [title, setTitle] = useState(''); const [company, setCompany] = useState(''); const [url, setUrl] = useState('');
  const go = async () => {
    if (!title.trim()) return;
    let host = company.trim() || 'Added by hand', href = url.trim();
    try { if (href) host = new URL(href).host; } catch { href = ''; }
    await add({ id: `manual-${crypto.randomUUID()}`, url: href, host, title: title.trim(), company: company.trim(), status: 'applied', date: Date.now() });
    close();
  };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center p-4" style={{ background: 'rgba(27,26,46,.45)' }} onClick={close}>
      <motion.div initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} className="glass p-5 w-full max-w-md space-y-3" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Track a job">
        <div className="font-semibold">Track a job</div>
        <label className="block"><span className="lbl">Role</span><input autoFocus className={FIELD} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void go()} /></label>
        <label className="block"><span className="lbl">Company</span><input className={FIELD} value={company} onChange={(e) => setCompany(e.target.value)} /></label>
        <label className="block"><span className="lbl">Link (optional)</span><input className={FIELD} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></label>
        <div className="flex gap-2 justify-end"><button className="btn" onClick={close}>Cancel</button><button className="btn btn-pri" disabled={!title.trim()} onClick={() => void go()}>Add to Sent</button></div>
      </motion.div>
    </motion.div>
  );
}

/** Response numbers from the jobs you track. A reply is any job that moved past Drafted and Sent. */
function Stats({ apps }: { apps: Application[] }) {
  const sent = apps.filter((a) => a.status !== 'filled');
  const replied = sent.filter((a) => a.status === 'interview' || a.status === 'offer' || a.status === 'rejected');
  const interviews = apps.filter((a) => a.status === 'interview' || a.status === 'offer').length;
  const rate = sent.length ? Math.round((replied.length / sent.length) * 100) : 0;
  const gaps = replied.map((a) => Math.max(0, Math.round(((a.movedAt ?? a.date) - a.date) / DAY)));
  const avg = gaps.length ? Math.round(gaps.reduce((x, y) => x + y, 0) / gaps.length) : null;
  const per10 = apps.length ? Math.round((interviews / apps.length) * 100) / 10 : 0;
  const byDay = new Map<number, { n: number; r: number }>();
  for (const a of sent) {
    const k = new Date(a.date).getDay(); const v = byDay.get(k) ?? { n: 0, r: 0 };
    v.n++; if (replied.includes(a)) v.r++; byDay.set(k, v);
  }
  const best = [...byDay.entries()].filter(([, v]) => v.r > 0).sort((x, y) => y[1].r / y[1].n - x[1].r / x[1].n || y[1].n - x[1].n)[0];
  const dayName = best ? new Date(2024, 0, 7 + best[0]).toLocaleDateString(undefined, { weekday: 'long' }) : 'Not enough data';
  const cards: [string, string, string][] = [
    ['Response rate', sent.length ? `${rate}%` : 'None yet', '#3B5BFF'],
    ['Days to a reply', avg === null ? 'None yet' : `${avg}`, '#2BBF8A'],
    ['Interviews per 10', apps.length ? `${per10}` : 'None yet', '#FFD23F'],
    ['Best day to apply', dayName, '#FF6B5B'],
  ];
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
      {cards.map(([label, value, c]) => (
        <div key={label} className="rounded-2xl p-3" style={{ background: 'var(--raised)' }}>
          <div className="text-xs t2 flex items-center gap-1.5"><i className="w-2 h-2 rounded-full inline-block" style={{ background: c }} />{label}</div>
          <div className="text-lg font-semibold tabular-nums mt-0.5">{value}</div>
        </div>
      ))}
    </div>
  );
}

function RemindToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => { void chrome.storage.local.get('zen-remind').then((r) => setOn(!!r['zen-remind'])); }, []);
  const flip = async () => {
    const next = !on;
    if (next && Notification.permission === 'denied') { toast('Notifications are blocked in your browser settings'); return; }
    setOn(next);
    await chrome.storage.local.set({ 'zen-remind': next });
    toast(next ? 'Reminders on. Interviews and stale jobs, 9am to 8pm' : 'Reminders off');
  };
  return (
    <button className="btn text-xs flex items-center gap-1.5" aria-pressed={on} onClick={() => void flip()}>
      <span className="w-2 h-2 rounded-full" style={{ background: on ? '#2BBF8A' : 'var(--muted)' }} />Reminders {on ? 'on' : 'off'}
    </button>
  );
}

type Cele = { kind: 'offer' | 'rejected'; title: string } | null;

function Celebration({ c, close }: { c: NonNullable<Cele>; close: () => void }) {
  const offer = c.kind === 'offer';
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center" style={{ background: 'rgba(27,26,46,.45)' }} onClick={close}>
      {offer && <Confetti />}
      <motion.div initial={{ scale: 0.8, y: 20 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        className="glass p-8 text-center max-w-sm space-y-3" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={offer ? 'Offer' : 'Rejection'}>
        <div className="text-6xl">{offer ? '🏆' : '🌱'}</div>
        <div className="text-2xl font-semibold">{offer ? 'You got an offer' : 'Nope, next one'}</div>
        <div className="text-sm t2 truncate">{c.title}</div>
        <p className="text-sm t2">{offer ? 'Take a breath, then read the details slowly before you answer.' : 'Every nope is data. One fill today keeps your streak alive.'}</p>
        <button className="btn btn-pri w-full" onClick={close}>{offer ? 'Nice' : 'Got it'}</button>
      </motion.div>
    </motion.div>
  );
}

export function TrackerTab() {
  const [apps, setApps] = useState<Application[]>([]);
  const [answers, setAnswers] = useState<QAItem[]>([]);
  const [over, setOver] = useState<string | null>(null);
  const [cele, setCele] = useState<Cele>(null);
  const [q, setQ] = useState(''); const [stage, setStage] = useState<'all' | Status | 'stale'>('all');
  const [detail, setDetail] = useState<Application | null>(null);
  const [adding, setAdding] = useState(false);
  const load = () => getApps().then(setApps);
  useEffect(() => { void load(); void getQA().then(setAnswers); }, []);
  const csv = () => {
    const rows = [['date', 'host', 'title', 'status', 'url'], ...apps.map((a) => [new Date(a.date).toISOString(), a.host, a.title, a.status, a.url])];
    const blob = new Blob([rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'applications.csv'; a.click();
  };
  const save = async (next: Application) => { setApps((x) => x.map((a) => (a.id === next.id ? next : a))); await putApp(next); };
  const move = async (id: string, status: Status) => {
    const a = apps.find((x) => x.id === id);
    if (!a || a.status === status) return;
    await save({ ...a, status, movedAt: Date.now() });
    await onMove(a.status, status);
    if (status === 'offer' || status === 'rejected') setCele({ kind: status, title: a.title || a.host });
    void load();
  };
  const nudge = async (a: Application) => {
    await navigator.clipboard.writeText(await followUp(a));
    await save({ ...a, nudgedAt: Date.now(), movedAt: Date.now() });
    await onNudge();
    toast('Follow-up copied. Paste it into your email or message');
  };
  const remove = async (a: Application) => {
    await deleteApp(a.id);
    void load();
    toast(`Removed ${a.title || a.host}`, '🗑️', { label: 'Undo', run: () => { void putApp(a).then(load); } });
  };
  const shown = apps.filter((a) => {
    if (stage === 'stale' ? !isStale(a) : stage !== 'all' && a.status !== stage) return false;
    const t = q.trim().toLowerCase();
    return !t || `${a.title} ${a.host} ${a.company} ${a.contact ?? ''}`.toLowerCase().includes(t);
  });
  const stale = apps.filter(isStale).length;
  const talking = apps.filter((a) => a.status === 'interview');
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center gap-3 flex-wrap">
        <div className="text-sm t2">{apps.length} tracked{stale > 0 && <span className="tw font-semibold"> · {stale} need a nudge</span>}. Drag a card to change its stage.</div>
        <div className="flex gap-2 flex-wrap">
          <RemindToggle />
          <button className="btn text-xs" onClick={() => setAdding(true)}>Track a job</button>
          <button className="btn text-xs" onClick={csv}>Export CSV</button>
        </div>
      </div>
      {apps.length > 0 && <Stats apps={apps} />}
      {apps.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          <input className="inp !w-56 text-sm" placeholder="Search" aria-label="Search jobs" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="inp !w-40 text-sm" aria-label="Filter by stage" value={stage} onChange={(e) => setStage(e.target.value as typeof stage)}>
            <option value="all">All stages</option>
            {STATUSES.map((x) => <option key={x} value={x}>{STAGE_LABEL[x]}</option>)}
            <option value="stale">Needs a nudge</option>
          </select>
          {(q || stage !== 'all') && <button className="btn text-xs" onClick={() => { setQ(''); setStage('all'); }}>Clear</button>}
        </div>
      )}
      {!apps.length && <Empty icon="board" title="Nothing tracked yet" hint="Fill an application and it lands here. Drag cards between stages as it moves." />}
      {talking.map((a) => <PrepCard key={a.id} a={a} answers={answers} save={save} />)}
      {apps.length > 0 && <StagePath apps={apps} />}
      {apps.length > 0 && (
        <div className="grid grid-cols-5 gap-2 overflow-x-auto pb-2">
          {STATUSES.map((st) => {
            const col = shown.filter((a) => a.status === st);
            return (
              <div key={st}
                onDragOver={(e) => { e.preventDefault(); setOver(st); }}
                onDragLeave={() => setOver((o) => (o === st ? null : o))}
                onDrop={(e) => { e.preventDefault(); setOver(null); void move(e.dataTransfer.getData('text/plain'), st); }}
                style={over === st ? { boxShadow: `inset 0 0 0 2px ${STAGE_COLOR[st]}` } : undefined}
                className={`min-w-40 rounded-xl p-2 space-y-2 border transition-all ${over === st ? 'bg-(--raised-hi) border-transparent' : 'bg-(--surface) border-(--line)'}`}>
                <div className="flex items-center justify-between px-1 text-xs t2">
                  <span className="flex items-center gap-1.5"><i className="w-2 h-2 rounded-full inline-block" style={{ background: STAGE_COLOR[st] }} />{STAGE_LABEL[st]}</span>
                  <span className="tabular-nums tm">{col.length}</span>
                </div>
                {col.map((a) => <TrackerCard key={a.id} a={a} move={move} nudge={() => void nudge(a)} open={() => setDetail(a)} remove={() => void remove(a)} />)}
                {!col.length && <div className="px-1 py-3 text-xs tm text-center">Empty</div>}
              </div>
            );
          })}
        </div>
      )}
      <AnimatePresence>{detail && <DetailsModal a={detail} save={save} close={() => setDetail(null)} />}</AnimatePresence>
      <AnimatePresence>{adding && <QuickAdd add={async (a) => { await putApp(a); void load(); toast('Job added to Sent'); }} close={() => setAdding(false)} />}</AnimatePresence>
      <AnimatePresence>{cele && <Celebration c={cele} close={() => setCele(null)} />}</AnimatePresence>
    </div>
  );
}
