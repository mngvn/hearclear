// One WebSocket conversation: receives turn audio, runs STT → partner LLM → TTS, and in
// parallel pronunciation scoring → tutor feedback. The reply never waits for scoring.
import { performance } from 'node:perf_hooks';
import { ACCENTS, isAccent } from '../../../shared/accents';
import { SentenceChunker } from '../../../shared/chunker';
import { addCost, llmCost, sttCost, ttsCost, zeroCost, type LlmUsage, type SpeechPrices } from '../../../shared/cost';
import { pronunciationCandidates, prioritizeCorrections, reconcileCorrections } from '../../../shared/feedback';
import { analyzeFluency } from '../../../shared/fluency';
import { initialGoalState, mergeGoalUpdates, patternHits, type GoalState } from '../../../shared/goals';
import { OPENING_TURN, type ClientMessage, type ServerMessage } from '../../../shared/protocol';
import type { ChatTurn, Correction, GoalUpdate, LatencyMarks, PronunciationResult, SessionSpec, WordTiming } from '../../../shared/types';
import { bytesToBase64, encodeWav, SAMPLE_RATE } from '../../../shared/wav';
import type { LlmProvider } from '../llm/types';
import type { PronunciationEngine } from '../speech/pronunciation';
import type { SttProvider, SttStream } from '../speech/stt';
import type { TtsProvider } from '../speech/tts';

export interface SessionDeps {
  llm: LlmProvider;
  stt: SttProvider;
  tts: TtsProvider;
  pronunciation: PronunciationEngine;
  prices: SpeechPrices;
  send: (msg: ServerMessage) => void;
  log?: (...args: unknown[]) => void;
}

interface ActiveTurn {
  id: string;
  stt: SttStream;
  pcm: Int16Array[];
  samples: number;
}

interface TurnCost {
  llm: LlmUsage[];
  audioMs: number;
  ttsChars: number;
  scoringCalls: number;
}

/** The most audio one turn may hold (10 minutes). The app ends a turn after a pause, so only a
 * client that never ends one gets here; without a limit it would fill the server's memory. */
const MAX_TURN_SAMPLES = 10 * 60 * SAMPLE_RATE;

const since = (t0: number) => Math.round(performance.now() - t0);

export class ConversationSession {
  private spec?: SessionSpec;
  private history: ChatTurn[] = [];
  private goals: GoalState = {};
  private turn?: ActiveTurn;
  private readonly ac = new AbortController();

  constructor(private deps: SessionDeps) {}

  private send(msg: ServerMessage) {
    if (!this.ac.signal.aborted) this.deps.send(msg);
  }

  private log(...args: unknown[]) {
    this.deps.log?.(...args);
  }

  /** Messages come from outside: whatever is wrong with one rejects, and never throws at the caller. */
  async handle(msg: ClientMessage): Promise<void> {
    switch (msg?.type) {
      case 'start':
        return this.start(msg.session, msg.history, msg.partnerOpens);
      case 'turn_start':
        return this.turnStart(msg.turnId);
      case 'turn_end':
        return this.turnEnd(msg.turnId, msg.pausesMs, msg.speechMs, msg.vadHangoverMs);
      case 'turn_cancel':
        if (this.turn?.id === msg.turnId) {
          this.turn.stt.abort();
          this.turn = undefined;
        }
        return;
      case 'ping':
        this.send({ type: 'pong', t: msg.t });
        return;
      default:
        throw new Error('Unknown message');
    }
  }

  /** Binary frame: 16 kHz mono PCM16 for the active turn. */
  handleAudio(pcm: Int16Array) {
    if (!this.turn || this.turn.samples + pcm.length > MAX_TURN_SAMPLES) return;
    this.turn.pcm.push(pcm);
    this.turn.samples += pcm.length;
    this.turn.stt.write(pcm);
  }

  close() {
    this.turn?.stt.abort();
    this.turn = undefined;
    this.ac.abort();
  }

  private async start(spec: SessionSpec, history: ChatTurn[], partnerOpens: boolean) {
    if (!isAccent(spec?.accent) || !Array.isArray(spec.goals) || !Array.isArray(history)) {
      throw new Error('That is not a valid conversation to start');
    }
    this.spec = spec;
    this.history = [...history];
    this.goals = initialGoalState(spec.goals);
    if (partnerOpens && this.history.length === 0) {
      const cost: TurnCost = { llm: [], audioMs: 0, ttsChars: 0, scoringCalls: 0 };
      try {
        await this.runPartner(OPENING_TURN, null, {}, cost);
      } catch (e) {
        this.send({ type: 'error', turnId: OPENING_TURN, message: errorText(e) });
      }
      this.send({ type: 'usage', turnId: OPENING_TURN, cost: this.price(cost) });
    }
  }

  private turnStart(turnId: string) {
    if (!this.spec) return;
    this.turn?.stt.abort();
    const locale = ACCENTS[this.spec.accent].locale;
    const stt = this.deps.stt.start(locale, (text) => this.send({ type: 'partial_transcript', turnId, text }), this.spec?.sessionId);
    this.turn = { id: turnId, stt, pcm: [], samples: 0 };
  }

