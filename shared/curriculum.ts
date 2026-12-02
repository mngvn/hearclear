import type { Curriculum, Lang, Lesson, Unit } from './types';

export interface LessonRef {
  lesson: Lesson;
  unit: Unit;
  index: number;
}

/** Lessons in path order. */
export function flattenLessons(c: Curriculum): LessonRef[] {
  const out: LessonRef[] = [];
  for (const unit of c.units) for (const lesson of unit.lessons) out.push({ lesson, unit, index: out.length });
  return out;
}

export function findLesson(cs: Record<Lang, Curriculum>, lessonId: string): (LessonRef & { lang: Lang }) | undefined {
  for (const lang of Object.keys(cs) as Lang[]) {
    const hit = flattenLessons(cs[lang]).find((r) => r.lesson.id === lessonId);
    if (hit) return { ...hit, lang };
  }
  return undefined;
}
