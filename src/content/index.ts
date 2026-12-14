import type {
  AnswerLength, ContextReply, GenerateReply, OkReply, QALookupReply, QAListReply, CoverReply, ResumeReply, TabMsg, TailorReply, WeaveReply,
} from '../shared/messages';
import type { Profile, Settings } from '../shared/schema';
import { FillEl, newScan, collectFields, deepQueryAll, sectionMap, labelText, questionText, signalsOf } from './fields';
import { UndoRecord, fillChoice, fillElement, setNativeValue, undo } from './filler';
import { FieldKey, ctcFor, matchField, nationalPhone, sectionValue, valueFor } from './matcher';
import { NeedReason, Panel, QuestionCard } from './panel';
import { addBadge, clearBadges, removeBadge } from './badges';
import { expandSections } from './expand';
import { looksLikeForm, mountLauncher } from './launcher';
import { openCommandBar } from './commandbar';
import { brackets, scanDelay, sweep } from './scan';
import { calm } from './motion';
import { fillCombos } from './combo';
import { chipTarget, hideChip, showChip } from './chip';
import { isWorkday, runWorkday, workdayStepKey } from './adapters/workday';
import { analyze } from '../ats/analyze';
import { getGame, levelOf } from '../shared/game';

const REVIEW_BELOW = 0.85;
const CHOICE_KEYS: FieldKey[] = ['needsSponsorship', 'willingToRelocate', 'workAuthorization'];

let panel: Panel | null = null;
let undos: UndoRecord[] = [];
let outlined: HTMLElement[] = [];
const questions = new Map<string, { el: FillEl; card: QuestionCard }>();

const send = <T>(msg: unknown) => chrome.runtime.sendMessage(msg) as Promise<T>;

function outline(el: HTMLElement, color: string) {
  el.style.transition = 'box-shadow .4s ease';
  el.style.boxShadow = `0 0 0 2px ${color}`;
  outlined.push(el);
}

function clearOutlines() {
  outlined.forEach((e) => (e.style.boxShadow = ''));
  outlined = [];
}

/** Job description text, passed to the model as data only. */
function jobText(): string {
  const sel = document.querySelector('[class*="description" i], [id*="description" i], main, article');
  const t = (sel as HTMLElement | null)?.innerText || document.body.innerText;
  return t.replace(/\s+/g, ' ').slice(0, 6000);
}

// ---------- job description + ATS ----------

const JD_SELECTORS = [
  '[data-automation-id="jobPostingDescription"]',
  '#content .job__description, .job__description',
  '.posting-page, .section-wrapper',
  '[class*="description" i], [id*="description" i]',
  'article',
  'main',
];
const JD_HINT = /(requirements|qualifications|responsibilities|what you.ll (do|need)|about the (role|job)|who you are)/i;

interface JdCache {
  text: string;
  title: string;
}
const jdKey = () => `applyzen:jd:${location.origin}${location.pathname.replace(/\/(apply|application)(\/|$).*$/i, '')}`;

function pageTitle(): string {
  const h = document.querySelector<HTMLElement>('[data-automation-id="jobPostingHeader"], h1');
  const t = h?.innerText?.trim() || document.title.split(/[-|–]/)[0]!.trim();
  return t.slice(0, 120);
}

/** Live JD text if this page is a posting, else the copy remembered from the posting page. */
function getJd(): JdCache | null {
  for (const sel of JD_SELECTORS) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      // textContent costs no layout. innerText forces one, so only read it for elements that could qualify.
      if ((el.textContent?.length ?? 0) < 300) continue;
      const text = el.innerText?.trim() ?? '';
      if (text.length >= 300 && JD_HINT.test(text)) {
        const jd = { text: text.slice(0, 12000), title: pageTitle() };
        try { sessionStorage.setItem(jdKey(), JSON.stringify(jd)); } catch { /* storage full or blocked */ }
        return jd;
      }
    }
  }
  try {
    const raw = sessionStorage.getItem(jdKey());
    return raw ? (JSON.parse(raw) as JdCache) : null;
  } catch {
    return null;
  }
}

function showAts(profile: Profile, quiet: boolean) {
  if (!panel) return;
  const jd = getJd();
  if (!jd) {
    if (!quiet) panel.setAts(null, 'No job description on this page. Open the job posting, then click "Check match".');
    return;
  }
  panel.setAts(analyze(jd.text, jd.title, profile));
}

async function runScan() {
  newScan();
  const ctx = await getCtx();
  if (!ctx.ok) {
    alert(ctx.error === 'locked' ? 'ApplyZen: unlock your vault in the extension popup first.' : `ApplyZen: ${ctx.message ?? 'error'}`);
    return;
  }
  panel ??= buildPanel(ctx.settings);
  showAts(ctx.profile, false);
}

