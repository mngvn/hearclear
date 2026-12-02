// WebSocket protocol between the app and the server (/ws).
// Audio goes up as binary frames (16 kHz mono PCM16) between turn_start and turn_end.
import type {
  ChatTurn,
  Correction,
  CostBreakdown,
  GoalUpdate,
  LatencyMarks,
  PronunciationResult,
  SessionSpec,
  WordTiming,
} from './types';

export type ClientMessage =
  | { type: 'start'; session: SessionSpec; history: ChatTurn[]; partnerOpens: boolean }
  | { type: 'turn_start'; turnId: string }
  | {
      type: 'turn_end';
      turnId: string;
      /** Gaps between speech bursts inside the turn, ms. */
      pausesMs: number[];
      speechMs: number;
      vadHangoverMs: number;
    }
  | { type: 'turn_cancel'; turnId: string }
  | { type: 'ping'; t: number };

export interface ProviderInfo {
  llm: string;
  stt: string;
  tts: string;
  pronunciation: string;
  /** True when any provider is a mock (no API key configured). */
  mock: boolean;
}

export type ServerMessage =
  | { type: 'ready'; providers: ProviderInfo }
  | { type: 'partial_transcript'; turnId: string; text: string }
  | { type: 'transcript'; turnId: string; text: string; words: WordTiming[] }
  | { type: 'reply_delta'; turnId: string; text: string }
  | { type: 'reply_audio'; turnId: string; seq: number; mime: string; data: string; text: string }
  | { type: 'reply_done'; turnId: string; text: string }
  | {
      type: 'feedback';
      turnId: string;
      corrections: Correction[];
      goalUpdates: GoalUpdate[];
      pronunciation: PronunciationResult | null;
      fluency: { fillers: string[]; longPauses: number; wordsPerMinute: number };
    }
  | { type: 'timing'; turnId: string; marks: LatencyMarks }
  | { type: 'usage'; turnId: string; cost: CostBreakdown }
  | { type: 'empty_turn'; turnId: string }
  | { type: 'error'; turnId?: string; message: string }
  | { type: 'pong'; t: number };

/** Turn id used for the partner's opening line. */
export const OPENING_TURN = 'opening';

// REST: POST /api/tts  { text, accent, rate? } → audio/mpeg
export interface TtsRequest {
  text: string;
  accent: SessionSpec['accent'];
  /** 1 = normal, 0.75 = slow. */
  rate?: number;
}

// REST: POST /api/score { audio (base64 WAV), text, accent } → ScoreResponse
export interface ScoreRequest {
  audio: string;
  text: string;
  accent: SessionSpec['accent'];
}

export interface ScoreResponse {
  pronunciation: PronunciationResult;
  corrections: Correction[];
  cost: CostBreakdown;
}
