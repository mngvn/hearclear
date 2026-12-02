// Small set of themed primitives.
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type TextProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaxContentWidth, Radius, Spacing, useColors } from '@/constants/theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const c = useColors();
  const inner = <View style={styles.inner}>{children}</View>;
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: c.background }]} edges={['top', 'left', 'right']}>
      {scroll ? <ScrollView contentContainerStyle={styles.scroll}>{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

type Tone = 'default' | 'secondary' | 'accent' | 'good' | 'warn' | 'bad';

export function T({ tone = 'default', size = 15, weight, style, ...rest }: TextProps & { tone?: Tone; size?: number; weight?: '400' | '500' | '600' | '700' }) {
  const c = useColors();
  const color = { default: c.text, secondary: c.textSecondary, accent: c.accent, good: c.good, warn: c.warn, bad: c.bad }[tone];
  return <Text {...rest} style={[{ color, fontSize: size, fontWeight: weight ?? '400', lineHeight: size * 1.4 }, style]} />;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }, style]}>{children}</View>;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  small,
  testID,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  testID?: string;
}) {
  const c = useColors();
  const bg = kind === 'primary' ? c.accent : kind === 'secondary' ? c.accentSoft : 'transparent';
  const fg = kind === 'primary' ? c.accentText : c.accent;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1, borderColor: kind === 'ghost' ? c.border : bg },
      ]}>
      {busy ? <ActivityIndicator color={fg} size="small" /> : <Text style={{ color: fg, fontWeight: '600', fontSize: small ? 13 : 15 }}>{label}</Text>}
    </Pressable>
  );
}

export function ProgressBar({ fraction, color, height = 8 }: { fraction: number; color?: string; height?: number }) {
  const c = useColors();
  return (
    <View style={{ height, borderRadius: height, backgroundColor: c.border, overflow: 'hidden' }}>
      <View style={{ width: `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`, height, backgroundColor: color ?? c.accent }} />
    </View>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.chip, { borderColor: active ? c.accent : c.border, backgroundColor: active ? c.accentSoft : c.card }]}>
      <Text style={{ color: active ? c.accent : c.text, fontWeight: active ? '600' : '400', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, gap = Spacing.two, style }: { children: ReactNode; gap?: number; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: 'wrap' }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },
  inner: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.three, gap: Spacing.three },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.md, padding: Spacing.three, gap: Spacing.two },
  button: { paddingVertical: 11, paddingHorizontal: 18, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  buttonSmall: { paddingVertical: 6, paddingHorizontal: 12 },
  chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: Radius.pill, borderWidth: 1 },
});
