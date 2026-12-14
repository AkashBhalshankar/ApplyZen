// AES-GCM vault encryption with a PBKDF2-derived key. No server, no cost.
const ITER = 310_000;

export interface Vault {
  salt: string;
  iv: string;
  data: string;
}

const b64 = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: ITER, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptWithKey(key: CryptoKey, salt: string, plain: string): Promise<Vault> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain));
  return { salt, iv: b64(iv), data: b64(ct) };
}

export async function decryptWithKey(key: CryptoKey, vault: Vault): Promise<string> {
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: unb64(vault.iv) as BufferSource },
    key,
    unb64(vault.data) as BufferSource,
  );
  return new TextDecoder().decode(pt);
}

export async function newVaultKey(passphrase: string): Promise<{ key: CryptoKey; salt: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { key: await deriveKey(passphrase, salt), salt: b64(salt) };
}

export const keyFromPassphrase = (passphrase: string, saltB64: string) =>
  deriveKey(passphrase, unb64(saltB64));
