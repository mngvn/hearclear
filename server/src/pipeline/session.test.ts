import { describe, expect, it } from 'vitest';
import { DEFAULT_SPEECH_PRICES } from '../../../shared/cost';
import type { ServerMessage } from '../../../shared/protocol';
import type { SessionSpec } from '../../../shared/types';
import { MockLlmProvider } from '../llm/mock';
import { MockPronunciationEngine } from '../speech/pronunciation';
import { MockStt, type SttProvider } from '../speech/stt';
import { MockTts } from '../speech/tts';
import { ConversationSession } from './session';

const spec: SessionSpec = {
  sessionId: 's1',
  lang: 'fr',
  accent: 'fr-FR',
  mode: 'guided',
  level: 'A1',
  scenario: { setting: 'Un café', partner: 'Léa, barista', role: 'Take the order', register: 'formal' },
  goals: [
    { id: 'order', text: 'Order a coffee', userPatterns: ['(je voudrais|je veux) un cafe'] },
    { id: 'bill', text: 'Ask for the bill', userPatterns: ["l.?addition"] },
  ],
  vocab: [],
};

function makeSession(stt: Partial<SttProvider> = {}) {
  const out: ServerMessage[] = [];
  const s = new ConversationSession({
    llm: new MockLlmProvider(),
    stt: Object.assign(new MockStt(), stt),
    tts: new MockTts(),
    pronunciation: new MockPronunciationEngine(),
    prices: DEFAULT_SPEECH_PRICES,
    send: (m) => out.push(m),
  });
  return { s, out };
}

function speech(ms: number): Int16Array {
  const n = (16000 * ms) / 1000;
  const a = new Int16Array(n);
  for (let i = 0; i < n; i++) a[i] = Math.round(8000 * Math.sin((2 * Math.PI * 180 * i) / 16000));
  return a;
}

describe('ConversationSession', () => {
  it('opens the scene, then runs a full turn with reply before feedback', async () => {
    const { s, out } = makeSession();
    await s.handle({ type: 'start', session: spec, history: [], partnerOpens: true });
    expect(out.some((m) => m.type === 'reply_done' && m.turnId === 'opening')).toBe(true);
    out.length = 0;

    await s.handle({ type: 'turn_start', turnId: 't1' });
    s.handleAudio(speech(1500));
    await s.handle({ type: 'turn_end', turnId: 't1', pausesMs: [], speechMs: 1500, vadHangoverMs: 700 });

    const types = out.map((m) => m.type);
    const idx = (t: string) => types.indexOf(t as ServerMessage['type']);
    expect(idx('transcript')).toBeGreaterThanOrEqual(0);
    expect(idx('transcript')).toBeLessThan(idx('reply_delta'));
    expect(idx('reply_audio')).toBeLessThan(idx('feedback'));
    expect(types.slice(-2)).toEqual(['usage', 'timing']);

    const audio = out.filter((m): m is Extract<ServerMessage, { type: 'reply_audio' }> => m.type === 'reply_audio');
    expect(audio.map((a) => a.seq)).toEqual(audio.map((_, i) => i));

    const fb = out.find((m): m is Extract<ServerMessage, { type: 'feedback' }> => m.type === 'feedback')!;
    expect(fb.corrections.length).toBeGreaterThan(0);
    expect(fb.corrections.length).toBeLessThanOrEqual(2);
    expect(fb.goalUpdates.map((g) => g.goalId)).toEqual(['order']);

    const timing = out.find((m): m is Extract<ServerMessage, { type: 'timing' }> => m.type === 'timing')!;
    expect(timing.marks.vadHangoverMs).toBe(700);
    expect(timing.marks.sttMs).toBeGreaterThanOrEqual(0);
    expect(timing.marks.firstAudioMs!).toBeLessThan(timing.marks.feedbackMs!);

    const usage = out.find((m): m is Extract<ServerMessage, { type: 'usage' }> => m.type === 'usage')!;
    expect(usage.cost.total).toBeGreaterThan(0);
    expect(usage.cost.scoring).toBeCloseTo(DEFAULT_SPEECH_PRICES.scoringPerCall);
  });

  it('reports an empty turn for silence and does not call the partner', async () => {
    const { s, out } = makeSession();
    await s.handle({ type: 'start', session: spec, history: [], partnerOpens: false });
    await s.handle({ type: 'turn_start', turnId: 't1' });
    s.handleAudio(new Int16Array(16000));
    await s.handle({ type: 'turn_end', turnId: 't1', pausesMs: [], speechMs: 0, vadHangoverMs: 700 });
    expect(out.map((m) => m.type)).toEqual(['empty_turn', 'usage']);
  });

  it('ignores turn_end for an unknown or cancelled turn', async () => {
    const { s, out } = makeSession();
    await s.handle({ type: 'start', session: spec, history: [], partnerOpens: false });
    await s.handle({ type: 'turn_start', turnId: 't1' });
    await s.handle({ type: 'turn_cancel', turnId: 't1' });
    await s.handle({ type: 'turn_end', turnId: 't1', pausesMs: [], speechMs: 0, vadHangoverMs: 0 });
    expect(out).toEqual([]);
  });

  it('rejects malformed messages instead of throwing at the socket', async () => {
    const { s } = makeSession();
    const bad = [
      null,
      { type: 'nope' },
      { type: 'start' },
      { type: 'start', session: { ...spec, accent: 'constructor' }, history: [], partnerOpens: false },
      { type: 'start', session: { ...spec, goals: undefined }, history: [], partnerOpens: false },
    ];
    for (const msg of bad) {
      // Called without await first: a synchronous throw here would escape the promise.
      const p = s.handle(msg as never);
      await expect(p).rejects.toThrow();
    }
  });

  it('stops keeping audio when a turn never ends', async () => {
    const written: number[] = [];
    const { s } = makeSession({ start: () => ({ write: (pcm) => written.push(pcm.length), finish: async () => ({ text: '', words: [] }), abort() {} }) });
    await s.handle({ type: 'start', session: spec, history: [], partnerOpens: false });
    await s.handle({ type: 'turn_start', turnId: 't1' });
    const minute = new Int16Array(16000 * 60);
    for (let i = 0; i < 15; i++) s.handleAudio(minute);
    expect(written.length).toBe(10);
  });
});
