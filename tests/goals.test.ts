import { describe, expect, it } from 'vitest';
import { initialGoalState, mergeGoalUpdates, patternHits } from '../shared/goals';
import type { LessonGoal } from '../shared/types';

const goals: LessonGoal[] = [
  { id: 'name', text: 'Find out her name', userPatterns: ['comment (tu t.?appelles|vous vous appelez)', 'ton nom'] },
  { id: 'job', text: 'Find out her job', userPatterns: ['(quel est|c.?est quoi) ton (travail|metier)', 'tu fais quoi'] },
];

describe('patternHits', () => {
  it('matches accent- and case-insensitively', () => {
    expect(patternHits(goals, 'Et toi, COMMENT tu t’appelles ?').map((h) => h.goalId)).toEqual(['name']);
    expect(patternHits(goals, 'Quel est ton métier ?').map((h) => h.goalId)).toEqual(['job']);
  });

  it('returns nothing for unrelated speech', () => {
    expect(patternHits(goals, 'Je voudrais un café')).toEqual([]);
  });

  it('ignores invalid regexes', () => {
    expect(patternHits([{ id: 'x', text: '', userPatterns: ['(['] }], '([')).toEqual([]);
  });
});

describe('mergeGoalUpdates', () => {
  it('marks goals met, reports newly met, detects completion', () => {
    let s = initialGoalState(goals);
    const a = mergeGoalUpdates(goals, s, [{ goalId: 'name', met: true, evidence: 'comment tu t’appelles' }], 1);
    expect(a.newlyMet).toEqual(['name']);
    expect(a.allMet).toBe(false);
    s = a.state;
    const b = mergeGoalUpdates(goals, s, [{ goalId: 'job', met: true, evidence: 'tu fais quoi' }, { goalId: 'name', met: true, evidence: 'again' }], 2);
    expect(b.newlyMet).toEqual(['job']);
    expect(b.allMet).toBe(true);
    expect(b.state.name.evidence).toBe('comment tu t’appelles');
  });

  it('requires evidence, ignores unknown goals, and never un-meets', () => {
    const s = mergeGoalUpdates(goals, initialGoalState(goals), [{ goalId: 'name', met: true, evidence: 'x' }]).state;
    const r = mergeGoalUpdates(goals, s, [
      { goalId: 'name', met: false },
      { goalId: 'job', met: true },
      { goalId: 'ghost', met: true, evidence: 'y' },
    ]);
    expect(r.state.name.met).toBe(true);
    expect(r.state.job.met).toBe(false);
    expect(r.newlyMet).toEqual([]);
  });

  it('never reports allMet for a goal-less lesson', () => {
    expect(mergeGoalUpdates([], {}, []).allMet).toBe(false);
  });
});
