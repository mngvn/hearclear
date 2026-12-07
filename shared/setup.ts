// What the setup wizard offers: the free (and paid) providers for each part of the app, and
// how to pick a sensible model from a provider's live model list. Pure, shared by app and server.

/** The four parts of a conversation turn, in the words the wizard uses. */
export type SetupPart = 'llm' | 'stt' | 'tts' | 'scoring';

export const PART_LABEL: Record<SetupPart, { name: string; what: string }> = {
  llm: { name: 'Brain', what: 'the conversation partner and tutor (a language model)' },
  stt: { name: 'Ears', what: 'speech recognition: turns your voice into text' },
  tts: { name: 'Voice', what: "the partner's spoken voice" },
  scoring: { name: 'Pronunciation', what: 'sound-by-sound scoring of how you said it' },
};

export type LlmPresetId = 'groq' | 'gemini' | 'mistral' | 'openrouter' | 'ollama' | 'anthropic' | 'custom';
export type SttPresetId = 'groq' | 'azure' | 'custom';
export type TtsPresetId = 'edge' | 'azure' | 'mock';
export type ScoringPresetId = 'off' | 'speechace' | 'mock';

export interface ModelRule {
  /** Tried in order; the first rule with a match wins (highest version first within a rule). */
  prefer: string[];
  /** Models that can't hold a conversation (speech, embeddings, safety filters…). */
  exclude?: string;
}

export interface LlmPreset {
  id: LlmPresetId;
  label: string;
  /** OpenAI-compatible base URL ('' for custom / not OpenAI-compatible). */
  baseUrl: string;
  /** Where to create a key ('' if none is needed). */
  keyUrl: string;
  needsKey: boolean;
  free: boolean;
  /** One or two sentences: what it costs, what it's like. */
  blurb: string;
  /** Steps to get the key, shown next to the link. */
  keySteps?: string;
  models: ModelRule;
  /** Sent as `reasoning_effort` (models that think before answering answer faster with it low). */
  reasoningEffort?: string;
}

const CHAT_EXCLUDE =
  'whisper|guard|tts|playai|orpheus|embed|moderation|image|audio|transcribe|aqa|live|compound|veo|imagen|lyria';

