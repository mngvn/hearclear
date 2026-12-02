// Speech-to-text: streaming recognition while the learner speaks.
import * as sdk from 'microsoft-cognitiveservices-speech-sdk';
import type { WordTiming } from '../../../shared/types';
import { normalize } from '../../../shared/text';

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
