import { openDB } from 'idb';
import {
  Application,
  Profile,
  QAItem,
  ProviderId,
  Settings,
  emptyProfile,
  profileSchema,
  settingsSchema,
} from './schema';
import { Vault, decryptWithKey, encryptWithKey, keyFromPassphrase, newVaultKey } from './crypto';
import { fromB64, toB64 } from './bytes';

/** Sensitive bundle: profile + API keys. Plain by default, AES-GCM vault when locked. */
interface Bundle {
  profile: Profile;
  keys: Partial<Record<ProviderId, string>>;
}

const local = chrome.storage.local;
const session = chrome.storage.session;

export class LockedError extends Error {
  constructor() {
    super('Vault is locked');
  }
}

async function sessionKey(): Promise<CryptoKey | null> {
  const { sk } = await session.get('sk');
  if (!sk) return null;
  return crypto.subtle.importKey('jwk', sk, 'AES-GCM', true, ['encrypt', 'decrypt']);
}

export async function isVaultLocked(): Promise<boolean> {
  const { vault } = await local.get('vault');
  if (!vault) return false;
  return (await sessionKey()) === null;
}

export async function hasVault(): Promise<boolean> {
  return !!(await local.get('vault')).vault;
}

async function loadBundle(): Promise<Bundle> {
  const { vault, bundle } = (await local.get(['vault', 'bundle'])) as { vault?: Vault; bundle?: Partial<Bundle> };
  if (vault) {
    const key = await sessionKey();
    if (!key) throw new LockedError();
    const raw = JSON.parse(await decryptWithKey(key, vault as Vault));
    return { profile: profileSchema.parse(raw.profile ?? {}), keys: raw.keys ?? {} };
  }
  return {
    profile: profileSchema.parse(bundle?.profile ?? {}),
    keys: bundle?.keys ?? {},
  };
}

async function saveBundle(b: Bundle): Promise<void> {
  const { vault } = await local.get('vault');
  if (vault) {
    const key = await sessionKey();
    if (!key) throw new LockedError();
    const next = await encryptWithKey(key, (vault as Vault).salt, JSON.stringify(b));
    await local.set({ vault: next });
    return;
  }
  await local.set({ bundle: b });
}

export async function enableLock(passphrase: string): Promise<void> {
  const b = await loadBundle();
  const { key, salt } = await newVaultKey(passphrase);
  await local.set({ vault: await encryptWithKey(key, salt, JSON.stringify(b)) });
  await local.remove('bundle');
  await session.set({ sk: await crypto.subtle.exportKey('jwk', key) });
  await convertFiles(true, key, salt);
}

export async function unlock(passphrase: string): Promise<boolean> {
  const { vault } = await local.get('vault');
  if (!vault) return true;
  try {
    const key = await keyFromPassphrase(passphrase, (vault as Vault).salt);
    await decryptWithKey(key, vault as Vault);
    await session.set({ sk: await crypto.subtle.exportKey('jwk', key) });
    return true;
  } catch {
    return false;
  }
}

export async function lockNow(): Promise<void> {
  await session.remove('sk');
}

export async function disableLock(): Promise<void> {
  const b = await loadBundle();
  const { vault } = await local.get('vault');
  const key = await sessionKey();
  if (vault && key) await convertFiles(false, key, (vault as Vault).salt);
  await local.set({ bundle: b });
  await local.remove('vault');
  await session.remove('sk');
}

export const getProfile = async (): Promise<Profile> => (await loadBundle()).profile;
export async function setProfile(profile: Profile): Promise<void> {
  const b = await loadBundle();
  await saveBundle({ ...b, profile });
}

export const getKeys = async () => (await loadBundle()).keys;
export async function setKey(id: ProviderId, key: string): Promise<void> {
  const b = await loadBundle();
  const keys = { ...b.keys };
  if (key) keys[id] = key;
  else delete keys[id];
  await saveBundle({ ...b, keys });
}

export async function getSettings(): Promise<Settings> {
  const { settings } = await local.get('settings');
  return settingsSchema.parse(settings ?? {});
}
export const setSettings = (settings: Settings) => local.set({ settings });

// Q&A bank and tracker use IndexedDB (larger, structured).
const db = () =>
  openDB('applyzen', 2, {
    upgrade(d) {
      for (const name of ['qa', 'apps', 'files']) {
        if (!d.objectStoreNames.contains(name)) d.createObjectStore(name, { keyPath: 'id' });
      }
    },
  });

export async function getQA(): Promise<QAItem[]> {
  return (await db()).getAll('qa');
}
export async function putQA(item: QAItem): Promise<void> {
  await (await db()).put('qa', item);
}
export async function deleteQA(id: string): Promise<void> {
  await (await db()).delete('qa', id);
}

