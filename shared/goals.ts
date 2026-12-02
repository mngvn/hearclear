// Mini-goal detection: deterministic patterns + tutor LLM judgement, merged monotonically.
import { normalize } from './text';
import type { GoalUpdate, LessonGoal } from './types';

export type GoalState = Record<string, { met: boolean; evidence?: string; turn?: number }>;

export function initialGoalState(goals: LessonGoal[]): GoalState {
  return Object.fromEntries(goals.map((g) => [g.id, { met: false }]));
}

/** Goals whose `userPatterns` match this learner utterance (accent/case-insensitive). */
export function patternHits(goals: LessonGoal[], utterance: string): GoalUpdate[] {
  const text = normalize(utterance);
  const hits: GoalUpdate[] = [];
  for (const g of goals) {
    for (const p of g.userPatterns ?? []) {
      let re: RegExp;
      try {
        // Strip accents from the pattern but keep its regex syntax.
        const src = p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '\\s+');
        re = new RegExp(src, 'i');
      } catch {
        continue;
      }
      if (re.test(text)) {
        hits.push({ goalId: g.id, met: true, evidence: utterance });
        break;
      }
    }
  }
  return hits;
}

export interface GoalMergeResult {
  state: GoalState;
  newlyMet: string[];
  allMet: boolean;
}

/**
 * Merge signals into the goal state. Rules:
 * - a goal becomes met if a pattern matched or the tutor says met *with evidence*;
 * - met is sticky (the tutor can't un-meet a goal);
 * - unknown goal ids are ignored.
 */
export function mergeGoalUpdates(
  goals: LessonGoal[],
  state: GoalState,
  updates: GoalUpdate[],
  turn?: number,
): GoalMergeResult {
  const next: GoalState = { ...state };
  const newlyMet: string[] = [];
  const known = new Set(goals.map((g) => g.id));
  for (const u of updates) {
    if (!known.has(u.goalId) || !u.met) continue;
    if (!u.evidence || !u.evidence.trim()) continue;
    if (next[u.goalId]?.met) continue;
    next[u.goalId] = { met: true, evidence: u.evidence, turn };
    newlyMet.push(u.goalId);
  }
  const allMet = goals.length > 0 && goals.every((g) => next[g.id]?.met);
  return { state: next, newlyMet, allMet };
}
