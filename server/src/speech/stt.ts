// Speech-to-text: streaming recognition while the learner speaks.
import * as sdk from 'microsoft-cognitiveservices-speech-sdk';
import type { WordTiming } from '../../../shared/types';
import { normalize } from '../../../shared/text';
import { encodeWav } from '../../../shared/wav';

export interface SttResult {
  text: string;
  words: WordTiming[];
}

export interface SttStream {
  /** 16 kHz mono PCM16. */
  write(pcm: Int16Array): void;
  /** End of turn: flush and return the final transcript. */
  finish(): Promise<SttResult>;
  abort(): void;
}

export interface SttProvider {
  readonly name: string;
  /** `sessionId` lets stateful providers (the mock) keep per-conversation state. */
  start(locale: string, onPartial: (text: string) => void, sessionId?: string): SttStream;
}

// ---------- Azure ----------

const TICKS_PER_MS = 10_000;

export class AzureStt implements SttProvider {
  readonly name = 'azure';
  constructor(
    private key: string,
    private region: string,
  ) {}

  start(locale: string, onPartial: (text: string) => void): SttStream {
    const speechConfig = sdk.SpeechConfig.fromSubscription(this.key, this.region);
    speechConfig.speechRecognitionLanguage = locale;
    speechConfig.outputFormat = sdk.OutputFormat.Detailed;
    speechConfig.requestWordLevelTimestamps();
    // We decide turn ends with our own VAD; keep Azure from splitting mid-hesitation more than needed.
    speechConfig.setProperty(sdk.PropertyId.Speech_SegmentationSilenceTimeoutMs, '1200');
    const push = sdk.AudioInputStream.createPushStream(sdk.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1));
    const recognizer = new sdk.SpeechRecognizer(speechConfig, sdk.AudioConfig.fromStreamInput(push));

    const finals: string[] = [];
    const words: WordTiming[] = [];
    let done: (() => void) | null = null;
    const stopped = new Promise<void>((resolve) => (done = resolve));
    let error: string | null = null;

    recognizer.recognizing = (_s, e) => {
      onPartial([...finals, e.result.text].join(' ').trim());
    };
    recognizer.recognized = (_s, e) => {
      if (e.result.reason !== sdk.ResultReason.RecognizedSpeech || !e.result.text) return;
      finals.push(e.result.text);
      try {
        const json = JSON.parse(e.result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult));
        for (const w of json?.NBest?.[0]?.Words ?? []) {
          words.push({
            word: String(w.Word),
            startMs: Math.round(w.Offset / TICKS_PER_MS),
            endMs: Math.round((w.Offset + w.Duration) / TICKS_PER_MS),
          });
        }
      } catch {
        /* word timings are optional */
      }
    };
    recognizer.canceled = (_s, e) => {
      if (e.reason === sdk.CancellationReason.Error) error = e.errorDetails;
      done?.();
    };
    recognizer.sessionStopped = () => done?.();
    recognizer.startContinuousRecognitionAsync(undefined, (err) => {
      error = String(err);
      done?.();
    });

    const close = () =>
      new Promise<void>((resolve) => recognizer.stopContinuousRecognitionAsync(() => resolve(), () => resolve())).finally(
        () => recognizer.close(),
      );

    return {
      write(pcm) {
        push.write(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer);
      },
      async finish() {
        push.close();
        await Promise.race([stopped, new Promise((r) => setTimeout(r, 4000))]);
        await close();
        if (error && !finals.length) throw new Error(`Azure STT: ${error}`);
        return { text: finals.join(' ').trim(), words };
      },
      abort() {
        push.close();
        void close();
      },
    };
  }
}

// ---------- Whisper over an OpenAI-compatible API (Groq, a local faster-whisper, OpenAI…) ----------

/**
 * Whisper invents these on silence or noise (it learned them from subtitle credits). A turn that
 * is nothing but one of them is treated as empty.
 */