  private async turnEnd(turnId: string, pausesMs: number[], speechMs: number, vadHangoverMs: number) {
    const spec = this.spec;
    const turn = this.turn;
    if (!spec || !turn || turn.id !== turnId) return;
    this.turn = undefined;
    const t0 = performance.now();
    const marks: LatencyMarks = { vadHangoverMs };
    const cost: TurnCost = { llm: [], audioMs: (turn.samples / SAMPLE_RATE) * 1000, ttsChars: 0, scoringCalls: 0 };

    let text: string;
    let words: WordTiming[];
    try {
      ({ text, words } = await turn.stt.finish());
    } catch (e) {
      this.send({ type: 'error', turnId, message: errorText(e) });
      return;
    }
    marks.sttMs = since(t0);
    if (!text) {
      this.send({ type: 'empty_turn', turnId });
      this.send({ type: 'usage', turnId, cost: this.price(cost) });
      return;
    }
    this.send({ type: 'transcript', turnId, text, words });
    this.history.push({ speaker: 'user', text });
    const snapshot = [...this.history];
    const wav = encodeWav(concat(turn.pcm));

    const reply = this.runPartner(turnId, t0, marks, cost).catch((e) => {
      this.send({ type: 'error', turnId, message: errorText(e) });
    });
    const feedback = this.runFeedback(turnId, spec, snapshot, text, wav, pausesMs, speechMs, t0, marks, cost).catch(
      (e) => this.log('feedback failed', e),
    );
    await Promise.all([reply, feedback]);
    this.send({ type: 'usage', turnId, cost: this.price(cost) });
    this.send({ type: 'timing', turnId, marks });
  }

  /** Stream the partner's reply; synthesize speech chunk by chunk and send audio in order. */
  private async runPartner(turnId: string, t0: number | null, marks: LatencyMarks, cost: TurnCost) {
    const spec = this.spec!;
    const chunker = new SentenceChunker();
    let seq = 0;
    let chain = Promise.resolve();
    const speak = (chunk: string) => {
      cost.ttsChars += chunk.length;
      const mySeq = seq++;
      const audio = this.deps.tts.synthesize(chunk, spec.accent, 1, this.ac.signal); // start now, in parallel
      chain = chain.then(async () => {
        try {
          const a = await audio;
          if (t0 !== null && marks.firstAudioMs === undefined) marks.firstAudioMs = since(t0);
          this.send({ type: 'reply_audio', turnId, seq: mySeq, mime: a.mime, data: bytesToBase64(a.audio), text: chunk });
        } catch (e) {
          this.log('tts failed', e);
        }
      });
    };

    const { text, usage } = await this.deps.llm.streamPartner(
      { session: spec, history: [...this.history], signal: this.ac.signal },
      (delta) => {
        if (t0 !== null && marks.llmFirstTokenMs === undefined) marks.llmFirstTokenMs = since(t0);
        this.send({ type: 'reply_delta', turnId, text: delta });
        for (const c of chunker.push(delta)) speak(c);
      },
    );
    for (const c of chunker.flush()) speak(c);
    cost.llm.push(...usage);
    await chain;
    this.history.push({ speaker: 'partner', text });
    this.send({ type: 'reply_done', turnId, text });
  }

  private async runFeedback(
    turnId: string,
    spec: SessionSpec,
    history: ChatTurn[],
    text: string,
    wav: Uint8Array,
    pausesMs: number[],
    speechMs: number,
    t0: number,
    marks: LatencyMarks,
    cost: TurnCost,
  ) {
    const lang = spec.lang;
    const fluency = analyzeFluency({ lang, transcript: text, pausesMs, speechMs });

    let pron: PronunciationResult | null = null;
    if (this.deps.pronunciation.name !== 'off') {
      try {
        cost.scoringCalls++;
        pron = await this.deps.pronunciation.score(wav, text, spec.accent, this.ac.signal);
      } catch (e) {
        this.log('pronunciation scoring failed', e);
      }
    }
    const engine = pron ? pronunciationCandidates(pron, lang) : [];

    const pending = spec.goals.filter((g) => !this.goals[g.id]?.met);
    const updates: GoalUpdate[] = patternHits(pending, text);
    let corrections: Correction[];
    try {
      const { output, usage } = await this.deps.llm.tutor({
        session: spec,
        history,
        utterance: text,
        pronunciation: engine,
        fluency: fluency.candidate,
        pendingGoals: pending,
        signal: this.ac.signal,
      });
      cost.llm.push(...usage);
      corrections = reconcileCorrections(output.corrections, engine);
      updates.push(...output.goalUpdates);
    } catch (e) {
      this.log('tutor failed, using engine feedback only', e);
      corrections = prioritizeCorrections(fluency.candidate ? [...engine, fluency.candidate] : engine);
    }

    const merged = mergeGoalUpdates(spec.goals, this.goals, updates);
    this.goals = merged.state;
    marks.feedbackMs = since(t0);
    this.send({
      type: 'feedback',
      turnId,
      corrections,
      goalUpdates: updates.filter((u) => merged.newlyMet.includes(u.goalId) && u.met),
      pronunciation: pron,
      fluency: { fillers: fluency.fillers, longPauses: fluency.longPauses, wordsPerMinute: fluency.wordsPerMinute },
    });
  }

  private price(c: TurnCost) {
    const llm = c.llm.reduce((a, u) => a + llmCost(u), 0);
    return addCost(zeroCost(), {
      llm,
      stt: sttCost(c.audioMs, this.deps.prices),
      tts: ttsCost(c.ttsChars, this.deps.prices),
      scoring: c.scoringCalls * this.deps.prices.scoringPerCall,
    });
  }
}

function concat(chunks: Int16Array[]): Int16Array {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const out = new Int16Array(n);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
