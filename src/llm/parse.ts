import { Profile, ProviderId, Settings, profileSchema } from '../shared/schema';
import { callProviders } from './run';

// The resume text is sent as-is (no masking): the parser needs the real details. The UI asks first.
const SYSTEM = `You extract resume data into JSON. Output ONLY one JSON object: no markdown, no commentary.
Schema:
{"firstName":"","lastName":"","email":"","phone":"","city":"","state":"","country":"","linkedin":"","github":"","website":"","summary":"","yearsExperience":"","skills":[],
"experience":[{"company":"","title":"","location":"","start":"YYYY-MM","end":"YYYY-MM or empty","current":false,"bullets":[]}],
"education":[{"school":"","location":"","degree":"","field":"","start":"YYYY","end":"YYYY","gpa":""}],
"projects":[{"name":"","tech":"comma separated technologies","link":"","start":"YYYY-MM","end":"YYYY-MM or empty","bullets":[]}]}
Rules: copy from the resume, never invent. Use "" or [] when absent. Keep bullets verbatim. Newest role first.`;

export function parseJsonReply(raw: string): Partial<Profile> {
  const a = raw.indexOf('{');
  const b = raw.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('The model did not return JSON. Try again.');
  let obj: unknown;
  try {
    obj = JSON.parse(raw.slice(a, b + 1));
  } catch {
    throw new Error('The model returned broken JSON. Try again.');
  }
  const r = profileSchema.partial().safeParse(obj);
  if (!r.success) throw new Error('The reply did not match the profile shape. Try again.');
  return r.data;
}

export async function parseResumeWithAI(
  text: string,
  settings: Settings,
  keys: Partial<Record<ProviderId, string>>,
): Promise<{ parsed: Partial<Profile>; provider: string }> {
  const { text: raw, provider } = await callProviders({
    settings, keys, system: SYSTEM, user: `RESUME:\n${text.slice(0, 15000)}`, maxTokens: 3000,
  });
  return { parsed: parseJsonReply(raw), provider };
}
