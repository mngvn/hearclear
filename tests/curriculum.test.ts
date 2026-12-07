import { describe, expect, it } from 'vitest';
import es from '../curriculum/es.json';
import fr from '../curriculum/fr.json';
import { flattenLessons } from '../shared/curriculum';
import { patternHits } from '../shared/goals';
import type { Curriculum } from '../shared/types';

const all: Curriculum[] = [fr as Curriculum, es as Curriculum];

describe.each(all)('curriculum $lang', (c) => {
  const lessons = flattenLessons(c);

  it('has 6–9 units of A1–A2 lessons with unique ids', () => {
    expect(c.units.length).toBeGreaterThanOrEqual(6);
    expect(c.units.length).toBeLessThanOrEqual(9);
    const ids = lessons.map((l) => l.lesson.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const u of c.units) expect(['A1', 'A2']).toContain(u.level);
  });

  it('gives every lesson goals with valid patterns, vocab and phrases', () => {
    for (const { lesson } of lessons) {
      expect(lesson.goals.length, lesson.id).toBeGreaterThan(0);
      expect(lesson.vocab.length, lesson.id).toBeGreaterThan(2);
      expect(lesson.phrases.length, lesson.id).toBeGreaterThan(1);
      expect(['formal', 'informal']).toContain(lesson.scenario.register);
      for (const g of lesson.goals) {
        expect(g.userPatterns?.length, `${lesson.id}/${g.id}`).toBeGreaterThan(0);
        for (const p of g.userPatterns ?? []) expect(() => new RegExp(p)).not.toThrow();
      }
    }
  });

  it("lets the lesson's own model phrases hit at least one goal", () => {
    for (const { lesson } of lessons) {
      const hit = lesson.phrases.some((p) => patternHits(lesson.goals, p).length > 0);
      expect(hit, lesson.id).toBe(true);
    }
  });
});

describe('goal detection on realistic utterances', () => {
  const lesson = (c: Curriculum, id: string) => flattenLessons(c).find((l) => l.lesson.id === id)!.lesson;
  const ids = (c: Curriculum, id: string, s: string) => patternHits(lesson(c, id).goals, s).map((h) => h.goalId);

  it('French name-and-job', () => {
    expect(ids(fr as Curriculum, 'fr-1-2', 'Et toi, comment tu t’appelles ?')).toEqual(['her-name']);
    expect(ids(fr as Curriculum, 'fr-1-2', 'Qu’est-ce que tu fais dans la vie ?')).toEqual(['her-job']);
    expect(ids(fr as Curriculum, 'fr-1-2', 'Je suis développeur.')).toEqual(['own-job']);
  });

  it('French café', () => {
    expect(ids(fr as Curriculum, 'fr-2-1', 'Je voudrais un café crème s’il vous plaît')).toContain('order');
    expect(ids(fr as Curriculum, 'fr-2-1', 'L’addition, s’il vous plaît')).toEqual(['bill']);
  });

  it('Spanish café and job', () => {
    expect(ids(es as Curriculum, 'es-2-1', 'Quisiera un café con leche, por favor')).toEqual(['order']);
    expect(ids(es as Curriculum, 'es-2-1', '¿Me trae la cuenta?')).toEqual(['bill']);
    expect(ids(es as Curriculum, 'es-1-2', '¿Y a qué te dedicas?')).toEqual(['her-job']);
  });
  it('French out in the world', () => {
    expect(ids(fr as Curriculum, 'fr-9-1', "Bonjour, moi c'est Mike, j'habite à Minneapolis.")).toEqual(['introduce']);
    expect(ids(fr as Curriculum, 'fr-9-1', 'Je suis débutant, j’apprends le français pour mon travail.')).toEqual(['level-why']);
    expect(ids(fr as Curriculum, 'fr-9-1', 'Et vous, vous êtes d’où ?')).toEqual(['ask-back']);
    expect(ids(fr as Curriculum, 'fr-9-2', "J'ai lu L'Étranger de Camus.")).toEqual(['what-read']);
    expect(ids(fr as Curriculum, 'fr-9-2', "Je n'ai pas trop aimé, c'était un peu triste.")).toEqual(['opinion']);
    expect(ids(fr as Curriculum, 'fr-9-2', "Qu'est-ce que tu en as pensé ?")).toEqual(['ask-opinion']);
    expect(ids(fr as Curriculum, 'fr-9-3', 'On fait trente minutes en français et trente minutes en anglais ?')).toEqual(['split']);
    expect(ids(fr as Curriculum, 'fr-9-3', "Tu peux me corriger, s'il te plaît ?")).toEqual(['corrections']);
    expect(ids(fr as Curriculum, 'fr-9-3', 'On se reparle samedi à 18h ?')).toEqual(['next-time']);
  });

  it('Spanish out in the world', () => {
    expect(ids(es as Curriculum, 'es-9-1', 'Me llamo Mike y soy de Minnesota.')).toEqual(['introduce']);
    expect(ids(es as Curriculum, 'es-9-1', 'Hablo un poco de español, lo estudio por mi trabajo.')).toEqual(['level-why']);
    expect(ids(es as Curriculum, 'es-9-1', '¿Y tú, a qué te dedicas?')).toEqual(['ask-back']);
    expect(ids(es as Curriculum, 'es-9-2', 'Leí El Principito.')).toEqual(['what-read']);
    expect(ids(es as Curriculum, 'es-9-2', 'Me encantó, es muy divertido.')).toEqual(['opinion']);
    expect(ids(es as Curriculum, 'es-9-2', '¿Y a ti, te gustó?')).toEqual(['ask-opinion']);
    expect(ids(es as Curriculum, 'es-9-3', '¿Hacemos treinta minutos en inglés y treinta en español?')).toEqual(['split']);
    expect(ids(es as Curriculum, 'es-9-3', '¿Puedes corregirme cuando me equivoco?')).toEqual(['corrections']);
    expect(ids(es as Curriculum, 'es-9-3', '¿Platicamos el jueves a las siete?')).toEqual(['next-time']);
  });
});
