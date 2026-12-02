// Client side of the conversation loop: hands-free mic (VAD) → WebSocket → streamed reply audio,
// with feedback, goals, XP, persistence, cost and latency tracking.
import { useCallback, useEffect, useRef, useState } from 'react';
import { addCost, zeroCost } from '../../shared/cost';
import { initialGoalState, mergeGoalUpdates, type GoalState } from '../../shared/goals';
import { cropForPhrase } from '../../shared/pitch';
import type { ProviderInfo, ScoreResponse, ServerMessage } from '../../shared/protocol';
import { OPENING_TURN } from '../../shared/protocol';
import type {
  CostBreakdown,
  Correction,
  LatencyMarks,
  PronunciationResult,
  SessionSpec,
  WordTiming,
} from '../../shared/types';
import { bytesToBase64, encodeWav, floatToPcm16, SAMPLE_RATE } from '../../shared/wav';
import { fetchTts, scorePhrase } from '../lib/api';
import { useAppState } from '../lib/app-state';
import { createMic } from '../lib/audio/mic';
import { createPlayer } from '../lib/audio/player';
import type { Mic, Player } from '../lib/audio/types';
import { ConversationClient } from '../lib/conversation/client';
import { getStore, type SessionRecord, type TurnRecord } from '../lib/store';

export type Phase = 'idle' | 'connecting' | 'listening' | 'hearing' | 'thinking' | 'speaking' | 'retry' | 'ended' | 'error';

export interface UiTurn {
  turnId: string;
  user?: { text: string; final: boolean; score?: number; samples?: Float32Array; words: WordTiming[] };
  partner?: { text: string; done: boolean };
  feedback?: { corrections: Correction[]; pronunciation: PronunciationResult | null };
  feedbackPending: boolean;
  marks: LatencyMarks;
}

