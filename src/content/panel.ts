import type { AtsResult } from '../ats/analyze';
import type { AnswerLength } from '../shared/messages';

export interface QuestionCard {
  id: string;
  question: string;
  answer: string;
  source: 'bank' | 'ai' | 'pending' | 'error';
  length: AnswerLength;
}

export interface WeaveRole {
  title: string;
  company: string;
  bullets: string[];
}

interface WeaveState {
  term: string;
  roles: WeaveRole[];
  exp: number;
  bullet: number | null; // null = new bullet
  fact: string;
  draft: string;
  busy: boolean;
  error: string;
}

export interface WeaveRequest {
  term: string;
  exp: number;
  bullet: number | null;
  fact: string;
}

export type NeedReason = 'review' | 'choice' | 'consent' | 'missing';

export interface NeedItem {
  id: string;
  label: string;
  reason: NeedReason;
  /** For a missing profile value: what to type, e.g. "days". */
  unit?: string;
}

const REASON_TEXT: Record<NeedReason, string> = {
  review: 'Check it', choice: 'Your call', consent: 'You confirm', missing: 'Not in profile',
};

export interface PanelHandlers {
  onJump(id: string): void;
  onReviewNext(): void;
  onSaveMissing(id: string, value: string): void;
  onUndoAll(): void;
  onRescan(): void;
  onClose(): void;
  onLength(id: string, length: AnswerLength): void;
  onRegenerate(id: string): void;
  onApply(id: string, answer: string): void;
  onSave(id: string, answer: string): void;
  onAddSkill(term: string): void;
  onTailor(mode: 'attach' | 'download'): void;
  onWeave(term: string): void;
  onCover(): void;
  onDiag(): string;
  onWeaveDraft(r: WeaveRequest): void;
  onWeaveSave(r: WeaveRequest & { text: string }): void;
}

