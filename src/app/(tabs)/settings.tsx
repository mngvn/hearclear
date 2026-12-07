import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { ACCENTS, ACCENTS_BY_LANG, LANG_LABEL } from '../../../shared/accents';
import { formatUsd } from '../../../shared/cost';
import type { Lang } from '../../../shared/types';
import { Button, Card, Chip, Row, Screen, T } from '@/components/ui';
import { useAppState } from '@/lib/app-state';
import { API_URL } from '@/lib/config';
import { getStore, type UsageRecord } from '@/lib/store';

function Stepper({ value, step, min, max, unit, onChange }: { value: number; step: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <Row>
      <Button small kind="secondary" label="−" onPress={() => onChange(Math.max(min, value - step))} />
      <T weight="600">
        {value}
        {unit ?? ''}
      </T>
      <Button small kind="secondary" label="+" onPress={() => onChange(Math.min(max, value + step))} />
    </Row>
  );
}

export default function SettingsScreen() {
  const { settings, updateSettings, todayUsage } = useAppState();
  const [usage, setUsage] = useState<UsageRecord[]>([]);
  const [health, setHealth] = useState<string>('checking…');

  useEffect(() => {
    void getStore().listUsage().then(setUsage);
    fetch(`${API_URL}/health`)
      .then((r) => r.json())
      .then((h: { providers: Record<string, string | boolean> }) =>
        setHealth(
          `connected · llm ${h.providers.llm} · stt ${h.providers.stt} · tts ${h.providers.tts} · scoring ${h.providers.pronunciation}`,
        ),
      )
      .catch(() => setHealth(`not reachable at ${API_URL}`));
  }, [todayUsage]);

  const week = usage.slice(0, 7);
  const weekTotal = week.reduce((a, u) => a + u.cost.total, 0);

  return (
    <Screen>
      <T size={24} weight="700">Settings</T>

      <Card>
        <T weight="700">Target accent</T>
        <T size={12} tone="secondary">Drives both pronunciation scoring and the partner's voice.</T>
        {(['fr', 'es'] as Lang[]).map((lang) => (
          <View key={lang} style={{ gap: 6 }}>
            <T size={13} weight="600">{LANG_LABEL[lang]}</T>
            <Row>
              {ACCENTS_BY_LANG[lang].map((a) => (
                <Chip key={a} label={ACCENTS[a].label} active={settings.accents[lang] === a} onPress={() => updateSettings({ accents: { ...settings.accents, [lang]: a } })} />
              ))}
            </Row>
          </View>
        ))}
      </Card>

      <Card>
        <T weight="700">Level for free chat & role-play</T>
        <Row>
          {(['A1', 'A2'] as const).map((l) => (
            <Chip key={l} label={l} active={settings.level === l} onPress={() => updateSettings({ level: l })} />
          ))}
        </Row>
        <T weight="700">Daily goal</T>
        <Stepper value={settings.dailyGoal} step={1} min={1} max={20} unit=" goals/day" onChange={(v) => updateSettings({ dailyGoal: v })} />
      </Card>

      <Card>
        <T weight="700">Turn-taking</T>
        <T size={12} tone="secondary">How long a silence ends your turn. Shorter feels snappier; longer gives you time to think.</T>
        <Stepper value={settings.silenceMs} step={100} min={400} max={2000} unit=" ms" onChange={(v) => updateSettings({ silenceMs: v })} />
        <T size={12} tone="secondary">Mic sensitivity (raise if your quiet words get cut off; lower in a noisy room).</T>
        <Stepper value={settings.sensitivity} step={5} min={0} max={100} onChange={(v) => updateSettings({ sensitivity: v })} />
        <Row>
          <Switch value={settings.devOverlay} onValueChange={(v) => updateSettings({ devOverlay: v })} />
          <T>Show latency/dev overlay</T>
        </Row>
      </Card>

      <Card>
        <T weight="700">API spend</T>
        <T testID="usage-today">
          Today: {formatUsd(todayUsage.cost.total)} (LLM {formatUsd(todayUsage.cost.llm)} · STT {formatUsd(todayUsage.cost.stt)} · TTS{' '}
          {formatUsd(todayUsage.cost.tts)} · scoring {formatUsd(todayUsage.cost.scoring)})
        </T>
        <T size={13} tone="secondary">Last 7 days with activity: {formatUsd(weekTotal)}</T>
        {week.map((u) => (
          <T key={u.day} size={12} tone="secondary">
            {u.day}: {formatUsd(u.cost.total)}
          </T>
        ))}
        <T size={11} tone="secondary">Estimates from token/character/audio counts × list prices; per-session costs are in History.</T>
      </Card>

      <Card>
        <T weight="700">Server</T>
        <T size={12} tone="secondary">{health}</T>
        <Row>
          <Button small kind="secondary" label="Set up AI providers (free keys)" onPress={() => router.push('/setup')} testID="open-setup" />
        </Row>
      </Card>
    </Screen>
  );
}
