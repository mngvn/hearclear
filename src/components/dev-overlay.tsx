import { StyleSheet, View } from 'react-native';
import { formatUsd } from '../../shared/cost';
import type { CostBreakdown, LatencyMarks } from '../../shared/types';
import type { ProviderInfo } from '../../shared/protocol';
import { Radius, useColors } from '@/constants/theme';
import { T } from './ui';

const TARGET_MS = 1500;

function ms(v?: number) {
  return v === undefined ? '—' : `${v} ms`;
}

/** Per-turn latency breakdown + providers + session cost. */
export function DevOverlay({ marks, cost, providers }: { marks?: LatencyMarks; cost: CostBreakdown; providers: ProviderInfo | null }) {
  const c = useColors();
  const total = marks?.clientFirstAudioMs;
  const tone = total === undefined ? 'secondary' : total <= TARGET_MS ? 'good' : 'bad';
  return (
    <View style={[styles.box, { borderColor: c.border, backgroundColor: c.card }]} testID="dev-overlay">
      <T size={11} weight="700" tone="secondary">DEV · last turn</T>
      <T size={12} tone={tone} weight="600">
        end of speech → partner audio: {ms(total)} (target ≤ {TARGET_MS})
      </T>
      <T size={11} tone="secondary">
        VAD wait {ms(marks?.vadHangoverMs)} · STT {ms(marks?.sttMs)} · LLM 1st token {ms(marks?.llmFirstTokenMs)} · 1st audio
        (server) {ms(marks?.firstAudioMs)} · feedback {ms(marks?.feedbackMs)}
      </T>
      <T size={11} tone="secondary">
        session {formatUsd(cost.total)} (LLM {formatUsd(cost.llm)} · STT {formatUsd(cost.stt)} · TTS {formatUsd(cost.tts)} ·
        scoring {formatUsd(cost.scoring)})
      </T>
      {providers && (
        <T size={11} tone={providers.mock ? 'warn' : 'secondary'}>
          llm {providers.llm} · stt {providers.stt} · tts {providers.tts} · scoring {providers.pronunciation}
          {providers.mock ? ' · MOCK MODE' : ''}
        </T>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: Radius.sm, padding: 8, gap: 2 },
});