const CSS = `
:host{all:initial;--bg:#FFFCF7;--surface:#ffffff;--raised:#F4EFE6;--raised-hi:#EAE3D6;--raised-hi2:#E6EBFF;--tint:#E6EBFF;--text:#1B1A2E;--text-2:#5B5873;--muted:#8A87A0;--accent:#3B5BFF;--accent-hi:#5C77FF;--accent-t:#3B5BFF;--grad:#FF6B5B;--glow:0 1px 2px rgba(27,26,46,.18),0 4px 10px rgba(27,26,46,.1);--ink:#1B1A2E;--warn:#E5483A;--err:#C92A2A;--line:rgba(27,26,46,.12);--line-hi:rgba(27,26,46,.3);--shadow:0 16px 40px rgba(27,26,46,.18)}
:host([data-theme=dark]){--bg:#0b1022;--surface:#121a33;--raised:#1a2444;--raised-hi:#243059;--raised-hi2:#2a3868;--text:#f2f5ff;--text-2:#b7c2e3;--muted:#7f8db3;--accent:#6C8CFF;--accent-hi:#8FA8FF;--accent-t:#9DB4FF;--tint:#2a3868;--grad:#5B7CFF;--glow:0 4px 12px rgba(0,0,0,.35);--ink:#ffffff;--warn:#FF8A7A;--err:#ff5d6c;--line:rgba(160,185,255,.14);--line-hi:rgba(160,185,255,.36);--shadow:0 16px 40px rgba(2,6,23,.55)}
*{box-sizing:border-box;font-family:system-ui,"Segoe UI",sans-serif}
.card{position:fixed;top:16px;right:16px;width:340px;max-height:calc(100vh - 32px);overflow:auto;
  background:var(--surface);color:var(--text);border:1px solid var(--line);
  border-radius:20px;padding:16px;box-shadow:var(--shadow);z-index:2147483647;
  animation:in .25s cubic-bezier(.2,0,0,1) both}
@keyframes in{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}
h1{font-size:14px;margin:0;font-weight:500;letter-spacing:-.1px;display:flex;align-items:center;gap:8px}
.dot{width:8px;height:8px;border-radius:50%;background:var(--accent)}
.top{display:flex;justify-content:space-between;align-items:center}
.x{background:none;border:0;color:var(--text-2);font-size:18px;line-height:1;cursor:pointer;border-radius:8px;padding:4px 8px;transition:background-color .15s,color .15s}
.x:hover{background:var(--line);color:var(--text)}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:16px 0}
.stat{background:var(--raised);border-radius:12px;padding:12px 8px;text-align:center}
.stat b{display:block;font-size:24px;font-weight:500;font-variant-numeric:tabular-nums}
.stat span{font-size:12px;color:var(--text-2)}
.ok b{color:var(--text)}.warn b{color:var(--warn)}.q b{color:var(--text)}
.hint{font-size:12px;color:var(--text-2);margin:0 0 12px;line-height:1.4}
.q-card{background:var(--raised);border-radius:12px;padding:12px;margin-top:8px;animation:in .25s cubic-bezier(.2,0,0,1) both}
.q-title{font-size:12px;color:var(--text);margin-bottom:8px;line-height:1.4}
textarea{width:100%;min-height:76px;resize:vertical;border-radius:8px;border:1px solid var(--line);
  background:var(--bg);color:var(--text);padding:8px;font-size:12px;line-height:1.4;outline:none;transition:border-color .15s}
textarea:focus{border-color:var(--accent)}
.row{display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap}
.seg{display:flex;background:var(--bg);border-radius:8px;padding:2px}
.seg button{background:none;border:0;color:var(--text-2);font-size:12px;padding:4px 8px;border-radius:6px;cursor:pointer;transition:background-color .15s,color .15s}
.seg button.on{background:var(--accent);color:#fff;font-weight:500}
.btn{border:1px solid var(--line);border-radius:8px;padding:8px 12px;font-size:12px;cursor:pointer;background:var(--raised-hi);color:var(--text);transition:background-color .15s,transform .1s}
.btn:hover{background:var(--tint)}.btn:active{transform:scale(.98)}
.btn.pri{box-shadow:var(--glow);background:var(--grad);border-color:transparent;color:var(--ink);font-weight:600}
.btn.pri:hover{filter:brightness(1.1)}
.btn svg{display:block}
.tag{font-size:11px;padding:2px 8px;border-radius:6px;background:var(--raised-hi);color:var(--text-2);margin-left:auto;font-family:ui-monospace,Consolas,monospace}
.shimmer{height:76px;border-radius:8px;background:var(--raised-hi);animation:load 1.2s ease-in-out infinite}
@keyframes load{50%{opacity:.45}}
.status{display:flex;gap:16px;margin:16px 0 12px;font-size:13px;color:var(--text-2)}
.status b{font-size:20px;font-weight:500;font-variant-numeric:tabular-nums;margin-right:4px;color:var(--text)}
.status .ok b{color:var(--text)}.status .warn b{color:var(--warn)}
.needs{background:var(--raised);border-radius:12px;padding:12px;margin-bottom:12px}
.needs .cap{margin:0 0 8px}
.need{margin-bottom:4px}
.need-main{width:100%;display:flex;gap:8px;align-items:center;justify-content:space-between;text-align:left;background:none;border:0;color:var(--text);font-size:12px;line-height:1.4;padding:8px;border-radius:8px;cursor:pointer;transition:background-color .15s}
.need-main:hover{background:var(--raised-hi)}
.need input{flex:1;min-width:0;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px;font-size:12px;outline:none}
.need input:focus{border-color:var(--accent)}
.wide{width:100%;margin-top:8px}
.dbg summary{margin-top:8px}
.foot{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.foot .btn{flex:1;padding:8px 12px}
.note{font-size:12px;color:var(--muted);margin-top:12px;text-align:center;line-height:1.4}
.ats{background:var(--raised);border-radius:12px;padding:12px;margin:0 0 12px}
.ats-top{display:flex;gap:12px;align-items:center}
.ring{position:relative;width:64px;height:64px;flex:none}
.ring svg{transform:rotate(-90deg)}
.ring .bg{stroke:var(--line)}
.ring .fg{stroke-linecap:round;stroke-dasharray:176;stroke-dashoffset:var(--to);animation:ring .6s cubic-bezier(.2,0,0,1) both}
@keyframes ring{from{stroke-dashoffset:var(--from)}}
.ring b{position:absolute;inset:0;display:grid;place-items:center;font-size:18px;font-weight:500;font-variant-numeric:tabular-nums}
.ats-label{font-size:14px;font-weight:500}
.ats-sub{font-size:12px;color:var(--text-2);margin-top:4px}
.cap{font-size:12px;color:var(--text-2);margin:12px 0 0}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.chip{border:1px dashed var(--line-hi);background:none;color:var(--text);border-radius:999px;padding:4px 12px;font-size:12px;cursor:pointer;transition:background-color .15s,border-color .15s,transform .1s}
.chip:hover{background:rgba(108,140,255,.16);border-color:var(--accent)}.chip:active{transform:scale(.97)}
.chip.m{border:1px solid var(--line);background:var(--raised-hi);color:var(--text-2);cursor:default}
.chip.sk{opacity:.85}
details summary{font-size:12px;color:var(--text-2);cursor:pointer;margin-top:12px}
.chk{font-size:12px;color:var(--text-2);margin-top:8px;line-height:1.4}
.chk .gap{color:var(--warn)}
.atsnote{font-size:12px;color:var(--text-2);background:var(--raised);border-radius:12px;padding:12px;margin-bottom:12px;line-height:1.4}
.weave{background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:12px;margin-top:12px;animation:in .25s cubic-bezier(.2,0,0,1) both}
.weave label{display:block;font-size:12px;color:var(--text-2);margin-top:8px}
.weave .wt{display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:500}
select{width:100%;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:4px 8px;font-size:12px}
.err{font-size:12px;color:var(--err);margin-top:8px;line-height:1.4}
.before{font-size:12px;color:var(--text-2);margin-top:8px;text-decoration:line-through;line-height:1.4}
.chipw{display:inline-flex}.chipw .chip:first-child{border-radius:999px 0 0 999px}.chipw .chip.w{border-radius:0 999px 999px 0;border-left:0;padding:4px 8px}
button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}

.pill{position:fixed;top:16px;right:16px;z-index:2147483647;display:flex;gap:8px;align-items:center;background:var(--surface);color:var(--text);border:1px solid var(--line);border-radius:999px;padding:8px 16px 8px 12px;font-size:12px;cursor:pointer;box-shadow:var(--shadow);animation:in .25s cubic-bezier(.2,0,0,1) both;transition:background-color .15s}
.pill:hover{background:var(--raised)}
.pill b{font-variant-numeric:tabular-nums;font-weight:500}
.pill .w{color:var(--warn)}
.step{font-size:12px;color:var(--text-2);margin:8px 0 0}
.step i{display:block;height:4px;border-radius:2px;background:var(--raised);margin-top:8px;overflow:hidden}
.step i span{display:block;height:100%;background:var(--accent);transition:width .3s cubic-bezier(.2,0,0,1)}
.top .x+.x{margin-left:0}
.hdr{display:flex;gap:4px}
.done{display:flex;gap:8px;align-items:center;color:var(--accent-t);font-size:13px;font-weight:500;margin:0 0 12px}
.term{background:var(--bg);border:1px solid var(--line);border-radius:8px;margin:0 0 12px}
.tl{padding:8px 10px;max-height:120px;overflow:auto;font:11px/1.6 ui-monospace,"JetBrains Mono",Consolas,monospace;color:var(--text-2)}
.ln{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ln .p{display:inline-block;width:1.2em;color:var(--accent-t)}
.ln.warn .p{color:var(--warn)}.ln.warn{color:var(--text)}
.ln.new{animation:typeln .45s steps(28) both}
@keyframes typeln{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
.cur{display:inline-block;width:6px;height:12px;background:var(--accent);vertical-align:-2px;animation:blink 1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}
.lvl{display:block;width:max-content;margin-top:8px;background:#FFD23F;color:#1B1A2E;border-radius:999px;padding:2px 10px;font-weight:600;font-size:11px}.done{position:relative}.cf{position:absolute;left:10px;top:10px;width:0;height:0;pointer-events:none}
.cf i{position:absolute;width:5px;height:5px;border-radius:50%;background:var(--accent);opacity:0;animation:pop .7s cubic-bezier(.2,0,0,1) .35s forwards}
.cf i:nth-child(3n){background:var(--warn)}.cf i:nth-child(3n+1){background:var(--accent-hi)}
@keyframes pop{from{opacity:1;transform:translate(0,0)}to{opacity:0;transform:rotate(var(--a)) translateX(var(--d))}}
.done svg path{stroke-dasharray:24;stroke-dashoffset:24;animation:tick .35s cubic-bezier(.2,0,0,1) .1s forwards}
@keyframes tick{to{stroke-dashoffset:0}}
`;

