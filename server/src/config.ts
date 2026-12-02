// Server configuration from environment variables (see README for the list).
import { DEFAULT_SPEECH_PRICES, type SpeechPrices } from '../../shared/cost';
import type { AccentId } from '../../shared/types';

const env = process.env;

function num(name: string, fallback: number): number {
  const v = env[name];
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function pick<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
  const v = env[name] as T | undefined;
  return v && allowed.includes(v) ? v : fallback;
}

const hasAnthropic = !!env.ANTHROPIC_API_KEY;
const hasAzure = !!(env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION);
const hasSpeechace = !!env.SPEECHACE_API_KEY;

export const config = {
  port: num('PORT', 8787),
  host: env.HOST || '127.0.0.1',
  /** Comma-separated origins allowed to call the API; '*' for any (default, since we bind to localhost). */
  allowedOrigins: (env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim()),

  llm: {
    provider: pick('LLM_PROVIDER', ['anthropic', 'mock'] as const, hasAnthropic ? 'anthropic' : 'mock'),
    partnerModel: env.LLM_MODEL_PARTNER || 'claude-opus-5-5',
    tutorModel: env.LLM_MODEL_TUTOR || 'claude-opus-5-5',
    partnerEffort: pick('LLM_EFFORT_PARTNER', ['low', 'medium', 'high'] as const, 'low'),
    tutorEffort: pick('LLM_EFFORT_TUTOR', ['low', 'medium', 'high'] as const, 'low'),
  },

  azure: {
    key: env.AZURE_SPEECH_KEY || '',
    region: env.AZURE_SPEECH_REGION || '',
  },
  stt: { provider: pick('STT_PROVIDER', ['azure', 'mock'] as const, hasAzure ? 'azure' : 'mock') },
  tts: {
    provider: pick('TTS_PROVIDER', ['azure', 'mock'] as const, hasAzure ? 'azure' : 'mock'),
    voices: {
      'fr-FR': env.TTS_VOICE_FR_FR,
      'fr-CA': env.TTS_VOICE_FR_CA,
      'es-ES': env.TTS_VOICE_ES_ES,
      'es-MX': env.TTS_VOICE_ES_MX,
    } as Partial<Record<AccentId, string>>,
  },
  pronunciation: {
    provider: pick('PRONUNCIATION_PROVIDER', ['speechace', 'mock'] as const, hasSpeechace ? 'speechace' : 'mock'),
    speechaceKey: env.SPEECHACE_API_KEY || '',
    speechaceUrl: (env.SPEECHACE_API_URL || 'https://api.speechace.co').replace(/\/$/, ''),
  },

  prices: {
    sttPerHour: num('PRICE_STT_PER_HOUR', DEFAULT_SPEECH_PRICES.sttPerHour),
    ttsPerMillionChars: num('PRICE_TTS_PER_M_CHARS', DEFAULT_SPEECH_PRICES.ttsPerMillionChars),
    scoringPerCall: num('SPEECHACE_COST_PER_CALL', DEFAULT_SPEECH_PRICES.scoringPerCall),
  } satisfies SpeechPrices,
};

export type Config = typeof config;
