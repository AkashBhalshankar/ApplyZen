import Fuse from 'fuse.js';
import { watchIcon } from './icon';
import { watchReminders } from './remind';
import { onAnswerSaved, onNewApp } from '../shared/game';
import { extractKeywords } from '../ats/analyze';
import { generateAnswer } from '../llm/answer';
import { parseResumeWithAI } from '../llm/parse';
import { generateCover } from '../llm/cover';
import { generateWeave, applyWeave } from '../llm/weave';
import { toB64 } from '../shared/bytes';
import type { ContextReply, CoverReply, GenerateReply, Msg, OkReply, ParseReply, QALookupReply, ResumeReply, TailorReply, WeaveReply } from '../shared/messages';
import {
  LockedError, getApps, getKeys, getProfile, getResumeFile, getQA, getSettings, putApp, putQA, setProfile,
} from '../shared/storage';

// Let content scripts read nothing sensitive from session storage: everything goes through here.
chrome.storage.session.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });

const uid = () => crypto.randomUUID();

const SAVEABLE = new Set([
  'noticePeriod', 'currentCtc', 'expectedCtc', 'yearsExperience', 'workAuthorization', 'needsSponsorship',
  'willingToRelocate', 'linkedin', 'github', 'website', 'phone', 'postalCode', 'address', 'city', 'state', 'country',
]);

