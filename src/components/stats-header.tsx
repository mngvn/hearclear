import { View } from 'react-native';
import { levelProgress, localDay, streak } from '../../shared/progress';
import { useColors } from '@/constants/theme';
import { useAppState } from '@/lib/app-state';
import { Card, ProgressBar, Row, T } from './ui';

export function StatsHeader() {
  const { progress } = useAppState();
  const c = useColors();
  const lp = levelProgress(progress.xp);
  const today = localDay();
  const done = progress.days[today] ?? 0;
  const s = streak(progress.days, progress.dailyGoal, today);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T weight="700" size={17}>Level {lp.level}</T>
        <T tone="secondary" size={13}>{progress.xp} XP</T>
        <T weight="600" size={15} style={{ color: s > 0 ? c.warn : c.textSecondary }} testID="streak">
          🔥 {s} day{s === 1 ? '' : 's'}
        </T>
      </Row>
      <ProgressBar fraction={lp.fraction} />
      <T size={12} tone="secondary">{lp.needed - lp.into} XP to level {lp.level + 1}</T>
      <View style={{ height: 4 }} />
      <Row style={{ justifyContent: 'space-between' }}>
        <T size={13}>Daily goal</T>
        <T size={13} tone={done >= progress.dailyGoal ? 'good' : 'secondary'}>
          {Math.min(done, progress.dailyGoal)}/{progress.dailyGoal} goals {done >= progress.dailyGoal ? '✓' : ''}
        </T>
      </Row>
      <ProgressBar fraction={done / progress.dailyGoal} color={c.good} />
    </Card>
  );
}
