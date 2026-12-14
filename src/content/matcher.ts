import type { Profile } from '../shared/schema';
import type { Section } from './fields';

export type FieldKey =
  | 'firstName' | 'lastName' | 'fullName' | 'email' | 'phone' | 'address' | 'city' | 'state'
  | 'country' | 'postalCode' | 'linkedin' | 'github' | 'website' | 'summary' | 'workAuthorization'
  | 'needsSponsorship' | 'noticePeriod' | 'currentCtc' | 'expectedCtc' | 'yearsExperience'
  | 'phoneExtension' | 'phoneCountryCode' | 'willingToRelocate' | 'currentCompany' | 'currentTitle' | 'school' | 'degree' | 'fieldOfStudy' | 'certifications' | 'skills';

export interface Signals {
  autocomplete: string;
  type: string;
  nameId: string; // name + id + data-automation-id, lowercased
  label: string; // visible label / aria / placeholder, lowercased
}

export interface Match {
  key: FieldKey;
  confidence: number; // 0..1
}

const AUTOCOMPLETE: Record<string, FieldKey> = {
  'given-name': 'firstName',
  'family-name': 'lastName',
  name: 'fullName',
  email: 'email',
  tel: 'phone',
  'tel-national': 'phone',
  'street-address': 'address',
  'address-line1': 'address',
  'address-level2': 'city',
  'address-level1': 'state',
  country: 'country',
  'country-name': 'country',
  'postal-code': 'postalCode',
  url: 'website',
  'organization-title': 'currentTitle',
  organization: 'currentCompany',
};

// Order matters: specific rules before generic ones.
const RULES: Array<[FieldKey, RegExp]> = [
  ['firstName', /\b(first[\s_-]?name|given[\s_-]?name|fname|legalnamesection_firstname)\b/],
  ['lastName', /\b(last[\s_-]?name|family[\s_-]?name|surname|lname|legalnamesection_lastname)\b/],
  ['email', /\be-?mail\b/],
  ['phoneExtension', /\b(extension|phone ext)\b/],
  ['phoneCountryCode', /(country|phone|dial)[\s_-]*(phone[\s_-]*)?code/],
  ['phone', /\b(phone|mobile|contact number|telephone|cell)\b/],
  ['linkedin', /linkedin/],
  ['github', /github/],
  ['website', /\b(website|portfolio|personal (site|url)|blog)\b/],
  ['postalCode', /\b(zip|postal|pin[\s_-]?code|postcode)\b/],
  ['city', /\bcity\b|\btown\b/],
  ['state', /\b(state|province|region)\b/],
  ['country', /\bcountry\b/],
  ['address', /\b(street|address)\b/],
  ['skills', /\b(skills?|technologies|tech stack|competenc(y|ies)|technical expertise)\b/],
  ['certifications', /\b(certifications?|certificates?|licen[sc]es?)\b/],
  ['needsSponsorship', /sponsor/],
  ['workAuthorization', /(authori[sz]ed to work|work authori[sz]ation|legally (authori[sz]ed|allowed)|right to work|eligible to work)/],
  ['noticePeriod', /notice period|how soon can you (start|join)|earliest start|availability to start/],
  ['expectedCtc', /(expected|desired)\b[\w\s]{0,20}\b(ctc|salary|compensation|pay)\b|salary expectation/],
  ['currentCtc', /\b(current|present)\b[\w\s]{0,20}\b(ctc|salary|compensation)\b/],
  ['yearsExperience', /years? of (relevant |total |work |professional )?experience|total experience/],
  ['willingToRelocate', /relocat/],
  ['currentCompany', /(current|present|most recent)\s*(company|employer|organi[sz]ation)/],
  ['currentTitle', /(current|present|most recent)\s*(job )?(title|role|position)/],
  ['school', /\b(school|university|college|institution)\b/],
  ['degree', /\bdegree\b/],
  ['fieldOfStudy', /(field of study|major|discipline)/],
  ['summary', /(about (yourself|you)|professional summary|cover letter|summary)/],
  ['fullName', /\b(full[\s_-]?name|your name|^name$|legal name)\b/],
];

export function matchField(s: Signals): Match | null {
  const ac = s.autocomplete.split(/\s+/).pop() ?? '';
  if (AUTOCOMPLETE[ac]) return { key: AUTOCOMPLETE[ac], confidence: 1 };
  if (s.type === 'email') return { key: 'email', confidence: 0.95 };
  if (s.type === 'tel') return { key: 'phone', confidence: 0.95 };

  for (const [key, re] of RULES) if (re.test(s.nameId)) return { key, confidence: 0.9 };
  for (const [key, re] of RULES) if (re.test(s.label)) return { key, confidence: 0.8 };
  return null;
}