export interface Toast {
  id: number;
  text: string;
}

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function useConversation(spec: SessionSpec, title: string) {
  const { settings, recordEvent, addUsage } = useAppState();
  const store = getStore();

  const [phase, setPhaseState] = useState<Phase>('idle');
  const [turns, setTurns] = useState<UiTurn[]>([]);
  const [level, setLevel] = useState(0);
  const [providers, setProviders] = useState<ProviderInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [goals, setGoals] = useState<GoalState>(() => initialGoalState(spec.goals));
  const [cost, setCost] = useState<CostBreakdown>(zeroCost());
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [lessonComplete, setLessonComplete] = useState(false);

  const phaseRef = useRef<Phase>('idle');
  const micRef = useRef<Mic | null>(null);
  const playerRef = useRef<Player | null>(null);
  const clientRef = useRef<ConversationClient | null>(null);
  const turnsRef = useRef<UiTurn[]>([]);
  const goalsRef = useRef(goals);
  const costRef = useRef(cost);
  const currentTurn = useRef<string | null>(null);
  const turnEndAt = useRef<Record<string, number>>({});
  const replyDone = useRef<Set<string>>(new Set());
  const idx = useRef(0);
  const turnIdx = useRef<Record<string, { user?: number; partner?: number }>>({});
  const retryRef = useRef<((s: Float32Array | null) => void) | null>(null);
  const clipCache = useRef(new Map<string, ArrayBuffer>());
  const sessionRef = useRef<SessionRecord>({
    id: spec.sessionId,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lang: spec.lang,
    accent: spec.accent,
    mode: spec.mode,
    lessonId: spec.lessonId,
    title,
    goalsMet: [],
    goalsTotal: spec.goals.length,
    completed: false,
    cost: zeroCost(),
    turns: 0,
  });

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const toast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  const updateTurn = useCallback((turnId: string, fn: (t: UiTurn) => UiTurn) => {
    const list = turnsRef.current;
    const i = list.findIndex((t) => t.turnId === turnId);
    const base: UiTurn = i >= 0 ? list[i] : { turnId, feedbackPending: false, marks: {} };
    const next = fn(base);
    turnsRef.current = i >= 0 ? list.map((t, k) => (k === i ? next : t)) : [...list, next];
    setTurns(turnsRef.current);
  }, []);

  const removeTurn = useCallback((turnId: string) => {
    turnsRef.current = turnsRef.current.filter((t) => t.turnId !== turnId);
    setTurns(turnsRef.current);
  }, []);

  const saveSession = useCallback(
    (patch: Partial<SessionRecord> = {}) => {
      sessionRef.current = { ...sessionRef.current, ...patch, updatedAt: new Date().toISOString() };
      void store.saveSession(sessionRef.current);
    },
    [store],
  );

  const persistTurn = useCallback(
    (turnId: string, speaker: 'user' | 'partner') => {
      const t = turnsRef.current.find((x) => x.turnId === turnId);
      if (!t) return;
      const slots = (turnIdx.current[turnId] ??= {});
      if (slots[speaker] === undefined) {
        slots[speaker] = idx.current++;
        saveSession({ turns: idx.current });
      }
      const rec: TurnRecord = {
        id: `${spec.sessionId}:${turnId}:${speaker}`,
        sessionId: spec.sessionId,
        idx: slots[speaker]!,
        speaker,
        text: speaker === 'user' ? (t.user?.text ?? '') : (t.partner?.text ?? ''),
        createdAt: new Date().toISOString(),
        corrections: speaker === 'partner' ? t.feedback?.corrections : undefined,
        score: speaker === 'user' ? t.user?.score : undefined,
        latency: speaker === 'partner' ? t.marks : undefined,
      };
      void store.saveTurn(rec);
    },
    [spec.sessionId, store, saveSession],
  );

  /** Back to hands-free listening once the partner has finished talking. */
  const resumeListening = useCallback(() => {
    if (phaseRef.current === 'ended' || phaseRef.current === 'error' || phaseRef.current === 'retry') return;
    micRef.current?.setMuted(false);
    setPhase('listening');
  }, [setPhase]);

  const maybeResume = useCallback(() => {
    const t = currentTurn.current;
    const waitingReply = t !== null && !replyDone.current.has(t);
    if (!waitingReply && !playerRef.current?.playing && (phaseRef.current === 'speaking' || phaseRef.current === 'thinking')) {
      resumeListening();
    }
  }, [resumeListening]);

  const onServer = useCallback(
    (m: ServerMessage) => {
      switch (m.type) {
        case 'ready':
          setProviders(m.providers);
          break;
        case 'partial_transcript':
          updateTurn(m.turnId, (t) => ({ ...t, user: { words: [], ...t.user, text: m.text, final: false } }));
          break;
        case 'transcript':
          updateTurn(m.turnId, (t) => ({
            ...t,
            user: { ...t.user, text: m.text, final: true, words: m.words },
            feedbackPending: true,
          }));
          persistTurn(m.turnId, 'user');
          break;
        case 'reply_delta':
          updateTurn(m.turnId, (t) => ({ ...t, partner: { text: (t.partner?.text ?? '') + m.text, done: false } }));
          break;
        case 'reply_audio':
          if (phaseRef.current === 'thinking') setPhase('speaking');
          playerRef.current?.enqueue(m.turnId, m.data);
          break;
        case 'reply_done':
          replyDone.current.add(m.turnId);
          updateTurn(m.turnId, (t) => ({ ...t, partner: { text: m.text, done: true } }));
          persistTurn(m.turnId, 'partner');
          maybeResume();
          break;
        case 'feedback': {
          updateTurn(m.turnId, (t) => ({
            ...t,
            feedbackPending: false,
            feedback: { corrections: m.corrections, pronunciation: m.pronunciation },
            user: t.user ? { ...t.user, score: m.pronunciation?.overall } : t.user,
          }));
          persistTurn(m.turnId, 'user');
          if (replyDone.current.has(m.turnId)) persistTurn(m.turnId, 'partner');
          if (m.goalUpdates.length) {
            const merged = mergeGoalUpdates(spec.goals, goalsRef.current, m.goalUpdates);
            goalsRef.current = merged.state;
            setGoals(merged.state);
            for (const gid of merged.newlyMet) {
              const goal = spec.goals.find((g) => g.id === gid);
              if (spec.mode === 'guided' && spec.lessonId) {
                const r = recordEvent({ type: 'goal_met', lessonId: spec.lessonId, goalId: gid });
                toast(`Goal met: ${goal?.text ?? gid} · +${r.xpGained} XP${r.leveledUp ? ' · Level up!' : ''}`);
                if (r.dailyGoalReached) toast('Daily goal reached 🔥');
              } else {
                toast(`Goal met: ${goal?.text ?? gid}`);
              }
            }
            const met = spec.goals.filter((g) => merged.state[g.id]?.met).map((g) => g.id);
            saveSession({ goalsMet: met });
            if (merged.allMet && !sessionRef.current.completed) {
              saveSession({ completed: true });
              setLessonComplete(true);
              if (spec.mode === 'guided' && spec.lessonId) {
                const r = recordEvent({ type: 'lesson_completed', lessonId: spec.lessonId });
                toast(`Lesson complete! +${r.xpGained} XP${r.leveledUp ? ' · Level up!' : ''}`);
              }
            }
          }
          break;
        }
        case 'timing':
          updateTurn(m.turnId, (t) => ({ ...t, marks: { ...t.marks, ...m.marks } }));
          if (replyDone.current.has(m.turnId)) persistTurn(m.turnId, 'partner');
          break;
        case 'usage':
          costRef.current = addCost(costRef.current, m.cost);
          setCost(costRef.current);
          addUsage(m.cost);
          saveSession({ cost: costRef.current });
          break;
        case 'empty_turn':
          removeTurn(m.turnId);
          if (currentTurn.current === m.turnId) currentTurn.current = null;
          resumeListening();
          break;
        case 'error':
          setError(m.message);
          if (m.turnId) {
            replyDone.current.add(m.turnId);
            updateTurn(m.turnId, (t) => ({ ...t, feedbackPending: false }));
          }
          maybeResume();
          break;
      }
    },
    [addUsage, maybeResume, persistTurn, recordEvent, removeTurn, resumeListening, saveSession, setPhase, spec, toast, updateTurn],
  );

  const start = useCallback(async () => {
    if (phaseRef.current !== 'idle' && phaseRef.current !== 'error') return;
    setError(null);
    setPhase('connecting');
    try {
      const player = createPlayer({
        onStart: (key) => {
          const t0 = turnEndAt.current[key];
          if (t0 !== undefined) {
            const ms = Math.round(performance.now() - t0);
            updateTurn(key, (t) => ({ ...t, marks: { ...t.marks, clientFirstAudioMs: ms } }));
          }
          if (phaseRef.current === 'thinking') setPhase('speaking');
        },
        onIdle: () => maybeResume(),
      });
      await player.unlock(); // must run inside the tap that started the session
      playerRef.current = player;

      const client = new ConversationClient(onServer, (reason) => {
        if (phaseRef.current !== 'ended') {
          setError(`Disconnected: ${reason}`);
          setPhase('error');
        }
      });
      clientRef.current = client;
      await client.connect();

      const mic = createMic({
        silenceMs: settings.silenceMs,
        sensitivity: settings.sensitivity,
        onLevel: setLevel,
        onTurnStart: () => {
          if (retryRef.current) return;
          const id = newId();
          currentTurn.current = id;
          client.send({ type: 'turn_start', turnId: id });
          updateTurn(id, (t) => ({ ...t, user: { text: '', final: false, words: [] } }));
          setPhase('hearing');
        },
        onAudio: (pcm) => {
          if (!retryRef.current) client.sendAudio(pcm);
        },
        onTurnEnd: (ev, samples) => {
          if (retryRef.current) {
            const resolve = retryRef.current;
            retryRef.current = null;
            mic.setMuted(true);
            resolve(samples);
            return;
          }
          const id = currentTurn.current;
          if (!id) return;
          turnEndAt.current[id] = performance.now();
          mic.setMuted(true); // half-duplex: don't listen while waiting for / hearing the reply
          client.send({ type: 'turn_end', turnId: id, pausesMs: ev.pausesMs, speechMs: ev.speechMs, vadHangoverMs: ev.hangoverMs });
          updateTurn(id, (t) => ({ ...t, user: { words: [], text: '', final: false, ...t.user, samples } }));
          setPhase('thinking');
        },
        onDiscard: () => {
          const id = currentTurn.current;
          if (id && phaseRef.current === 'hearing') {
            client.send({ type: 'turn_cancel', turnId: id });
            removeTurn(id);
            currentTurn.current = null;
            setPhase('listening');
          }
        },
      });
      micRef.current = mic;
      await mic.start();
      mic.setMuted(true);

      saveSession();
      currentTurn.current = OPENING_TURN;
      turnEndAt.current[OPENING_TURN] = performance.now();
      setPhase('thinking');
      client.send({ type: 'start', session: spec, history: [], partnerOpens: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
      micRef.current?.stop();
      clientRef.current?.close();
    }
  }, [maybeResume, onServer, removeTurn, saveSession, setPhase, settings.sensitivity, settings.silenceMs, spec, updateTurn]);

  const stop = useCallback(() => {
    setPhase('ended');
    retryRef.current?.(null);
    retryRef.current = null;
    micRef.current?.stop();
    playerRef.current?.stop();
    clientRef.current?.close();
    if (idx.current > 0) saveSession();
  }, [saveSession, setPhase]);

  useEffect(() => () => stop(), [stop]);

  useEffect(() => {
    micRef.current?.update({ silenceMs: settings.silenceMs, sensitivity: settings.sensitivity });
  }, [settings.silenceMs, settings.sensitivity]);

  /** Native audio of a phrase (cached). Mic is muted while it plays. Returns samples for pitch. */
  const playNative = useCallback(
    async (text: string, rate = 1) => {
      const key = `${spec.accent}|${rate}|${text}`;
      let bytes = clipCache.current.get(key);
      if (!bytes) {
        const r = await fetchTts({ text, accent: spec.accent, rate });
        bytes = r.audio;
        clipCache.current.set(key, bytes);
        addUsage({ tts: r.cost });
        costRef.current = addCost(costRef.current, { tts: r.cost });
        setCost(costRef.current);
      }
      const wasMuted = phaseRef.current !== 'listening' && phaseRef.current !== 'retry';
      micRef.current?.setMuted(true);
      try {
        return await playerRef.current!.playClip(bytes);
      } finally {
        if (!wasMuted) micRef.current?.setMuted(false);
      }
    },
    [addUsage, spec.accent],
  );

  /** Decoded native audio without playing it (for the pitch overlay). */
  const nativeSamples = useCallback(
    async (text: string) => {
      const key = `${spec.accent}|1|${text}`;
      let bytes = clipCache.current.get(key);
      if (!bytes) {
        const r = await fetchTts({ text, accent: spec.accent, rate: 1 });
        bytes = r.audio;
        clipCache.current.set(key, bytes);
        addUsage({ tts: r.cost });
      }
      return playerRef.current!.decode(bytes);
    },
    [addUsage, spec.accent],
  );

  /** The learner's own audio for the part of a turn covering `phrase`. */
  const userSamples = useCallback((turnId: string, phrase: string) => {
    const t = turnsRef.current.find((x) => x.turnId === turnId);
    if (!t?.user?.samples) return null;
    return cropForPhrase(t.user.samples, SAMPLE_RATE, t.user.words, phrase);
  }, []);

  const playUser = useCallback(async (samples: Float32Array) => {
    micRef.current?.setMuted(true);
    try {
      await playerRef.current?.playSamples(samples, SAMPLE_RATE);
    } finally {
      if (phaseRef.current === 'listening') micRef.current?.setMuted(false);
    }
  }, []);

  /** "Try again": record one phrase (VAD-gated) and re-score just that phrase. */
  const retry = useCallback(
    async (target: string): Promise<{ samples: Float32Array; result: ScoreResponse } | null> => {
      if (!micRef.current) return null;
      const prev = phaseRef.current;
      setPhase('retry');
      const samples = await new Promise<Float32Array | null>((resolve) => {
        retryRef.current = resolve;
        micRef.current!.setMuted(false);
      });
      if (!samples) return null;
      try {
        const wav = encodeWav(floatToPcm16(samples));
        const result = await scorePhrase({ audio: bytesToBase64(wav), text: target, accent: spec.accent });
        addUsage(result.cost);
        costRef.current = addCost(costRef.current, result.cost);
        setCost(costRef.current);
        return { samples, result };
      } finally {
        if (phaseRef.current === 'retry') {
          if (prev === 'listening' || prev === 'hearing') resumeListening();
          else setPhase(prev);
        }
      }
    },
    [addUsage, resumeListening, setPhase, spec.accent],
  );

  const cancelRetry = useCallback(() => {
    retryRef.current?.(null);
    retryRef.current = null;
    resumeListening();
  }, [resumeListening]);

  return {
    phase,
    turns,
    level,
    providers,
    error,
    goals,
    cost,
    toasts,
    lessonComplete,
    start,
    stop,
    playNative,
    nativeSamples,
    userSamples,
    playUser,
    retry,
    cancelRetry,
    dismissError: () => setError(null),
  };
}

export type Conversation = ReturnType<typeof useConversation>;
