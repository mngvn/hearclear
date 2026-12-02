// Scoring → feedback mapping. Deterministic and unit-tested; the tutor LLM builds on top.
import { isFiller } from './fluency';
import { IPA_SPELLING } from './ipa';
import { normalize, clamp, words as toWords } from './text';
import { articulationTip, CONTRASTIVE } from './tips';
import type { Correction, Lang, PhoneScore, PronunciationResult } from './types';

export interface PronunciationOptions {
  /** Phones scoring below this are errors. */
  threshold?: number;
  /** Words of context on each side of the error word in the shown phrase. */
  window?: number;
}

/** Below this impact a correction isn't worth the learner's attention. */
export const MIN_IMPACT = 0.15;
export const MAX_CORRECTIONS = 2;

function worstPhone(phones: PhoneScore[]): PhoneScore | undefined {
  let worst: PhoneScore | undefined;
  for (const p of phones) if (!worst || p.score < worst.score) worst = p;
  return worst;
}

/** One pronunciation candidate per mispronounced word, most impactful first. */
export function pronunciationCandidates(
  result: PronunciationResult,
  lang: Lang,
  opts: PronunciationOptions = {},
): Correction[] {
  const threshold = opts.threshold ?? 60;
  const window = opts.window ?? 2;
  const out: Correction[] = [];

  result.words.forEach((w, wi) => {
    if (isFiller(lang, w.word)) return;
    const bad = w.phones.filter((p) => p.score < threshold);
    const worst = worstPhone(bad);
    if (!worst) return;

    const substitution = worst.said !== worst.target;
    let impact = (100 - worst.score) / 100;
    if (!substitution) impact *= 0.8;
    if (CONTRASTIVE[lang].has(worst.target)) impact += 0.15;
    impact += Math.min(0.15, 0.05 * (bad.length - 1));
    impact = clamp(impact, 0, 0.9);

    const lo = Math.max(0, wi - window);
    const hi = Math.min(result.words.length - 1, wi + window);
    const span = result.words.slice(lo, hi + 1);
    const phrase = span.map((x) => x.word).join(' ');
    const saidIpa = span.map((x) => x.phones.map((p) => p.said).join('')).join(' ');
    const targetIpa = span.map((x) => x.phones.map((p) => p.target).join('')).join(' ');
    const tip = articulationTip(lang, worst.target, substitution ? worst.said : undefined);
    const spelled = IPA_SPELLING[lang][worst.target] ?? `/${worst.target}/`;
    const which = substitution
      ? `Your ${spelled} in « ${w.word} » came out as /${worst.said}/.`
      : `Your ${spelled} in « ${w.word} » was unclear.`;

    out.push({
      kind: 'pronunciation',
      said: phrase,
      target: phrase,
      saidIpa,
      targetIpa,
      tip,
      note: `You said /${saidIpa}/; it's « ${phrase} » /${targetIpa}/. ${which} ${tip}`,
      impact,
    });
  });

  return out.sort((a, b) => b.impact - a.impact);
}

function overlaps(a: string, b: string): boolean {
  const wa = new Set(toWords(a));
  return toWords(b).some((w) => wa.has(w));
}

/**
 * Keep the most useful corrections: highest impact first, no near-duplicates,
 * at most one fluency note, nothing below MIN_IMPACT, at most `max`.
 */
export function prioritizeCorrections(cands: Correction[], max = MAX_CORRECTIONS): Correction[] {
  const sorted = [...cands]
    .map((c) => ({ ...c, impact: clamp(c.impact) }))
    .filter((c) => c.impact >= MIN_IMPACT)
    .sort((a, b) => b.impact - a.impact);
  const picked: Correction[] = [];
  for (const c of sorted) {
    if (picked.length >= max) break;
    if (c.kind === 'fluency' && picked.some((p) => p.kind === 'fluency')) continue;
    const dup = picked.some(
      (p) =>
        p.kind === c.kind &&
        (normalize(p.target) === normalize(c.target) || (c.kind === 'pronunciation' && overlaps(p.said, c.said))),
    );
    if (dup) continue;
    picked.push(c);
  }
  return picked;
}

/**
 * Merge the tutor LLM's corrections with the engine's pronunciation candidates.
 * The engine is the source of truth for sounds: the LLM can't hear, so a pronunciation
 * correction it proposes is kept only if it matches an engine candidate, and then the
 * IPA comes from the engine.
 */
export function reconcileCorrections(llm: Correction[], engine: Correction[], max = MAX_CORRECTIONS): Correction[] {
  const used = new Set<number>();
  const merged: Correction[] = [];
  for (const c of llm) {
    if (c.kind !== 'pronunciation') {
      merged.push(c);
      continue;
    }
    const idx = engine.findIndex((e, i) => !used.has(i) && (overlaps(e.said, c.said) || overlaps(e.said, c.target)));
    if (idx < 0) continue;
    used.add(idx);
    const e = engine[idx];
    merged.push({
      ...c,
      said: e.said,
      saidIpa: e.saidIpa,
      targetIpa: e.targetIpa,
      tip: c.tip || e.tip,
      impact: Math.max(c.impact, e.impact),
    });
  }
  engine.forEach((e, i) => {
    if (!used.has(i)) merged.push(e);
  });
  return prioritizeCorrections(merged, max);
}

/** The text appended to the partner's in-character reply. */
export function formatQuickNote(corrections: Correction[]): string {
  if (!corrections.length) return '';
  return 'Quick note: ' + corrections.map((c) => c.note.trim()).join(' Also: ');
}
