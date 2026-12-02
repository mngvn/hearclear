// The hands-free conversation screen.
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ACCENTS, LANG_LABEL } from '../../shared/accents';
import { findLesson } from '../../shared/curriculum';
import { formatUsd } from '../../shared/cost';
import type { ConversationMode, Lang, Scenario, SessionSpec } from '../../shared/types';
import { DevOverlay } from '@/components/dev-overlay';
import { PartnerBubble, UserBubble } from '@/components/message';
import { Button, Card, Row, T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing, useColors } from '@/constants/theme';
import { useConversation, type Phase } from '@/hooks/use-conversation';
import { CURRICULA, useAppState } from '@/lib/app-state';

const FREE_CHAT: Record<Lang, Scenario> = {
  fr: {
    setting: 'A sunny café terrace; you have just started chatting with the learner at the next table',
    partner: 'Camille, 31, a friendly local who loves meeting people',
    role: 'Chat about everyday life: where they live, their week, hobbies, food, travel. Follow their lead.',
    register: 'informal',
  },
  es: {
    setting: 'A sunny café terrace; you have just started chatting with the learner at the next table',
    partner: 'Mateo, 31, a friendly local who loves meeting people',
    role: 'Chat about everyday life: where they live, their week, hobbies, food, travel. Follow their lead.',
    register: 'informal',
  },
};

const PHASE_LABEL: Record<Phase, string> = {
  idle: 'Ready',
  connecting: 'Connecting…',
  listening: 'Listening — just talk',
  hearing: 'Hearing you…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
  retry: 'Say the phrase again…',
  ended: 'Ended',
  error: 'Problem',
};

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export default function ConversationScreen() {
  const params = useLocalSearchParams<{ mode?: ConversationMode; lessonId?: string }>();
  const { settings } = useAppState();
  const c = useColors();

  const { spec, title } = useMemo(() => {
    const mode: ConversationMode = params.mode ?? 'free';
    const ref = params.lessonId ? findLesson(CURRICULA, params.lessonId) : undefined;
    const lang = ref?.lang ?? settings.lang;
    const s: SessionSpec = {
      sessionId: newId(),
      lang,
      accent: settings.accents[lang],
      mode,
      level: ref?.unit.level ?? settings.level,
      lessonId: ref?.lesson.id,
      scenario: ref?.lesson.scenario ?? FREE_CHAT[lang],
      goals: mode === 'guided' && ref ? ref.lesson.goals : [],
      vocab: ref?.lesson.vocab ?? [],
    };
    const t = ref ? `${ref.lesson.title}${mode === 'roleplay' ? ' (role-play)' : ''}` : `Free chat (${LANG_LABEL[lang]})`;
    return { spec: s, title: t };
    // A session is fixed once opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const convo = useConversation(spec, title);
  const scroll = useRef<ScrollViewInstance>(null);
  const lastMarks = [...convo.turns].reverse().find((t) => t.marks.clientFirstAudioMs !== undefined || t.marks.sttMs !== undefined)?.marks;
  const live = convo.phase !== 'ended' && convo.phase !== 'idle' && convo.phase !== 'error';
  const ref = spec.lessonId ? findLesson(CURRICULA, spec.lessonId) : undefined;

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: c.background }]} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title }} />
      <View style={styles.page}>
        <Card style={{ gap: 6 }}>
          <T size={12} tone="secondary">
            {LANG_LABEL[spec.lang]} · {ACCENTS[spec.accent].label} · {spec.level} · {spec.scenario.register === 'formal' ? 'formal (vous/usted)' : 'informal (tu/tú)'}
          </T>
          <T size={13}>{spec.scenario.setting}. You're talking to {spec.scenario.partner}.</T>
          {spec.goals.length > 0 && (
            <View style={{ gap: 2 }} testID="goals">
              {spec.goals.map((g) => (
                <T key={g.id} size={13} tone={convo.goals[g.id]?.met ? 'good' : 'default'}>
                  {convo.goals[g.id]?.met ? '✓' : '○'} {g.text}
                </T>
              ))}
            </View>
          )}
          {ref && ref.lesson.vocab.length > 0 && (
            <T size={12} tone="secondary">Useful: {ref.lesson.vocab.map((v) => v.term).join(' · ')}</T>
          )}
        </Card>

        {convo.lessonComplete && (
          <Card style={{ borderColor: c.good }}>
            <T weight="700" tone="good">🎉 All goals met — lesson complete!</T>
            <T size={13} tone="secondary">Keep chatting if you like, or end the session.</T>
          </Card>
        )}

        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={{ gap: Spacing.two, paddingVertical: Spacing.two }}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          {convo.turns.map((t) => (
            <View key={t.turnId} style={{ gap: Spacing.two }}>
              {t.user && <UserBubble text={t.user.text} partial={!t.user.final} score={t.user.score} />}
              {(t.partner || t.feedback || t.feedbackPending) && (
                <PartnerBubble
                  text={t.partner?.text ?? ''}
                  corrections={t.feedback?.corrections}
                  pending={t.feedbackPending}
                  turnId={t.turnId}
                  convo={convo}
                  live={live}
                />
              )}
            </View>
          ))}
        </ScrollView>

        {convo.toasts.map((t) => (
          <View key={t.id} style={[styles.toast, { backgroundColor: c.good }]}>
            <T style={{ color: '#fff' }} weight="600">{t.text}</T>
          </View>
        ))}

        {convo.error && (
          <Card style={{ borderColor: c.bad }}>
            <T tone="bad" size={13}>{convo.error}</T>
            <Button small kind="ghost" label="Dismiss" onPress={convo.dismissError} />
          </Card>
        )}

        {settings.devOverlay && <DevOverlay marks={lastMarks} cost={convo.cost} providers={convo.providers} />}

        <View style={[styles.controls, { borderColor: c.border, backgroundColor: c.card }]}>
          <View style={[styles.mic, { borderColor: convo.phase === 'hearing' || convo.phase === 'retry' ? c.mine : c.accent }]}>
            <View
              style={{
                width: 14 + convo.level * 26,
                height: 14 + convo.level * 26,
                borderRadius: 30,
                backgroundColor: convo.phase === 'hearing' || convo.phase === 'retry' ? c.mine : c.accent,
                opacity: convo.phase === 'idle' || convo.phase === 'ended' ? 0.3 : 0.9,
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <T weight="600" testID="phase">{PHASE_LABEL[convo.phase]}</T>
            <T size={12} tone="secondary">session {formatUsd(convo.cost.total)}</T>
          </View>
          {convo.phase === 'idle' || convo.phase === 'error' ? (
            <Button label="Start talking" onPress={() => void convo.start()} testID="start" />
          ) : convo.phase === 'ended' ? (
            <T tone="secondary">Saved to History</T>
          ) : (
            <Row>
              <Button kind="ghost" label="End" onPress={convo.stop} testID="end" />
            </Row>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.three, gap: Spacing.two },
  controls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.two + 2 },
  mic: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  toast: { borderRadius: Radius.md, padding: Spacing.two + 2 },
});