const WHISPER_PHANTOMS = [
  /[^.!?]*amara\.org[^!?]*/gi, // the whole credit line ("…par la communauté d'Amara.org")
  /sous-titr(es|age)[^.!?]*/gi,
  /merci d['’]avoir regardé[^.!?]*[.!?]?/gi,
  /abonnez-vous[^.!?]*[.!?]?/gi,
  /subt[ií]tul(os|ado)[^.!?]*/gi,
  /gracias por ver[^.!?]*[.!?]?/gi,
  /suscr[ií]bete[^.!?]*[.!?]?/gi,
  /thanks? (you )?for watching[^.!?]*[.!?]?/gi,
];

export function stripPhantoms(text: string): string {
  let t = text;
  for (const re of WHISPER_PHANTOMS) t = t.replace(re, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  return /\p{L}/u.test(t) ? t : '';
}

interface WhisperVerbose {
  text?: string;
  words?: Array<{ word?: string; start?: number; end?: number }>;
  segments?: Array<{ no_speech_prob?: number; text?: string }>;
}

export function parseWhisper(data: WhisperVerbose): SttResult {
  const segs = data.segments ?? [];
  // Every segment probably silence → nothing was said.
  if (segs.length && segs.every((s) => (s.no_speech_prob ?? 0) > 0.6)) return { text: '', words: [] };
  const text = stripPhantoms(data.text ?? '');
  if (!text) return { text: '', words: [] };
  const words: WordTiming[] = (data.words ?? [])
    .filter((w) => w.word && typeof w.start === 'number' && typeof w.end === 'number')
    .map((w) => ({ word: normalize(String(w.word)), startMs: Math.round(w.start! * 1000), endMs: Math.round(w.end! * 1000) }))
    .filter((w) => w.word);
  return { text, words };
}

/** Shorter than this, a "turn" is a cough or a click. */
const MIN_TURN_SAMPLES = 16000 * 0.25;

/**
 * Not streaming: the turn's audio is buffered and sent once the VAD ends the turn. Groq answers a
 * few seconds of speech in ~0.2–0.5 s. No live captions while speaking.
 */
export class WhisperApiStt implements SttProvider {
  readonly name: string;
  constructor(
    private baseUrl: string,
    private apiKey: string,
    private model: string,
    label = 'whisper',
    private fetchImpl: typeof fetch = fetch,
  ) {
    this.name = `${label}:${model}`;
  }

  start(locale: string): SttStream {
    const chunks: Int16Array[] = [];
    let samples = 0;
    const ac = new AbortController();
    const send = (wav: Uint8Array, withWords: boolean) => {
      const form = new FormData();
      form.set('file', new Blob([wav as BlobPart], { type: 'audio/wav' }), 'turn.wav');
      form.set('model', this.model);
      form.set('language', locale.slice(0, 2));
      form.set('response_format', 'verbose_json');
      form.set('temperature', '0');
      if (withWords) form.append('timestamp_granularities[]', 'word');
      return this.fetchImpl(`${this.baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {},
        body: form,
        signal: ac.signal,
      });
    };
    return {
      write(pcm) {
        chunks.push(pcm.slice());
        samples += pcm.length;
      },
      finish: async () => {
        if (samples < MIN_TURN_SAMPLES) return { text: '', words: [] };
        const all = new Int16Array(samples);
        let o = 0;
        for (const c of chunks) {
          all.set(c, o);
          o += c.length;
        }
        const wav = encodeWav(all);
        let res = await send(wav, true);
        if (res.status === 400) res = await send(wav, false); // a server without word timings
        if (!res.ok) throw new Error(`Speech recognition HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
        return parseWhisper((await res.json()) as WhisperVerbose);
      },
      abort() {
        ac.abort();
      },
    };
  }
}

// ---------- Mock ----------

const MOCK_LINES: Record<string, string[]> = {
  fr: [
    "Bonjour ! Je voudrais un café, s'il vous plaît.",
    'Euh… je m’appelle Alex. Et toi, comment tu t’appelles ?',
    'Euh… tu viens d’où ?',
    'Je suis étudiant. Et toi, tu fais quoi ?',
    "L'addition, s'il vous plaît.",
  ],
  es: [
    '¡Hola! Quiero un café con leche, por favor.',
    'Eh… me llamo Alex. ¿Y tú, cómo te llamas?',
    'Eh… ¿de dónde eres?',
    'Soy estudiante. ¿Y tú, a qué te dedicas?',
    'La cuenta, por favor.',
  ],
};

/**
 * Doesn't recognise anything: returns scripted learner lines (in order) so the loop can be
 * exercised without keys. Silence (very low energy) yields an empty transcript.
 */
export class MockStt implements SttProvider {
  readonly name = 'mock';
  private counters = new Map<string, number>();

  start(locale: string, onPartial: (text: string) => void, sessionId = 'default'): SttStream {
    const lines = MOCK_LINES[locale.slice(0, 2)] ?? MOCK_LINES.fr;
    const i = this.counters.get(sessionId) ?? 0;
    this.counters.set(sessionId, i + 1);
    const line = lines[i % lines.length];
    const tokens = line.split(' ');
    let samples = 0;
    let energy = 0;
    let shown = 0;
    return {
      write(pcm) {
        for (let i = 0; i < pcm.length; i++) energy += Math.abs(pcm[i]);
        samples += pcm.length;
        // Reveal roughly one word per 300 ms of audio, like a live caption.
        const n = Math.min(tokens.length, Math.floor(samples / 4800));
        if (n > shown && energy / samples >= 30) {
          shown = n;
          onPartial(tokens.slice(0, n).join(' '));
        }
      },
      async finish() {
        await new Promise((r) => setTimeout(r, 120));
        if (!samples || energy / samples < 30) return { text: '', words: [] };
        const ms = (samples / 16000) * 1000;
        const per = ms / tokens.length;
        const words = tokens.map((w, i) => ({ word: normalize(w), startMs: Math.round(i * per), endMs: Math.round((i + 1) * per) }));
        return { text: line, words };
      },
      abort() {},
    };
  }
}