export const LLM_PRESETS: Record<LlmPresetId, LlmPreset> = {
  groq: {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    needsKey: true,
    free: true,
    blurb: 'Free, no credit card, and the fastest replies. The same key also covers speech recognition.',
    keySteps: 'Sign in (Google works), press "Create API Key", copy it.',
    models: {
      prefer: ['^llama-3\\.3-70b', '^moonshotai/kimi-k2', '^meta-llama/llama-4-maverick', '^openai/gpt-oss-120b', '^llama-3\\.1-8b'],
      exclude: CHAT_EXCLUDE,
    },
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyUrl: 'https://aistudio.google.com/apikey',
    needsKey: true,
    free: true,
    blurb:
      'Free tier with a Google account. Very good French and Spanish; on the free tier Google may use your chats to improve its models.',
    keySteps: 'Sign in with Google, press "Create API key", copy it.',
    models: {
      prefer: ['^gemini-[\\d.]+-flash$', '^gemini-[\\d.]+-flash-lite$', '^gemini-[\\d.]+-flash'],
      exclude: `${CHAT_EXCLUDE}|thinking|exp`,
    },
    reasoningEffort: 'low',
  },
  mistral: {
    id: 'mistral',
    label: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    keyUrl: 'https://console.mistral.ai/api-keys',
    needsKey: true,
    free: true,
    blurb: 'A French lab with a free "Experiment" plan (asks for a phone number). Natural, idiomatic French.',
    keySteps: 'Create an account, choose the free Experiment plan, then "Create new key".',
    models: {
      prefer: ['^mistral-small-latest$', '^mistral-medium-latest$', '^mistral-large-latest$', '^mistral-small'],
      exclude: `${CHAT_EXCLUDE}|codestral|devstral|ocr|pixtral|voxtral`,
    },
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (free models)',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyUrl: 'https://openrouter.ai/keys',
    needsKey: true,
    free: true,
    blurb: 'Many open models marked ":free", about 50 requests a day without credits. Good as a backup.',
    keySteps: 'Sign in, press "Create Key", copy it.',
    models: { prefer: [':free$'], exclude: CHAT_EXCLUDE },
  },
  ollama: {
    id: 'ollama',
    label: 'Ollama on this PC',
    baseUrl: 'http://127.0.0.1:11434/v1',
    keyUrl: 'https://ollama.com/download',
    needsKey: false,
    free: true,
    blurb:
      'Runs on your own graphics card: free, private and works offline. The first reply after a pause takes a few seconds while the model loads.',
    models: { prefer: ['^gemma3:12b', '^mistral-nemo', '^gemma3', '^qwen3', '^mistral', '^llama3'], exclude: 'embed' },
  },
  anthropic: {
    id: 'anthropic',
    label: 'Claude (paid)',
    baseUrl: '',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    needsKey: true,
    free: false,
    blurb: 'Pay as you go. The best tutor feedback; Haiku is cheap and quick, Opus the most careful.',
    keySteps: 'Create a key under Settings → API keys and add a few dollars of credit.',
    models: { prefer: ['^claude-haiku', '^claude-sonnet', '^claude-opus'] },
  },
  custom: {
    id: 'custom',
    label: 'Other (OpenAI-compatible)',
    baseUrl: '',
    keyUrl: '',
    needsKey: false,
    free: false,
    blurb: 'Any server that speaks the OpenAI chat API: LM Studio, vLLM, a paid provider…',
    models: { prefer: [], exclude: CHAT_EXCLUDE },
  },
};

export interface SttPreset {
  id: SttPresetId;
  label: string;
  baseUrl: string;
  keyUrl: string;
  needsKey: boolean;
  free: boolean;
  blurb: string;
  models: ModelRule;
}

export const STT_PRESETS: Record<SttPresetId, SttPreset> = {
  groq: {
    id: 'groq',
    label: 'Groq Whisper',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    needsKey: true,
    free: true,
    blurb:
      'Free (about 2 hours of speech a day). Recognises what you said once you stop talking, in a fraction of a second.',
    models: { prefer: ['^whisper-large-v3-turbo$', '^whisper-large-v3$', 'whisper'] },
  },
  azure: {
    id: 'azure',
    label: 'Azure Speech',
    baseUrl: '',
    keyUrl: 'https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices',
    needsKey: true,
    free: true,
    blurb:
      'The free F0 tier gives 5 hours of recognition and 0.5 M characters of voice a month (Azure asks for a card). Live captions while you speak.',
    models: { prefer: [] },
  },
  custom: {
    id: 'custom',
    label: 'Other (OpenAI-compatible)',
    baseUrl: '',
    keyUrl: '',
    needsKey: false,
    free: false,
    blurb: 'Any /audio/transcriptions server: a local faster-whisper (Speaches), OpenAI, …',
    models: { prefer: ['whisper', 'transcribe'] },
  },
};

export const TTS_OPTIONS: Record<TtsPresetId, { label: string; free: boolean; blurb: string }> = {
  edge: {
    label: 'Free neural voices (Edge)',
    free: true,
    blurb:
      "Microsoft's natural voices from the Edge browser's Read Aloud, no key needed. Unofficial: it can stop working if Microsoft changes it.",
  },
  azure: { label: 'Azure Speech', free: true, blurb: 'The same voices through your Azure key (free F0 tier: 0.5 M characters a month).' },
  mock: { label: 'Practice hum', free: true, blurb: 'A hummed melody instead of speech, for testing without a network.' },
};

