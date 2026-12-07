// API spend maths. Prices are USD and can be overridden on the server via env (see README).
import type { CostBreakdown } from './types';

export interface LlmPrice {
  /** $ per 1M tokens */
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export const LLM_PRICES: Record<string, LlmPrice> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export interface LlmUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  /** Set by providers that price themselves (free tiers, local models): overrides the price table. */
  costUsd?: number;
}

export interface SpeechPrices {
  /** Azure real-time STT, $ per audio hour. */
  sttPerHour: number;
  /** Azure neural TTS, $ per 1M characters. */
  ttsPerMillionChars: number;
  /** Pronunciation scoring, $ per call. */
  scoringPerCall: number;
}

export const DEFAULT_SPEECH_PRICES: SpeechPrices = {
  sttPerHour: 1.0,
  ttsPerMillionChars: 15,
  scoringPerCall: 0.005,
};

export function llmCost(u: LlmUsage, prices: Record<string, LlmPrice> = LLM_PRICES): number {
  if (u.costUsd !== undefined) return u.costUsd;
  const p = prices[u.model] ?? LLM_PRICES['claude-opus-5-5'];
  return (
    (u.inputTokens * p.input +
      u.outputTokens * p.output +
      (u.cacheReadTokens ?? 0) * p.cacheRead +
      (u.cacheWriteTokens ?? 0) * p.cacheWrite) /
    1_000_000
  );
}

export function sttCost(audioMs: number, p: SpeechPrices = DEFAULT_SPEECH_PRICES): number {
  return (audioMs / 3_600_000) * p.sttPerHour;
}

export function ttsCost(chars: number, p: SpeechPrices = DEFAULT_SPEECH_PRICES): number {
  return (chars / 1_000_000) * p.ttsPerMillionChars;
}

export function zeroCost(): CostBreakdown {
  return { llm: 0, stt: 0, tts: 0, scoring: 0, total: 0 };
}

export function addCost(a: CostBreakdown, b: Partial<CostBreakdown>): CostBreakdown {
  const llm = a.llm + (b.llm ?? 0);
  const stt = a.stt + (b.stt ?? 0);
  const tts = a.tts + (b.tts ?? 0);
  const scoring = a.scoring + (b.scoring ?? 0);
  return { llm, stt, tts, scoring, total: llm + stt + tts + scoring };
}

export function formatUsd(x: number): string {
  if (x === 0) return '$0.00';
  if (x < 0.01) return `$${x.toFixed(4)}`;
  return `$${x.toFixed(2)}`;
}