const inputText = (el: HTMLInputElement) =>
  [el.name, el.id, el.getAttribute('data-automation-id'), el.getAttribute('aria-label'), el.closest('label, div')?.textContent?.slice(0, 120)]
    .filter(Boolean).join(' ').toLowerCase();

/** strict: only an input that says resume/cv. Loose also accepts a lone file input (manual attach only). */
function findResumeInput(strict = false): HTMLInputElement | null {
  const files = deepQueryAll<HTMLInputElement>('input[type="file"]');
  const hit = files.find((el) => /resume|(?<![a-z])cv(?![a-z])|curriculum/.test(inputText(el)));
  if (hit || strict) return hit ?? null;
  return files.length === 1 ? files[0]! : null;
}

function setFile(input: HTMLInputElement, file: File) {
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

const attached = new WeakSet<HTMLInputElement>();

/** Attach the default stored resume to an empty resume field. Never replaces a file the user chose. */
async function autoAttach(settings: Settings): Promise<string | null> {
  if (!settings.autoAttachResume) return null;
  const input = findResumeInput(true);
  if (!input || attached.has(input) || (input.files && input.files.length)) return null;
  const r = await send<ResumeReply>({ type: 'GET_RESUME' });
  if (!r.ok || !r.file) return null;
  const bytes = Uint8Array.from(atob(r.file.base64), (c) => c.charCodeAt(0));
  setFile(input, new File([bytes], r.file.name, { type: r.file.type }));
  attached.add(input);
  return r.file.name;
}

async function tailor(mode: 'attach' | 'download') {
  if (!panel) return;
  const jd = getJd();
  if (!jd) return panel.setTailor('No job description found, so nothing to tailor to.');
  panel.setTailor('', true);
  const r = await send<TailorReply>({ type: 'TAILOR_PDF', jd: jd.text, title: jd.title });
  if (!r.ok) return panel.setTailor(`Failed: ${r.error}`);

  const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
  const file = new File([bytes], r.filename, { type: 'application/pdf' });
  const s = r.stats;
  const summary = `${s.pages === 1 ? 'One page' : s.pages + ' pages'}. ${s.skillsMoved} matching skills moved up, ${s.bulletsDropped} low-relevance bullets and ${s.projectsDropped} projects left out, nothing rewritten or added.`;

  if (mode === 'attach') {
    const input = findResumeInput();
    if (input) {
      setFile(input, file);
      attached.add(input);
      return panel.setTailor(`Attached ${r.filename}. ${summary} Check the upload actually shows on the page.`);
    }
    panel.setTailor('No resume upload field found here. Downloaded instead. ' + summary);
  } else panel.setTailor(`Saved ${r.filename}. ${summary}`);

  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = r.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function openWeave(term: string) {
  const ctx = await getCtx();
  if (!ctx.ok || !panel) return;
  if (!ctx.profile.experience.length) {
    panel.setTailor('Add a work experience entry in Settings > Profile first, then try again.');
    return;
  }
  panel.openWeave(term, ctx.profile.experience.map((e) => ({ title: e.title, company: e.company, bullets: e.bullets })));
}

async function draftWeave(r: { term: string; exp: number; bullet: number | null; fact: string }) {
  if (!panel) return;
  panel.setWeave({ busy: true, error: '' });
  const res = await send<WeaveReply>({
    type: 'WEAVE', term: r.term, experienceIndex: r.exp, bulletIndex: r.bullet, fact: r.fact,
  });
  panel.setWeave(res.ok ? { busy: false, draft: res.draft } : { busy: false, error: res.error });
}

async function saveWeave(r: { term: string; exp: number; bullet: number | null; text: string }) {
  await send<OkReply>({ type: 'WEAVE_SAVE', term: r.term, experienceIndex: r.exp, bulletIndex: r.bullet, text: r.text });
  panel?.closeWeave();
  const ctx = await getCtx();
  if (ctx.ok) showAts(ctx.profile, false);
  panel?.setTailor('Saved to your profile. The score and your tailored PDF now use it.');
}

async function addSkill(term: string) {
  await send<OkReply>({ type: 'ATS_ADD_SKILL', term });
  const ctx = await getCtx();
  if (ctx.ok) showAts(ctx.profile, false);
}

/** "Maximum 30 words" in the question or the text around the field, or the field's own maxlength. */
function limitsOf(el: FillEl, q: string): { maxWords?: number; maxChars?: number } {
  let text = q;
  let p: Element | null = el.parentElement;
  for (let i = 0; i < 3 && p; i++, p = p.parentElement) {
    if ((p.textContent ?? '').length > 600) break;
    text += ' ' + (p.textContent ?? '');
  }
  const m = /(?:max(?:imum)?|up to|at most|no more than|under|within|limit(?:ed)?(?: to)?|not exceed)\D{0,12}(\d{2,4})\s*words?|(\d{2,4})\s*words?\s*(?:max|or (?:less|fewer)|limit)/i.exec(text);
  const words = m ? Number(m[1] ?? m[2]) : 0;
  const chars = (el as HTMLInputElement).maxLength;
  return { maxWords: words || undefined, maxChars: chars > 0 && chars < 5000 ? chars : undefined };
}

const isOpenQuestion = (el: FillEl, q: string) =>
  (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')) &&
  q.length >= 15 &&
  (el instanceof HTMLTextAreaElement || /\b(why|describe|tell us|explain|how|what|share)\b/i.test(q));

// ---------- things only the user can settle ----------

interface Need {
  id: string;
  label: string;
  reason: NeedReason;
  els: HTMLElement[];
  key?: FieldKey;
  unit?: string;
}

const needs = new Map<string, Need>();
const needIds = new WeakMap<HTMLElement, string>();
const seen = new WeakSet<Element>();
let needSeq = 0;
let needCursor = 0;
let lastJumped: string | null = null;
let splitPhoneNow = false;
let autoRuns = 0;

/** Profile values we can ask for on the spot when a field needs them and they are empty. */
const MISSING_KEYS: Partial<Record<FieldKey, { label: string; unit: string }>> = {
  noticePeriod: { label: 'Notice period', unit: 'e.g. 30 days' },
  expectedCtc: { label: 'Expected salary', unit: 'e.g. 1300000 per year' },
  currentCtc: { label: 'Current salary', unit: 'e.g. 600000 per year' },
  yearsExperience: { label: 'Years of experience', unit: 'e.g. 2' },
  workAuthorization: { label: 'Work authorization', unit: 'e.g. Authorized to work in India' },
  linkedin: { label: 'LinkedIn URL', unit: 'https://linkedin.com/in/…' },
  github: { label: 'GitHub URL', unit: 'https://github.com/…' },
  website: { label: 'Website', unit: 'https://…' },
  postalCode: { label: 'Postal code', unit: 'e.g. 500081' },
  address: { label: 'Address', unit: 'Street and number' },
  city: { label: 'City', unit: 'e.g. Pune' },
  state: { label: 'State', unit: 'e.g. Maharashtra' },
  country: { label: 'Country', unit: 'e.g. India' },
  phone: { label: 'Phone', unit: '+91 98765 43210' },
};

const CONSENT_RE = /agree|consent|acknowledg|privacy|terms|declare|affirm|certif|read and understand/i;
const tidy = (s: string) => s.replace(/\*/g, ' ').replace(/\s+/g, ' ').trim();
const short = (s: string) => {
  const t = tidy(s);
  return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 90) + (t.length > 90 ? '…' : '');
};

function addNeed(els: HTMLElement[], label: string, reason: NeedReason, extra: { key?: FieldKey; unit?: string } = {}) {
  const first = els[0];
  if (!first || needIds.has(first) || !tidy(label)) return;
  const id = `n${needSeq++}`;
  needIds.set(first, id);
  needs.set(id, { id, label: short(label), reason, els, ...extra });
  panel?.log('warn', `${short(label)}: ${reason === 'consent' ? 'consent, your call' : reason === 'missing' ? 'not in profile' : reason === 'choice' ? 'pick one' : 'check it'}`);
  // The user dealt with it: drop it from the list.
  const events = reason === 'review' || reason === 'missing' ? ['input', 'change'] : ['change'];
  const done = () => {
    if (needs.delete(id)) refreshNeeds();
  };
  for (const el of els) for (const t of events) el.addEventListener(t, done, { once: true });
}

function refreshNeeds() {
  for (const [id, n] of needs) if (!n.els[0]!.isConnected) needs.delete(id);
  const list = [...needs.values()];
  panel?.setStats({ filled: totals.filled, review: list.length, questions: questions.size });
  panel?.setNeeds(list.map(({ id, label, reason, unit }) => ({ id, label, reason, unit })), list.length ? needCursor % list.length : 0);
}

function jumpTo(n: Need) {
  const el = n.els[0]!;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  (el as HTMLInputElement).focus?.({ preventScroll: true });
  const prev = el.style.boxShadow;
  el.style.boxShadow = '0 0 0 3px #3B5BFF';
  setTimeout(() => (el.style.boxShadow = prev), 1400);
}

function reviewNext() {
  if (lastJumped) {
    const prev = needs.get(lastJumped);
    // A "check it" item counts as checked once you moved past it; the others stay until you act.
    if (prev?.reason === 'review') {
      needs.delete(lastJumped);
      prev.els.forEach((e) => {
        removeBadge(e);
        addBadge(e, 'Checked');
      });
    }
    else needCursor++;
  }
  const list = [...needs.values()];
  if (!list.length) {
    lastJumped = null;
    return refreshNeeds();
  }
  needCursor %= list.length;
  const n = list[needCursor]!;
  lastJumped = n.id;
  jumpTo(n);
  refreshNeeds();
}

async function saveMissing(id: string, value: string) {
  const n = needs.get(id);
  if (!n?.key) return;
  const r = await send<{ ok: boolean }>({ type: 'PROFILE_SET', key: n.key, value });
  if (!r.ok) return;
  const el = n.els[0] as FillEl;
  const rec = fillElement(el, n.key === 'phone' && splitPhoneNow ? nationalPhone(value) : value);
  if (rec) {
    undos.push(rec);
    totals.filled++;
    outline(el, 'rgba(59,91,255,.9)');
    addBadge(el, `Filled from your profile: ${n.label}`);
  }
  needs.delete(id);
  refreshNeeds();
}

/** Where the user is in a multi-step form: the page's own step bar if it has one, else our pass count. */
function stepInfo(): { label: string; i?: number; n?: number } {
  if (isWorkday()) {
    const t = tidy(document.querySelector('[data-automation-id="progressBarActiveStep"]')?.textContent ?? '');
    const m = /(\d+)\s*of\s*(\d+)/i.exec(t);
    if (m) return { label: `Step ${m[1]} of ${m[2]}`, i: Number(m[1]), n: Number(m[2]) };
  }
  const cur = deepQueryAll<HTMLElement>('[aria-current="step"]')[0];
  const sibs = cur?.parentElement?.children.length ?? 0;
  if (cur && sibs >= 2 && sibs <= 12) {
    const i = Array.from(cur.parentElement!.children).indexOf(cur) + 1;
    const name = tidy(cur.textContent ?? '').slice(0, 40);
    return { label: `Step ${i} of ${sibs}${name ? `: ${name}` : ''}`, i, n: sibs };
  }
  return { label: `Page ${passes}` };
}

/** The question a radio group answers: its legend, or the text around the options. */
function groupLabel(group: HTMLInputElement[]): string {
  const first = group[0]!;
  const legend = tidy(first.closest('fieldset, [role="radiogroup"], [role="group"]')?.querySelector('legend')?.textContent ?? '');
  if (legend.length > 5) return legend;
  let node: Element | null = first;
  for (let i = 0; i < 8 && node; i++) {
    node = node.parentElement;
    if (node && group.every((r) => node!.contains(r))) {
      const t = tidy(node.textContent ?? '').replace(/(\s+(yes|no))+\s*$/i, '');
      if (t.length > 12) return t;
    }
  }
  return labelText(first);
}

const isChoice = (f: Element): f is HTMLInputElement =>
  f instanceof HTMLInputElement && (f.type === 'radio' || f.type === 'checkbox');

let totals = { filled: 0, review: 0 };
/** Live fill count, read by the popup while a fill runs. */
const progress = { running: false, filled: 0, total: 0 };
let passes = 0;
let watcher: MutationObserver | null = null;
let watchTimer: number | undefined;
let lastStep = '';

function stopWatch() {
  watcher?.disconnect();
  watcher = null;
  clearTimeout(watchTimer);
}

/**
 * Multi-step forms: when a new step shows new empty fields, fill them too.
 * Workday is keyed on its step bar; other sites on fields we have not seen. Never clicks Next or Submit.
 */
function startWatch() {
  if (watcher) return;
  if (isWorkday()) lastStep = workdayStepKey();
  const ours = (n: Node) => n.nodeType !== 1 || (n as Element).id.startsWith('applyzen-');
  watcher = new MutationObserver((records) => {
    // Our own overlays, badges and brackets change the page too. Ignore those.
    if (records.every((r) => [...r.addedNodes, ...r.removedNodes].every(ours))) return;
    clearTimeout(watchTimer);
    watchTimer = window.setTimeout(() => {
      if (!panel || autoRuns >= 30) return;
      if (isWorkday()) {
        const key = workdayStepKey();
        if (key === lastStep) return;
        lastStep = key;
      } else if (!collectFields().some((f) => !seen.has(f) && (isChoice(f) || !f.value))) return;
      autoRuns++;
      void runFill(true);
    }, 900);
  });
  watcher.observe(document.body, { childList: true, subtree: true });
}

/** Profile and settings from the background, kept for 30s so step changes and repeat fills are instant. */
let ctxCache: { at: number; v: ContextReply } | null = null;
chrome.storage.onChanged.addListener(() => { ctxCache = null; });
async function getCtx(): Promise<ContextReply> {
  if (ctxCache && Date.now() - ctxCache.at < 30_000) return ctxCache.v;
  const v = await send<ContextReply>({ type: 'GET_CONTEXT' });
  ctxCache = v.ok ? { at: Date.now(), v } : null;
  return v;
}

async function runFill(incremental = false) {
  newScan();
  const ctx = await getCtx();
  if (!ctx.ok) {
    alert(ctx.error === 'locked' ? 'ApplyZen: unlock your vault in the extension popup first.' : `ApplyZen: ${ctx.message ?? 'error'}`);
    return;
  }
  const { profile, settings } = ctx;

  if (!incremental) {
    progress.filled = 0;
    progress.total = 0;
    typeEpoch++;
    stopWatch();
    undoAll();
    panel?.destroy();
    totals = { filled: 0, review: 0 };
    questions.clear();
    needs.clear();
    needCursor = 0;
    lastJumped = null;
    autoRuns = 0;
    passes = 0;
    panel = buildPanel(settings);
    sweep();
  }
  if (!panel) return;
  try {
    await fillPass(profile, settings, incremental);
  } finally {
    progress.running = false;
  }
}

/** Field labels, matches and outcomes for a bug report. Never includes values, only what the page calls its fields. */
function buildDiagnostics(): string {
  const fields = collectFields();
  const rows = fields.map((f, i) => {
    const m = matchField(signalsOf(f));
    const state = undos.some((u) => u.el === f) ? 'filled' : needIds.has(f) ? 'needs you' : f.value ? 'prefilled' : 'skipped';
    const kind = f instanceof HTMLInputElement ? `input[${f.type}]` : f.tagName.toLowerCase();
    return `${i + 1}. ${kind} "${(tidy(labelText(f)) || '(no label)').slice(0, 60)}" -> ${m?.key ?? 'no match'} | ${state}`;
  });
  return [
    'ApplyZen diagnostics',
    `site: ${location.host}`,
    `version: ${chrome.runtime.getManifest().version}`,
    `workday: ${isWorkday()}`,
    `fields: ${fields.length}, filled: ${totals.filled}, needs you: ${needs.size}`,
    '',
    ...rows,
    '',
    '(labels only, no personal values)',
  ].join('\n');
}

async function writeCover() {
  const jd = getJd();
  if (!jd) return panel?.setCover({ busy: false, text: '', error: 'No job description found on this page. Open the job post first.' });
  panel?.setCover({ busy: true, error: '' });
  const r = await send<CoverReply>({ type: 'COVER', jobText: jd.text, title: jd.title });
  panel?.setCover(r.ok ? { busy: false, text: r.letter, error: '' } : { busy: false, error: r.error });
}

function buildPanel(settings: Settings): Panel {
  return new Panel({
    onCover: () => void writeCover(),
    onDiag: buildDiagnostics,
    onUndoAll: undoAll,
    onRescan: () => void runFill(true),
    onJump: (id) => {
      const n = needs.get(id);
      if (!n) return;
      lastJumped = id;
      needCursor = Math.max(0, [...needs.keys()].indexOf(id));
      jumpTo(n);
    },
    onReviewNext: reviewNext,
    onSaveMissing: (id, value) => void saveMissing(id, value),
    onClose: () => {
      clearBadges();
      stopWatch();
      panel?.destroy();
      panel = null;
    },
    onLength: (id, length) => {
      const q = questions.get(id);
      if (!q) return;
      q.card.length = length;
      void generate(id, settings);
    },
    onRegenerate: (id) => void generate(id, settings),
    onAddSkill: (term) => void addSkill(term),
    onTailor: (mode) => void tailor(mode),
    onWeave: (term) => void openWeave(term),
    onWeaveDraft: (r) => void draftWeave(r),
    onWeaveSave: (r) => void saveWeave(r),
    onApply: (id, answer) => applyAnswer(id, answer),
    onSave: async (id, answer) => {
      const q = questions.get(id);
      if (q) await send<OkReply>({ type: 'QA_SAVE', question: q.card.question, answer });
    },
  });
}

let devMode = false;
let typeEpoch = 0;
void chrome.storage.local.get('zen-dev').then((r) => { devMode = !!r['zen-dev']; });
chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c['zen-dev']) devMode = !!c['zen-dev'].newValue; });

