// "More options" in the setup wizard: choose each part's provider on its own.
import { useState } from 'react';
import { Linking, TextInput } from 'react-native';
import {
  LLM_PRESETS,
  SCORING_OPTIONS,
  STT_PRESETS,
  TTS_OPTIONS,
  type LlmPresetId,
  type ScoringPresetId,
  type SetupStatus,
  type SttPresetId,
  type TestRequest,
  type TtsPresetId,
} from '../../shared/setup';
import { Button, Card, Chip, Row, T } from '@/components/ui';
import { Radius, useColors } from '@/constants/theme';
import { saveSetup, testProvider } from '@/lib/setup-api';

export type Step = { text: string; tone: 'secondary' | 'good' | 'bad' };
type OnSaved = (s: SetupStatus) => void;

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Field({ value, onChange, placeholder, secret }: { value: string; onChange: (v: string) => void; placeholder: string; secret?: boolean }) {
  const c = useColors();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={c.textSecondary}
      secureTextEntry={secret}
      autoCapitalize="none"
      autoCorrect={false}
      style={{ borderWidth: 1, borderColor: c.border, borderRadius: Radius.sm, padding: 10, color: c.text, backgroundColor: c.background, fontSize: 15 }}
    />
  );
}

export function KeyInput(props: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <Field {...props} secret />;
}

function Message({ m }: { m: Step | null }) {
  return m ? (
    <T size={13} tone={m.tone}>
      {m.text}
    </T>
  ) : null;
}

function KeyLink({ url, steps }: { url: string; steps?: string }) {
  if (!url) return null;
  return (
    <Row>
      <Button small kind="secondary" label="Get a key ↗" onPress={() => void Linking.openURL(url)} />
      {steps ? (
        <T size={12} tone="secondary" style={{ flex: 1 }}>
          {steps}
        </T>
      ) : null}
    </Row>
  );
}

