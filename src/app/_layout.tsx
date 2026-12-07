import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppStateProvider } from '@/lib/app-state';

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <SafeAreaProvider>
      <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
        <AppStateProvider>
          <Stack>
            <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'HearClear' }} />
            <Stack.Screen name="conversation" options={{ title: 'Conversation' }} />
            <Stack.Screen name="transcript/[id]" options={{ title: 'Transcript' }} />
            <Stack.Screen name="setup" options={{ title: 'Setup' }} />
          </Stack>
        </AppStateProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
