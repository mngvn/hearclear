import { describe, expect, it } from 'vitest';
import { analyzeFluency, pausesFromSegments } from '../shared/fluency';

describe('analyzeFluency', () => {
  it('flags repeated fillers and long pauses', () => {
    const r = analyzeFluency({ lang: 'fr', transcript: 'Euh je voudrais euh un café', pausesMs: [1500, 300, 2100], speechMs: 3000 });
    expect(r.fillers).toEqual(['euh', 'euh']);
    expect(r.longPauses).toBe(2);
    expect(r.longestPauseMs).toBe(2100);
    expect(r.candidate?.kind).toBe('fluency');
    expect(r.candidate?.note).toMatch(/paused 2 times \(longest 2\.1s\)/);
    expect(r.candidate?.impact).toBeLessThanOrEqual(0.55);
  });

  it('stays quiet for a smooth turn', () => {
    const r = analyzeFluency({ lang: 'es', transcript: 'Quiero un café con leche', pausesMs: [200], speechMs: 2000 });
    expect(r.candidate).toBeUndefined();
    expect(r.wordsPerMinute).toBe(Math.round((5 / 2200) * 60000));
  });

  it('uses language-specific fillers', () => {
    expect(analyzeFluency({ lang: 'es', transcript: 'este eh quiero', pausesMs: [], speechMs: 1000 }).fillers).toEqual(['este', 'eh']);
  });
});

describe('pausesFromSegments', () => {
  it('returns gaps between segments', () => {
    expect(pausesFromSegments([[0, 1000], [1400, 2000], [3500, 4000]])).toEqual([400, 1500]);
  });
});
