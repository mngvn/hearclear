import { describe, expect, it } from 'vitest';
import {
  formatQuickNote,
  pronunciationCandidates,
  prioritizeCorrections,
  reconcileCorrections,
} from '../shared/feedback';
import type { Correction, PronunciationResult } from '../shared/types';

const ph = (target: string, score = 95, said = target) => ({ target, said, score });

// "comment tu t'appelles" with the /y/ of "tu" said as /u/.
const tuAsTou: PronunciationResult = {
  engine: 'test',
  overall: 72,
  words: [
    { word: 'comment', score: 92, phones: [ph('k'), ph('ɔ'), ph('m'), ph('ɑ̃')] },
    { word: 'tu', score: 40, phones: [ph('t'), ph('y', 25, 'u')] },
    { word: "t'appelles", score: 88, phones: [ph('t'), ph('a'), ph('p'), ph('ɛ'), ph('l')] },
  ],
};

const corr = (kind: Correction['kind'], target: string, impact: number, said = target): Correction => ({
  kind,
  said,
  target,
  tip: '',
  note: `${kind}:${target}`,
  impact,
});

describe('pronunciationCandidates', () => {
  it('maps a substituted phone to said-vs-target IPA with a specific tip', () => {
    const [c, ...rest] = pronunciationCandidates(tuAsTou, 'fr');
    expect(rest).toHaveLength(0);
    expect(c.kind).toBe('pronunciation');
    expect(c.saidIpa).toBe("kɔmɑ̃ tu tapɛl");
    expect(c.targetIpa).toBe("kɔmɑ̃ ty tapɛl");
    expect(c.tip).toMatch(/English 'oo'/);
    expect(c.note).toContain('/kɔmɑ̃ tu tapɛl/');
    expect(c.note).toContain("« comment tu t'appelles »");
    expect(c.impact).toBeGreaterThan(0.7);
  });

  it('never flags hesitation fillers as pronunciation errors', () => {
    const r: PronunciationResult = {
      engine: 'test',
      overall: 50,
      words: [{ word: 'Euh…', score: 20, phones: [ph('ø', 20, 'u')] }, ...tuAsTou.words],
    };
    const cs = pronunciationCandidates(r, 'fr');
    expect(cs).toHaveLength(1);
    expect(cs[0].targetIpa).toContain('ty');
    expect(pronunciationCandidates({ ...r, words: [{ word: 'eh', score: 20, phones: [ph('e', 20, 'a')] }] }, 'es')).toEqual([]);
  });

  it('ignores phones at or above the threshold', () => {
    const ok: PronunciationResult = { ...tuAsTou, words: [{ word: 'tu', score: 90, phones: [ph('t'), ph('y', 75)] }] };
    expect(pronunciationCandidates(ok, 'fr')).toEqual([]);
  });

  it('ranks contrastive substitutions above weak non-contrastive phones', () => {
    const r: PronunciationResult = {
      engine: 'test',
      overall: 60,
      words: [
        { word: 'la', score: 55, phones: [ph('l', 45), ph('a')] },
        { word: 'rue', score: 50, phones: [ph('ʁ', 50, 'ɹ'), ph('y')] },
      ],
    };
    const cs = pronunciationCandidates(r, 'fr', { window: 0 });
    expect(cs.map((c) => c.said)).toEqual(['rue', 'la']);
    expect(cs[0].tip).toMatch(/English 'r'/);
  });

  it('falls back to a generic tip for an unknown phone', () => {
    const r: PronunciationResult = { engine: 't', overall: 50, words: [{ word: 'x', score: 10, phones: [ph('ʘ', 10)] }] };
    expect(pronunciationCandidates(r, 'es')[0].tip).toMatch(/native audio/);
  });
});

describe('prioritizeCorrections', () => {
  it('keeps at most 2, highest impact first', () => {
    const out = prioritizeCorrections([corr('vocab', 'a', 0.3), corr('grammar', 'b', 0.9), corr('formality', 'c', 0.6)]);
    expect(out.map((c) => c.target)).toEqual(['b', 'c']);
  });

  it('drops low-impact items and duplicate targets', () => {
    const out = prioritizeCorrections([
      corr('grammar', 'Je suis allé', 0.8),
      corr('grammar', 'je suis allé', 0.7),
      corr('vocab', 'x', 0.1),
    ]);
    expect(out).toHaveLength(1);
  });

  it('allows only one fluency note', () => {
    const out = prioritizeCorrections([corr('fluency', 'a', 0.5), corr('fluency', 'b', 0.4)], 3);
    expect(out).toHaveLength(1);
  });

  it('clamps impact into 0..1', () => {
    expect(prioritizeCorrections([corr('grammar', 'a', 7)])[0].impact).toBe(1);
  });
});

describe('reconcileCorrections', () => {
  const engine = pronunciationCandidates(tuAsTou, 'fr');

  it('takes IPA from the engine when the LLM proposes a matching pronunciation fix', () => {
    const llm: Correction = { ...corr('pronunciation', 'tu', 0.5), saidIpa: 'WRONG', note: 'Almost!' };
    const out = reconcileCorrections([llm], engine);
    expect(out).toHaveLength(1);
    expect(out[0].saidIpa).toBe('kɔmɑ̃ tu tapɛl');
    expect(out[0].note).toBe('Almost!');
  });

  it('drops LLM pronunciation claims the engine does not support', () => {
    const out = reconcileCorrections([corr('pronunciation', 'bonjour', 0.9)], []);
    expect(out).toEqual([]);
  });

  it('lets grammar compete with engine candidates by impact', () => {
    const out = reconcileCorrections([corr('grammar', 'Je voudrais', 0.95), corr('vocab', 'x', 0.2)], engine);
    expect(out.map((c) => c.kind)).toEqual(['grammar', 'pronunciation']);
  });
});

describe('formatQuickNote', () => {
  it('is empty without corrections and joins notes otherwise', () => {
    expect(formatQuickNote([])).toBe('');
    expect(formatQuickNote([corr('grammar', 'a', 1), corr('vocab', 'b', 1)])).toBe(
      'Quick note: grammar:a Also: vocab:b',
    );
  });
});