const calmMotion = calm;

/** A ring plus scanner brackets, timed to where the sweep line is on the page. */
function pulse(el: Element) {
  if (calmMotion()) return;
  brackets(el);
  el.animate?.(
    [{ boxShadow: '0 0 0 0 rgba(59,91,255,.75)' }, { boxShadow: '0 0 0 8px rgba(59,91,255,0)' }],
    { duration: 650, delay: scanDelay(el), easing: 'cubic-bezier(.2,0,0,1)', fill: 'backwards' },
  );
}

/** Dev mode only: type the value in visibly. No events fire until the real value is back, so the page never sees a partial one. */
function typewrite(el: FillEl, value: string) {
  const textual = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(text|email|tel|url|search)$/.test(el.type));
  if (!devMode || calmMotion() || !textual || value.length > 80 || value.length < 3) return;
  const epoch = typeEpoch;
  const field = el as HTMLInputElement | HTMLTextAreaElement;
  setTimeout(() => {
    if (epoch !== typeEpoch) return;
    const stride = Math.max(1, Math.ceil(value.length / 18));
    let i = 0;
    setNativeValue(field, '');
    const step = () => {
      if (epoch !== typeEpoch) return;
      i += stride;
      if (i >= value.length) return setNativeValue(field, value);
      setNativeValue(field, value.slice(0, i));
      setTimeout(step, 24);
    };
    step();
  }, scanDelay(el));
}

