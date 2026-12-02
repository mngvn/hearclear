import { describe, expect, it } from 'vitest';
import {
  addDays,
  applyEvent,
  emptyProgress,
  isUnlocked,
  levelForXp,
  levelProgress,
  streak,
  xpForLevel,
} from '../shared/progress';

const today = '2026-12-02';

describe('XP', () => {
  it('awards goal XP and a lesson bonus, half on replays', () => {
    let p = emptyProgress();
    let r = applyEvent(p, { type: 'goal_met', lessonId: 'L1', goalId: 'g1' }, today);
    expect(r.xpGained).toBe(10);
    r = applyEvent(r.progress, { type: 'lesson_completed', lessonId: 'L1' }, today);
    expect(r.xpGained).toBe(30);
    p = r.progress;
    expect(p.xp).toBe(40);
    expect(p.lessons.L1.completions).toBe(1);
    r = applyEvent(p, { type: 'goal_met', lessonId: 'L1', goalId: 'g1' }, today);
    expect(r.xpGained).toBe(5);
    r = applyEvent(r.progress, { type: 'lesson_completed', lessonId: 'L1' }, today);
    expect(r.xpGained).toBe(15);
    expect(r.progress.lessons.L1.goalsEverMet).toEqual(['g1']);
  });

  it('counts daily units and reports when the daily goal is reached', () => {
    let p = emptyProgress();
    const flags: boolean[] = [];
    for (const g of ['a', 'b', 'c', 'd']) {
      const r = applyEvent(p, { type: 'goal_met', lessonId: 'L', goalId: g }, today);
      flags.push(r.dailyGoalReached);
      p = r.progress;
    }
    expect(p.days[today]).toBe(4);
    expect(flags).toEqual([false, false, true, false]);
  });

  it('reports level-ups', () => {
    const p = { ...emptyProgress(), xp: 45 };
    expect(applyEvent(p, { type: 'goal_met', lessonId: 'L', goalId: 'g' }, today).leveledUp).toBe(true);
  });
});

describe('levels', () => {
  it('follows 25·n·(n−1)', () => {
    expect([1, 2, 3, 4, 5].map(xpForLevel)).toEqual([0, 50, 150, 300, 500]);
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(49)).toBe(1);
    expect(levelForXp(50)).toBe(2);
    expect(levelForXp(299)).toBe(3);
    expect(levelProgress(100)).toEqual({ level: 2, into: 50, needed: 100, fraction: 0.5 });
  });
});

describe('streak', () => {
  const d = (n: number) => addDays(today, -n);

  it('counts consecutive met days including today', () => {
    expect(streak({ [d(0)]: 3, [d(1)]: 5, [d(2)]: 3, [d(4)]: 9 }, 3, today)).toBe(3);
  });

  it("doesn't break on an unfinished today", () => {
    expect(streak({ [d(0)]: 1, [d(1)]: 3, [d(2)]: 3 }, 3, today)).toBe(2);
  });

  it('is zero after a missed day', () => {
    expect(streak({ [d(2)]: 3 }, 3, today)).toBe(0);
  });

  it('handles month and year boundaries', () => {
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });
});

describe('isUnlocked', () => {
  it('unlocks the first lesson and each one after a completed predecessor', () => {
    const path = ['a', 'b', 'c'];
    const p = { ...emptyProgress(), lessons: { a: { completions: 1, goalsEverMet: [] } } };
    expect(isUnlocked(path, 'a', emptyProgress())).toBe(true);
    expect(isUnlocked(path, 'b', p)).toBe(true);
    expect(isUnlocked(path, 'c', p)).toBe(false);
  });
});
