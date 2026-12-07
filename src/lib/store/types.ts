import type { Progress } from '../../../shared/progress';
import type { AccentId, ConversationMode, CostBreakdown, Correction, Lang, LatencyMarks } from '../../../shared/types';

export interface Settings {
  lang: Lang;
  accents: Record<Lang, AccentId>;
  /** Level for free chat / role-play (lessons use their unit's level). */
  level: 'A1' | 'A2';
  silenceMs: number;
  sensitivity: number;
  devOverlay: boolean;
  dailyGoal: number;
  /** Where to look for conversation groups and book clubs (Out there tab), e.g. "Minneapolis, MN". */
  city: string;
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'fr',
  accents: { fr: 'fr-FR', es: 'es-MX' },
  level: 'A1',
  silenceMs: 700,
  sensitivity: 55,
  devOverlay: true,
  dailyGoal: 3,
  city: '',
};

export interface SessionRecord {
  id: string;
  startedAt: string;
  updatedAt: string;
  lang: Lang;
  accent: AccentId;
  mode: ConversationMode;
  lessonId?: string;
  title: string;
  goalsMet: string[];
  goalsTotal: number;
  completed: boolean;
  cost: CostBreakdown;
  turns: number;
}

export interface TurnRecord {
  id: string;
  sessionId: string;
  idx: number;
  speaker: 'user' | 'partner';
  text: string;
  createdAt: string;
  /** On partner turns: feedback about the learner turn it answers. */
  corrections?: Correction[];
  /** On user turns: overall pronunciation score. */
  score?: number;
  latency?: LatencyMarks;
}

export interface UsageRecord {
  day: string;
  cost: CostBreakdown;
}

export interface Store {
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  getProgress(): Promise<Progress>;
  saveProgress(p: Progress): Promise<void>;
  saveSession(s: SessionRecord): Promise<void>;
  getSession(id: string): Promise<SessionRecord | undefined>;
  listSessions(): Promise<SessionRecord[]>;
  deleteSession(id: string): Promise<void>;
  saveTurn(t: TurnRecord): Promise<void>;
  listTurns(sessionId: string): Promise<TurnRecord[]>;
  listAllTurns(): Promise<TurnRecord[]>;
  getUsage(day: string): Promise<UsageRecord>;
  saveUsage(u: UsageRecord): Promise<void>;
  listUsage(): Promise<UsageRecord[]>;
}
