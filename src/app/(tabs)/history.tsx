// Saved transcripts, searchable (text and corrections).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, TextInput } from 'react-native';
import { ACCENTS } from '../../../shared/accents';
import { formatUsd } from '../../../shared/cost';
import { Card, Screen, T } from '@/components/ui';
import { Radius, useColors } from '@/constants/theme';
import { getStore, type SessionRecord, type TurnRecord } from '@/lib/store';
import { searchTranscripts } from '@/lib/store/search';

export default function HistoryScreen() {
  const c = useColors();
  const [query, setQuery] = useState('');
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [turns, setTurns] = useState<TurnRecord[]>([]);

  useFocusEffect(
    useCallback(() => {
      const store = getStore();
      void Promise.all([store.listSessions(), store.listAllTurns()]).then(([s, t]) => {
        setSessions(s.filter((x) => x.turns > 0));
        setTurns(t);
      });
    }, []),
  );

  const hits = useMemo(() => searchTranscripts(sessions, turns, query), [sessions, turns, query]);

  return (
    <Screen>
      <T size={24} weight="700">History</T>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search transcripts and corrections…"
        placeholderTextColor={c.textSecondary}
        style={{ borderWidth: 1, borderColor: c.border, borderRadius: Radius.md, padding: 10, color: c.text, backgroundColor: c.card }}
        testID="history-search"
      />
      {hits.length === 0 && <T tone="secondary">{sessions.length ? 'No matches.' : 'No conversations yet.'}</T>}
      {hits.map(({ session, turns: matches }) => (
        <Pressable key={session.id} accessibilityRole="button" onPress={() => router.push(`/transcript/${session.id}`)}>
          <Card>
            <T weight="600">{session.title}</T>
            <T size={12} tone="secondary">
              {new Date(session.startedAt).toLocaleString()} · {ACCENTS[session.accent].label} · {session.mode}
              {session.goalsTotal ? ` · goals ${session.goalsMet.length}/${session.goalsTotal}` : ''} · {formatUsd(session.cost.total)}
            </T>
            {matches.slice(0, 3).map((t) => (
              <T key={t.id} size={13} tone="secondary" numberOfLines={2}>
                {t.speaker === 'user' ? 'You' : 'Partner'}: {t.text}
                {t.corrections?.length ? `  — ${t.corrections.map((k) => k.target).join(' / ')}` : ''}
              </T>
            ))}
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
