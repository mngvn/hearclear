// Learn: the lesson path (skill tree) for the current language.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { flattenLessons } from '../../../shared/curriculum';
import { isUnlocked } from '../../../shared/progress';
import { LangSwitch } from '@/components/lang-switch';
import { StatsHeader } from '@/components/stats-header';
import { Button, Card, Screen, T } from '@/components/ui';
import { Radius, Spacing, useColors } from '@/constants/theme';
import { CURRICULA, useAppState } from '@/lib/app-state';
import { getSetup, needsSetup } from '@/lib/setup-api';

/** Shown while the brain or the ears are still scripted: one tap to the free setup. */
function SetupBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    getSetup()
      .then((s) => setShow(needsSetup(s)))
      .catch(() => setShow(false));
  }, []);
  if (!show) return null;
  return (
    <Card>
      <T weight="700">You're in practice mode</T>
      <T size={13} tone="secondary">
        Replies are scripted and your voice isn't really heard yet. Free AI takes about two minutes to set up.
      </T>
      <Button label="Set up for free" onPress={() => router.push('/setup')} testID="setup-banner" />
    </Card>
  );
}

export default function LearnScreen() {
  const { settings, progress } = useAppState();
  const c = useColors();
  const curriculum = CURRICULA[settings.lang];
  const path = flattenLessons(curriculum).map((r) => r.lesson.id);

  return (
    <Screen>
      <T size={26} weight="700">HearClear</T>
      <SetupBanner />
      <LangSwitch />
      <StatsHeader />
      {curriculum.units.map((unit, ui) => (
        <Card key={unit.id}>
          <T size={12} tone="secondary" weight="600">
            UNIT {ui + 1} · {unit.level}
          </T>
          <T size={18} weight="700">{unit.title}</T>
          <T size={13} tone="secondary">{unit.description}</T>
          <View style={{ gap: Spacing.two, marginTop: Spacing.one }}>
            {unit.lessons.map((lesson) => {
              const lp = progress.lessons[lesson.id];
              const unlocked = isUnlocked(path, lesson.id, progress);
              const done = (lp?.completions ?? 0) > 0;
              const met = lp?.goalsEverMet.length ?? 0;
              return (
                <Pressable
                  key={lesson.id}
                  testID={`lesson-${lesson.id}`}
                  accessibilityRole="button"
                  disabled={!unlocked}
                  onPress={() => router.push({ pathname: '/conversation', params: { mode: 'guided', lessonId: lesson.id } })}
                  style={({ pressed }) => [
                    styles.lesson,
                    { borderColor: done ? c.good : unlocked ? c.accent : c.border, opacity: pressed ? 0.8 : 1 },
                  ]}>
                  <View style={[styles.dot, { backgroundColor: done ? c.good : unlocked ? c.accent : c.locked }]}>
                    <T size={14} style={{ color: '#fff' }}>{done ? '✓' : unlocked ? '▶' : '🔒'}</T>
                  </View>
                  <View style={{ flex: 1 }}>
                    <T weight="600" tone={unlocked ? 'default' : 'secondary'}>{lesson.title}</T>
                    <T size={12} tone="secondary">
                      {lesson.goals.map((g) => g.text).join(' · ')}
                    </T>
                    {(met > 0 || done) && (
                      <T size={11} tone={done ? 'good' : 'secondary'}>
                        {done ? `completed ×${lp!.completions}` : `${met}/${lesson.goals.length} goals so far`}
                      </T>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Card>
      ))}
      <View style={{ height: Spacing.four }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  lesson: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1.5, borderRadius: Radius.md, padding: Spacing.two + 2 },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
