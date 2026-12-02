import { describe, expect, it } from 'vitest';
import { zeroCost } from '../shared/cost';
import { searchTranscripts } from '../src/lib/store/search';
import type { SessionRecord, TurnRecord } from '../src/lib/store/types';

const session = (id: string, title: string): SessionRecord => ({
  id,
  title,
  startedAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:05:00Z',
  lang: 'fr',
  accent: 'fr-FR',
  mode: 'guided',
  goalsMet: [],
  goalsTotal: 3,
  completed: false,
  cost: zeroCost(),
  turns: 2,
});

const turn = (sessionId: string, idx: number, text: string, extra: Partial<TurnRecord> = {}): TurnRecord => ({
  id: `${sessionId}-${idx}`,
  sessionId,
  idx,
  speaker: idx % 2 ? 'partner' : 'user',
  text,
  createdAt: '2026-12-01T10:00:00Z',
  ...extra,
});

const sessions = [session('a', 'Meet someone at a party'), session('b', 'Order a coffee')];
const turns = [
  turn('a', 2, 'Tu viens d’où ?'),
  turn('a', 0, 'Je m’appelle Alex.'),
  turn('b', 1, 'Très bien !', {
    corrections: [{ kind: 'formality', said: 'tu veux', target: 'vous voulez', tip: '', note: 'Use vous with the waiter.', impact: 0.6 }],
  }),
  turn('b', 0, 'Je veux un café.'),
];

describe('searchTranscripts', () => {
  it('lists every session with no matching turns for an empty query', () => {
    const hits = searchTranscripts(sessions, turns, '  ');
    expect(hits.map((h) => h.session.id)).toEqual(['a', 'b']);
    expect(hits.every((h) => h.turns.length === 0)).toBe(true);
  });

  it('matches turn text ignoring case, accents and apostrophe style', () => {
    const hits = searchTranscripts(sessions, turns, "D'OU");
    expect(hits).toHaveLength(1);
    expect(hits[0].turns.map((t) => t.idx)).toEqual([2]);
    expect(searchTranscripts(sessions, turns, 'cafe')[0].session.id).toBe('b');
  });

  it('matches inside corrections, not just what was said', () => {
    const hits = searchTranscripts(sessions, turns, 'vous voulez');
    expect(hits.map((h) => h.session.id)).toEqual(['b']);
    expect(hits[0].turns[0].idx).toBe(1);
  });

  it('matches session titles and returns matching turns in order', () => {
    expect(searchTranscripts(sessions, turns, 'party').map((h) => h.session.id)).toEqual(['a']);
    const both = searchTranscripts(sessions, [...turns, turn('a', 1, 'Alex ! Enchantée.')], 'alex');
    expect(both[0].turns.map((t) => t.idx)).toEqual([0, 1]);
  });

  it('returns nothing when nothing matches', () => {
    expect(searchTranscripts(sessions, turns, 'zzz')).toEqual([]);
  });
});