export async function getApps(): Promise<Application[]> {
  const all = await (await db()).getAll('apps');
  return all.sort((a, b) => b.date - a.date);
}
export async function putApp(a: Application): Promise<void> {
  await (await db()).put('apps', a);
}
export async function deleteApp(id: string): Promise<void> {
  await (await db()).delete('apps', id);
}

// ---------- resume files ----------
// Stored as base64. When the vault is on they are AES-GCM encrypted with the same key.

export interface ResumeMeta {
  id: string;
  name: string;
  type: string;
  size: number;
  addedAt: number;
  isDefault: boolean;
}
interface ResumeRecord extends ResumeMeta {
  b64?: string; // plain
  enc?: Vault; // encrypted base64
}

const meta = ({ b64: _b, enc: _e, ...m }: ResumeRecord): ResumeMeta => m;

export async function listResumes(): Promise<ResumeMeta[]> {
  const all = (await (await db()).getAll('files')) as ResumeRecord[];
  return all.map(meta).sort((a, b) => b.addedAt - a.addedAt);
}

export async function addResume(name: string, type: string, bytes: Uint8Array): Promise<ResumeMeta> {
  const { vault } = await local.get('vault');
  const rec: ResumeRecord = {
    id: crypto.randomUUID(), name, type, size: bytes.length, addedAt: Date.now(),
    isDefault: (await listResumes()).length === 0,
  };
  if (vault) {
    const key = await sessionKey();
    if (!key) throw new LockedError();
    rec.enc = await encryptWithKey(key, (vault as Vault).salt, toB64(bytes));
  } else rec.b64 = toB64(bytes);
  await (await db()).put('files', rec);
  return meta(rec);
}

async function recordBytes(rec: ResumeRecord): Promise<Uint8Array> {
  if (rec.enc) {
    const key = await sessionKey();
    if (!key) throw new LockedError();
    return fromB64(await decryptWithKey(key, rec.enc));
  }
  return fromB64(rec.b64 ?? '');
}

export async function getResumeFile(id?: string): Promise<{ meta: ResumeMeta; bytes: Uint8Array } | null> {
  const d = await db();
  const all = (await d.getAll('files')) as ResumeRecord[];
  const rec = id ? all.find((r) => r.id === id) : all.find((r) => r.isDefault);
  return rec ? { meta: meta(rec), bytes: await recordBytes(rec) } : null;
}

export async function setDefaultResume(id: string): Promise<void> {
  const d = await db();
  const all = (await d.getAll('files')) as ResumeRecord[];
  for (const r of all) await d.put('files', { ...r, isDefault: r.id === id });
}

export async function deleteResume(id: string): Promise<void> {
  const d = await db();
  await d.delete('files', id);
  const rest = (await d.getAll('files')) as ResumeRecord[];
  if (rest.length && !rest.some((r) => r.isDefault)) await d.put('files', { ...rest[0]!, isDefault: true });
}

/** Re-encrypt (on) or decrypt (off) every stored file when the vault changes. */
async function convertFiles(toEncrypted: boolean, key: CryptoKey, salt: string): Promise<void> {
  const d = await db();
  for (const r of (await d.getAll('files')) as ResumeRecord[]) {
    if (toEncrypted && r.b64) {
      const { b64, ...rest } = r;
      await d.put('files', { ...rest, enc: await encryptWithKey(key, salt, b64) });
    } else if (!toEncrypted && r.enc) {
      const { enc, ...rest } = r;
      await d.put('files', { ...rest, b64: await decryptWithKey(key, enc) });
    }
  }
}

export async function exportAll(): Promise<string> {
  const profile = await getProfile();
  return JSON.stringify(
    { profile, settings: await getSettings(), qa: await getQA(), apps: await getApps() },
    null,
    2,
  ); // API keys intentionally excluded.
}

export async function importAll(json: string): Promise<void> {
  const data = JSON.parse(json);
  if (data.profile) await setProfile(profileSchema.parse(data.profile));
  if (data.settings) await setSettings(settingsSchema.parse(data.settings));
  for (const q of data.qa ?? []) await putQA(q);
  for (const a of data.apps ?? []) await putApp(a);
}

/** Wipe everything ApplyZen keeps in this browser: settings, profile, keys, answers, tracker and files. */
export async function eraseAll(): Promise<void> {
  await chrome.storage.local.clear();
  await chrome.storage.session?.clear();
  await new Promise<void>((done) => {
    const r = indexedDB.deleteDatabase('applyzen');
    r.onsuccess = () => done();
    r.onerror = () => done();
    r.onblocked = () => done();
  });
}

export { emptyProfile };
