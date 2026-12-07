// Text-to-speech with an accent-specific voice.
import { ACCENTS } from '../../../shared/accents';
import type { AccentId } from '../../../shared/types';
import { encodeWav, floatToPcm16 } from '../../../shared/wav';

export interface TtsAudio {
  audio: Uint8Array;
  mime: string;
}

export interface TtsProvider {
  readonly name: string;
  /** rate: 1 = normal, 0.75 = slow. */
  synthesize(text: string, accent: AccentId, rate?: number, signal?: AbortSignal): Promise<TtsAudio>;
}

export function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
}

export function buildSsml(text: string, locale: string, voice: string, rate = 1): string {
  const pct = Math.round((rate - 1) * 100);
  const body = pct === 0 ? escapeXml(text) : `<prosody rate="${pct}%">${escapeXml(text)}</prosody>`;
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale}"><voice name="${voice}">${body}</voice></speak>`;
}

// ---------- Azure ----------

export class AzureTts implements TtsProvider {
  readonly name = 'azure';
  constructor(
    private key: string,
    private region: string,
    private voices: Partial<Record<AccentId, string>> = {},
  ) {}

  async synthesize(text: string, accent: AccentId, rate = 1, signal?: AbortSignal): Promise<TtsAudio> {
    const cfg = ACCENTS[accent];
    const voice = this.voices[accent] || cfg.ttsVoice;
    const res = await fetch(`https://${this.region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': this.key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'hearclear',
      },
      body: buildSsml(text, cfg.locale, voice, rate),
      signal,
    });
    if (!res.ok) throw new Error(`Azure TTS ${res.status}: ${await res.text().catch(() => '')}`);
    return { audio: new Uint8Array(await res.arrayBuffer()), mime: 'audio/mpeg' };
  }
}

// ---------- Edge Read Aloud (free, no key) ----------

/**
 * The same neural voices as Azure, through the Edge browser's Read Aloud service — free and
 * keyless, but unofficial (docs/DECISIONS.md D13). One connection per chunk: requests on a
 * shared connection are served one after another, and chunks are synthesized in parallel.
 */
export class EdgeTts implements TtsProvider {
  readonly name = 'edge';
  constructor(private voices: Partial<Record<AccentId, string>> = {}) {}

  async synthesize(text: string, accent: AccentId, rate = 1, signal?: AbortSignal): Promise<TtsAudio> {
    const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
    const voice = this.voices[accent] || ACCENTS[accent].ttsVoice;
    const tts = new MsEdgeTTS();
    try {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const pct = Math.round((rate - 1) * 100);
      const { audioStream } = tts.toStream(escapeXml(text), pct ? { rate: `${pct}%` } : undefined);
      const chunks: Buffer[] = [];
      await new Promise<void>((resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
        audioStream.on('data', (d: Buffer) => chunks.push(d));
        audioStream.on('close', () => resolve());
        audioStream.on('error', reject);
      });
      const audio = Buffer.concat(chunks);
      if (!audio.length) throw new Error('Edge voice returned no audio');
      return { audio: new Uint8Array(audio.buffer, audio.byteOffset, audio.byteLength), mime: 'audio/mpeg' };
    } finally {
      tts.close();
    }
  }
}

// ---------- Mock ----------

/**
 * A hummed melody instead of speech: one voiced "syllable" per vowel group, with a falling
 * contour for statements and a rising end for questions, so playback and the pitch overlay
 * can be exercised offline.
 */
export class MockTts implements TtsProvider {
  readonly name = 'mock';

  async synthesize(text: string, _accent: AccentId, rate = 1): Promise<TtsAudio> {
    const sr = 16000;
    const syllables = Math.max(1, (text.match(/[aeiouyàâéèêëîïôûùüœæáíóú]+/giu) ?? []).length);
    const sylMs = 170 / rate;
    const question = /\?\s*$/.test(text);
    const total = Math.round(((syllables * sylMs + 200) / 1000) * sr);
    const out = new Float32Array(total);
    let phase = 0;
    for (let s = 0; s < syllables; s++) {
      const x = syllables > 1 ? s / (syllables - 1) : 0;
      const f0 = question && x > 0.7 ? 190 + 120 * (x - 0.7) : 210 - 50 * x;
      const start = Math.round((s * sylMs * sr) / 1000);
      const len = Math.round((sylMs * 0.8 * sr) / 1000);
      for (let i = 0; i < len && start + i < total; i++) {
        phase += (2 * Math.PI * f0) / sr;
        const env = Math.sin((Math.PI * i) / len);
        out[start + i] = 0.25 * env * (Math.sin(phase) + 0.3 * Math.sin(2 * phase));
      }
    }
    await new Promise((r) => setTimeout(r, 80));
    return { audio: encodeWav(floatToPcm16(out), sr), mime: 'audio/wav' };
  }
}
