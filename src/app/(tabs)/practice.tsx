// Practice: free chat or any scenario as an open role-play (no goals, no XP).
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { flattenLessons } from '../../../shared/curriculum';
import { LangSwitch } from '@/components/lang-switch';
import { Button, Card, Screen, T } from '@/components/ui';
import { useColors } from '@/constants/theme';
import { CURRICULA, useAppState } from '@/lib/app-state';

export default function PracticeScreen() {
  const { settings } = useAppState();
  const c = useColors();
  const lessons = flattenLessons(CURRICULA[settings.lang]);
  return (
    <Screen>
      <T size={24} weight="700">Practice</T>
      <LangSwitch />
      <Card>
        <T weight="700" size={17}>Free chat</T>
        <T tone="secondary" size={13}>
          Talk about anything with a friendly local at your level ({settings.level}). Feedback as usual, no goals.
        </T>
        <Button label="Start free chat" onPress={() => router.push({ pathname: '/conversation', params: { mode: 'free' } })} testID="free-chat" />
      </Card>
      <T weight="700" size={17}>Role-play a scene</T>
      <T tone="secondary" size={13}>Any scenario from the path, open-ended — no goals to tick off.</T>
      {lessons.map(({ lesson, unit }) => (
        <Pressable
          key={lesson.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/conversation', params: { mode: 'roleplay', lessonId: lesson.id } })}>
          <Card style={{ borderColor: c.border }}>
            <T weight="600">{lesson.title}</T>
            <T size={12} tone="secondary">
              {unit.level} · {lesson.scenario.setting} · {lesson.scenario.register === 'formal' ? 'formal' : 'informal'}
            </T>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
