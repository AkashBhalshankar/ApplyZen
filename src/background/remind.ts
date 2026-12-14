import { getApps } from '../shared/storage';

/**
 * Opt-in reminders: an interview coming up, and jobs that have gone quiet.
 * Runs from one hourly alarm, stays silent outside 9am to 8pm, and never repeats a reminder.
 */
const REMIND_KEY = 'zen-remind';
const SENT_KEY = 'zen-reminded';
const DAY = 86_400_000;
const STALE_DAYS = 7;

const notify = (id: string, title: string, message: string) =>
  chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('public/icons/128.png'), title, message });

async function check(): Promise<void> {
  const store = await chrome.storage.local.get([REMIND_KEY, SENT_KEY]);
  if (!store[REMIND_KEY]) return;
  const hour = new Date().getHours();
  if (hour < 9 || hour >= 20) return;
  const sent = new Set<string>((store[SENT_KEY] as string[] | undefined) ?? []);
  const fresh: string[] = [];
  const apps = await getApps();
  const now = Date.now();

  for (const a of apps) {
    if (a.status !== 'interview' || !a.interviewAt) continue;
    const left = a.interviewAt - now;
    if (left <= 0) continue;
    const slot = left <= 3_600_000 ? '1' : left <= DAY ? '24' : '';
    const key = `${a.id}:${a.interviewAt}:${slot}`;
    if (!slot || sent.has(key)) continue;
    fresh.push(key);
    notify(key, slot === '1' ? 'Interview in under an hour' : 'Interview within 24 hours', `${a.title || a.host}. Open the prep card and run the checklist.`);
  }

  const today = new Date().toDateString();
  const stale = apps.filter((a) => (a.status === 'filled' || a.status === 'applied') && Math.floor((now - (a.movedAt ?? a.date)) / DAY) >= STALE_DAYS).length;
  const staleKey = `stale:${today}`;
  if (stale > 0 && !sent.has(staleKey)) {
    fresh.push(staleKey);
    notify(staleKey, `${stale} job${stale > 1 ? 's' : ''} need a nudge`, 'They have been quiet for a week. A short follow-up can restart the conversation.');
  }

  if (fresh.length) await chrome.storage.local.set({ [SENT_KEY]: [...sent, ...fresh].slice(-200) });
}

export function watchReminders(): void {
  const arm = () => chrome.alarms.get('zen-remind').then((a) => { if (!a) chrome.alarms.create('zen-remind', { periodInMinutes: 60, delayInMinutes: 1 }); });
  void arm();
  chrome.runtime.onStartup.addListener(() => void arm());
  chrome.runtime.onInstalled.addListener(() => void arm());
  chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'zen-remind') void check(); });
  chrome.notifications.onClicked.addListener((id) => {
    void chrome.tabs.create({ url: chrome.runtime.getURL('src/options/index.html#tracker') });
    chrome.notifications.clear(id);
  });
}
