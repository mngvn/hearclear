import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { contourDistance, normalizeContour, trackPitch } from '../../shared/pitch';
import type { Correction } from '../../shared/types';
import { SAMPLE_RATE } from '../../shared/wav';
import { Radius, Spacing, useColors } from '@/constants/theme';
import type { Conversation } from '@/hooks/use-conversation';
import { PitchChart } from './pitch-chart';
import { Button, Row, T } from './ui';

const KIND_LABEL: Record<Correction['kind'], string> = {
  pronunciation: 'Pronunciation',
  grammar: 'Grammar',
  vocab: 'Word choice',
  formality: 'Formality',
  fluency: 'Fluency',
};

type Pitch = { native: Array<number | null>; mine: Array<number | null> | null; distance: number | null };

function contour(samples: Float32Array, sampleRate: number) {
  return normalizeContour(trackPitch(samples, { sampleRate }));
}

export function CorrectionCard({
  correction,
  turnId,
  convo,
  live,
}: {
  correction: Correction;
  turnId: string;
  /** Live conversation actions; absent when viewing a saved transcript. */
  convo?: Conversation;
  live?: boolean;
}) {
  const c = useColors();
  const [busy, setBusy] = useState<string | null>(null);
  const [pitch, setPitch] = useState<Pitch | null>(null);
  const [retryState, setRetryState] = useState<'idle' | 'listening' | 'scoring'>('idle');
  const [retryOut, setRetryOut] = useState<{ score: number; note: string; samples: Float32Array } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const phrase = correction.target;
  const canPlay = !!convo && live;
  const canRetry = canPlay && convo!.phase === 'listening';

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const showPitch = (mineSamples?: Float32Array) =>
    run('pitch', async () => {
      const n = await convo!.nativeSamples(phrase);
      const native = contour(n.samples, n.sampleRate);
      const mineRaw = mineSamples ?? retryOut?.samples ?? convo!.userSamples(turnId, correction.said);
      const mine = mineRaw ? contour(mineRaw, SAMPLE_RATE) : null;
      setPitch({ native, mine, distance: mine ? contourDistance(native, mine) : null });
    });

  const retry = async () => {
    setErr(null);
    setRetryState('listening');
    try {
      const out = await convo!.retry(phrase);
      if (!out) return setRetryState('idle');
      setRetryState('scoring');
      const top = out.result.corrections[0];
      setRetryOut({ score: out.result.pronunciation.overall, note: top ? top.note : 'Clean — no phoneme errors detected.', samples: out.samples });
      if (pitch) void showPitch(out.samples);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRetryState('idle');
    }
  };

  return (
    <View style={[styles.box, { backgroundColor: c.noteBg, borderColor: c.noteBorder }]} testID="correction">
      <T size={11} weight="700" tone="secondary" style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
        {KIND_LABEL[correction.kind]}
      </T>
      <T size={14}>{correction.note}</T>
      {correction.saidIpa && correction.targetIpa ? (
        <View style={{ gap: 2 }}>
          <T size={13} tone="bad">you  /{correction.saidIpa}/</T>
          <T size={13} tone="good">target  /{correction.targetIpa}/</T>
        </View>
      ) : null}
      {canPlay && (
        <Row>
          <Button small kind="secondary" label="▶ Native" busy={busy === 'n1'} onPress={() => run('n1', async () => void (await convo!.playNative(phrase, 1)))} />
          <Button small kind="secondary" label="▶ 0.75×" busy={busy === 'n075'} onPress={() => run('n075', async () => void (await convo!.playNative(phrase, 0.75)))} />
          <Button small kind="secondary" label={pitch ? 'Refresh pitch' : 'Pitch'} busy={busy === 'pitch'} onPress={() => void showPitch()} />
          {retryState === 'idle' ? (
            <Button small kind="ghost" label="Try again" disabled={!canRetry} onPress={retry} testID="try-again" />
          ) : retryState === 'listening' ? (
            <Button small kind="ghost" label="Listening… say it (tap to cancel)" onPress={() => convo!.cancelRetry()} />
          ) : (
            <Button small kind="ghost" label="Scoring…" busy onPress={() => {}} />
          )}
        </Row>
      )}
      {retryOut && (
        <View style={[styles.retry, { borderColor: c.border }]}>
          <Row>
            <T size={13} weight="600" tone={retryOut.score >= 80 ? 'good' : retryOut.score >= 60 ? 'warn' : 'bad'}>
              Retry: {retryOut.score}/100
            </T>
            <Button small kind="ghost" label="▶ Mine" onPress={() => void convo!.playUser(retryOut.samples)} />
          </Row>
          <T size={13}>{retryOut.note}</T>
        </View>
      )}
      {pitch && <PitchChart native={pitch.native} mine={pitch.mine} distance={pitch.distance} />}
      {err && <T size={12} tone="bad">{err}</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: Radius.sm, padding: Spacing.two + 2, gap: Spacing.two },
  retry: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two, gap: 4 },
});
