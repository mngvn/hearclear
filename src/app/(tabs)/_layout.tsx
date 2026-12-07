import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/constants/theme';

// expo-router's slot ref type doesn't match RN 0.88's element type; the ref isn't needed here.
function TabButton({ isFocused, label, icon, ref: _ref, ...props }: TabTriggerSlotProps & { label: string; icon: string }) {
  const c = useColors();
  return (
    <Pressable {...props} style={styles.tab} accessibilityRole="tab" accessibilityLabel={label}>
      <Text style={{ fontSize: 18, opacity: isFocused ? 1 : 0.6 }}>{icon}</Text>
      <Text style={{ fontSize: 12, color: isFocused ? c.accent : c.textSecondary, fontWeight: isFocused ? '600' : '400' }}>{label}</Text>
    </Pressable>
  );
}

export default function TabLayout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Tabs>
      <TabSlot />
      <TabList style={[styles.bar, { backgroundColor: c.card, borderColor: c.border, paddingBottom: Math.max(insets.bottom, 6) }]}>
        <TabTrigger name="index" href="/" asChild>
          <TabButton label="Learn" icon="🗺️" />
        </TabTrigger>
        <TabTrigger name="practice" href="/practice" asChild>
          <TabButton label="Practice" icon="💬" />
        </TabTrigger>
        <TabTrigger name="explore" href="/explore" asChild>
          <TabButton label="Out there" icon="🌍" />
        </TabTrigger>
        <TabTrigger name="history" href="/history" asChild>
          <TabButton label="History" icon="📜" />
        </TabTrigger>
        <TabTrigger name="settings" href="/settings" asChild>
          <TabButton label="Settings" icon="⚙️" />
        </TabTrigger>
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, justifyContent: 'space-around' },
  tab: { alignItems: 'center', gap: 2, paddingHorizontal: 16, paddingVertical: 2 },
});
