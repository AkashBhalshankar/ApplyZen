import type { ProviderId } from '../shared/schema';

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  baseUrl: string;
  defaultModel: string;
  hostPermission: string;
  keyUrl: string;
  kind: 'openai' | 'anthropic';
}

// Model names change often: they are overridable in settings.
export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  groq: {
    id: 'groq', label: 'Groq', kind: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    hostPermission: 'https://api.groq.com/*',
    keyUrl: 'https://console.groq.com/keys',
  },
  cerebras: {
    id: 'cerebras', label: 'Cerebras', kind: 'openai',
    baseUrl: 'https://api.cerebras.ai/v1',
    defaultModel: 'llama-3.3-70b',
    hostPermission: 'https://api.cerebras.ai/*',
    keyUrl: 'https://cloud.cerebras.ai',
  },
  gemini: {
    id: 'gemini', label: 'Google Gemini', kind: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-flash-latest',
    hostPermission: 'https://generativelanguage.googleapis.com/*',
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  nvidia: {
    id: 'nvidia', label: 'NVIDIA NIM', kind: 'openai',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    hostPermission: 'https://integrate.api.nvidia.com/*',
    keyUrl: 'https://build.nvidia.com',
  },
  claude: {
    id: 'claude', label: 'Claude', kind: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-haiku-5-5',
    hostPermission: 'https://api.anthropic.com/*',
    keyUrl: 'https://console.anthropic.com/settings/keys',
  },
};

export interface ChatArgs {
  system: string;
  user: string;
  maxTokens: number;
}

export class ProviderError extends Error {
  constructor(msg: string, public status = 0) {
    super(msg);
  }
}

export async function chat(info: ProviderInfo, apiKey: string, model: string, a: ChatArgs): Promise<string> {
  if (info.kind === 'anthropic') {
    const r = await fetch(`${info.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: a.maxTokens,
        system: a.system,
        messages: [{ role: 'user', content: a.user }],
      }),
    });
    if (!r.ok) throw new ProviderError(`${info.label} ${r.status}: ${(await r.text()).slice(0, 160)}`, r.status);
    const j = await r.json();
    return (j.content ?? []).map((c: { text?: string }) => c.text ?? '').join('').trim();
  }

  const r = await fetch(`${info.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      // Gemini's thinking tokens count against the cap, which cut answers to a word. Turn thinking off and leave headroom.
      max_tokens: info.id === 'gemini' ? a.maxTokens + 800 : a.maxTokens,
      ...(info.id === 'gemini' ? { reasoning_effort: 'none' } : {}),
      temperature: 0.4,
      messages: [
        { role: 'system', content: a.system },
        { role: 'user', content: a.user },
      ],
    }),
  });
  if (!r.ok) throw new ProviderError(`${info.label} ${r.status}: ${(await r.text()).slice(0, 160)}`, r.status);
  const j = await r.json();
  return (j.choices?.[0]?.message?.content ?? '').trim();
}
