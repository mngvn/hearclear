// Pronunciation scoring engines (docs/DECISIONS.md D1).
import { ACCENTS } from '../../../shared/accents';
import { phoneToIpa } from '../../../shared/ipa';
import type { AccentId, PronunciationResult, WordScore } from '../../../shared/types';
import { g2p } from './g2p';

export interface PronunciationEngine {
  readonly name: string;
  /**
   * Score `wav` (16 kHz mono PCM16 WAV) against `text`, the words the learner meant to say.
   * Returns phones as IPA: target vs. what was most likely said.
   */
  score(wav: Uint8Array, text: string, accent: AccentId, signal?: AbortSignal): Promise<PronunciationResult>;
}

// ---------- Speechace ----------

interface SaPhone {
  phone?: string;
  quality_score?: number;
  sound_most_like?: string | null;
  extent?: [number, number];
}
interface SaWord {
  word?: string;
  quality_score?: number;
  phone_score_list?: SaPhone[];
}
interface SaResponse {
  status?: string;
  short_message?: string;
  detail_message?: string;
  text_score?: {
    word_score_list?: SaWord[];
    speechace_score?: { pronunciation?: number; fluency?: number };
    fluency?: { overall_metrics?: { speechace_score?: { fluency?: number } } };
  };
}

/** Speechace extents are in 10 ms units. */
const EXTENT_MS = 10;

export function parseSpeechace(data: SaResponse, accent: AccentId): PronunciationResult {
  if (data.status && data.status !== 'success') {
    throw new Error(`Speechace: ${data.short_message ?? data.status} ${data.detail_message ?? ''}`.trim());
  }
  const lang = ACCENTS[accent].lang;
  const ts = data.text_score ?? {};
  const words: WordScore[] = (ts.word_score_list ?? []).map((w) => {
    const phones = (w.phone_score_list ?? []).map((p) => {
      const target = phoneToIpa(p.phone ?? '', lang);
      const said = p.sound_most_like ? phoneToIpa(p.sound_most_like, lang) : target;
      return { target, said, score: Math.round(p.quality_score ?? 0) };
    });
    const ext = (w.phone_score_list ?? []).map((p) => p.extent).filter((e): e is [number, number] => !!e);
    return {
      word: w.word ?? '',
      score: Math.round(w.quality_score ?? 0),
      phones,
      startMs: ext.length ? ext[0][0] * EXTENT_MS : undefined,
      endMs: ext.length ? ext[ext.length - 1][1] * EXTENT_MS : undefined,
    };
  });
  const mean = words.length ? words.reduce((a, w) => a + w.score, 0) / words.length : 0;
  return {
    engine: 'speechace',
    overall: Math.round(ts.speechace_score?.pronunciation ?? mean),
    fluency: ts.speechace_score?.fluency ?? ts.fluency?.overall_metrics?.speechace_score?.fluency,
    words,
  };
}

export class SpeechaceEngine implements PronunciationEngine {
  readonly name = 'speechace';
  constructor(
    private key: string,
    private baseUrl: string,
  ) {}

  async score(wav: Uint8Array, text: string, accent: AccentId, signal?: AbortSignal) {
    const url = new URL(`${this.baseUrl}/api/scoring/text/v9/json`);
    url.searchParams.set('key', this.key);
    url.searchParams.set('dialect', ACCENTS[accent].scoringDialect);
    url.searchParams.set('user_id', 'hearclear-local');
    const form = new FormData();
    form.set('text', text);
    form.set('user_audio_file', new Blob([wav as BlobPart], { type: 'audio/wav' }), 'turn.wav');
    form.set('include_fluency', '1');
    form.set('no_mc', '1');
    const res = await fetch(url, { method: 'POST', body: form, signal });
    if (!res.ok) throw new Error(`Speechace HTTP ${res.status}`);
    return parseSpeechace((await res.json()) as SaResponse, accent);
  }
}

// ---------- Off ----------

/**
 * No scoring (the free setup). The pipeline skips it and /api/score refuses. Feedback still covers
 * grammar, vocabulary, formality and fluency; the tutor never invents pronunciation notes, since
 * it may only report sounds the engine found.
 */
export class OffPronunciationEngine implements PronunciationEngine {
  readonly name = 'off';

  async score(): Promise<PronunciationResult> {
    throw new Error('Pronunciation scoring is off. Turn it on in Setup.');
  }
}

// ---------- Mock ----------

/** Typical English-speaker substitutions, applied once per turn so feedback is exercised. */
const MOCK_ERRORS: Record<string, Array<[string, string, number]>> = {
  fr: [['y', 'u', 28], ['ʁ', 'ɹ', 42], ['ɔ̃', 'ɔn', 45], ['ø', 'u', 40]],
  es: [['ɾ', 'ɹ', 35], ['r', 'ɾ', 40], ['x', 'h', 45], ['e', 'eɪ', 50]],
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export class MockPronunciationEngine implements PronunciationEngine {
  readonly name = 'mock';

  async score(_wav: Uint8Array, text: string, accent: AccentId): Promise<PronunciationResult> {
    const lang = ACCENTS[accent].lang;
    const tokens = text.split(/\s+/).filter((t) => /\p{L}/u.test(t));
    let injected = false;
    const words: WordScore[] = tokens.map((tok) => {
      const word = tok.replace(/[^\p{L}'’-]/gu, '');
      const phones = g2p(word, lang, accent).map((p, i) => {
        const err = !injected && MOCK_ERRORS[lang].find(([t]) => t === p);
        if (err) {
          injected = true;
          return { target: p, said: err[1], score: err[2] };
        }
        return { target: p, said: p, score: 80 + (hash(word + i) % 19) };
      });
      const score = phones.length ? Math.round(phones.reduce((a, p) => a + p.score, 0) / phones.length) : 90;
      return { word, score, phones };
    });
    await new Promise((r) => setTimeout(r, 600));
    const overall = words.length ? Math.round(words.reduce((a, w) => a + w.score, 0) / words.length) : 0;
    return { engine: 'mock', overall, fluency: 70, words };
  }
}
