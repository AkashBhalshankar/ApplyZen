import { useEffect, useState } from 'react';
import { Icon } from '../ui/icons';
import { getApps, getKeys, getProfile, getQA, hasVault, listResumes } from '../shared/storage';

/** Card at the top of every Settings tab: coloured icon tile, one friendly line and a live status chip. */
const META: Record<string, { color: string; title: string; line: string; icon: string }> = {
  Progress: { color: '#FFD23F', title: 'Your run', line: 'XP, streak and badges. Keep the streak alive.', icon: 'bolt' },
  Profile: { color: 'var(--lv)', title: 'Your character sheet', line: 'Fill it once. Every form after that is one click.', icon: 'user' },
  Resume: { color: '#FF6B5B', title: 'Resume drop', line: 'Upload it and your profile fills itself.', icon: 'upload' },
  Answers: { color: '#2BBF8A', title: 'Answer stash', line: 'Save a good answer once, reuse it everywhere.', icon: 'chat' },
  AI: { color: '#8B5CF6', title: 'AI power-ups', line: 'Optional. Add a key and drafts write themselves.', icon: 'key' },
  Security: { color: '#0E9F9A', title: 'Lock it down', line: 'A passphrase keeps your data private even on this device.', icon: 'shield' },
  Tracker: { color: 'var(--lv)', title: 'Job board', line: 'Drag cards forward. Every move earns XP.', icon: 'board' },
  Backup: { color: '#FF9A3F', title: 'Save file', line: 'Export your data so a reset never costs you progress.', icon: 'archive' },
  About: { color: '#8A87A0', title: 'Under the hood', line: 'What stays on your device and what leaves it.', icon: 'info' },
};

const KEY_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'city', 'country', 'linkedin', 'workAuthorization', 'noticePeriod', 'yearsExperience', 'summary'] as const;

async function chipFor(tab: string): Promise<{ text: string; pct?: number } | null> {
  try {
    if (tab === 'Profile') {
      const p = (await getProfile()) as unknown as Record<string, unknown>;
      const n = KEY_FIELDS.filter((k) => String(p[k] ?? '').trim()).length;
      return { text: `${Math.round((n / KEY_FIELDS.length) * 100)}% complete`, pct: (n / KEY_FIELDS.length) * 100 };
    }
    if (tab === 'Resume') { const r = await listResumes(); return { text: r.length ? `${r.length} saved` : 'None yet' }; }
    if (tab === 'Answers') { const q = await getQA(); return { text: `${q.length} saved`, pct: Math.min(100, (q.length / 20) * 100) }; }
    if (tab === 'AI') { const k = await getKeys(); const n = Object.values(k).filter(Boolean).length; return { text: n ? `${n} key${n > 1 ? 's' : ''} added` : 'Off' }; }
    if (tab === 'Security') return { text: (await hasVault()) ? 'Encrypted' : 'Not encrypted' };
    if (tab === 'Tracker') { const a = await getApps(); return { text: `${a.length} tracked` }; }
  } catch { /* locked vault: no chip */ }
  return null;
}

export function TabHero({ tab }: { tab: string }) {
  const m = META[tab];
  const [chip, setChip] = useState<{ text: string; pct?: number } | null>(null);
  useEffect(() => { setChip(null); void chipFor(tab).then(setChip); }, [tab]);
  if (!m) return null;
  return (
    <div className="glass p-4 flex items-center gap-4 mb-5">
      <span className="w-12 h-12 rounded-2xl grid place-items-center shrink-0" style={{ background: m.color, color: m.color === '#FFD23F' ? '#1B1A2E' : '#fff' }}>
        <Icon name={m.icon} size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-base font-semibold leading-tight">{m.title}</div>
        <div className="text-sm t2">{m.line}</div>
      </div>
      {chip && (
        <div className="shrink-0 text-right">
          <span className="inline-block rounded-full px-3 py-1 text-xs font-semibold" style={{ background: 'color-mix(in srgb, var(--lv) 14%, var(--surface))', color: 'var(--lv)' }}>{chip.text}</span>
          {chip.pct !== undefined && (
            <div className="mt-2 h-1.5 w-28 ml-auto rounded-full overflow-hidden" style={{ background: 'var(--line)' }}>
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${chip.pct}%`, background: chip.pct >= 100 ? '#2BBF8A' : 'var(--lv)' }} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
