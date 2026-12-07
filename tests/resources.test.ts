import { describe, expect, it } from 'vitest';
import {
  KIND_LABEL,
  NEARBY_SEARCHES,
  RESOURCES,
  nearbyLinks,
  resourcesFor,
  type ResourceKind,
} from '../shared/resources';
import type { Lang } from '../shared/types';

const KINDS = Object.keys(KIND_LABEL) as ResourceKind[];
const LANGS: Lang[] = ['fr', 'es'];

describe('RESOURCES', () => {
  it('has unique kebab-case ids across resources and nearby searches', () => {
    // Arrange
    const ids = [...RESOURCES.map((r) => r.id), ...NEARBY_SEARCHES.map((s) => s.id)];

    // Act
    const unique = new Set(ids);

    // Assert
    expect(unique.size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('links only to valid https URLs', () => {
    for (const r of RESOURCES) {
      const url = new URL(r.url);
      expect(url.protocol, r.id).toBe('https:');
    }
  });

  it.each(LANGS)('covers every kind for %s', (lang) => {
    // Act
    const kinds = new Set(RESOURCES.filter((r) => r.langs.includes(lang)).map((r) => r.kind));

    // Assert
    for (const k of KINDS) expect(kinds.has(k), `${lang}/${k}`).toBe(true);
  });

  it('keeps descriptions to one short sentence and data well-formed', () => {
    for (const r of RESOURCES) {
      expect(r.description.length, r.id).toBeLessThanOrEqual(140);
      expect(r.description, r.id).toMatch(/[.!]$/);
      expect(r.title.trim(), r.id).not.toBe('');
      expect(r.langs.length, r.id).toBeGreaterThan(0);
      expect(r.levels.length, r.id).toBeGreaterThan(0);
      for (const a of r.accents ?? []) expect(r.langs, r.id).toContain(a.slice(0, 2));
    }
    for (const s of NEARBY_SEARCHES) expect(s.description.length, s.id).toBeLessThanOrEqual(140);
  });
});

describe('resourcesFor', () => {
  it('puts Québec-specific items first for an fr-CA learner and leaves out Spanish-only items', () => {
    // Act
    const list = resourcesFor('fr', 'fr-CA', 'A1');

    // Assert
    const caCount = list.filter((r) => r.accents?.includes('fr-CA')).length;
    expect(caCount).toBeGreaterThan(0);
    expect(list.slice(0, caCount).every((r) => r.accents?.includes('fr-CA'))).toBe(true);
    expect(list.every((r) => r.langs.includes('fr'))).toBe(true);
    expect(list.some((r) => r.id === 'radio-ambulante')).toBe(false);
  });

  it('then ranks items at the learner level ahead of the rest', () => {
    // Act
    const list = resourcesFor('es', 'es-MX', 'A1');

    // Assert
    const rest = list.filter((r) => !r.accents?.includes('es-MX'));
    const firstOffLevel = rest.findIndex((r) => !r.levels.includes('A1'));
    expect(firstOffLevel).toBeGreaterThan(0);
    expect(rest.slice(firstOffLevel).some((r) => r.levels.includes('A1') && !r.accents)).toBe(false);
    expect(list[list.length - 1].accents).toEqual(['es-ES']);
  });

  it('returns every resource for the language exactly once', () => {
    for (const lang of LANGS) {
      const expected = RESOURCES.filter((r) => r.langs.includes(lang)).map((r) => r.id).sort();
      expect(resourcesFor(lang, lang === 'fr' ? 'fr-FR' : 'es-ES', 'A2').map((r) => r.id).sort()).toEqual(expected);
    }
  });
});

describe('nearbyLinks', () => {
  it('URL-encodes a trimmed city and fills in the language name', () => {
    // Act
    const links = nearbyLinks('fr', '  St. Paul, MN ');

    // Assert
    expect(links).toHaveLength(NEARBY_SEARCHES.length);
    for (const l of links) {
      expect(l.url, l.id).toContain('St.%20Paul%2C%20MN');
      expect(l.url, l.id).not.toMatch(/[{}]|\s/);
      expect(new URL(l.url).protocol).toBe('https:');
    }
    expect(links.some((l) => l.url.includes('French'))).toBe(true);
  });

  it('uses the Spanish name for es', () => {
    const links = nearbyLinks('es', 'Minneapolis');
    expect(links.every((l) => !l.url.includes('French'))).toBe(true);
    expect(links.some((l) => l.url.includes('Spanish'))).toBe(true);
  });

  it('returns nothing for an empty or blank city', () => {
    expect(nearbyLinks('fr', '')).toEqual([]);
    expect(nearbyLinks('es', '   ')).toEqual([]);
  });

  it('leaves no placeholder in any field', () => {
    for (const l of nearbyLinks('es', 'Saint Paul')) {
      expect(JSON.stringify(l)).not.toMatch(/\{(city|lang)\}/);
    }
  });
});
