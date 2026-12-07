// Setup wizard: get the app off practice mode with free providers, from the phone or the PC.
// Quick path: one free Groq key → brain + ears, free Edge voices, pronunciation scoring off.
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { LLM_PRESETS, PART_LABEL, type SetupPart, type SetupStatus } from '../../shared/setup';
import { AdvancedSetup, KeyInput, type Step } from '@/components/setup-parts';
import { Button, Card, Chip, Row, Screen, T } from '@/components/ui';
import { getSetup, saveSetup, testProvider } from '@/lib/setup-api';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function StatusCard({ status }: { status: SetupStatus }) {
  return (
    <Card>
      <T weight="700">What's set up</T>
      {(Object.keys(PART_LABEL) as SetupPart[]).map((p) => {
        const s = status.parts[p];
        return (
          <Row key={p} style={{ justifyContent: 'space-between' }}>
            <T weight="600">{PART_LABEL[p].name}</T>
            <T size={13} tone={s.ready ? 'good' : 'warn'} style={{ flexShrink: 1, textAlign: 'right' }}>
              {s.ready ? '✓ ' : ''}
              {s.label}
              {s.ready && s.free ? ' · free' : ''}
            </T>
          </Row>
        );
      })}
      {status.locked && <T size={12} tone="warn">Setup is locked on the server (SETUP_WIZARD=off).</T>}
    </Card>
  );
}

function QuickSetup({ onSaved }: { onSaved: (s: SetupStatus) => void }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [done, setDone] = useState(false);
  const groq = LLM_PRESETS.groq;

  const run = async () => {
    const apiKey = key.trim();
    const log: Step[] = [{ text: 'Checking the brain…', tone: 'secondary' }];
    setBusy(true);
    setDone(false);
    setSteps([...log]);
    try {
      const brain = await testProvider({ part: 'llm', preset: 'groq', apiKey });
      log[0] = { text: `Brain: ${brain.message}`, tone: brain.ok ? 'good' : 'bad' };
      if (!brain.ok) return setSteps([...log]);
      log.push({ text: 'Checking the ears…', tone: 'secondary' });
      setSteps([...log]);
      const ears = await testProvider({ part: 'stt', preset: 'groq', apiKey });
      log[1] = { text: `Ears: ${ears.message}`, tone: ears.ok ? 'good' : 'bad' };
      if (!ears.ok) return setSteps([...log]);
      const saved = await saveSetup({
        llm: { preset: 'groq', apiKey, model: brain.suggested ?? '' },
        stt: { preset: 'groq', apiKey, model: ears.suggested },
        tts: { preset: 'edge' },
        scoring: { preset: 'off' },
      });
      log.push({ text: 'Saved on your PC. Voice: free Edge voices. Pronunciation scoring: off.', tone: 'good' });
      setKey('');
      setDone(true);
      onSaved(saved);
    } catch (e) {
      log.push({ text: errText(e), tone: 'bad' });
    } finally {
      setSteps([...log]);
      setBusy(false);
    }
  };

  return (
    <Card>
      <T size={12} tone="accent" weight="700">RECOMMENDED · FREE · ABOUT 2 MINUTES</T>
      <T weight="700" size={17}>One free key does it</T>
      <T size={13} tone="secondary">{groq.blurb}</T>
      <T weight="600">1. Get a free Groq key</T>
      <T size={13} tone="secondary">{groq.keySteps}</T>
      <Row>
        <Button small kind="secondary" label="Open Groq ↗" onPress={() => void Linking.openURL(groq.keyUrl)} />
      </Row>
      <T weight="600">2. Paste it here</T>
      <KeyInput value={key} onChange={setKey} placeholder="gsk_…" />
      <Button label="Test & save" onPress={() => void run()} busy={busy} disabled={!key.trim()} testID="quick-setup" />
      {steps.map((s, i) => (
        <T key={i} size={13} tone={s.tone}>
          {s.text}
        </T>
      ))}
      {done && <Button kind="secondary" label="Start practising" onPress={() => router.replace('/')} />}
    </Card>
  );
}

function LocalBrain({ status, onSaved }: { status: SetupStatus; onSaved: (s: SetupStatus) => void }) {
  const [model, setModel] = useState(status.ollama.models[0] ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Step | null>(null);
  if (!status.ollama.running) return null;

  const use = async () => {
    setBusy(true);
    setMsg({ text: `Loading ${model} on your graphics card (up to a minute the first time)…`, tone: 'secondary' });
    try {
      const t = await testProvider({ part: 'llm', preset: 'ollama', model });
      if (!t.ok) return setMsg({ text: t.message, tone: 'bad' });
      onSaved(await saveSetup({ llm: { preset: 'ollama', model } }));
      setMsg({ text: `${t.message} Saved: the brain now runs on this PC.`, tone: 'good' });
    } catch (e) {
      setMsg({ text: errText(e), tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <T weight="700" size={17}>Or run the brain on this PC</T>
      <T size={13} tone="secondary">{LLM_PRESETS.ollama.blurb}</T>
      {status.ollama.models.length ? (
        <>
          <Row>
            {status.ollama.models.map((m) => (
              <Chip key={m} label={m} active={m === model} onPress={() => setModel(m)} />
            ))}
          </Row>
          <Button kind="secondary" label={`Use ${model}`} onPress={() => void use()} busy={busy} />
        </>
      ) : (
        <T size={13}>Ollama is running but has no models yet. On the PC, run: ollama pull gemma3:12b</T>
      )}
      {msg && (
        <T size={13} tone={msg.tone}>
          {msg.text}
        </T>
      )}
    </Card>
  );
}

export default function SetupScreen() {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [error, setError] = useState('');
  const [advanced, setAdvanced] = useState(false);

  const load = useCallback(() => {
    getSetup()
      .then((s) => {
        setStatus(s);
        setError('');
      })
      .catch((e) => setError(`Can't reach the HearClear server: ${errText(e)}`));
  }, []);
  useEffect(load, [load]);

  return (
    <Screen>
      <T size={24} weight="700">Set up HearClear</T>
      <T tone="secondary" size={13}>
        Keys are checked, then stored only on your PC (server/.env). They are never shown again, and only ever sent to the
        provider they belong to.
      </T>
      {error ? (
        <Card>
          <T tone="bad">{error}</T>
          <Button kind="secondary" label="Try again" onPress={load} />
        </Card>
      ) : !status ? (
        <T tone="secondary">Checking the server…</T>
      ) : (
        <>
          <StatusCard status={status} />
          <QuickSetup onSaved={setStatus} />
          <LocalBrain status={status} onSaved={setStatus} />
          <Button
            kind="ghost"
            label={advanced ? 'Hide other options' : 'More options: Gemini, Mistral, Claude, Azure…'}
            onPress={() => setAdvanced((a) => !a)}
          />
          {advanced && <AdvancedSetup status={status} onSaved={setStatus} />}
        </>
      )}
      <View style={{ height: 24 }} />
    </Screen>
  );
}
