import { config } from '../config';
import { MockPronunciationEngine, OffPronunciationEngine, SpeechaceEngine, type PronunciationEngine } from './pronunciation';
import { AzureStt, MockStt, WhisperApiStt, type SttProvider } from './stt';
import { AzureTts, EdgeTts, MockTts, type TtsProvider } from './tts';

// Each factory reads the current config, so they are called again after the setup wizard saves.

export function createStt(): SttProvider {
  const c = config.stt;
  if (c.provider === 'azure') return new AzureStt(config.azure.key, config.azure.region);
  if (c.provider === 'openai' && c.baseUrl) return new WhisperApiStt(c.baseUrl, c.apiKey, c.model, c.preset);
  return new MockStt();
}

export function createTts(): TtsProvider {
  if (config.tts.provider === 'azure') return new AzureTts(config.azure.key, config.azure.region, config.tts.voices);
  if (config.tts.provider === 'edge') return new EdgeTts(config.tts.voices);
  return new MockTts();
}

export function createPronunciation(): PronunciationEngine {
  const p = config.pronunciation;
  if (p.provider === 'speechace') return new SpeechaceEngine(p.speechaceKey, p.speechaceUrl);
  if (p.provider === 'off') return new OffPronunciationEngine();
  return new MockPronunciationEngine();
}

export type { PronunciationEngine, SttProvider, TtsProvider };
