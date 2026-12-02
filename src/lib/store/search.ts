import { normalize } from '../../../shared/text';
import type { SessionRecord, TurnRecord } from './types';

export interface SearchHit {
  session: SessionRecord;
  /** Matching turns (by text or correction), in order. */
  turns: TurnRecord[];
}

/** Case/accent-insensitive search over transcripts and their corrections. */
export function searchTranscripts(sessions: SessionRecord[], turns: TurnRecord[], query: string): SearchHit[] {
  const q = normalize(query);
  const bySession = new Map<string, TurnRecord[]>();
  for (const t of turns) {
    const list = bySession.get(t.sessionId) ?? [];
    list.push(t);
    bySession.set(t.sessionId, list);
  }
  const hits: SearchHit[] = [];
  for (const s of sessions) {
    const sTurns = (bySession.get(s.id) ?? []).sort((a, b) => a.idx - b.idx);
    if (!q) {
      hits.push({ session: s, turns: [] });
      continue;
    }
    const matches = sTurns.filter((t) => {
      const hay = [t.text, ...(t.corrections ?? []).flatMap((c) => [c.note, c.target, c.said])].map(normalize).join(' \u0000 ');
      return hay.includes(q);
    });
    if (matches.length || normalize(s.title).includes(q)) hits.push({ session: s, turns: matches });
  }
  return hits;
}
