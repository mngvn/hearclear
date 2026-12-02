import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { Correction } from '../../shared/types';
import { Radius, Spacing, useColors } from '@/constants/theme';
import type { Conversation } from '@/hooks/use-conversation';
import { CorrectionCard } from './correction-card';
import { T } from './ui';

export function UserBubble({ text, partial, score }: { text: string; partial?: boolean; score?: number }) {
  const c = useColors();
  return (
    <View style={[styles.bubble, styles.user, { backgroundColor: c.user }]} testID="user-bubble">
      <T style={{ color: c.userText, opacity: partial ? 0.75 : 1 }}>{text || '…'}</T>
      {score !== undefined && (
        <T size={11} style={{ color: c.userText, opacity: 0.85 }}>
          pronunciation {score}/100
        </T>
      )}
    </View>
  );
}

export function PartnerBubble({
  text,
  corrections,
  pending,
  turnId,
  convo,
  live,
}: {
  text: string;
  corrections?: Correction[];
  pending?: boolean;
  turnId: string;
  convo?: Conversation;
  live?: boolean;
}) {
  const c = useColors();
  return (
    <View style={[styles.bubble, styles.partner, { backgroundColor: c.partner, borderColor: c.border }]} testID="partner-bubble">
      <T size={16}>{text || '…'}</T>
      {pending && (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <ActivityIndicator size="small" color={c.textSecondary} />
          <T size={12} tone="secondary">checking your last turn…</T>
        </View>
      )}
      {corrections && corrections.length > 0 && (
        <View style={{ gap: Spacing.two }}>
          <T size={12} weight="600" tone="secondary">— Quick note</T>
          {corrections.map((k, i) => (
            <CorrectionCard key={i} correction={k} turnId={turnId} convo={convo} live={live} />
          ))}
        </View>
      )}
      {corrections && corrections.length === 0 && !pending && (
        <T size={12} tone="good">✓ Nothing to correct.</T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { borderRadius: Radius.lg, padding: Spacing.three - 4, gap: Spacing.two, maxWidth: '92%' },
  user: { alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  partner: { alignSelf: 'flex-start', borderBottomLeftRadius: 4, borderWidth: StyleSheet.hairlineWidth, width: '92%' },
});
