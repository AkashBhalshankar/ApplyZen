import type { ProviderId, Settings } from '../shared/schema';
import { NO_KEY, explain } from './errors';
import { PROVIDERS, chat } from './providers';

export interface RunArgs {
  settings: Settings;
  keys: Partial<Record<ProviderId, string>>;
  system: string;
  user: string;
  maxTokens: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retry up to four times on busy-server errors (429, 5xx) before giving up on a provider. */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const status = (e as { status?: number }).status ?? 0;
      if (attempt >= 4 || !(status === 429 || status >= 500)) throw e;
      await sleep(2000 * 2 ** attempt + Math.random() * 600); // 2s, 4s, 8s, 16s
    }
  }
}

/** Try each configured provider in priority order; first non-empty reply wins. */
export async function callProviders(a: RunArgs): Promise<{ text: string; provider: string }> {
  const errors: string[] = [];
  for (const id of a.settings.providerOrder) {
    const key = a.keys[id];
    if (!key) continue;
    const info = PROVIDERS[id];
    try {
      const text = await withRetry(() =>
        chat(info, key, a.settings.models[id] || info.defaultModel, {
          system: a.system,
          user: a.user,
          maxTokens: a.maxTokens,
        }),
      );
      if (!text) throw new Error('empty reply');
      return { text, provider: info.label };
    } catch (e) {
      errors.push(explain(info.label, e));
    }
  }
  throw new Error(errors.length ? errors.join(' ') : NO_KEY);
}
