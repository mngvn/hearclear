import { config } from '../config';
import { MockPronunciationEngine, SpeechaceEngine, type PronunciationEngine } from './pronunciation';
import { AzureStt, MockStt, type SttProvider } from './stt';
import { AzureTts, MockTts, type TtsProvider } from './tts';

export function createStt(): SttProvider {
  return config.stt.provider === 'azure' ? new AzureStt(config.azure.key, config.azure.region) : new MockStt();
}

export function createTts(): TtsProvider {
  return config.tts.provider === 'azure'
    ? new AzureTts(config.azure.key, config.azure.region, config.tts.voices)
    : new MockTts();
}

export function createPronunciation(): PronunciationEngine {
  return config.pronunciation.provider === 'speechace'
    ? new SpeechaceEngine(config.pronunciation.speechaceKey, config.pronunciation.speechaceUrl)
    : new MockPronunciationEngine();
}

export type { PronunciationEngine, SttProvider, TtsProvider };
