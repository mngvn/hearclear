import { clamp, normalize, words } from './text';
import type { Correction, Lang } from './types';

const FILLERS: Record<Lang, Set<string>> = {
  fr: new Set(['euh', 'heu', 'hum', 'hmm', 'mmm', 'bah', 'ben', 'uh', 'um', 'erm']),
  es: new Set(['eh', 'ehm', 'em', 'este', 'mmm', 'hmm', 'uh', 'um', 'erm']),
};

/** True for hesitation sounds ("euh", "eh"…): judged as fluency, never as pronunciation. */
export function isFiller(lang: Lang, word: string): boolean {
  return FILLERS[lang].has(normalize(word).replace(/[^a-z]/g, ''));
}

const CONNECTORS: Record<Lang, string> = {
  fr: '« alors… », « voyons… », « attends… »',
  es: '« a ver… », « bueno… », « pues… »',
};

/** A pause inside a turn at least this long counts as a hesitation. */
export const LONG_PAUSE_MS = 1000;

export interface FluencyInput {
  lang: Lang;
  transcript: string;
  /** Silent gaps inside the turn (between speech bursts), ms. */
  pausesMs: number[];
  /** Total voiced time, ms. */
  speechMs: number;
}

export interface FluencyReport {
  fillers: string[];
  longPauses: number;
  longestPauseMs: number;
  wordsPerMinute: number;
  candidate?: Correction;
}

export function analyzeFluency(input: FluencyInput): FluencyReport {
  const tokens = words(input.transcript);
  const fillers = tokens.filter((w) => FILLERS[input.lang].has(w));
  const long = input.pausesMs.filter((p) => p >= LONG_PAUSE_MS);
  const longestPauseMs = Math.max(0, ...input.pausesMs);
  const contentWords = tokens.length - fillers.length;
  const totalMs = input.speechMs + input.pausesMs.reduce((a, b) => a + b, 0);
  const wordsPerMinute = totalMs > 0 ? Math.round((contentWords / totalMs) * 60000) : 0;

  const report: FluencyReport = { fillers, longPauses: long.length, longestPauseMs, wordsPerMinute };

  if (long.length >= 2 || fillers.length >= 2 || (long.length >= 1 && fillers.length >= 1)) {
    const parts: string[] = [];
    if (long.length) {
      parts.push(
        `you paused ${long.length} time${long.length > 1 ? 's' : ''} (longest ${(longestPauseMs / 1000).toFixed(1)}s)`,
      );
    }
    if (fillers.length) {
      const uniq = [...new Set(fillers)].map((f) => `'${f}'`).join(', ');
      parts.push(`used ${fillers.length} filler${fillers.length > 1 ? 's' : ''} (${uniq})`);
    }
    const tip = `Buy time with a connector instead: ${CONNECTORS[input.lang]}.`;
    const note = `Fluency: ${parts.join(' and ')}. ${tip}`;
    report.candidate = {
      kind: 'fluency',
      said: input.transcript,
      target: CONNECTORS[input.lang],
      tip,
      note: note.charAt(0).toUpperCase() + note.slice(1),
      impact: clamp(0.2 + 0.1 * long.length + 0.08 * fillers.length, 0, 0.55),
    };
  }
  return report;
}

/** Split a list of VAD speech segments [startMs, endMs] into the gaps between them. */
export function pausesFromSegments(segments: Array<[number, number]>): number[] {
  const out: number[] = [];
  for (let i = 1; i < segments.length; i++) {
    const gap = segments[i][0] - segments[i - 1][1];
    if (gap > 0) out.push(gap);
  }
  return out;
}
