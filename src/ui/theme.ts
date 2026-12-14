export type Theme = 'dark' | 'light';
const KEY = 'zen-theme';

/** Apply the saved theme to this page and follow later changes made in Settings. */
export function initTheme(): void {
  const set = (t?: unknown) => { document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light'; };
  void chrome.storage.local.get(KEY).then((r) => set(r[KEY]));
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c[KEY]) set(c[KEY].newValue); });
}

export const getTheme = async (): Promise<Theme> => ((await chrome.storage.local.get(KEY))[KEY] === 'dark' ? 'dark' : 'light');
export const setTheme = (t: Theme) => chrome.storage.local.set({ [KEY]: t });
export const THEME_KEY = KEY;
