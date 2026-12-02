import type { LlmUsage } from '../../../shared/cost';
import type { ChatTurn, Correction, GoalUpdate, LessonGoal, SessionSpec } from '../../../shared/types';

export interface PartnerRequest {
  session: SessionSpec;
  /** Conversation so far, ending with the learner's latest turn (or empty for the opener). */
  history: ChatTurn[];
  signal?: AbortSignal;
}

export interface TutorRequest {
  session: SessionSpec;
  history: ChatTurn[];
  /** The learner turn under review (also the last entry of history). */
  utterance: string;
  /** Deterministic pronunciation candidates from the scoring engine. */
  pronunciation: Correction[];
  /** Deterministic fluency candidate, if any. */
  fluency?: Correction;
  pendingGoals: LessonGoal[];
  signal?: AbortSignal;
}

export interface TutorOutput {
  corrections: Correction[];
  goalUpdates: GoalUpdate[];
}

/** A conversation partner + feedback writer. Implement this to add a provider. */
export interface LlmProvider {
  readonly name: string;
  streamPartner(req: PartnerRequest, onDelta: (text: string) => void): Promise<{ text: string; usage: LlmUsage[] }>;
  tutor(req: TutorRequest): Promise<{ output: TutorOutput; usage: LlmUsage[] }>;
}
