import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { MAX_BYTES, extractText } from '../resume/extract';
import { mergeParsed, parseResumeText } from '../resume/parse';
import type { ParseReply } from '../shared/messages';
import type { Profile } from '../shared/schema';
import {
  ResumeMeta, addResume, deleteResume, getKeys, getProfile, getResumeFile, getSettings, listResumes,
  setDefaultResume, setProfile, setSettings,
} from '../shared/storage';

const CONSENT =
  'This sends your full resume text, including name, email and phone, to your chosen AI provider (Settings > AI). Continue?';
const REPLACE =
  'Replace your current experience, education and projects with the ones from this resume? Contact details and skills are only filled where empty.';

const hasLists = (p: Profile) => p.experience.length + p.education.length + p.projects.length > 0;

/** Step 1 of setup: upload a resume, fill the profile from it. */
export function ResumeTab({ onFilled }: { onFilled: (summary: string) => void }) {
  const [files, setFiles] = useState<ResumeMeta[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(true);
  const lastText = useRef('');

  const load = () => listResumes().then(setFiles);
  useEffect(() => {
    void load();
    void getSettings().then((s) => setAuto(s.autoAttachResume));
  }, []);

  const hasKey = async () => {
    try {
      return Object.keys(await getKeys()).length > 0;
    } catch {
      return false;
    }
  };

  async function askAI(text: string): Promise<Partial<Profile> | null> {
    if (!confirm(CONSENT)) return null;
    setMsg('Asking the AI…');
    const r = (await chrome.runtime.sendMessage({ type: 'PARSE_RESUME_AI', text })) as ParseReply;
    if (!r.ok) {
      setMsg(`AI parse failed: ${r.error} Using the quick read instead.`);
      return null;
    }
    return r.parsed;
  }

  /** Apply parsed data. The first source wins; later ones only fill what is still empty. */
  async function apply(sources: Array<[string, Partial<Profile>]>, replaceLists: boolean) {
    let profile = await getProfile();
    const changed: string[] = [];
    for (const [i, [, parsed]] of sources.entries()) {
      // "Replace" clears the lists once, for the primary source only, so later sources just fill gaps.
      const base = replaceLists && i === 0 ? { ...profile, experience: [], education: [], projects: [] } : profile;
      const r = mergeParsed(base, parsed);
      profile = r.profile;
      changed.push(...r.changed);
    }
    if (!changed.length) return setMsg('Nothing new to add. Your profile already has these.');
    await setProfile(profile);
    const summary = `Filled: ${[...new Set(changed)].join(', ')}. Existing values were kept.`;
    setMsg(summary);
    onFilled(summary);
  }

  async function textOf(file: File) {
    try {
      return await extractText(file);
    } catch (e) {
      setMsg((e as Error).message);
      return '';
    }
  }

  async function onPick(f: File | undefined) {
    if (!f) return;
    if (f.size > MAX_BYTES) return setMsg('File is over 5 MB.');
    setBusy(true);
    setMsg('Reading…');
    try {
      const text = await textOf(f);
      if (!text) return;
      await addResume(f.name, f.type, new Uint8Array(await f.arrayBuffer()));
      await load();
      lastText.current = text;
      if (text.trim().length < 80)
        return setMsg('Saved, but no text found. This looks like a scanned image, so it cannot be parsed. It can still be attached to forms.');

      const quick = parseResumeText(text);
      const sources: Array<[string, Partial<Profile>]> = [['Quick read', quick]];
      if (await hasKey()) {
        const ai = await askAI(text);
        if (ai) sources.unshift(['AI parse', ai]);
      } else {
        setMsg('Read the basics locally. Add a free AI key (AI tab) for the most accurate experience and projects.');
      }
      await apply(sources, false);
    } catch (e) {
      setMsg(`Failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function reparse(id: string | undefined, ai: boolean) {
    let text = lastText.current;
    if (id) {
      const rec = await getResumeFile(id);
      if (!rec) return;
      text = await textOf(new File([rec.bytes as BlobPart], rec.meta.name, { type: rec.meta.type }));
    }
    if (!text) return setMsg('Upload a resume first.');
    setBusy(true);
    try {
      const replace = hasLists(await getProfile()) && confirm(REPLACE);
      const sources: Array<[string, Partial<Profile>]> = [['Quick read', parseResumeText(text)]];
      if (ai) {
        const parsed = await askAI(text);
        if (!parsed) return;
        sources.unshift(['AI parse', parsed]);
      }
      await apply(sources, replace);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm t2">
        Upload your resume (PDF or DOCX, up to 5 MB). ApplyZen reads it to fill your profile. The file stays in this
        browser, is encrypted if you turned on the passphrase, and the default file is attached to application forms.
      </p>
      <label className="glass p-8 block text-center cursor-pointer text-sm hover:border-(--accent) transition-colors border-dashed">
        {busy ? 'Working…' : 'Click to choose your resume'}
        <input type="file" accept=".pdf,.docx,application/pdf" className="hidden" disabled={busy}
          onChange={(e) => { void onPick(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      <label className="flex gap-2 items-center text-sm">
        <input type="checkbox" checked={auto} onChange={async (e) => {
          setAuto(e.target.checked);
          await setSettings({ ...(await getSettings()), autoAttachResume: e.target.checked });
        }} />
        Attach the default resume automatically when a form has a resume upload field
      </label>
      {msg && <div className="text-sm tw">{msg}</div>}
      {files.map((f) => (
        <motion.div layout key={f.id} className="glass p-3 flex items-center gap-3 text-sm flex-wrap">
          <div className="flex-1 min-w-0">
            <div className="truncate font-medium">{f.name}</div>
            <div className="text-xs t2">{Math.round(f.size / 1024)} KB · {new Date(f.addedAt).toLocaleDateString()}</div>
          </div>
          <label className="text-xs flex gap-1 items-center">
            <input type="radio" name="def" checked={f.isDefault} onChange={async () => { await setDefaultResume(f.id); void load(); }} />
            default
          </label>
          <button className="btn text-xs" disabled={busy} onClick={() => void reparse(f.id, false)}>Re-read</button>
          <button className="btn text-xs" disabled={busy} onClick={() => void reparse(f.id, true)}>Parse with AI</button>
          <button className="btn text-xs" onClick={async () => {
            const rec = await getResumeFile(f.id);
            if (!rec) return;
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([rec.bytes as BlobPart], { type: rec.meta.type }));
            a.download = rec.meta.name;
            a.click();
          }}>Download</button>
          <button className="btn text-xs" onClick={async () => { await deleteResume(f.id); void load(); }}>Delete</button>
        </motion.div>
      ))}
    </div>
  );
}
