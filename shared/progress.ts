// XP, levels, daily goal and streak rules (docs/DECISIONS.md D8). Pure functions.

export const XP_PER_GOAL = 10;
export const XP_LESSON_BONUS = 30;
export const REPLAY_FACTOR = 0.5;
export const DEFAULT_DAILY_GOAL = 3;

export interface LessonProgress {
  completions: number;
  goalsEverMet: string[];
  lastAt?: string;
}

export interface Progress {
  xp: number;
  lessons: Record<string, LessonProgress>;
  /** Local date (YYYY-MM-DD) → units done that day (goals met + lessons completed). */
  days: Record<string, number>;
  dailyGoal: number;
}

export function emptyProgress(): Progress {
  return { xp: 0, lessons: {}, days: {}, dailyGoal: DEFAULT_DAILY_GOAL };
}

export type ProgressEvent =
  | { type: 'goal_met'; lessonId: string; goalId: string }
  | { type: 'lesson_completed'; lessonId: string };

export interface ApplyResult {
  progress: Progress;
  xpGained: number;
  leveledUp: boolean;
  dailyGoalReached: boolean;
}

export function applyEvent(p: Progress, e: ProgressEvent, today: string): ApplyResult {
  const lesson: LessonProgress = p.lessons[e.lessonId] ?? { completions: 0, goalsEverMet: [] };
  const replay = lesson.completions > 0;
  const factor = replay ? REPLAY_FACTOR : 1;
  let xpGained = 0;
  let nextLesson = lesson;

  if (e.type === 'goal_met') {
    xpGained = Math.round(XP_PER_GOAL * factor);
    nextLesson = {
      ...lesson,
      goalsEverMet: lesson.goalsEverMet.includes(e.goalId) ? lesson.goalsEverMet : [...lesson.goalsEverMet, e.goalId],
      lastAt: today,
    };
  } else {
    xpGained = Math.round(XP_LESSON_BONUS * factor);
    nextLesson = { ...lesson, completions: lesson.completions + 1, lastAt: today };
  }

  const before = p.days[today] ?? 0;
  const progress: Progress = {
    ...p,
    xp: p.xp + xpGained,
    lessons: { ...p.lessons, [e.lessonId]: nextLesson },
    days: { ...p.days, [today]: before + 1 },
  };
  return {
    progress,
    xpGained,
    leveledUp: levelForXp(progress.xp) > levelForXp(p.xp),
    dailyGoalReached: before < p.dailyGoal && before + 1 >= p.dailyGoal,
  };
}

/** Total XP needed to reach level n (n ≥ 1). L1 = 0, L2 = 50, L3 = 150, L4 = 300 … */
export function xpForLevel(n: number): number {
  return 25 * n * (n - 1);
}

export function levelForXp(xp: number): number {
  let n = 1;
  while (xpForLevel(n + 1) <= xp) n++;
  return n;
}

export function levelProgress(xp: number): { level: number; into: number; needed: number; fraction: number } {
  const level = levelForXp(xp);
  const base = xpForLevel(level);
  const needed = xpForLevel(level + 1) - base;
  const into = xp - base;
  return { level, into, needed, fraction: into / needed };
}

/** YYYY-MM-DD for a Date in the device's local time zone. */
export function localDay(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/**
 * Consecutive days (ending today or yesterday) on which the daily goal was met.
 * An unfinished today doesn't break the streak; it just isn't counted yet.
 */
export function streak(days: Record<string, number>, dailyGoal: number, today: string): number {
  const met = (d: string) => (days[d] ?? 0) >= dailyGoal;
  let cursor = met(today) ? today : addDays(today, -1);
  let n = 0;
  while (met(cursor)) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

/** A lesson is unlocked when every earlier lesson in the path has been completed once. */
export function isUnlocked(pathLessonIds: string[], lessonId: string, p: Progress): boolean {
  const idx = pathLessonIds.indexOf(lessonId);
  if (idx <= 0) return true;
  return (p.lessons[pathLessonIds[idx - 1]]?.completions ?? 0) > 0;
}
