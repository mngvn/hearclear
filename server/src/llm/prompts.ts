// Renders the version-controlled prompt templates in server/prompts/*.md.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCENTS, LANG_LABEL } from '../../../shared/accents';
import type { Correction, LessonGoal, SessionSpec } from '../../../shared/types';

const PROMPT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../prompts');
const cache = new Map<string, string>();

function template(name: string): string {
  let t = cache.get(name);
  if (!t) {
    t = readFileSync(join(PROMPT_DIR, `${name}.md`), 'utf8');
    cache.set(name, t);
  }
  return t;
}

export function fill(t: string, vars: Record<string, string>): string {
  return t.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? '');
}

function registerRule(s: SessionSpec): string {
  const fr = s.lang === 'fr';
  return s.scenario.register === 'formal'
    ? `formal — use ${fr ? '« vous »' : '« usted »'} with each other`
    : `informal — use ${fr ? '« tu »' : '« tú »'} with each other`;
}

function baseVars(s: SessionSpec): Record<string, string> {
  const accent = ACCENTS[s.accent];
  return {
    language: LANG_LABEL[s.lang],
    accent: accent.label,
    regional_notes: accent.regionalNotes,
    level: s.level,
    setting: s.scenario.setting,
    partner: s.scenario.partner,
    role: s.scenario.role,
    register_rule: registerRule(s),
  };
}

export function partnerSystemPrompt(s: SessionSpec): string {
  const goals = s.goals.length
    ? `- The learner is practising these mini-goals. Make them achievable — create natural openings — but let the learner do the work; don't volunteer the information before they ask:\n${s.goals
        .map((g) => `  - ${g.text}`)
        .join('\n')}\n`
    : '';
  const vocab = s.vocab.length
    ? `\nWords and phrases from this lesson you can use naturally: ${s.vocab.map((v) => v.term).join(', ')}.`
    : '';
  const opener = s.scenario.opener ? `- Suggested way to open the scene: ${s.scenario.opener}\n` : '';
  return fill(template('partner'), {
    ...baseVars(s),
    goals_block: goals + opener,
    vocab_block: vocab,
  });
}

export function tutorSystemPrompt(s: SessionSpec): string {
  return fill(template('tutor'), baseVars(s));
}

export function tutorUserMessage(args: {
  history: { speaker: string; text: string }[];
  utterance: string;
  pronunciation: Correction[];
  fluency?: Correction;
  pendingGoals: LessonGoal[];
}): string {
  const convo = args.history
    .slice(-8, -1)
    .map((t) => `${t.speaker === 'user' ? 'Learner' : 'Partner'}: ${t.text}`)
    .join('\n');
  const pron = args.pronunciation.slice(0, 4).map((c) => ({
    said: c.said,
    saidIpa: c.saidIpa,
    targetIpa: c.targetIpa,
    tip: c.tip,
    impact: Number(c.impact.toFixed(2)),
  }));
  return [
    `Conversation so far:\n${convo || '(none)'}`,
    `Learner turn to review (speech-to-text):\n« ${args.utterance} »`,
    `Pronunciation engine candidates (JSON): ${JSON.stringify(pron)}`,
    `Fluency candidate: ${args.fluency ? JSON.stringify({ note: args.fluency.note, impact: args.fluency.impact }) : 'none'}`,
    `Pending goals (JSON): ${JSON.stringify(args.pendingGoals.map((g) => ({ goalId: g.id, goal: g.text })))}`,
  ].join('\n\n');
}

/** JSON schema for the tutor's structured output. */
export const TUTOR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['corrections', 'goalUpdates'],
  properties: {
    corrections: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'said', 'target', 'saidIpa', 'targetIpa', 'tip', 'note', 'impact'],
        properties: {
          kind: { type: 'string', enum: ['pronunciation', 'grammar', 'vocab', 'formality', 'fluency'] },
          said: { type: 'string' },
          target: { type: 'string' },
          saidIpa: { type: 'string' },
          targetIpa: { type: 'string' },
          tip: { type: 'string' },
          note: { type: 'string' },
          impact: { type: 'number' },
        },
      },
    },
    goalUpdates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['goalId', 'met', 'evidence'],
        properties: {
          goalId: { type: 'string' },
          met: { type: 'boolean' },
          evidence: { type: 'string' },
        },
      },
    },
  },
} as const;
