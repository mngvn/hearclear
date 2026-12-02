// Domain types shared by the app and the server. Pure TypeScript, no runtime deps.

export type Lang = 'fr' | 'es';
export type AccentId = 'fr-FR' | 'fr-CA' | 'es-ES' | 'es-MX';
export type Register = 'formal' | 'informal';
export type ConversationMode = 'guided' | 'roleplay' | 'free';

export type CorrectionKind = 'pronunciation' | 'grammar' | 'vocab' | 'formality' | 'fluency';

/** One piece of feedback for a learner turn. */
export interface Correction {
  kind: CorrectionKind;
  /** What the learner said (words), e.g. "comment tu t'appelles". */
  said: string;
  /** The correct/native phrase, e.g. "Comment tu t'appelles ?". */
  target: string;
  /** IPA of what was said (pronunciation only). */
  saidIpa?: string;
  /** IPA of the target phrase (pronunciation only, or to model a vocab/grammar fix). */
  targetIpa?: string;
  /** One-line mouth/tongue tip or rule. */
  tip: string;
  /** Full short note as shown to the learner. */
  note: string;
  /** 0..1 — how much fixing this matters (meaning > accent > polish). */
  impact: number;
}

/** A phone as scored by the pronunciation engine. */
export interface PhoneScore {
  /** Expected phone, IPA. */
  target: string;
  /** Phone the learner most likely produced, IPA (equals target when correct or unknown). */
  said: string;
  /** 0..100 */
  score: number;
}

export interface WordScore {
  word: string;
  score: number;
  phones: PhoneScore[];
  /** Offsets in the turn audio, ms (if the engine provides them). */
  startMs?: number;
  endMs?: number;
}

export interface PronunciationResult {
  engine: string;
  /** 0..100 */
  overall: number;
  /** 0..100, if the engine reports it. */
  fluency?: number;
  words: WordScore[];
}

export interface WordTiming {
  word: string;
  startMs: number;
  endMs: number;
}

export interface LessonGoal {
  id: string;
  /** English description shown to the learner, e.g. "Find out her name". */
  text: string;
  /**
   * Regexes (case/accent-insensitive) matched against the learner's turns.
   * Any match marks the goal as met deterministically. The tutor LLM can also mark it.
   */
  userPatterns?: string[];
}

export interface Scenario {
  /** Where we are, in English, e.g. "A small café near Place de la République". */
  setting: string;
  /** Who the partner is, e.g. "Léa, 28, barista, friendly". */
  partner: string;
  /** The partner's role/agenda in the scene. */
  role: string;
  register: Register;
  /** The partner's first line hint (it writes its own opener in character). */
  opener?: string;
}

export interface VocabItem {
  term: string;
  gloss: string;
}

export interface Lesson {
  id: string;
  title: string;
  scenario: Scenario;
  goals: LessonGoal[];
  vocab: VocabItem[];
  phrases: string[];
}

export interface Unit {
  id: string;
  title: string;
  level: 'A1' | 'A2';
  description: string;
  lessons: Lesson[];
}

export interface Curriculum {
  lang: Lang;
  units: Unit[];
}

export interface GoalUpdate {
  goalId: string;
  met: boolean;
  evidence?: string;
}

/** What the conversation partner needs to know about the session. */
export interface SessionSpec {
  sessionId: string;
  lang: Lang;
  accent: AccentId;
  mode: ConversationMode;
  level: 'A1' | 'A2';
  lessonId?: string;
  scenario: Scenario;
  goals: LessonGoal[];
  vocab: VocabItem[];
}

export interface ChatTurn {
  speaker: 'user' | 'partner';
  text: string;
}

export interface CostBreakdown {
  llm: number;
  stt: number;
  tts: number;
  scoring: number;
  total: number;
}

export interface LatencyMarks {
  /** Silence hangover the VAD waited before ending the turn. */
  vadHangoverMs?: number;
  /** turn_end received → final transcript. */
  sttMs?: number;
  /** turn_end → first partner text token. */
  llmFirstTokenMs?: number;
  /** turn_end → first partner audio chunk sent. */
  firstAudioMs?: number;
  /** turn_end → feedback sent. */
  feedbackMs?: number;
  /** Client: turn_end sent → first audio started playing. */
  clientFirstAudioMs?: number;
}
