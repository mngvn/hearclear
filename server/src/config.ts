// Server configuration from environment variables (see README for the list).
// `config` is reloaded in place when the setup wizard writes server/.env (see setup/routes.ts).
import { DEFAULT_SPEECH_PRICES, type SpeechPrices } from '../../shared/cost';
import { LLM_PRESETS, STT_PRESETS, type LlmPresetId, type SttPresetId } from '../../shared/setup';
import type { AccentId } from '../../shared/types';

type Env = Record<string, string | undefined>;

export function loadConfig(env: Env = process.env) {
  const num = (name: string, fallback: number): number => {
    const v = env[name];
    if (v === undefined || v === '') return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const pick = <T extends string>(name: string, allowed: readonly T[], fallback: T): T => {
    const v = env[name] as T | undefined;
    return v && allowed.includes(v) ? v : fallback;
  };

  const hasAnthropic = !!env.ANTHROPIC_API_KEY;
  const hasOpenAiLlm = !!env.LLM_BASE_URL;
  const hasAzure = !!(env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION);
  const hasOpenAiStt = !!env.STT_BASE_URL;
  const hasSpeechace = !!env.SPEECHACE_API_KEY;

  const llmProvider = pick(
    'LLM_PROVIDER',
    ['anthropic', 'openai', 'mock'] as const,
    hasAnthropic ? 'anthropic' : hasOpenAiLlm ? 'openai' : 'mock',
  );
  const sttProvider = pick('STT_PROVIDER', ['azure', 'openai', 'mock'] as const, hasAzure ? 'azure' : hasOpenAiStt ? 'openai' : 'mock');
  const ttsProvider = pick('TTS_PROVIDER', ['azure', 'edge', 'mock'] as const, hasAzure ? 'azure' : 'mock');
  const scoringProvider = pick('PRONUNCIATION_PROVIDER', ['speechace', 'off', 'mock'] as const, hasSpeechace ? 'speechace' : 'mock');

  const llmPreset = pick('LLM_PRESET', Object.keys(LLM_PRESETS) as LlmPresetId[], llmProvider === 'anthropic' ? 'anthropic' : 'custom');
  const sttPreset = pick('STT_PRESET', Object.keys(STT_PRESETS) as SttPresetId[], sttProvider === 'azure' ? 'azure' : 'custom');
  const defaultModel = llmProvider === 'anthropic' ? 'claude-opus-5-5' : '';
  const partnerModel = env.LLM_MODEL_PARTNER || env.LLM_MODEL || defaultModel;

  return {
    port: num('PORT', 8787),
    host: env.HOST || '127.0.0.1',
    /** Comma-separated origins allowed to call the API; empty: only the app itself (see origin.ts); '*': any website. */
    allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    /** SETUP_WIZARD=off refuses every change from the in-app setup wizard. */
    setupLocked: env.SETUP_WIZARD === 'off',

    llm: {
      provider: llmProvider,
      preset: llmPreset,
      partnerModel,
      tutorModel: env.LLM_MODEL_TUTOR || partnerModel,
      partnerEffort: pick('LLM_EFFORT_PARTNER', ['low', 'medium', 'high'] as const, 'low'),
      tutorEffort: pick('LLM_EFFORT_TUTOR', ['low', 'medium', 'high'] as const, 'low'),
      /** OpenAI-compatible endpoint (Groq, Gemini, Mistral, OpenRouter, Ollama, …). */
      baseUrl: (env.LLM_BASE_URL || '').replace(/\/+$/, ''),
      apiKey: env.LLM_API_KEY || '',
      /** Sent as `reasoning_effort` to OpenAI-compatible models that think first (e.g. 'low'). */
      reasoningEffort: env.LLM_REASONING_EFFORT || '',
      /** $ per 1M tokens for the OpenAI-compatible provider; 0 for free tiers and local models. */
      priceInput: num('LLM_PRICE_INPUT_PER_M', 0),
      priceOutput: num('LLM_PRICE_OUTPUT_PER_M', 0),
    },

    azure: {
      key: env.AZURE_SPEECH_KEY || '',
      region: env.AZURE_SPEECH_REGION || '',
    },
    stt: {
      provider: sttProvider,
      preset: sttPreset,
      baseUrl: (env.STT_BASE_URL || '').replace(/\/+$/, ''),
      apiKey: env.STT_API_KEY || '',
      model: env.STT_MODEL || 'whisper-large-v3-turbo',
    },
    tts: {
      provider: ttsProvider,
      voices: {
        'fr-FR': env.TTS_VOICE_FR_FR,
        'fr-CA': env.TTS_VOICE_FR_CA,
        'es-ES': env.TTS_VOICE_ES_ES,
        'es-MX': env.TTS_VOICE_ES_MX,
      } as Partial<Record<AccentId, string>>,
    },
    pronunciation: {
      provider: scoringProvider,
      speechaceKey: env.SPEECHACE_API_KEY || '',
      speechaceUrl: (env.SPEECHACE_API_URL || 'https://api.speechace.co').replace(/\/$/, ''),
    },

    // Only the paid services are priced by default; free ones cost $0 unless a price is set.
    prices: {
      sttPerHour: num('PRICE_STT_PER_HOUR', sttProvider === 'azure' ? DEFAULT_SPEECH_PRICES.sttPerHour : 0),
      ttsPerMillionChars: num('PRICE_TTS_PER_M_CHARS', ttsProvider === 'azure' ? DEFAULT_SPEECH_PRICES.ttsPerMillionChars : 0),
      scoringPerCall: num('SPEECHACE_COST_PER_CALL', scoringProvider === 'speechace' ? DEFAULT_SPEECH_PRICES.scoringPerCall : 0),
    } satisfies SpeechPrices,
  };
}

export type Config = ReturnType<typeof loadConfig>;

/** Live binding: importers always see the current configuration. */
export let config: Config = loadConfig();

export function reloadConfig(env: Env = process.env): Config {
  config = loadConfig(env);
  return config;
}
