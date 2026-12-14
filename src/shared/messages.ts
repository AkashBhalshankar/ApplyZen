import type { Application, Profile, QAItem, Settings } from './schema';

export type AnswerLength = 'short' | 'medium' | 'long';

export type Msg =
  | { type: 'GET_CONTEXT' }
  | { type: 'GENERATE'; question: string; length: AnswerLength; jobText: string; host: string; maxWords?: number; maxChars?: number }
  | { type: 'QA_LOOKUP'; question: string }
  | { type: 'QA_LIST' }
  | { type: 'COVER'; jobText: string; title: string }
  | { type: 'QA_SAVE'; question: string; answer: string }
  | { type: 'LOG_APP'; url: string; title: string }
  | { type: 'ATS_ADD_SKILL'; term: string }
  | { type: 'PROFILE_SET'; key: string; value: string }
  | { type: 'TAILOR_PDF'; jd: string; title: string }
  | { type: 'WEAVE'; term: string; experienceIndex: number; bulletIndex: number | null; fact: string }
  | { type: 'GET_RESUME' }
  | { type: 'PARSE_RESUME_AI'; text: string }
  | { type: 'WEAVE_SAVE'; term: string; experienceIndex: number; bulletIndex: number | null; text: string };

export type ContextReply =
  | { ok: true; profile: Profile; settings: Settings }
  | { ok: false; error: 'locked' | 'error'; message?: string };

export type GenerateReply =
  | { ok: true; answer: string; provider: string }
  | { ok: false; error: string };

export type CoverReply = { ok: true; letter: string; provider: string } | { ok: false; error: string };

export type QAListReply = { ok: true; items: QAItem[] } | { ok: false };

export type QALookupReply = { ok: true; item: QAItem | null };

export type OkReply = { ok: true; app?: Application };

export type ResumeReply =
  | { ok: true; file: { name: string; type: string; base64: string } | null }
  | { ok: false; error: string };

export type ParseReply = { ok: true; parsed: Partial<Profile>; provider: string } | { ok: false; error: string };

export type WeaveReply = { ok: true; draft: string; provider: string } | { ok: false; error: string };

export type TailorReply =
  | {
      ok: true;
      base64: string;
      filename: string;
      stats: { skillsMoved: number; bulletsKept: number; bulletsDropped: number; projectsDropped: number; pages: number };
    }
  | { ok: false; error: string };

/** Sent from popup/background to the content script. */
export type TabMsg = { type: 'FILL_PAGE' } | { type: 'FILL_STATUS' } | { type: 'ATS_SCORE' } | { type: 'ATS_SCAN' } | { type: 'PING' };

export const LENGTH_WORDS: Record<AnswerLength, string> = {
  short: '1 to 2 sentences (max 40 words)',
  medium: 'one short paragraph (about 80 words)',
  long: 'two short paragraphs (about 160 words)',
};
