/** Turn a provider failure into one plain sentence that says what to do. */
export function explain(label: string, e: unknown): string {
  const status = (e as { status?: number }).status ?? 0;
  const msg = e instanceof Error ? e.message : String(e);
  if (status === 401 || status === 403 || /api key|permission denied|unauthori[sz]ed/i.test(msg))
    return `${label} rejected your key. Check or replace it in Settings > AI.`;
  if (status === 404) return `${label} does not know that model. Clear the model box in Settings > AI to use the default.`;
  if (status === 429) return `${label} is rate-limited. Wait a minute, or add a second key in Settings > AI.`;
  if (status >= 500 || /high demand|overloaded|unavailable/i.test(msg))
    return `${label} is busy right now. Try again in a minute, or add a second key in Settings > AI.`;
  if (status === 400) return `${label} refused the request. Try a shorter answer length.`;
  if (/failed to fetch|network|load failed/i.test(msg))
    return `Could not reach ${label}. Check your connection and that you allowed access when you added the key.`;
  if (/empty reply/i.test(msg)) return `${label} sent an empty answer. Try again.`;
  return `${label} failed: ${msg.slice(0, 120)}`;
}

export const NO_KEY = 'No AI key yet. Add a free one in Settings > AI to get written answers.';
