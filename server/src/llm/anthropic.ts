import Anthropic from '@anthropic-ai/sdk';
import type { LlmUsage } from '../../../shared/cost';
import type { ChatTurn, Correction } from '../../../shared/types';
import type { LlmProvider, PartnerRequest, TutorOutput, TutorRequest } from './types';
import { partnerSystemPrompt, TUTOR_SCHEMA, tutorSystemPrompt, tutorUserMessage } from './prompts';

type Effort = 'low' | 'medium' | 'high';

// Server-side refusal fallback: a rare policy decline is retried on another model
// within the same call instead of breaking the turn.
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

function toMessages(history: ChatTurn[]): Anthropic.Beta.BetaMessageParam[] {
  const msgs: Anthropic.Beta.BetaMessageParam[] = history.map((t) => ({
    role: t.speaker === 'user' ? 'user' : 'assistant',
    content: t.text,
  }));
  // The API needs a user message first; the partner often opens the scene.
  if (!msgs.length) {
    msgs.push({ role: 'user', content: '(The learner has just arrived. Open the scene in character with one short line.)' });
  } else if (msgs[0].role === 'assistant') {
    msgs.unshift({ role: 'user', content: '(Scene starts.)' });
  }
  return msgs;
}

function usageOf(m: Anthropic.Beta.BetaMessage): LlmUsage {
  return {
    model: m.model,
    inputTokens: m.usage.input_tokens,
    outputTokens: m.usage.output_tokens,
    cacheReadTokens: m.usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: m.usage.cache_creation_input_tokens ?? 0,
  };
}

export class AnthropicProvider implements LlmProvider {
  readonly name: string;
  private client = new Anthropic();

  constructor(
    private partnerModel: string,
    private tutorModel: string,
    private partnerEffort: Effort,
    private tutorEffort: Effort,
  ) {
    this.name = `anthropic:${partnerModel}`;
  }

  async streamPartner(req: PartnerRequest, onDelta: (text: string) => void) {
    const stream = this.client.beta.messages.stream(
      {
        model: this.partnerModel,
        max_tokens: 2000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        output_config: { effort: this.partnerEffort },
        system: [{ type: 'text', text: partnerSystemPrompt(req.session), cache_control: { type: 'ephemeral' } }],
        messages: toMessages(req.history),
      },
      { signal: req.signal },
    );
    let text = '';
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
        text += ev.delta.text;
        onDelta(ev.delta.text);
      }
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') throw new Error('The partner model declined this turn.');
    return { text: text.trim(), usage: [usageOf(final)] };
  }

  async tutor(req: TutorRequest) {
    const res = await this.client.beta.messages.create(
      {
        model: this.tutorModel,
        max_tokens: 4000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        output_config: {
          effort: this.tutorEffort,
          format: { type: 'json_schema', schema: TUTOR_SCHEMA as unknown as Record<string, unknown> },
        },
        system: [{ type: 'text', text: tutorSystemPrompt(req.session), cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: tutorUserMessage(req) }],
      },
      { signal: req.signal },
    );
    if (res.stop_reason === 'refusal') throw new Error('The tutor model declined this turn.');
    const textBlock = res.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text');
    const output = parseTutorOutput(textBlock?.text ?? '');
    return { output, usage: [usageOf(res)] };
  }
}

/** Defensive parse of the tutor JSON (structured outputs should guarantee shape). */
export function parseTutorOutput(raw: string): TutorOutput {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { corrections: [], goalUpdates: [] };
  }
  const obj = (data ?? {}) as { corrections?: unknown; goalUpdates?: unknown };
  const kinds = new Set(['pronunciation', 'grammar', 'vocab', 'formality', 'fluency']);
  const corrections: Correction[] = Array.isArray(obj.corrections)
    ? obj.corrections
        .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object' && kinds.has(String((c as { kind?: unknown }).kind)))
        .map((c) => ({
          kind: c.kind as Correction['kind'],
          said: String(c.said ?? ''),
          target: String(c.target ?? ''),
          saidIpa: c.saidIpa ? String(c.saidIpa) : undefined,
          targetIpa: c.targetIpa ? String(c.targetIpa) : undefined,
          tip: String(c.tip ?? ''),
          note: String(c.note ?? ''),
          impact: Number(c.impact) || 0,
        }))
    : [];
  const goalUpdates = Array.isArray(obj.goalUpdates)
    ? obj.goalUpdates
        .filter((g): g is Record<string, unknown> => !!g && typeof g === 'object')
        .map((g) => ({ goalId: String(g.goalId ?? ''), met: g.met === true, evidence: String(g.evidence ?? '') }))
    : [];
  return { corrections, goalUpdates };
}
