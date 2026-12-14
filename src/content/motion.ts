/** True when animations should be skipped: the browser asks for less motion, or Fast mode is on in Settings. */
const KEY = 'zen-fast';
let fast = false;
void chrome.storage.local.get(KEY).then((r) => { fast = !!r[KEY]; });
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c[KEY]) fast = !!c[KEY].newValue; });

export const calm = () => fast || matchMedia('(prefers-reduced-motion: reduce)').matches;