async function fillPass(profile: Profile, settings: Settings, incremental: boolean) {
  if (!panel) return;
  let filled = 0;
  const firstNew = questions.size;

  const radios = new Map<string, HTMLInputElement[]>();
  if (!isWorkday()) (await expandSections(profile)).forEach((n) => console.log('[ApplyZen]', n));
  const fields = collectFields();
  progress.total = Math.max(progress.total, fields.length);
  const sections = sectionMap(fields);
  // A separate country-code field means the number field must hold the national number only.
  splitPhoneNow = isWorkday() || fields.some((f) => matchField(signalsOf(f))?.key === 'phoneCountryCode');
  const fillAs = (el: FillEl, value: string, review: boolean, why: string) => {
    const rec = fillElement(el, value);
    if (!rec) return false;
    undos.push(rec);
    filled++;
    progress.filled++;
    pulse(el);
    typewrite(el, value);
    panel?.log(review ? 'warn' : 'ok', `${tidy(labelText(el)) || why} → ${value.slice(0, 26)}${value.length > 26 ? '…' : ''}`);
    const name = tidy(labelText(el)) || why;
    if (review) {
      outline(el, '#FF8A7A');
      addNeed([el], name, 'review');
      addBadge(el, `Filled from your profile: ${name}. Check it.`, 'review');
    } else {
      outline(el, 'rgba(59,91,255,.9)');
      addBadge(el, `Filled from your profile: ${name}`);
    }
    return true;
  };

  for (const el of fields) {
    if (el instanceof HTMLInputElement && el.type === 'radio') {
      const g = radios.get(el.name) ?? [];
      g.push(el);
      radios.set(el.name, g);
      continue;
    }
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      // Consent and "currently here" boxes are the user's call, never ticked for them.
      const l = labelText(el);
      if (!el.checked && l) addNeed([el], l, CONSENT_RE.test(l) ? 'consent' : 'choice');
      continue;
    }
    // Never overwrite something already typed or prefilled by the page.
    if (!(el instanceof HTMLSelectElement) && el.value.trim()) continue;

    const m = matchField(signalsOf(el));
    // Typed text never commits in a custom combobox; the dropdown pass below picks a real option.
    if (m && el.getAttribute('role') === 'combobox' && ['country', 'state', 'degree'].includes(m.key)) continue;
    const isCtc = m?.key === 'currentCtc' || m?.key === 'expectedCtc';
    const value = m ? (isCtc ? ctcFor(labelText(el), valueFor(m.key, profile)) : valueFor(m.key, profile, splitPhoneNow)) : '';
    if (m && value) {
      fillAs(el, value, isCtc || m.confidence < REVIEW_BELOW, m.key);
      continue;
    }
    // A known field whose profile value is empty: ask for it right here instead of failing quietly.
    const ask = m && MISSING_KEYS[m.key];
    if (m && ask) {
      addNeed([el], ask.label, 'missing', { key: m.key, unit: ask.unit });
      continue;
    }
    const sec = sections.get(el);
    if (sec) {
      const sv = sectionValue(sec, labelText(el), profile);
      // Dates and free text in repeating sections are always worth a look.
      if (sv && fillAs(el, sv, true, sec)) continue;
    }

    const q = questionText(el);
    const tracked = [...questions.values()].some((x) => x.el === el);
    if (!tracked && isOpenQuestion(el, q)) {
      const id = `q${questions.size}`;
      const card: QuestionCard = { id, question: q, answer: '', source: 'pending', length: settings.answerLength };
      questions.set(id, { el, card });
    }
  }

  // Yes/No groups: the known ones are filled and flagged, the rest are left for the user.
  for (const group of radios.values()) {
    if (group.some((r) => r.checked)) continue;
    const label = groupLabel(group);
    const sig = signalsOf(group[0]!);
    const m = matchField({ ...sig, label: `${label} ${sig.label}`.toLowerCase().replace(/\s+/g, ' ') });
    const rec = m && CHOICE_KEYS.includes(m.key) ? fillChoice(group, valueFor(m.key, profile), (r) => labelText(r)) : null;
    if (rec) {
      undos.push(rec);
      filled++;
      outline(rec.el, '#FF8A7A'); // choices are high-impact: always ask for a look
      addNeed(group, label, 'review');
    } else addNeed(group, label, 'choice');
  }

  // Workday: custom dropdowns, repeating sections, then watch for the next wizard step.
  if (isWorkday()) {
    const wd = await runWorkday(profile, {
      onFill(el, rec, needsReview) {
        if (rec) undos.push(rec);
        outline(el, needsReview ? '#FF8A7A' : 'rgba(59,91,255,.9)');
        if (needsReview) addNeed([el], el.getAttribute('aria-label') || el.textContent || 'Dropdown', 'review');
      },
    });
    filled += wd.filled;
    wd.notes.forEach((n) => console.info('[ApplyZen]', n));
  }
  for (const el of await fillCombos(profile)) {
    filled++;
    outline(el, 'rgba(59,91,255,.9)');
    addBadge(el, `Filled from your profile: ${tidy(labelText(el as FillEl)) || 'dropdown'}`);
  }
  startWatch();
  passes++;

  const attachedName = await autoAttach(settings);
  if (attachedName) {
    filled++;
    panel.setTailor(`Attached your resume: ${attachedName}. Check it shows on the page.`);
  }

  totals.filled += filled;
  collectFields().forEach((f) => seen.add(f));
  const left = fields
    .filter((f) => !isChoice(f) && !f.value && !undos.some((u) => u.el === f) && ![...questions.values()].some((x) => x.el === f) && !needIds.has(f))
    .map((f) => `${f.tagName.toLowerCase()}:"${labelText(f).slice(0, 40) || 'no label'}"`);
  panel.log('info', `scan: ${fields.length} fields, ${filled} filled`);
  panel.setScan(`Scanned ${fields.length} fields.${left.length ? ` Skipped: ${left.join(', ')}` : ''}`);
  const st = stepInfo();
  panel.setStep(st.label, st.i, st.n);
  refreshNeeds();
  const fresh = [...questions.keys()].slice(firstNew);
  for (const id of fresh) panel.upsertCard(questions.get(id)!.card);

  // Open questions: bank first, then model. One at a time keeps free tiers from rate-limiting.
  const ids = [...fresh];
  const workers = Array.from({ length: 1 }, async () => {
    while (ids.length) await generate(ids.shift()!, settings, true);
  });
  void Promise.all(workers);

  if (!incremental) {
    void send<OkReply>({ type: 'LOG_APP', url: location.href, title: document.title })
      .then(async () => { const g = await getGame(); const l = levelOf(g.xp); panel?.setLevel(`Lv ${l.index + 1} ${l.name}, ${g.xp} XP`); })
      .catch(() => {});
    showAts(profile, true);
  }
}

