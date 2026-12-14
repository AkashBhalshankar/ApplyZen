import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion } from 'motion/react';
import { Logo } from '../ui/logo';
import { TabHero } from './tabhero';
import { initLevelTint, ProgressTab, useGame, useNotices } from '../ui/game';
import { onAnswerSaved } from '../shared/game';
import '../ui/styles.css';
import { useTilt } from '../ui/tilt';
import { Icon } from '../ui/icons';
import { Empty } from '../ui/empty';
import { Confetti } from '../ui/confetti';
import { TrackerTab, isStale } from './tracker';
import { Toaster, toast } from '../ui/toast';
import { Theme, getTheme, initTheme, setTheme } from '../ui/theme';
import { PROVIDERS } from '../llm/providers';
import { ResumeTab } from './ResumeTab';
import { PROVIDER_IDS, Profile, ProviderId, QAItem, Settings, Application, emptyProfile } from '../shared/schema';
import {
  deleteApp, deleteQA, disableLock, eraseAll, enableLock, exportAll, getApps, getKeys, getProfile, getQA,
  getSettings, hasVault, importAll, isVaultLocked, lockNow, putApp, putQA, setKey, setProfile, setSettings, unlock,
} from '../shared/storage';

initTheme();
initLevelTint();

const TAB_ICON: Record<string, string> = { Progress: 'bolt', Profile: 'user', Resume: 'upload', Answers: 'chat', AI: 'key', Security: 'shield', Tracker: 'board', Backup: 'archive', About: 'info' };

const TABS = ['Progress', 'Profile', 'Resume', 'Answers', 'AI', 'Security', 'Tracker', 'Backup', 'About'] as const;
type Tab = (typeof TABS)[number];

function FastToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => { void chrome.storage.local.get('zen-fast').then((r) => setOn(!!r['zen-fast'])); }, []);
  const flip = () => { setOn(!on); void chrome.storage.local.set({ 'zen-fast': !on }); };
  return (
    <div className="mt-3 px-1">
      <button role="switch" aria-checked={on} onClick={flip} className="flex items-center gap-2 text-xs t2 hover:text-(--text) transition-colors" title="Skips the scan sweep and field highlights on the page for the quickest fill">
        <span className={`w-8 h-[18px] rounded-full p-0.5 transition-colors ${on ? 'bg-(--accent)' : 'bg-(--raised-hi)'}`}>
          <span className={`block w-3.5 h-3.5 rounded-full bg-white transition-transform ${on ? 'translate-x-3.5' : ''}`} />
        </span>
        Fast mode
      </button>
    </div>
  );
}

function DevToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => { void chrome.storage.local.get('zen-dev').then((r) => setOn(!!r['zen-dev'])); }, []);
  const flip = () => { setOn(!on); void chrome.storage.local.set({ 'zen-dev': !on }); };
  return (
    <div className="mt-4 px-1">
      <button role="switch" aria-checked={on} onClick={flip} className="flex items-center gap-2 text-xs t2 hover:text-(--text) transition-colors" title="Shows a fill log in the panel and types values in visibly">
        <span className={`w-8 h-[18px] rounded-full p-0.5 transition-colors ${on ? 'bg-(--accent)' : 'bg-(--raised-hi)'}`}>
          <span className={`block w-3.5 h-3.5 rounded-full bg-white transition-transform ${on ? 'translate-x-3.5' : ''}`} />
        </span>
        Dev mode
      </button>
    </div>
  );
}

function ThemeToggle() {
  const [t, setT] = useState<Theme>('dark');
  useEffect(() => { void getTheme().then(setT); }, []);
  const pick = (n: Theme) => { setT(n); void setTheme(n); };
  return (
    <div className="mt-4 md:mt-6 px-1" role="group" aria-label="Theme">
      <div className="text-xs tm mb-1">Theme</div>
      <div className="flex bg-(--surface) border border-(--line) rounded-lg p-0.5 w-fit">
        {(['dark', 'light'] as const).map((n) => (
          <button key={n} onClick={() => pick(n)} aria-pressed={t === n}
            className={`px-3 py-1 text-xs rounded-md capitalize transition-colors ${t === n ? 'btn-pri' : 't2 hover:text-(--text)'}`}>{n}</button>
        ))}
      </div>
    </div>
  );
}

