import { describe, expect, it } from 'vitest';
import { SentenceChunker } from '../shared/chunker';
import { addCost, llmCost, sttCost, ttsCost, zeroCost } from '../shared/cost';
import { phoneToIpa } from '../shared/ipa';
import { contourDistance, normalizeContour, trackPitch } from '../shared/pitch';
import { base64ToBytes, bytesToBase64, decodeWav, encodeWav } from '../shared/wav';

describe('SentenceChunker', () => {
  it('cuts the first chunk at a clause and later ones at sentences', () => {
    const c = new SentenceChunker();
    const out = [
      ...c.push('Bonjour, je m’appelle Léa'),
      ...c.push(', et toi ? Tu veux un café ? Ça fait 3.50 euros'),
      ...c.flush(),
    ];
    expect(out).toEqual(['Bonjour, je m’appelle Léa,', 'et toi ?', 'Tu veux un café ?', 'Ça fait 3.50 euros']);
  });

  it('does not split on abbreviations', () => {
    const c = new SentenceChunker(100);
    expect([...c.push('Voici M. Dupont. Il arrive. '), ...c.flush()]).toEqual(['Voici M. Dupont.', 'Il arrive.']);
  });
});

describe('cost', () => {
  it('prices tokens, audio and characters', () => {
    expect(llmCost({ model: 'claude-opus-5-5', inputTokens: 1_000_000, outputTokens: 100_000 })).toBeCloseTo(6);
    expect(sttCost(3_600_000)).toBeCloseTo(1);
    expect(ttsCost(1000)).toBeCloseTo(0.015);
    expect(addCost(zeroCost(), { llm: 0.1, tts: 0.2 }).total).toBeCloseTo(0.3);
  });
});

describe('phoneToIpa', () => {
  it('maps engine codes per language and passes IPA through', () => {
    expect(phoneToIpa('r', 'fr')).toBe('ʁ');
    expect(phoneToIpa('r', 'es')).toBe('ɾ');
    expect(phoneToIpa('rr', 'es')).toBe('r');
    expect(phoneToIpa('ah0', 'fr')).toBe('ə');
    expect(phoneToIpa('ɔ̃', 'fr')).toBe('ɔ̃');
    expect(phoneToIpa('qq', 'fr')).toBe('qq');
  });
});

describe('pitch', () => {
  const sr = 16000;
  const tone = (hz: number, ms: number) => {
    const n = (sr * ms) / 1000;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / sr);
    return out;
  };

  it('tracks a steady tone', () => {
    const f0 = trackPitch(tone(200, 300), { sampleRate: sr });
    const voiced = f0.filter((x): x is number => x !== null);
    expect(voiced.length).toBeGreaterThan(20);
    for (const v of voiced) expect(Math.abs(v - 200)).toBeLessThan(3);
  });

  it('reports silence as unvoiced', () => {
    expect(trackPitch(new Float32Array(4000), { sampleRate: sr }).every((x) => x === null)).toBe(true);
  });

  it('normalises to semitones around the median and compares contours', () => {
    const rising = [null, 100, 110, 120, 130, 140, null];
    const c = normalizeContour(rising, 5);
    expect(c[0]).toBeLessThan(0);
    expect(c[4]).toBeGreaterThan(0);
    expect(contourDistance(c, c)).toBe(0);
    expect(contourDistance([null], [1])).toBeNull();
  });
});

describe('wav + base64', () => {
  it('round-trips PCM through WAV and base64', () => {
    const pcm = new Int16Array([0, 1000, -1000, 32767, -32768]);
    const wav = encodeWav(pcm, 16000);
    const back = decodeWav(base64ToBytes(bytesToBase64(wav)));
    expect(back.sampleRate).toBe(16000);
    expect([...back.pcm]).toEqual([...pcm]);
    expect(bytesToBase64(new Uint8Array([104, 105]))).toBe('aGk=');
  });
});

describe('cropForPhrase', () => {
  it('crops to the words of the phrase with padding, or returns everything', async () => {
    const { cropForPhrase } = await import('../shared/pitch');
    const s = new Float32Array(16000 * 3).map((_, i) => i);
    const words = [
      { word: 'Bonjour', startMs: 0, endMs: 500 },
      { word: 'tu', startMs: 1000, endMs: 1200 },
      { word: "t'appelles", startMs: 1200, endMs: 1800 },
    ];
    const c = cropForPhrase(s, 16000, words, "Tu t'appelles ?", 100);
    expect(c[0]).toBe(16000 * 0.9);
    expect(c.length).toBe(16000 * 1.0);
    expect(cropForPhrase(s, 16000, words, 'merci')).toBe(s);
  });
});