async function handle(msg: Msg): Promise<unknown> {
  switch (msg.type) {
    case 'GET_CONTEXT': {
      try {
        return { ok: true, profile: await getProfile(), settings: await getSettings() } satisfies ContextReply;
      } catch (e) {
        if (e instanceof LockedError) return { ok: false, error: 'locked' } satisfies ContextReply;
        return { ok: false, error: 'error', message: (e as Error).message } satisfies ContextReply;
      }
    }

    case 'QA_LOOKUP': {
      const bank = await getQA();
      if (!bank.length) return { ok: true, item: null } satisfies QALookupReply;
      const fuse = new Fuse(bank, { keys: ['question'], includeScore: true, threshold: 0.35, ignoreLocation: true });
      const hit = fuse.search(msg.question)[0];
      return { ok: true, item: hit?.item ?? null } satisfies QALookupReply;
    }

    case 'COVER': {
      try {
        const [profile, settings, keys] = await Promise.all([getProfile(), getSettings(), getKeys()]);
        const r = await generateCover({ profile, settings, keys, jobText: msg.jobText, title: msg.title });
        return { ok: true, ...r } satisfies CoverReply;
      } catch (e) {
        const error = e instanceof LockedError ? 'Vault locked. Unlock in the popup.' : (e as Error).message;
        return { ok: false, error } satisfies CoverReply;
      }
    }

    case 'QA_LIST': {
      try {
        return { ok: true, items: await getQA() };
      } catch {
        return { ok: false };
      }
    }

    case 'QA_SAVE': {
      await putQA({ id: uid(), question: msg.question, answer: msg.answer, updatedAt: Date.now() });
      await onAnswerSaved();
      return { ok: true } satisfies OkReply;
    }

    case 'GENERATE': {
      try {
        const [profile, settings, keys] = await Promise.all([getProfile(), getSettings(), getKeys()]);
        const r = await generateAnswer({
          question: msg.question, length: msg.length, jobText: msg.jobText, profile, settings, keys,
          maxWords: msg.maxWords, maxChars: msg.maxChars,
        });
        return { ok: true, ...r } satisfies GenerateReply;
      } catch (e) {
        const error = e instanceof LockedError ? 'Vault locked. Unlock in the popup.' : (e as Error).message;
        return { ok: false, error } satisfies GenerateReply;
      }
    }

    case 'ATS_ADD_SKILL': {
      const term = msg.term.trim();
      if (!term) return { ok: false };
      const p = await getProfile();
      if (!p.skills.some((s) => s.toLowerCase() === term.toLowerCase())) {
        await setProfile({ ...p, skills: [...p.skills, term] });
      }
      return { ok: true } satisfies OkReply;
    }

    case 'PROFILE_SET': {
      // Only plain text profile fields can be saved from the page panel.
      if (!SAVEABLE.has(msg.key)) return { ok: false };
      const p = await getProfile();
      await setProfile({ ...p, [msg.key]: msg.value.trim() });
      return { ok: true } satisfies OkReply;
    }

    case 'GET_RESUME': {
      try {
        const f = await getResumeFile();
        return {
          ok: true,
          file: f ? { name: f.meta.name, type: f.meta.type || 'application/pdf', base64: toB64(f.bytes) } : null,
        } satisfies ResumeReply;
      } catch (e) {
        return { ok: false, error: e instanceof LockedError ? 'locked' : (e as Error).message } satisfies ResumeReply;
      }
    }

    case 'PARSE_RESUME_AI': {
      try {
        const [settings, keys] = await Promise.all([getSettings(), getKeys()]);
        const r = await parseResumeWithAI(msg.text, settings, keys);
        return { ok: true, ...r } satisfies ParseReply;
      } catch (e) {
        const error = e instanceof LockedError ? 'Vault locked. Unlock in the popup.' : (e as Error).message;
        return { ok: false, error } satisfies ParseReply;
      }
    }

    case 'WEAVE': {
      try {
        const [profile, settings, keys] = await Promise.all([getProfile(), getSettings(), getKeys()]);
        const r = await generateWeave({
          profile, settings, keys, term: msg.term, experienceIndex: msg.experienceIndex,
          bulletIndex: msg.bulletIndex, fact: msg.fact,
        });
        return { ok: true, ...r } satisfies WeaveReply;
      } catch (e) {
        const error = e instanceof LockedError ? 'Vault locked. Unlock in the popup.' : (e as Error).message;
        return { ok: false, error } satisfies WeaveReply;
      }
    }

    case 'WEAVE_SAVE': {
      const p = await getProfile();
      await setProfile(applyWeave(p, { experienceIndex: msg.experienceIndex, bulletIndex: msg.bulletIndex, text: msg.text, term: msg.term }));
      return { ok: true } satisfies OkReply;
    }

    case 'TAILOR_PDF': {
      try {
        const profile = await getProfile();
        const { buildResumePdf, resumeFilename } = await import('../resume/pdf');
        const { bytes, stats } = await buildResumePdf(profile, extractKeywords(msg.jd));
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return { ok: true, base64: btoa(bin), filename: resumeFilename(profile, msg.title), stats } satisfies TailorReply;
      } catch (e) {
        const error = e instanceof LockedError ? 'Vault locked. Unlock in the popup.' : (e as Error).message;
        return { ok: false, error } satisfies TailorReply;
      }
    }

    case 'LOG_APP': {
      const u = new URL(msg.url);
      // Same job, same record: keep the stage you moved it to. Tracking params never make a new job.
      const keep = [...u.searchParams].filter(([k]) => !/^(utm_|gclid|fbclid|ref|source|src)/i.test(k)).sort();
      const id = `${u.host}${u.pathname}${keep.length ? '?' + new URLSearchParams(keep).toString() : ''}`;
      const existing = (await getApps()).find((a) => a.id === id);
      if (existing) {
        if (!existing.title && msg.title) await putApp({ ...existing, title: msg.title });
        return { ok: true, app: existing } satisfies OkReply;
      }
      const app = {
        id,
        url: msg.url,
        host: u.host,
        title: msg.title,
        company: '',
        status: 'filled' as const,
        date: Date.now(),
      };
      await putApp(app);
      await onNewApp();
      return { ok: true, app } satisfies OkReply;
    }
  }
}

chrome.runtime.onMessage.addListener((msg: Msg, _sender, reply) => {
  handle(msg).then(reply, (e) => reply({ ok: false, error: String(e) }));
  return true; // async
});

chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd !== 'fill-page') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: 'FILL_PAGE' }).catch(() => {});
});

// First install: open setup, which starts with uploading a resume.
watchIcon();
watchReminders();

chrome.runtime.onInstalled.addListener((d) => {
  if (d.reason === 'install') void chrome.tabs.create({ url: chrome.runtime.getURL('src/options/index.html#resume') });
});
