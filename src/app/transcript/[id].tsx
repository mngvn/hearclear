// A saved conversation with corrections inline.
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ACCENTS } from '../../../shared/accents';
import { formatUsd } from '../../../shared/cost';
import { PartnerBubble, UserBubble } from '@/components/message';
import { Button, Card, Screen, T } from '@/components/ui';
import { getStore, type SessionRecord, type TurnRecord } from '@/lib/store';

export default function TranscriptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [turns, setTurns] = useState<TurnRecord[]>([]);

  useEffect(() => {
    const store = getStore();
    void store.getSession(id).then((s) => setSession(s ?? null));
    void store.listTurns(id).then(setTurns);
  }, [id]);

  if (!session) return <Screen><T tone="secondary">Loading…</T></Screen>;
  return (
    <Screen>
      <Stack.Screen options={{ title: session.title }} />
      <Card>
        <T weight="700" size={17}>{session.title}</T>
        <T size={12} tone="secondary">
          {new Date(session.startedAt).toLocaleString()} · {ACCENTS[session.accent].label} · {session.mode}
        </T>
        <T size={12} tone="secondary">
          cost {formatUsd(session.cost.total)} (LLM {formatUsd(session.cost.llm)}, STT {formatUsd(session.cost.stt)}, TTS{' '}
          {formatUsd(session.cost.tts)}, scoring {formatUsd(session.cost.scoring)})
        </T>
        {session.goalsTotal > 0 && (
          <T size={12} tone={session.completed ? 'good' : 'secondary'}>
            goals {session.goalsMet.length}/{session.goalsTotal}{session.completed ? ' · completed' : ''}
          </T>
        )}
      </Card>
      {turns.map((t) =>
        t.speaker === 'user' ? (
          <UserBubble key={t.id} text={t.text} score={t.score} />
        ) : (
          <PartnerBubble key={t.id} text={t.text} corrections={t.corrections} turnId={t.id} />
        ),
      )}
      <Button
        kind="ghost"
        label="Delete this conversation"
        onPress={() => void getStore().deleteSession(session.id).then(() => router.back())}
      />
    </Screen>
  );
}
