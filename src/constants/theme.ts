import '@/global.css';

import { useColorScheme } from 'react-native';

export const Colors = {
  light: {
    text: '#14161a',
    textSecondary: '#5d636e',
    background: '#f6f7f9',
    card: '#ffffff',
    border: '#e2e5ea',
    accent: '#2563eb',
    accentText: '#ffffff',
    accentSoft: '#e6eeff',
    partner: '#ffffff',
    user: '#2563eb',
    userText: '#ffffff',
    good: '#15803d',
    warn: '#b45309',
    bad: '#b91c1c',
    noteBg: '#fff8e6',
    noteBorder: '#f3d48a',
    locked: '#a3a9b3',
    native: '#2563eb',
    mine: '#e11d48',
  },
  dark: {
    text: '#eef0f3',
    textSecondary: '#a2a8b3',
    background: '#0f1114',
    card: '#1a1d22',
    border: '#2b3038',
    accent: '#5b8cff',
    accentText: '#0b0d10',
    accentSoft: '#1c2a4a',
    partner: '#1a1d22',
    user: '#3b6ff0',
    userText: '#ffffff',
    good: '#4ade80',
    warn: '#fbbf24',
    bad: '#f87171',
    noteBg: '#2a2414',
    noteBorder: '#5b4a1c',
    locked: '#5b616b',
    native: '#7aa2ff',
    mine: '#fb7185',
  },
} as const;

export type Palette = { [K in keyof typeof Colors.light]: string };

export function useColors(): Palette {
  return Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;
export const Radius = { sm: 8, md: 12, lg: 18, pill: 999 } as const;
export const MaxContentWidth = 760;