/** Profile pay is a yearly figure in rupees. A "monthly" field gets a twelfth; a USD field gets it at about 85 rupees to the dollar. Always worth a look. */
export function ctcFor(label: string, raw: string): string {
  const n = Number(raw.replace(/[,\s]/g, ''));
  if (!raw || !Number.isFinite(n)) return raw;
  let v = n;
  if (/\bmonth(ly)?\b|per month|\/\s*month/i.test(label)) v /= 12;
  if (/\busd\b|\$|dollar/i.test(label) && n >= 100000) v /= 85;
  return String(Math.round(v));
}

/** "+91 98765 43210" -> "98765 43210": the number without its country code. */
export function nationalPhone(phone: string): string {
  const t = phone.trim();
  const m = /^\+\d{1,3}[\s-]+(.+)$/.exec(t);
  if (m) return m[1]!;
  const digits = t.replace(/\D/g, '');
  return t.startsWith('+') && digits.length > 10 ? digits.slice(-10) : t;
}

export function valueFor(key: FieldKey, p: Profile, splitPhone = false): string {
  const cur = p.experience[0];
  const edu = p.education[0];
  switch (key) {
    case 'phoneExtension':
    case 'phoneCountryCode': return ''; // never copy the phone number into these
    case 'phone': return splitPhone ? nationalPhone(p.phone) : p.phone;
    case 'fullName': return `${p.firstName} ${p.lastName}`.trim();
    case 'currentCompany': return cur?.company ?? '';
    case 'currentTitle': return cur?.title ?? '';
    case 'school': return edu?.school ?? '';
    case 'degree': return edu?.degree ?? '';
    case 'fieldOfStudy': return edu?.field ?? '';
    case 'skills': return p.skills.join(', ');
    case 'certifications': return p.certifications.map((c) => [c.name, c.issuer].filter(Boolean).join(', ')).filter(Boolean).join('; ');
    default: return (p as unknown as Record<string, string>)[key] ?? '';
  }
}

const MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
/** "2023-06" or "Aug 2019" or "2019" -> "06/2023" (year only stays a year). */
function dateText(raw: string): string {
  const iso = /^(\d{4})-(\d{2})$/.exec(raw);
  if (iso) return `${iso[2]}/${iso[1]}`;
  const mon = /^([A-Za-z]{3})[a-z]*\.? (\d{4})$/.exec(raw);
  if (mon) {
    const i = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(mon[1]!.toLowerCase());
    if (i >= 0) return `${MONTHS[i]}/${mon[2]}`;
  }
  return raw;
}

/** Value for a plain label ("Title", "From") that only makes sense inside an Experience or Education section. */
export function sectionValue(section: Section, label: string, p: Profile, n = 0): string {
  const l = label.replace(/[*:]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  if (section === 'certifications') {
    const c = p.certifications[n];
    if (!c) return '';
    if (/issu(ed|er|ing)? ?(by|organi[sz]ation)?$|issuer|authority|organi[sz]ation|provider|institute/.test(l) && !/date/.test(l)) return c.issuer;
    if (/date|year|issued|obtained|completed|^(from|start)/.test(l)) return dateText(c.date);
    if (/url|link|credential|id\b|number/.test(l)) return c.link;
    if (/name|title|certificat|licen[sc]e|course|^certification$/.test(l)) return c.name;
    return '';
  }
  if (section === 'experience') {
    const e = p.experience[0];
    if (!e) return '';
    if (/\b(title|role|position)\b/.test(l)) return e.title;
    if (/\b(company|employer|organi[sz]ation)\b/.test(l)) return e.company;
    if (/location/.test(l)) return e.location;
    if (/description|responsibilit/.test(l)) return e.bullets.join('\n');
    if (/^(from|start)/.test(l)) return dateText(e.start);
    if (/^(to|until|end)\b/.test(l)) return e.current ? '' : dateText(e.end);
    return '';
  }
  const d = p.education[0];
  if (!d) return '';
  if (/institution|school name|university|^school$|college/.test(l)) return d.school;
  if (/major|field|discipline/.test(l)) return d.field;
  if (/degree/.test(l)) return d.degree;
  if (/location/.test(l)) return d.location;
  if (/gpa|grade|aggregate/.test(l)) return d.gpa;
  if (/^(from|start)/.test(l)) return dateText(d.start);
  if (/^(to|until|end|you)\b/.test(l)) return dateText(d.end);
  return '';
}