async function generate(id: string, settings: Settings, tryBank = false) {
  const entry = questions.get(id);
  if (!entry || !panel) return;
  const { card, el } = entry;
  card.source = 'pending';
  panel.upsertCard(card);

  if (tryBank) {
    const hit = await send<QALookupReply>({ type: 'QA_LOOKUP', question: card.question });
    if (hit.item) {
      card.answer = hit.item.answer;
      card.source = 'bank';
      panel.upsertCard(card);
      applyAnswer(id, card.answer, true);
      return;
    }
  }

  const res = await send<GenerateReply>({
    type: 'GENERATE',
    question: card.question,
    length: card.length as AnswerLength,
    jobText: jobText(),
    host: location.host,
    ...limitsOf(el as FillEl, card.question),
  });
  if (res.ok) {
    card.answer = res.answer;
    card.source = 'ai';
    panel.upsertCard(card);
    applyAnswer(id, res.answer, true);
  } else {
    card.answer = res.error;
    card.source = 'error';
    panel.upsertCard(card);
  }
  void settings;
}

function applyAnswer(id: string, answer: string, silent = false) {
  const entry = questions.get(id);
  if (!entry || !answer) return;
  const el = entry.el as HTMLInputElement | HTMLTextAreaElement;
  const prev = el.value;
  setNativeValue(el, answer);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  if (!undos.some((u) => u.el === el)) undos.push({ el, prev });
  outline(el, '#9db7ff'); // blue = AI/bank draft, review it
  if (!silent) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function undoAll() {
  typeEpoch++;
  clearBadges();
  [...undos].reverse().forEach(undo);
  undos = [];
  clearOutlines();
}

chrome.runtime.onMessage.addListener((msg: TabMsg, _s, reply) => {
  if (msg.type === 'FILL_PAGE') {
    progress.running = true;
    void runFill().catch(() => (progress.running = false));
    reply({ ok: true });
  } else if (msg.type === 'FILL_STATUS') {
    reply({ ...progress });
  } else if (msg.type === 'ATS_SCORE') {
    void (async () => {
      const ctx = await getCtx();
      const jd = ctx.ok ? getJd() : null;
      if (!ctx.ok || !jd) return reply({ ok: false });
      const r = analyze(jd.text, jd.title, ctx.profile);
      reply({ ok: true, score: r.score, label: r.label, matched: r.matched.length, missing: r.missing.length });
    })();
    return true;
  } else if (msg.type === 'ATS_SCAN') {
    void runScan();
    reply({ ok: true });
  } else if (msg.type === 'PING') reply({ ok: true });
  return false;
});

// Alt+/ opens a search over saved answers and pastes the pick into the focused field.
document.addEventListener('keydown', (e) => {
  if (!(e.altKey && e.key === '/')) return;
  e.preventDefault();
  const a = document.activeElement;
  const target = a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement ? a : null;
  void send<QAListReply>({ type: 'QA_LIST' }).then((r) => openCommandBar(r.ok ? r.items : [], target));
}, true);

// Click-to-fill: focus an empty field and a bolt chip offers to fill just that one.
type Pick = { value: string; review: boolean; name: string };
async function pickFor(el: FillEl): Promise<Pick | null> {
  if (el.value.trim()) return null;
  newScan();
  const ctx = await getCtx();
  if (!ctx.ok) return null;
  const { profile } = ctx;
  const m = matchField(signalsOf(el));
  if (m) {
    const split = m.key === 'phone' && (isWorkday() || collectFields().some((f) => matchField(signalsOf(f))?.key === 'phoneCountryCode'));
    const ctc = m.key === 'currentCtc' || m.key === 'expectedCtc';
    const value = ctc ? ctcFor(labelText(el), valueFor(m.key, profile)) : valueFor(m.key, profile, split);
    if (value) return { value, review: ctc || m.confidence < REVIEW_BELOW, name: tidy(labelText(el)) || m.key };
  }
  const sec = sectionMap(collectFields()).get(el);
  const sv = sec ? sectionValue(sec, labelText(el), profile) : '';
  return sv && sec ? { value: sv, review: true, name: tidy(labelText(el)) || sec } : null;
}

function fillOne(el: FillEl, hit: Pick) {
  const rec = fillElement(el, hit.value);
  if (!rec) return;
  undos.push(rec);
  pulse(el);
  if (hit.review) {
    outline(el, '#FF8A7A');
    addBadge(el, `Filled from your profile: ${hit.name}. Check it.`, 'review');
  } else {
    outline(el, 'rgba(59,91,255,.9)');
    addBadge(el, `Filled from your profile: ${hit.name}`);
  }
}

let chipSeq = 0;
document.addEventListener('focusin', (e) => {
  const t = e.target;
  const el =
    t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement ? t
    : t instanceof HTMLInputElement && /^(text|email|tel|url|search|number)?$/.test(t.type) ? t
    : null;
  const seq = ++chipSeq;
  if (!el || ('readOnly' in el && el.readOnly) || el.disabled || el.closest('[id^="applyzen-"]')) return hideChip();
  void (async () => {
    if (!looksLikeForm()) return hideChip();
    const hit = await pickFor(el);
    if (seq !== chipSeq || !hit) return hideChip();
    showChip(el, hit.review ? 'Fill, check' : 'Fill', () => fillOne(el, hit));
  })().catch(() => hideChip());
}, true);
document.addEventListener('focusout', () => {
  chipSeq++;
  setTimeout(() => { if (chipTarget() && document.activeElement !== chipTarget()) hideChip(); }, 150);
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideChip(); }, true);

// Remember the posting's text so the score still works on the apply form later.
setTimeout(() => void getJd(), 2500);

// Offer a one-click launcher on pages that look like an application or a job post.
// Many apply pages render their form late, so keep checking, but back off (2.5s up to 30s),
// pause while the tab is hidden, and restart the quick checks when the page address changes.
let checkDelay = 2500;
let lastHref = location.href;
let checkTimer: number | undefined;
function checkLauncher() {
  checkTimer = undefined;
  if (!document.hidden) {
    if (location.href !== lastHref) { lastHref = location.href; checkDelay = 2500; }
    try {
      if (looksLikeForm() || getJd()) mountLauncher(() => void runFill());
    } catch (e) {
      console.log('[ApplyZen] launcher check failed', e);
    }
    checkDelay = Math.min(30_000, Math.round(checkDelay * 1.6));
  }
  checkTimer = window.setTimeout(checkLauncher, checkDelay);
}
checkTimer = window.setTimeout(checkLauncher, checkDelay);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  clearTimeout(checkTimer);
  checkDelay = 2500;
  checkTimer = window.setTimeout(checkLauncher, 500);
});

export type { Profile };