export class Panel {
  private host: HTMLElement;
  private root: ShadowRoot;
  private stats = { filled: 0, review: 0, questions: 0 };
  private level = '';
  private statsShown = false;
  private ats: AtsResult | null = null;
  private atsNote = '';
  private shownScore = 0;
  private tailorNote = '';
  private scanNote = '';
  private needs: NeedItem[] = [];
  private collapsed = false;
  private step: { label: string; i?: number; n?: number } | null = null;
  private missVals = new Map<string, string>();
  private cursor = 0;
  private tailorBusy = false;
  private weave: WeaveState | null = null;
  private skipCapture = false;
  private cards = new Map<string, QuestionCard>();
  private cover: { busy: boolean; text: string; error: string } | null = null;
  private dev = false;
  private logs: { k: 'ok' | 'warn' | 'info'; t: string; fresh: boolean }[] = [];

  constructor(private h: PanelHandlers) {
    document.getElementById('applyzen-root')?.remove();
    this.host = document.createElement('div');
    this.host.id = 'applyzen-root';
    const applyTheme = (t: unknown) => this.host.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
    void chrome.storage.local.get('zen-theme').then((r) => applyTheme(r['zen-theme']));
    chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c['zen-theme']) applyTheme(c['zen-theme'].newValue); });
    this.root = this.host.attachShadow({ mode: 'open' });
    document.documentElement.appendChild(this.host);
    void chrome.storage.local.get('zen-dev').then((r) => { this.dev = !!r['zen-dev']; this.render(); });
    chrome.storage.onChanged.addListener((c, a) => { if (a === 'local' && c['zen-dev']) { this.dev = !!c['zen-dev'].newValue; this.render(); } });
    this.render();
  }

  setCover(patch: Partial<{ busy: boolean; text: string; error: string }>) {
    this.cover = { busy: false, text: '', error: '', ...(this.cover ?? {}), ...patch };
    this.render();
  }

  private coverHtml(): string {
    const c = this.cover;
    if (!c) return '';
    const body = c.busy ? '<div class="shimmer"></div>' : `<textarea data-cover style="min-height:160px">${this.esc(c.text)}</textarea>`;
    return `<div class="q-card"><div class="q-title">Cover letter draft</div>${body}${c.error ? `<div class="err">${this.esc(c.error)}</div>` : ''}
      <div class="row"><button class="btn pri" data-act="cover-copy" ${c.text ? '' : 'disabled'}>Copy</button>
      <button class="btn" data-act="cover-redo">Redo</button><button class="btn" data-act="cover-close">Close</button>
      <span class="tag">check it, then paste</span></div></div>`;
  }

  /** One line for the developer-mode terminal. Cheap when dev mode is off. */
  log(k: 'ok' | 'warn' | 'info', t: string) {
    this.logs.push({ k, t, fresh: true });
    if (this.logs.length > 80) this.logs.shift();
    const body = this.root.querySelector<HTMLElement>('.tl');
    if (!this.dev || !body) return;
    body.innerHTML = this.termLines();
    body.scrollTop = body.scrollHeight;
  }

  private termLines(): string {
    const mark = { ok: '✓', warn: '!', info: '·' };
    const html = this.logs
      .map((l, i) => `<div class="ln ${l.k}${l.fresh && i === this.logs.length - 1 ? ' new' : ''}"><span class="p">${mark[l.k]}</span> ${this.esc(l.t)}</div>`)
      .join('');
    this.logs.forEach((l) => (l.fresh = false));
    return html + '<div class="ln"><span class="cur"></span></div>';
  }

  private termHtml(): string {
    return this.dev ? `<div class="term" aria-label="Fill log"><div class="tl">${this.termLines()}</div></div>` : '';
  }

  setLevel(label: string) {
    this.level = label;
    this.render();
  }

  setStats(s: { filled: number; review: number; questions: number }) {
    this.stats = s;
    this.statsShown = true;
    this.render();
  }

  openWeave(term: string, roles: WeaveRole[]) {
    this.weave = { term, roles, exp: 0, bullet: null, fact: '', draft: '', busy: false, error: '' };
    this.render();
  }

  setWeave(patch: Partial<Pick<WeaveState, 'busy' | 'draft' | 'error'>>) {
    if (this.weave) Object.assign(this.weave, patch);
    this.render();
  }

  closeWeave() {
    this.weave = null;
    this.render();
  }

  /** Pull the current form values back into state before any re-render. */
  private capture() {
    const w = this.weave;
    if (!w || this.skipCapture) {
      this.skipCapture = false;
      return;
    }
    const g = (k: string) => this.root.querySelector<HTMLInputElement>(`[data-keep="${k}"]`)?.value;
    const e = g('w-exp');
    if (e !== undefined) w.exp = Number(e);
    const b = g('w-bul');
    if (b !== undefined) w.bullet = b === 'new' ? null : Number(b);
    const f = g('w-fact');
    if (f !== undefined) w.fact = f;
    const d = g('w-draft');
    if (d !== undefined) w.draft = d;
  }

  private weaveHtml(): string {
    const w = this.weave;
    if (!w) return '';
    const role = w.roles[w.exp];
    const roleOpts = w.roles
      .map((r, i) => `<option value="${i}" ${i === w.exp ? 'selected' : ''}>${this.esc(r.title || 'Role')} - ${this.esc(r.company)}</option>`)
      .join('');
    const bulOpts =
      `<option value="new" ${w.bullet === null ? 'selected' : ''}>Write a new bullet</option>` +
      (role?.bullets ?? [])
        .map((b, i) => `<option value="${i}" ${w.bullet === i ? 'selected' : ''}>Improve: ${this.esc(b.slice(0, 60))}</option>`)
        .join('');
    const before = w.bullet !== null && role?.bullets[w.bullet] ? `<div class="before">${this.esc(role.bullets[w.bullet]!)}</div>` : '';
    return `<div class="weave">
      <div class="wt"><span>Add "${this.esc(w.term)}" to your resume</span><button class="x" data-act="weave-close">×</button></div>
      <label>Role<select data-keep="w-exp">${roleOpts}</select></label>
      <label>Bullet<select data-keep="w-bul">${bulOpts}</select></label>
      <label>What did you actually do with it? (true facts only)
        <textarea data-keep="w-fact" style="min-height:56px" placeholder="e.g. Deployed our inference API on Kubernetes with 3 replicas">${this.esc(w.fact)}</textarea></label>
      <div class="row"><button class="btn pri" data-act="weave-draft" ${w.busy ? 'disabled' : ''}>${w.busy ? 'Drafting…' : w.draft ? 'Redraft' : 'Draft bullet'}</button></div>
      ${w.error ? `<div class="err">${this.esc(w.error)}</div>` : ''}
      ${w.draft ? `${before}<label>Draft (edit freely)<textarea data-keep="w-draft" style="min-height:56px">${this.esc(w.draft)}</textarea></label>
      <div class="row"><button class="btn pri" data-act="weave-save">Save to profile</button></div>` : ''}
    </div>`;
  }

  setStep(label: string, i?: number, n?: number) {
    this.step = label ? { label, i, n } : null;
    this.render();
  }

  setNeeds(items: NeedItem[], cursor = 0) {
    this.needs = items;
    this.cursor = cursor;
    this.render();
  }

  setScan(note: string) {
    this.scanNote = note;
    this.render();
  }

  setTailor(note: string, busy = false) {
    this.tailorNote = note;
    this.tailorBusy = busy;
    this.render();
  }

  setAts(r: AtsResult | null, note = '') {
    this.ats = r;
    this.atsNote = note;
    this.render();
  }

  upsertCard(c: QuestionCard) {
    this.cards.set(c.id, c);
    this.render();
  }

  destroy() {
    this.host.remove();
  }

  private esc(s: string) {
    return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  }

  private atsHtml(): string {
    if (!this.ats) return this.atsNote ? `<div class="atsnote">${this.esc(this.atsNote)}</div>` : '';
    const r = this.ats;
    const color = { Strong: 'var(--accent-t)', Good: 'var(--text)', Fair: 'var(--warn)', Low: 'var(--err)' }[r.label];
    const off = (n: number) => (176 * (1 - n / 100)).toFixed(1);
    const from = off(this.shownScore);
    this.shownScore = r.score;
    const missing = r.missing.slice(0, 14);
    const chip = (m: { display: string; term: string }) =>
      `<span class="chipw"><button class="chip" data-act="addskill" data-term="${this.esc(m.display)}" title="Tap only if you really have this skill. It is added to your profile Skills.">+ ${this.esc(m.display)}</button><button class="chip w" data-act="weave" data-term="${this.esc(m.display)}" title="Write a resume bullet that uses it" aria-label="Write a resume bullet"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button></span>`;
    const matched = r.matched
      .map((m) => `<span class="chip m${m.evidence === 'skills' ? ' sk' : ''}" title="found in ${m.evidence}">${this.esc(m.display)}</span>`)
      .join('');
    const checks = r.checks
      .map((c) => `<div class="chk"><span class="${c.status === 'gap' ? 'gap' : ''}">${this.esc(c.label)}:</span> ${this.esc(c.detail)}</div>`)
      .join('');
    const title = r.titleScore === null ? '' : ` · title ${Math.round(r.titleScore * 100)}%`;
    return `<div class="ats">
      <div class="ats-top">
        <div class="ring" style="--from:${from};--to:${off(r.score)}">
          <svg width="64" height="64" viewBox="0 0 64 64"><circle class="bg" cx="32" cy="32" r="28" fill="none" stroke-width="6"/>
          <circle class="fg" cx="32" cy="32" r="28" fill="none" stroke-width="6" style="stroke:${color}"/></svg><b>${r.score}</b>
        </div>
        <div><div class="ats-label" style="color:${color}">${r.label} match</div>
        <div class="ats-sub">${r.matched.length} of ${r.matched.length + r.missing.length} keywords${title}</div></div>
      </div>
      ${this.weaveHtml()}
      ${missing.length ? `<p class="cap">Missing. Tap only what you truly have:</p><div class="chips">${missing.map(chip).join('')}</div>` : '<p class="cap">No keyword gaps found.</p>'}
      ${matched ? `<details><summary>${r.matched.length} matched</summary><div class="chips">${matched}</div></details>` : ''}
      ${checks}
      <div class="row" style="margin-top:12px">
        <button class="btn pri" data-act="tailor-attach" ${this.tailorBusy ? 'disabled' : ''}>${this.tailorBusy ? 'Building…' : 'Attach tailored PDF'}</button>
        <button class="btn" data-act="tailor-dl" ${this.tailorBusy ? 'disabled' : ''}>Download</button>
      </div>
      ${this.tailorNote ? `<div class="chk">${this.esc(this.tailorNote)}</div>` : ''}
    </div>`;
  }

  private stepHtml(): string {
    if (!this.step) return '';
    const { label, i, n } = this.step;
    const bar = i && n ? `<i><span style="width:${Math.round((i / n) * 100)}%"></span></i>` : '';
    return `<div class="step">${this.esc(label)}${bar}</div>`;
  }

  private needsHtml(): string {
    if (!this.statsShown) return '';
    if (!this.needs.length) return `<div class="done"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9.5 18 20 6"/></svg>All set, all good<span class="cf"><i style="--a:0deg;--d:34px"></i><i style="--a:45deg;--d:30px"></i><i style="--a:90deg;--d:36px"></i><i style="--a:135deg;--d:30px"></i><i style="--a:180deg;--d:34px"></i><i style="--a:225deg;--d:30px"></i><i style="--a:270deg;--d:36px"></i><i style="--a:315deg;--d:30px"></i></span></div><p class="hint">${this.stats.filled >= 3 ? `Saved about ${Math.max(1, Math.round(this.stats.filled * 8 / 60))} min. ` : ''}Quick look over the page, then hit submit.${this.level ? `<span class="lvl">${this.level}</span>` : ''}</p>`;
    const rows = this.needs.map((n) => {
      const miss = n.reason === 'missing'
        ? `<div class="row"><input data-miss="${n.id}" value="${this.esc(this.missVals.get(n.id) ?? '')}" placeholder="${this.esc(n.unit ?? 'Type it once')}" />
           <button class="btn pri" data-act="savemiss" data-id="${n.id}">Save and fill</button></div>`
        : '';
      return `<div class="need"><button class="need-main" data-act="jump" data-id="${n.id}"><span>${this.esc(n.label)}</span><span class="tag">${REASON_TEXT[n.reason]}</span></button>${miss}</div>`;
    }).join('');
    return `<div class="needs"><div class="cap">Needs you</div>${rows}
      <button class="btn pri wide" data-act="next">Review next (${Math.min(this.cursor + 1, this.needs.length)} of ${this.needs.length})</button></div>`;
  }

  private render() {
    this.capture();
    // Preserve textarea edits across re-renders.
    const drafts = new Map<string, string>();
    this.root.querySelectorAll<HTMLTextAreaElement>('textarea[data-id]').forEach((t) =>
      drafts.set(t.dataset.id!, t.value),
    );
    this.root.querySelectorAll<HTMLInputElement>('input[data-miss]').forEach((i) => this.missVals.set(i.dataset.miss!, i.value));
    const coverBox = this.root.querySelector<HTMLTextAreaElement>('textarea[data-cover]');
    if (coverBox && this.cover && !this.cover.busy) this.cover.text = coverBox.value;
    const cards = [...this.cards.values()]
      .map((c) => {
        const text = c.source === 'pending' ? '' : (drafts.get(c.id) ?? c.answer);
        const body =
          c.source === 'pending'
            ? '<div class="shimmer"></div>'
            : `<textarea data-id="${c.id}">${this.esc(text)}</textarea>`;
        const tag = { bank: 'from your bank', ai: 'AI draft', pending: 'writing…', error: 'failed' }[c.source];
        const seg = (['short', 'medium', 'long'] as const)
          .map((l) => `<button data-act="len" data-id="${c.id}" data-len="${l}" class="${c.length === l ? 'on' : ''}">${l}</button>`)
          .join('');
        return `<div class="q-card"><div class="q-title">${this.esc(c.question)}</div>${body}
          <div class="row"><div class="seg">${seg}</div>
          <button class="btn" data-act="regen" data-id="${c.id}" aria-label="Regenerate"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg></button>
          <button class="btn pri" data-act="apply" data-id="${c.id}">Insert</button>
          <button class="btn" data-act="save" data-id="${c.id}">Save</button>
          <span class="tag">${tag}</span></div></div>`;
      })
      .join('');

    if (this.collapsed) {
      this.root.innerHTML = `<style>${CSS}</style><button class="pill" data-act="expand" aria-label="Open ApplyZen"><span class="dot"></span><span><b>${this.stats.filled}</b> done</span><span class="${this.needs.length ? 'w' : ''}"><b>${this.needs.length}</b> need you</span></button>`;
    } else this.root.innerHTML = `<style>${CSS}</style><div class="card">
      <div class="top"><h1>ApplyZen</h1><div class="hdr"><button class="x" data-act="collapse" aria-label="Minimise"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg></button><button class="x" data-act="close" aria-label="Close">×</button></div></div>
      ${this.stepHtml()}
      ${this.termHtml()}
      ${this.statsShown ? `<div class="status"><span class="ok"><b>${this.stats.filled}</b> done</span><span class="${this.needs.length ? 'warn' : ''}"><b>${this.needs.length}</b> need you</span></div>` : '<div style="height:8px"></div>'}
      ${this.needsHtml()}
      ${this.atsHtml()}
      ${this.coverHtml()}
      ${cards}
      ${this.statsShown ? '<div class="foot"><button class="btn" data-act="cover"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:6px"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>Cover letter</button><button class="btn" data-act="rescan" title="New step or new fields? Fill what is still empty."><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:6px"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg>Fill remaining</button><button class="btn" data-act="undo"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:6px"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>Undo all</button></div><div class="note">ApplyZen never submits. You do.</div>' : ''}
      ${this.scanNote ? `<details class="dbg"><summary>Details</summary><div class="note">${this.esc(this.scanNote)}</div><div class="row"><button class="btn" data-act="diag">Copy diagnostics</button></div></details>` : ''}</div>`;

    this.root.querySelectorAll<HTMLElement>('[data-act]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.id!;
        const area = () => this.root.querySelector<HTMLTextAreaElement>(`textarea[data-id="${id}"]`)?.value ?? '';
        switch (b.dataset.act) {
          case 'close': return this.h.onClose();
          case 'undo': return this.h.onUndoAll();
          case 'collapse': this.collapsed = true; return this.render();
          case 'expand': this.collapsed = false; return this.render();
          case 'rescan': return this.h.onRescan();
          case 'jump': return this.h.onJump(id);
          case 'next': return this.h.onReviewNext();
          case 'savemiss': {
            const v = this.root.querySelector<HTMLInputElement>(`input[data-miss="${id}"]`)?.value.trim() ?? '';
            if (v) this.h.onSaveMissing(id, v);
            return;
          }
          case 'len': return this.h.onLength(id, b.dataset.len as AnswerLength);
          case 'regen': return this.h.onRegenerate(id);
          case 'apply': return this.h.onApply(id, area());
          case 'save': return this.h.onSave(id, area());
          case 'addskill': return this.h.onAddSkill(b.dataset.term!);
          case 'weave': return this.h.onWeave(b.dataset.term!);
          case 'weave-close': return this.closeWeave();
          case 'weave-draft': {
            this.capture();
            const w = this.weave!;
            return this.h.onWeaveDraft({ term: w.term, exp: w.exp, bullet: w.bullet, fact: w.fact });
          }
          case 'weave-save': {
            this.capture();
            const w = this.weave!;
            if (w.draft.trim()) this.h.onWeaveSave({ term: w.term, exp: w.exp, bullet: w.bullet, fact: w.fact, text: w.draft });
            return;
          }
          case 'cover': return this.h.onCover();
          case 'cover-redo': return this.h.onCover();
          case 'cover-close': this.cover = null; return this.render();
          case 'cover-copy': {
            const t = this.root.querySelector<HTMLTextAreaElement>('textarea[data-cover]')?.value ?? '';
            void navigator.clipboard.writeText(t).then(() => { b.textContent = 'Copied'; });
            return;
          }
          case 'diag':
            void navigator.clipboard.writeText(this.h.onDiag()).then(() => { b.textContent = 'Copied'; });
            return;
          case 'tailor-attach': return this.h.onTailor('attach');
          case 'tailor-dl': return this.h.onTailor('download');
        }
      }),
    );

    // Changing the role swaps the bullet list, so reset the bullet and skip stale form values once.
    this.root.querySelector<HTMLSelectElement>('[data-keep="w-exp"]')?.addEventListener('change', (ev) => {
      if (!this.weave) return;
      this.weave.exp = Number((ev.target as HTMLSelectElement).value);
      this.weave.bullet = null;
      this.skipCapture = true;
      this.render();
    });
  }
}
