import { ALIASES } from '../ats/lexicon';
import type { Profile, ProviderId, Settings } from '../shared/schema';
import { createMasker } from './masking';
import { callProviders } from './run';

/**
 * Bullet weaving: turn a fact the USER typed about a skill into one resume bullet.
 * The model may only rephrase what the user gave it. A post-check rejects drafts that add numbers
 * or drop the skill, so a bad draft never reaches the resume silently.
 */

const SYSTEM = `You rewrite or write ONE resume bullet for the candidate.
Rules:
- Use ONLY facts from ROLE, EXISTING_BULLET and USER_FACT. Never add numbers, metrics, tools, employers, team sizes or outcomes that are not stated there.
- Include TARGET_SKILL exactly once, naturally.
- Start with a strong action verb (past tense, or present tense if the role is current). One sentence, at most 30 words.
- No quotes, no markdown, no preamble. Output the bullet only.
- Placeholders like [COMPANY_1] must be kept exactly as written.
- If USER_FACT does not show the candidate actually used TARGET_SKILL, reply exactly: NEEDS_INPUT`;

export interface WeaveArgs {
  profile: Profile;
  settings: Settings;
  keys: Partial<Record<ProviderId, string>>;
  term: string;
  experienceIndex: number;
  bulletIndex: number | null; // null = write a new bullet
  fact: string;
}

// Standalone numbers only: the 8 in "k8s" or the 2 in "EC2" is part of a name, not a claim.
const nums = (s: string) =>
  new Set((s.match(/(?<![A-Za-z0-9.])\d[\d,.]*(?:%|[xXkKmM](?![A-Za-z]))?/g) ?? []).map((n) => n.replace(/[.,]+$/, '').toLowerCase()));

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** Returns an error string, or null when the draft is acceptable. */
export function validateBullet(draft: string, inputs: string[], term: string): string | null {
  const text = draft.trim();
  if (!text) return 'Empty draft.';
  if (text.split(/\s+/).length > 45) return 'Draft is too long. Try again.';
  const allowed = nums(inputs.join(' '));
  const extra = [...nums(text)].filter((n) => !allowed.has(n));
  if (extra.length) return `Draft added numbers you did not give (${extra.join(', ')}). Try again or add them to your fact.`;
  const forms = [term.toLowerCase(), ...(ALIASES[term.toLowerCase()] ?? [])];
  const re = new RegExp(`(?<![a-z0-9+#])(?:${forms.map(esc).join('|')})(?![a-z0-9+#])`, 'i');
  if (!re.test(text)) return `Draft dropped "${term}". Try again.`;
  return null;
}

export async function generateWeave(a: WeaveArgs): Promise<{ draft: string; provider: string }> {
  const exp = a.profile.experience[a.experienceIndex];
  if (!exp) throw new Error('Pick a role from your profile first.');
  const fact = a.fact.trim();
  if (fact.length < 10) throw new Error('Describe what you actually did with it (a sentence).');
  const existing = a.bulletIndex === null ? '' : (exp.bullets[a.bulletIndex] ?? '').trim();

  const masker = a.settings.maskPII ? createMasker(a.profile) : { mask: (s: string) => s, unmask: (s: string) => s };
  const user = `ROLE: ${masker.mask(`${exp.title} at ${exp.company}`)}${exp.current ? ' (current)' : ''}
EXISTING_BULLET: ${existing ? masker.mask(existing) : '(none, write a new one)'}
USER_FACT: ${masker.mask(fact)}
TARGET_SKILL: ${a.term}`;

  const { text, provider } = await callProviders({
    settings: a.settings, keys: a.keys, system: SYSTEM, user, maxTokens: 120,
  });
  const draft = masker.unmask(text).replace(/^["'\-•\s]+|["'\s]+$/g, '').trim();
  if (draft === 'NEEDS_INPUT') throw new Error(`Your fact does not show you used ${a.term}. Say what you did with it.`);
  const bad = validateBullet(draft, [existing, fact, exp.title], a.term);
  if (bad) throw new Error(bad);
  return { draft, provider };
}

/** Pure profile edit: replace or append the bullet, and make sure the skill is listed. */
export function applyWeave(
  p: Profile,
  o: { experienceIndex: number; bulletIndex: number | null; text: string; term: string },
): Profile {
  const experience = p.experience.map((e, i) => {
    if (i !== o.experienceIndex) return e;
    const bullets = [...e.bullets];
    if (o.bulletIndex === null || o.bulletIndex >= bullets.length) bullets.push(o.text.trim());
    else bullets[o.bulletIndex] = o.text.trim();
    return { ...e, bullets };
  });
  const has = p.skills.some((s) => s.toLowerCase() === o.term.toLowerCase());
  return { ...p, experience, skills: has ? p.skills : [...p.skills, o.term] };
}