/** Test and save actions with one busy flag and one message line. */
function useActions(onSaved: OnSaved) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Step | null>(null);
  const test = async (req: TestRequest) => {
    setBusy(true);
    setMsg({ text: 'Testing…', tone: 'secondary' });
    try {
      const t = await testProvider(req);
      setMsg({ text: t.message, tone: t.ok ? 'good' : 'bad' });
      return t;
    } catch (e) {
      setMsg({ text: errText(e), tone: 'bad' });
      return null;
    } finally {
      setBusy(false);
    }
  };
  const save = async (work: () => Promise<SetupStatus>) => {
    setBusy(true);
    try {
      onSaved(await work());
      setMsg({ text: 'Saved.', tone: 'good' });
    } catch (e) {
      setMsg({ text: errText(e), tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };
  return { busy, msg, setMsg, test, save };
}

function BrainPicker({ status, onSaved }: { status: SetupStatus; onSaved: OnSaved }) {
  const [preset, setPreset] = useState<LlmPresetId>('gemini');
  const [key, setKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const a = useActions(onSaved);
  const p = LLM_PRESETS[preset];

  const choose = (id: LlmPresetId) => {
    setPreset(id);
    setModels([]);
    setModel('');
    a.setMsg(null);
  };
  const test = async () => {
    const t = await a.test({ part: 'llm', preset, apiKey: key, baseUrl, model: model || undefined });
    if (t?.ok) {
      setModels(t.models);
      setModel(t.suggested ?? '');
    }
  };

  return (
    <Card>
      <T weight="700">Brain</T>
      <Row>
        {(Object.keys(LLM_PRESETS) as LlmPresetId[]).map((id) => (
          <Chip key={id} label={LLM_PRESETS[id].label} active={id === preset} onPress={() => choose(id)} />
        ))}
      </Row>
      <T size={13} tone="secondary">{p.blurb}</T>
      {preset === 'ollama' && !status.ollama.running && (
        <T size={13} tone="warn">Ollama isn't running on the PC (install it from ollama.com, then start it).</T>
      )}
      <KeyLink url={p.needsKey ? p.keyUrl : ''} steps={p.keySteps} />
      {!p.baseUrl && preset !== 'anthropic' && (
        <Field value={baseUrl} onChange={setBaseUrl} placeholder="Server address, e.g. http://127.0.0.1:1234/v1" />
      )}
      {(p.needsKey || preset === 'custom') && (
        <KeyInput value={key} onChange={setKey} placeholder={status.keys.llm ? 'Key (leave empty to keep the saved one)' : 'Paste the key'} />
      )}
      <Row>
        <Button small kind="secondary" label="Test" onPress={() => void test()} busy={a.busy} />
        <Button
          small
          label="Save"
          disabled={!model || a.busy}
          onPress={() => void a.save(() => saveSetup({ llm: { preset, apiKey: key, baseUrl, model } }))}
        />
      </Row>
      {models.length > 0 && (
        <Row>
          {models.slice(0, 8).map((m) => (
            <Chip key={m} label={m} active={m === model} onPress={() => setModel(m)} />
          ))}
        </Row>
      )}
      <Message m={a.msg} />
    </Card>
  );
}

function EarsPicker({ status, onSaved }: { status: SetupStatus; onSaved: OnSaved }) {
  const [preset, setPreset] = useState<SttPresetId>('groq');
  const [key, setKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [region, setRegion] = useState('');
  const [model, setModel] = useState('');
  const a = useActions(onSaved);
  const p = STT_PRESETS[preset];

  const test = async () => {
    const t = await a.test({ part: 'stt', preset, apiKey: key, baseUrl, region, model: model || undefined });
    if (t?.ok && t.suggested) setModel(t.suggested);
  };
  const save = () =>
    a.save(() =>
      saveSetup(
        preset === 'azure' ? { azure: { key, region }, stt: { preset } } : { stt: { preset, apiKey: key, baseUrl, model: model || undefined } },
      ),
    );
  const placeholder =
    preset === 'groq'
      ? 'Groq key (leave empty to reuse the brain’s Groq key)'
      : status.keys.stt || status.keys.azure
        ? 'Key (leave empty to keep the saved one)'
        : 'Paste the key';

  return (
    <Card>
      <T weight="700">Ears</T>
      <Row>
        {(Object.keys(STT_PRESETS) as SttPresetId[]).map((id) => (
          <Chip key={id} label={STT_PRESETS[id].label} active={id === preset} onPress={() => setPreset(id)} />
        ))}
      </Row>
      <T size={13} tone="secondary">{p.blurb}</T>
      <KeyLink url={p.keyUrl} />
      {preset === 'custom' && <Field value={baseUrl} onChange={setBaseUrl} placeholder="Server address, e.g. http://127.0.0.1:8000/v1" />}
      {preset === 'azure' && <Field value={region} onChange={setRegion} placeholder="Region, e.g. eastus" />}
      <KeyInput value={key} onChange={setKey} placeholder={placeholder} />
      <Row>
        <Button small kind="secondary" label="Test" onPress={() => void test()} busy={a.busy} />
        <Button small label="Save" onPress={() => void save()} disabled={a.busy} />
      </Row>
      <Message m={a.msg} />
    </Card>
  );
}

function VoicePicker({ status, onSaved }: { status: SetupStatus; onSaved: OnSaved }) {
  const a = useActions(onSaved);
  return (
    <Card>
      <T weight="700">Voice</T>
      {(Object.keys(TTS_OPTIONS) as TtsPresetId[]).map((id) => (
        <Row key={id}>
          <Chip label={TTS_OPTIONS[id].label} active={status.parts.tts.provider === id} onPress={() => void a.save(() => saveSetup({ tts: { preset: id } }))} />
          <T size={12} tone="secondary" style={{ flex: 1 }}>
            {TTS_OPTIONS[id].blurb}
          </T>
        </Row>
      ))}
      <Message m={a.msg} />
    </Card>
  );
}

function ScoringPicker({ status, onSaved }: { status: SetupStatus; onSaved: OnSaved }) {
  const [key, setKey] = useState('');
  const a = useActions(onSaved);
  return (
    <Card>
      <T weight="700">Pronunciation scoring</T>
      {(Object.keys(SCORING_OPTIONS) as ScoringPresetId[]).map((id) => (
        <Row key={id}>
          <Chip
            label={SCORING_OPTIONS[id].label}
            active={status.parts.scoring.provider === id}
            onPress={() => void a.save(() => saveSetup({ scoring: { preset: id, apiKey: key } }))}
          />
          <T size={12} tone="secondary" style={{ flex: 1 }}>
            {SCORING_OPTIONS[id].blurb}
          </T>
        </Row>
      ))}
      <KeyInput value={key} onChange={setKey} placeholder={status.keys.speechace ? 'Speechace key (saved)' : 'Speechace key, then tap Speechace'} />
      <Message m={a.msg} />
    </Card>
  );
}

export function AdvancedSetup({ status, onSaved }: { status: SetupStatus; onSaved: OnSaved }) {
  return (
    <>
      <BrainPicker status={status} onSaved={onSaved} />
      <EarsPicker status={status} onSaved={onSaved} />
      <VoicePicker status={status} onSaved={onSaved} />
      <ScoringPicker status={status} onSaved={onSaved} />
    </>
  );
}