function Field({ label, value, onChange, area }: { label: string; value: string; onChange: (v: string) => void; area?: boolean }) {
  return (
    <label className="block">
      <span className="lbl">{label}</span>
      {area ? <textarea className="inp min-h-20" value={value} onChange={(e) => onChange(e.target.value)} />
        : <input className="inp" value={value} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
}

function ProfileTab() {
  const [p, setP] = useState<Profile>(emptyProfile());
  const [base, setBase] = useState('');
  useEffect(() => { void getProfile().then((x) => { setP(x); setBase(JSON.stringify(x)); }).catch(() => {}); }, []);
  const dirty = !!base && JSON.stringify(p) !== base;
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => { setP({ ...p, [k]: v }); };
  const text = (k: keyof Profile, label: string) => (
    <Field key={k} label={label} value={String(p[k] ?? '')} onChange={(v) => set(k, v as never)} />
  );
  const save = async () => { await setProfile(p); setBase(JSON.stringify(p)); toast('Profile saved'); };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        {text('firstName', 'First name')}{text('lastName', 'Last name')}
        {text('email', 'Email')}{text('phone', 'Phone')}
        {text('address', 'Address')}{text('city', 'City')}
        {text('state', 'State')}{text('country', 'Country')}
        {text('postalCode', 'Postal code')}{text('linkedin', 'LinkedIn URL')}
        {text('github', 'GitHub URL')}{text('website', 'Website / portfolio')}
        {text('workAuthorization', 'Work authorization')}{text('needsSponsorship', 'Needs sponsorship (Yes/No)')}
        {text('noticePeriod', 'Notice period (days)')}{text('yearsExperience', 'Years of experience (number)')}
        {text('currentCtc', 'Current CTC (per year)')}{text('expectedCtc', 'Expected CTC (per year)')}
        {text('willingToRelocate', 'Willing to relocate (Yes/No)')}
      </div>
      <Field area label="Summary" value={p.summary} onChange={(v) => set('summary', v)} />
      <Field label="Skills (comma separated)" value={p.skills.join(', ')}
        onChange={(v) => set('skills', v.split(',').map((s) => s.trim()).filter(Boolean))} />

      <Section title="Experience" onAdd={() => set('experience', [...p.experience, { company: '', title: '', location: '', start: '', end: '', current: false, bullets: [] }])}>
        {p.experience.map((e, i) => (
          <div key={i} className="glass p-3 grid grid-cols-2 gap-2">
            <Field label="Company" value={e.company} onChange={(v) => set('experience', p.experience.map((x, j) => j === i ? { ...x, company: v } : x))} />
            <Field label="Title" value={e.title} onChange={(v) => set('experience', p.experience.map((x, j) => j === i ? { ...x, title: v } : x))} />
            <Field label="Location" value={e.location} onChange={(v) => set('experience', p.experience.map((x, j) => j === i ? { ...x, location: v } : x))} />
            <Field label="Start (YYYY-MM)" value={e.start} onChange={(v) => set('experience', p.experience.map((x, j) => j === i ? { ...x, start: v } : x))} />
            <Field label="End (YYYY-MM)" value={e.end} onChange={(v) => set('experience', p.experience.map((x, j) => j === i ? { ...x, end: v, current: !v } : x))} />
            <div className="col-span-2">
              <Field area label="Bullets (one per line)" value={e.bullets.join('\n')}
                onChange={(v) => set('experience', p.experience.map((x, j) => j === i ? { ...x, bullets: v.split('\n') } : x))} />
            </div>
            <button className="btn text-xs w-fit" onClick={() => set('experience', p.experience.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
      </Section>

      <Section title="Education" onAdd={() => set('education', [...p.education, { school: '', location: '', degree: '', field: '', start: '', end: '', gpa: '' }])}>
        {p.education.map((e, i) => (
          <div key={i} className="glass p-3 grid grid-cols-2 gap-2">
            <Field label="School" value={e.school} onChange={(v) => set('education', p.education.map((x, j) => j === i ? { ...x, school: v } : x))} />
            <Field label="Degree" value={e.degree} onChange={(v) => set('education', p.education.map((x, j) => j === i ? { ...x, degree: v } : x))} />
            <Field label="Field" value={e.field} onChange={(v) => set('education', p.education.map((x, j) => j === i ? { ...x, field: v } : x))} />
            <Field label="Location" value={e.location} onChange={(v) => set('education', p.education.map((x, j) => j === i ? { ...x, location: v } : x))} />
            <Field label="Start" value={e.start} onChange={(v) => set('education', p.education.map((x, j) => j === i ? { ...x, start: v } : x))} />
            <Field label="End" value={e.end} onChange={(v) => set('education', p.education.map((x, j) => j === i ? { ...x, end: v } : x))} />
            <Field label="GPA" value={e.gpa} onChange={(v) => set('education', p.education.map((x, j) => j === i ? { ...x, gpa: v } : x))} />
            <button className="btn text-xs w-fit" onClick={() => set('education', p.education.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
      </Section>


      <Section title="Projects" onAdd={() => set('projects', [...p.projects, { name: '', tech: '', link: '', start: '', end: '', bullets: [] }])}>
        {p.projects.map((x, i) => (
          <div key={i} className="glass p-3 grid grid-cols-2 gap-2">
            <Field label="Name" value={x.name} onChange={(v) => set('projects', p.projects.map((y, j) => j === i ? { ...y, name: v } : y))} />
            <Field label="Tech (comma separated)" value={x.tech} onChange={(v) => set('projects', p.projects.map((y, j) => j === i ? { ...y, tech: v } : y))} />
            <Field label="Start (YYYY-MM)" value={x.start} onChange={(v) => set('projects', p.projects.map((y, j) => j === i ? { ...y, start: v } : y))} />
            <Field label="End (YYYY-MM, empty = ongoing)" value={x.end} onChange={(v) => set('projects', p.projects.map((y, j) => j === i ? { ...y, end: v } : y))} />
            <div className="col-span-2">
              <Field label="Link" value={x.link} onChange={(v) => set('projects', p.projects.map((y, j) => j === i ? { ...y, link: v } : y))} />
            </div>
            <div className="col-span-2">
              <Field area label="Bullets (one per line)" value={x.bullets.join(String.fromCharCode(10))}
                onChange={(v) => set('projects', p.projects.map((y, j) => j === i ? { ...y, bullets: v.split(String.fromCharCode(10)) } : y))} />
            </div>
            <button className="btn text-xs w-fit" onClick={() => set('projects', p.projects.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
      </Section>

      <Section title="Certifications" onAdd={() => set('certifications', [...p.certifications, { name: '', issuer: '', date: '', link: '' }])}>
        {p.certifications.map((x, i) => (
          <div key={i} className="glass p-3 grid grid-cols-2 gap-2">
            <Field label="Certification name" value={x.name} onChange={(v) => set('certifications', p.certifications.map((y, j) => j === i ? { ...y, name: v } : y))} />
            <Field label="Issued by" value={x.issuer} onChange={(v) => set('certifications', p.certifications.map((y, j) => j === i ? { ...y, issuer: v } : y))} />
            <Field label="Date (YYYY-MM or YYYY)" value={x.date} onChange={(v) => set('certifications', p.certifications.map((y, j) => j === i ? { ...y, date: v } : y))} />
            <Field label="Link or credential ID" value={x.link} onChange={(v) => set('certifications', p.certifications.map((y, j) => j === i ? { ...y, link: v } : y))} />
            <button className="btn text-xs w-fit" onClick={() => set('certifications', p.certifications.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
      </Section>


      <div className="flex items-center gap-3">
        <motion.button whileTap={{ scale: 0.96 }} className="btn btn-pri" onClick={save}>Save profile</motion.button>
        <button className="btn" onClick={async () => {
          const { buildResumePdf, resumeFilename } = await import('../resume/pdf');
          const { bytes } = await buildResumePdf(p);
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
          a.download = resumeFilename(p);
          a.click();
        }}>Download resume PDF</button>
      </div>
      <AnimatePresence>
        {dirty && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.18 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 glass px-4 py-2 flex items-center gap-3 text-sm shadow-lg">
            <span className="t2">Unsaved changes</span>
            <button className="btn text-xs" onClick={() => setP(JSON.parse(base) as Profile)}>Discard</button>
            <button className="btn btn-pri text-xs" onClick={save}>Save</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Section({ title, onAdd, children }: { title: string; onAdd: () => void; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between"><h3 className="font-medium text-sm">{title}</h3>
        <button className="btn text-xs" onClick={onAdd}>+ Add</button></div>
      {children}
    </div>
  );
}

function AnswersTab() {
  const [items, setItems] = useState<QAItem[]>([]);
  const [q, setQ] = useState(''); const [a, setA] = useState('');
  const load = () => getQA().then(setItems);
  useEffect(() => { void load(); }, []);
  const add = async () => {
    if (!q.trim() || !a.trim()) return;
    await putQA({ id: crypto.randomUUID(), question: q.trim(), answer: a.trim(), updatedAt: Date.now() });
    await onAnswerSaved();
    setQ(''); setA(''); void load(); toast('Answer saved');
  };
  return (
    <div className="space-y-4">
      <p className="text-sm t2">Saved answers are reused for similar questions before any AI is called.</p>
      <div className="glass p-3 space-y-2">
        <Field label="Question" value={q} onChange={setQ} />
        <Field area label="Answer" value={a} onChange={setA} />
        <button className="btn btn-pri" onClick={add}>Add to bank</button>
      </div>
      {!items.length && <Empty icon="chat" title="No saved answers yet" hint="Add one above, or save a draft from the panel. It is reused before any AI is called." />}
      {items.map((it) => (
        <motion.div layout key={it.id} className="glass p-3 text-sm space-y-1">
          <div className="font-medium">{it.question}</div>
          <div className="t2 whitespace-pre-wrap">{it.answer}</div>
          <button className="btn text-xs" onClick={async () => { await deleteQA(it.id); void load(); }}>Delete</button>
        </motion.div>
      ))}
    </div>
  );
}

function AITab() {
  const [s, setS] = useState<Settings | null>(null);
  const [keys, setKeys] = useState<Partial<Record<ProviderId, string>>>({});
  const [note, setNote] = useState('');
  useEffect(() => { void getSettings().then(setS); void getKeys().then(setKeys).catch(() => setNote('Unlock vault to edit keys.')); }, []);
  if (!s) return null;
  const upd = async (n: Settings) => { setS(n); await setSettings(n); };

  async function saveKey(id: ProviderId, key: string) {
    const granted = await chrome.permissions.request({ origins: [PROVIDERS[id].hostPermission] });
    if (!granted) return setNote(`Permission for ${PROVIDERS[id].label} was denied.`);
    await setKey(id, key.trim());
    setKeys({ ...keys, [id]: key.trim() });
    if (key.trim() && !s!.providerOrder.includes(id)) await upd({ ...s!, providerOrder: [...s!.providerOrder, id] });
    toast(`${PROVIDERS[id].label} key saved`);
  }
  const move = (id: ProviderId, d: -1 | 1) => {
    const o = [...s.providerOrder]; const i = o.indexOf(id); const j = i + d;
    if (i < 0 || j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j]!, o[i]!]; void upd({ ...s, providerOrder: o });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm t2">Bring your own key. Free tiers work. The first provider in the order is tried first, then the next on failure.</p>
      {PROVIDER_IDS.map((id) => (
        <div key={id} className="glass p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="font-medium text-sm">{PROVIDERS[id].label}</div>
            <a className="text-xs ta" href={PROVIDERS[id].keyUrl} target="_blank" rel="noreferrer">Get free key ↗</a>
          </div>
          <div className="flex gap-2">
            <input className="inp" type="password" placeholder="API key" defaultValue={keys[id] ?? ''}
              onBlur={(e) => e.target.value !== (keys[id] ?? '') && saveKey(id, e.target.value)} />
            <input className="inp !w-56" placeholder={PROVIDERS[id].defaultModel} value={s.models[id] ?? ''}
              onChange={(e) => upd({ ...s, models: { ...s.models, [id]: e.target.value } })} />
          </div>
          {s.providerOrder.includes(id) && (
            <div className="flex gap-1 items-center text-xs t2">
              Priority {s.providerOrder.indexOf(id) + 1}
              <button className="btn !py-0.5 !px-2" onClick={() => move(id, -1)}>↑</button>
              <button className="btn !py-0.5 !px-2" onClick={() => move(id, 1)}>↓</button>
            </div>
          )}
        </div>
      ))}
      <div className="glass p-3 space-y-2 text-sm">
        <label className="flex gap-2 items-center"><input type="checkbox" checked={s.maskPII} onChange={(e) => upd({ ...s, maskPII: e.target.checked })} />
          Mask personal data (name, email, phone, employers) before sending to AI</label>
        <div className="flex gap-3 items-center">
          <span className="lbl !mb-0">Default answer length</span>
          {(['short', 'medium', 'long'] as const).map((l) => (
            <button key={l} className={`btn !py-1 ${s.answerLength === l ? 'btn-pri' : ''}`} onClick={() => upd({ ...s, answerLength: l })}>{l}</button>
          ))}
          <span className="lbl !mb-0 ml-4">Tone</span>
          {(['formal', 'casual'] as const).map((t) => (
            <button key={t} className={`btn !py-1 ${s.tone === t ? 'btn-pri' : ''}`} onClick={() => upd({ ...s, tone: t })}>{t}</button>
          ))}
        </div>
      </div>
      {note && <div className="text-sm tw">{note}</div>}
    </div>
  );
}

function SecurityTab() {
  const [has, setHas] = useState(false); const [locked, setLocked] = useState(false);
  const [pass, setPass] = useState(''); const [msg, setMsg] = useState('');
  const refresh = async () => { setHas(await hasVault()); setLocked(await isVaultLocked()); };
  useEffect(() => { void refresh(); }, []);
  return (
    <div className="space-y-4 max-w-md">
      <p className="text-sm t2">A passphrase encrypts your profile and API keys (AES-GCM, PBKDF2). Forget it and the data cannot be recovered. Unlocked state is kept in memory only and clears when the browser closes.</p>
      <input className="inp" type="password" placeholder="Passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
      <div className="flex gap-2 flex-wrap">
        {!has && <button className="btn btn-pri" onClick={async () => { if (pass.length < 8) return setMsg('Use 8+ characters.'); await enableLock(pass); setPass(''); setMsg('Encryption on.'); void refresh(); }}>Enable encryption</button>}
        {has && locked && <button className="btn btn-pri" onClick={async () => { setMsg((await unlock(pass)) ? 'Unlocked.' : 'Wrong passphrase.'); setPass(''); void refresh(); }}>Unlock</button>}
        {has && !locked && <button className="btn" onClick={async () => { await lockNow(); void refresh(); }}>Lock now</button>}
        {has && !locked && <button className="btn" onClick={async () => { await disableLock(); setMsg('Encryption off.'); void refresh(); }}>Remove encryption</button>}
      </div>
      <div className="text-sm t2">Status: {!has ? 'not encrypted' : locked ? 'locked' : 'unlocked'}</div>
      {msg && <div className="text-sm tw">{msg}</div>}
    </div>
  );
}

function BackupTab() {
  const [msg, setMsg] = useState('');
  return (
    <div className="space-y-3 max-w-md">
      <p className="text-sm t2">Export contains profile, answers, tracker and settings. API keys are never exported.</p>
      <button className="btn btn-pri" onClick={async () => {
        const blob = new Blob([await exportAll()], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'applyzen-backup.json'; a.click();
      }}>Export JSON</button>
      <input type="file" accept="application/json" className="text-sm block" onChange={async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        try { await importAll(await f.text()); setMsg('Imported.'); toast('Backup imported'); } catch (err) { setMsg(`Import failed: ${(err as Error).message}`); }
      }} />
      {msg && <div className="text-sm tw">{msg}</div>}
    </div>
  );
}

function AboutTab() {
  const [sure, setSure] = useState(false);
  const rows = [
    ['Stored on this device', 'Your profile, answers, tracker, settings and resume files live in this browser. ApplyZen has no server and no account.'],
    ['Sent to AI', 'Only when you ask for a draft, a cover letter or a resume parse. The text goes to the provider you chose, with your name, email, phone and employers masked if that setting is on.'],
    ['Never automatic', 'ApplyZen fills fields and stops. It never clicks Submit or Next for you.'],
  ];
  return (
    <div className="space-y-4 max-w-xl">
      <div className="glass p-4 space-y-3">
        {rows.map(([t, d]) => (
          <div key={t}><div className="text-sm font-medium">{t}</div><div className="text-sm t2">{d}</div></div>
        ))}
      </div>
      <div className="text-xs tm">Version {chrome.runtime.getManifest().version}</div>
      <div className="glass p-4 space-y-2">
        <div className="text-sm font-medium">Delete all my data</div>
        <div className="text-sm t2">Removes your profile, API keys, answers, tracker, resume files and settings from this browser. It cannot be undone, so export a backup first if you want one.</div>
        {!sure ? (
          <button className="btn text-xs" onClick={() => setSure(true)}>Delete everything</button>
        ) : (
          <div className="flex items-center gap-2">
            <button className="btn text-xs !border-(--err) !text-(--err)" onClick={async () => { await eraseAll(); location.reload(); }}>Yes, delete everything</button>
            <button className="btn text-xs" onClick={() => setSure(false)}>Cancel</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Welcome({ onStart }: { onStart: () => void }) {
  const steps = [
    { icon: 'upload', t: 'Drop your resume', h: 'ApplyZen reads it and fills your details' },
    { icon: 'user', t: 'Check your details', h: 'Fix anything it missed, it takes a minute' },
    { icon: 'bolt', t: 'Fill an application', h: 'Open a job page and press Alt+Shift+F. You review, then submit yourself' },
  ];
  return (
    <div className="max-w-xl mx-auto p-8 pt-20 space-y-6">
      <div className="flex items-center gap-3">
        <Logo size={40} />
        <h1 className="text-3xl font-semibold tracking-tight">Welcome to ApplyZen</h1>
      </div>
      <p className="t2">Set up once, then fill any job application in seconds.</p>
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={s.t} className="glass p-4 flex items-center gap-4">
            <span className="w-8 h-8 rounded-full bg-(--tint) grid place-items-center text-sm font-medium tabular-nums shrink-0">{i + 1}</span>
            <span className="flex-1"><span className="block text-sm font-medium">{s.t}</span><span className="block text-xs t2">{s.h}</span></span>
            <span className="tm"><Icon name={s.icon} /></span>
          </li>
        ))}
      </ol>
      <div className="flex items-center gap-4">
        <button className="btn btn-pri" onClick={onStart}>Get started</button>
        <span className="text-xs tm">Everything stays on this device</span>
      </div>
    </div>
  );
}

function App() {
  const [tab, setTab] = useState<Tab>(
    (({ '#progress': 'Progress', '#resume': 'Resume', '#profile': 'Profile', '#ai': 'AI', '#tracker': 'Tracker', '#security': 'Security', '#answers': 'Answers', '#about': 'About' }) as Record<string, Tab>)[location.hash] ?? 'Profile',
  );
  useNotices();
  // Once you have jobs, the board is the home screen.
  useEffect(() => { if (!location.hash) void getApps().then((a) => { if (a.length) setTab((t) => (t === 'Profile' ? 'Tracker' : t)); }); }, []);
  const game = useGame();
  const [stale, setStale] = useState(0);
  const [seen, setSeen] = useState<number | null>(null);
  const badgeCount = Object.keys(game?.badges ?? {}).length;
  useEffect(() => { void getApps().then((a) => setStale(a.filter(isStale).length)); }, [tab]);
  useEffect(() => { void chrome.storage.local.get('zen-seen-badges').then((r) => setSeen(Number(r['zen-seen-badges'] ?? 0))); }, []);
  useEffect(() => {
    if (tab === 'Progress' && game && seen !== badgeCount) { setSeen(badgeCount); void chrome.storage.local.set({ 'zen-seen-badges': badgeCount }); }
  }, [tab, badgeCount, game, seen]);
  // Number keys jump between tabs, unless you are typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return;
      const t = TABS[Number(e.key) - 1];
      if (t) setTab(t);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const [egg, setEgg] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [welcomed, setWelcomed] = useState<boolean | null>(null);
  useEffect(() => { void chrome.storage.local.get('zen-welcomed').then((r) => setWelcomed(!!r['zen-welcomed'])); }, []);
  const [notice, setNotice] = useState('');

  // Typing "zen" outside a field is a small reward.
  useEffect(() => {
    let buf = '';
    const onKey = (e: KeyboardEvent) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) || e.key.length !== 1) return;
      buf = (buf + e.key.toLowerCase()).slice(-3);
      if (buf === 'zen') { setEgg(true); setTimeout(() => setEgg(false), 2600); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  // First run: an empty profile starts on the Resume tab so the profile can be filled from a resume.
  useEffect(() => {
    void getProfile()
      .then((p) => {
        const empty = !p.firstName && !p.email && !p.experience.length;
        setFresh(empty);
        if (empty) setTab('Resume');
      })
      .catch(() => {});
  }, []);

  if (fresh && welcomed === false) {
    return <Welcome onStart={() => { void chrome.storage.local.set({ 'zen-welcomed': true }); setWelcomed(true); }} />;
  }

  return (
    <div className="max-w-6xl mx-auto p-8 sm:h-screen sm:flex sm:flex-col">
      <Toaster />
      {egg && <Confetti />}
      <AnimatePresence>{egg && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="fixed bottom-8 left-1/2 -translate-x-1/2 glass px-4 py-2 text-sm z-50">You found it</motion.div>
      )}</AnimatePresence>
      <h1 className="text-3xl font-semibold tracking-tight flex items-center gap-3 mb-8 shrink-0">
        <Logo size={32} />
        ApplyZen
      </h1>
      <div className="grid sm:grid-cols-[200px_1fr] sm:grid-rows-1 gap-8 sm:flex-1 sm:min-h-0">
      <nav className="noscroll flex sm:flex-col gap-1 sm:self-start sm:max-h-full sm:overflow-y-auto flex-wrap sm:flex-nowrap" aria-label="Settings sections">
        {TABS.map((t, i) => (
          <motion.button key={t} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined}
            whileHover={{ x: 4 }} whileTap={{ scale: 0.95 }} transition={{ type: 'spring', stiffness: 500, damping: 28 }}
            className="navbtn relative text-left px-3 py-2 text-sm rounded-xl transition-colors hover:bg-(--raised) hover:text-(--text) t2 aria-[current=page]:text-(--text) aria-[current=page]:hover:bg-transparent">
            {tab === t && <motion.span layoutId="pill" className="absolute inset-0 rounded-xl nav-on" transition={{ type: 'spring', stiffness: 420, damping: 32 }} />}
            <span className="relative flex items-center gap-2.5 w-full" title={`Press ${i + 1}`}><span className="navico grid place-items-center"><Icon name={TAB_ICON[t] ?? 'settings'} /></span>{t}
              <span className="ml-auto flex items-center gap-1.5">
                {t === 'Tracker' && stale > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full text-[11px] font-semibold grid place-items-center" style={{ background: '#FF6B5B', color: '#1B1A2E' }} aria-label={`${stale} jobs need a nudge`}>{stale}</span>}
                {t === 'Progress' && game && seen !== null && badgeCount > seen && tab !== 'Progress' && <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ background: '#FFD23F' }} aria-label="New badge" />}
                <kbd className="navkey font-mono text-[10px] tm border border-(--line) rounded px-1">{i + 1}</kbd>
              </span>
            </span>
          </motion.button>
        ))}
        <ThemeToggle />
        <FastToggle />
        <DevToggle />
      </nav>
      <div className="noscroll space-y-6 min-w-0 sm:h-full sm:overflow-y-auto sm:pr-2 sm:pb-8">
      {fresh && tab === 'Resume' && (
        <div className="glass p-4 text-sm">
          <div className="font-medium mb-1">Step 1 of 2: upload your resume</div>
          ApplyZen fills your profile from it, so you do not type anything twice. You review the result in the next step.
        </div>
      )}
      {notice && tab === 'Profile' && (
        <div className="glass p-4 text-sm">
          <div className="font-medium mb-1">Step 2 of 2: check your profile</div>
          {notice} Fix anything wrong, then click Save profile.
        </div>
      )}
      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          <TabHero tab={tab} />
          {tab === 'Progress' && <ProgressTab />}
          {tab === 'Profile' && <ProfileTab />}
          {tab === 'Resume' && (
            <ResumeTab
              onFilled={(summary) => {
                setNotice(summary);
                if (fresh) {
                  setFresh(false);
                  setTimeout(() => setTab('Profile'), 900);
                }
              }}
            />
          )}
          {tab === 'Answers' && <AnswersTab />}
          {tab === 'AI' && <AITab />}
          {tab === 'Security' && <SecurityTab />}
          {tab === 'Tracker' && <TrackerTab />}
          {tab === 'Backup' && <BackupTab />}
          {tab === 'About' && <AboutTab />}
        </motion.div>
      </AnimatePresence>
      </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