export const SCORING_OPTIONS: Record<ScoringPresetId, { label: string; free: boolean; blurb: string; keyUrl?: string }> = {
  off: {
    label: 'Off',
    free: true,
    blurb: 'No sound-by-sound scoring. You still get grammar, vocabulary, formality and fluency feedback.',
  },
  speechace: {
    label: 'Speechace (paid)',
    free: false,
    blurb: 'Scores every sound and says which sound you made instead, for Paris, Québec, Spain and Mexico.',
    keyUrl: 'https://www.speechace.com/',
  },
  mock: { label: 'Practice scorer', free: true, blurb: 'Made-up scores, to see how pronunciation feedback looks.' },
};

/** Normalises ids from /models lists ("models/gemini-2.5-flash" → "gemini-2.5-flash"). */
export function cleanModelId(id: string): string {
  return id.replace(/^models\//, '').trim();
}

/** Numbers in a model id, for "newest first" ordering: "gemini-2.5-flash" → [2, 5]. */
function versionKey(id: string): number[] {
  return (id.match(/\d+/g) ?? []).map(Number);
}

function compareVersionsDesc(a: string, b: string): number {
  const va = versionKey(a);
  const vb = versionKey(b);
  for (let i = 0; i < Math.max(va.length, vb.length); i++) {
    const d = (vb[i] ?? -1) - (va[i] ?? -1);
    if (d !== 0) return d;
  }
  return a.localeCompare(b);
}

/** Usable models, best first by the rule's preferences, then everything else alphabetically. */
export function rankModels(ids: string[], rule: ModelRule): string[] {
  const exclude = rule.exclude ? new RegExp(rule.exclude, 'i') : null;
  const usable = [...new Set(ids.map(cleanModelId))].filter((id) => id && !(exclude && exclude.test(id)));
  const ranked: string[] = [];
  for (const p of rule.prefer) {
    const re = new RegExp(p, 'i');
    ranked.push(...usable.filter((id) => re.test(id) && !ranked.includes(id)).sort(compareVersionsDesc));
  }
  const rest = usable.filter((id) => !ranked.includes(id)).sort((a, b) => a.localeCompare(b));
  return [...ranked, ...rest];
}

/** The model the wizard suggests, or undefined if the list is empty. */
export function pickModel(ids: string[], rule: ModelRule): string | undefined {
  return rankModels(ids, rule)[0];
}

// ---- What the server reports about its setup (GET /api/setup) ----

export interface PartStatus {
  /** e.g. 'groq', 'edge', 'off', 'mock'. */
  provider: string;
  /** What to show, e.g. "Groq · llama-3.3-70b-versatile". */
  label: string;
  /** True when this part does the real thing (not a mock). Scoring 'off' counts as ready. */
  ready: boolean;
  free: boolean;
}

export interface SetupStatus {
  parts: Record<SetupPart, PartStatus>;
  /** Which secrets are stored (never their values). */
  keys: { llm: boolean; stt: boolean; azure: boolean; speechace: boolean };
  ollama: { running: boolean; models: string[] };
  /** Writes are refused (SETUP_WIZARD=off on the server). */
  locked: boolean;
}

// ---- Wizard requests ----

export interface TestRequest {
  part: 'llm' | 'stt';
  preset: LlmPresetId | SttPresetId;
  /** Leave empty to reuse the stored key (only when the address is unchanged). */
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  /** Azure Speech region, e.g. "eastus" (stt preset 'azure'). */
  region?: string;
}

export interface TestResult {
  ok: boolean;
  message: string;
  /** Usable models, best first (chat models for llm, speech models for stt). */
  models: string[];
  suggested?: string;
  /** Round trip of the test call, ms. */
  ms?: number;
}

export interface SaveRequest {
  llm?: { preset: LlmPresetId; apiKey?: string; baseUrl?: string; model: string; tutorModel?: string };
  stt?: { preset: SttPresetId; apiKey?: string; baseUrl?: string; model?: string };
  tts?: { preset: TtsPresetId };
  scoring?: { preset: ScoringPresetId; apiKey?: string };
  azure?: { key?: string; region: string };
}
