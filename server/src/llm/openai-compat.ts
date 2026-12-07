// Any OpenAI-compatible chat API: Groq, Google Gemini, Mistral, OpenRouter, Ollama, LM Studio…
// The partner reply streams over SSE; the tutor asks for a JSON object and is parsed defensively.
import type { LlmUsage } from '../../../shared/cost';
import type { ChatTurn } from '../../../shared/types';
import { parseTutorOutput } from './anthropic';
import { partnerSystemPrompt, TUTOR_SCHEMA, tutorSystemPrompt, tutorUserMessage } from './prompts';
import type { LlmProvider, PartnerRequest, TutorRequest } from './types';

export interface OpenAiCompatOptions {
  /** e.g. https://api.groq.com/openai/v1 (no trailing slash). */
  baseUrl: string;
  apiKey: string;
  partnerModel: string;
  tutorModel: string;
  /** Shown in /health and the dev overlay, e.g. "groq". */
  label: string;
  reasoningEffort?: string;
  /** $ per 1M tokens (0 for free tiers and local models). */
  priceInput?: number;
  priceOutput?: number;
  fetchImpl?: typeof fetch;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Body fields some servers reject; a 400 that names one is retried without it. */
const OPTIONAL_FIELDS = ['stream_options', 'reasoning_effort', 'response_format'] as const;

export function toChatMessages(system: string, history: ChatTurn[]): ChatMessage[] {
  const msgs: ChatMessage[] = history.map((t) => ({ role: t.speaker === 'user' ? 'user' : 'assistant', content: t.text }));
  if (!msgs.length) {
    msgs.push({ role: 'user', content: '(The learner has just arrived. Open the scene in character with one short line.)' });
  } else if (msgs[0].role === 'assistant') {
    msgs.unshift({ role: 'user', content: '(Scene starts.)' });
  }
  return [{ role: 'system', content: system }, ...msgs];
}

/**
 * Removes <think>…</think> blocks from a token stream (reasoning models that print their
 * thinking inline). Text that might be the start of a tag is held until it can be decided.
 */
export class ThinkFilter {
  private buf = '';
  private inside = false;

  push(delta: string): string {
    this.buf += delta;
    let out = '';
    for (;;) {
      if (this.inside) {
        const end = this.buf.indexOf('</think>');
        if (end < 0) {
          this.buf = this.buf.slice(-7);
          return out;
        }
        this.buf = this.buf.slice(end + 8);
        this.inside = false;
        continue;
      }
      const start = this.buf.indexOf('<think>');
      if (start >= 0) {
        out += this.buf.slice(0, start);
        this.buf = this.buf.slice(start + 7);
        this.inside = true;
        continue;
      }
      // Hold back a possible partial "<think" at the end for the next delta.
      const lt = this.buf.lastIndexOf('<');
      const keep = lt >= 0 && '<think>'.startsWith(this.buf.slice(lt)) ? this.buf.length - lt : 0;
      out += this.buf.slice(0, this.buf.length - keep);
      this.buf = this.buf.slice(this.buf.length - keep);
      return out;
    }
  }

  flush(): string {
    const rest = this.inside ? '' : this.buf;
    this.buf = '';
    return rest;
  }
}

/** Pulls the JSON object out of a reply that may be fenced or have text around it. */
export function extractJson(raw: string): string {
  const text = raw.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  return start >= 0 && end > start ? body.slice(start, end + 1) : body;
}

/** Splits an SSE byte stream into the payloads of its `data:` lines. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      if (data) yield data;
    }
  }
}

const estimateTokens = (s: string) => Math.ceil(s.length / 4);

export class OpenAiCompatProvider implements LlmProvider {
  readonly name: string;
  private fetch: typeof fetch;

  constructor(private o: OpenAiCompatOptions) {
    this.name = `${o.label}:${o.partnerModel}`;
    this.fetch = o.fetchImpl ?? fetch;
  }

  private usage(model: string, input: number, output: number): LlmUsage {
    const costUsd = (input * (this.o.priceInput ?? 0) + output * (this.o.priceOutput ?? 0)) / 1_000_000;
    return { model, inputTokens: input, outputTokens: output, costUsd };
  }

  /** POST /chat/completions; on a 400 that names an optional field, retry once without it. */
  private async post(body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
    const send = (b: Record<string, unknown>) =>
      this.fetch(`${this.o.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.o.apiKey ? { Authorization: `Bearer ${this.o.apiKey}` } : {}),
        },
        body: JSON.stringify(b),
        signal,
      });
    let res = await send(body);
    if (res.status === 400) {
      const text = await res.text();
      const named = OPTIONAL_FIELDS.filter((f) => f in body && text.includes(f));
      const drop = named.length ? named : OPTIONAL_FIELDS.filter((f) => f in body);
      if (!drop.length) throw new Error(`LLM HTTP 400: ${text.slice(0, 300)}`);
      const retry = { ...body };
      for (const f of drop) delete retry[f];
      res = await send(retry);
    }
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
    return res;
  }

  async streamPartner(req: PartnerRequest, onDelta: (text: string) => void) {
    const messages = toChatMessages(partnerSystemPrompt(req.session), req.history);
    const res = await this.post(
      {
        model: this.o.partnerModel,
        messages,
        stream: true,
        max_tokens: 400,
        temperature: 0.8,
        stream_options: { include_usage: true },
        ...(this.o.reasoningEffort ? { reasoning_effort: this.o.reasoningEffort } : {}),
      },
      req.signal,
    );
    if (!res.body) throw new Error('LLM returned no stream');
    const filter = new ThinkFilter();
    let text = '';
    let usage: { prompt_tokens?: number; completion_tokens?: number } | undefined;
    const emit = (s: string) => {
      if (!s) return;
      text += s;
      onDelta(s);
    };
    for await (const data of sseData(res.body)) {
      let ev: { choices?: Array<{ delta?: { content?: string | null } }>; usage?: typeof usage; error?: { message?: string } };
      try {
        ev = JSON.parse(data);
      } catch {
        continue;
      }
      if (ev.error) throw new Error(`LLM: ${ev.error.message ?? 'stream error'}`);
      const delta = ev.choices?.[0]?.delta?.content;
      if (delta) emit(filter.push(delta));
      if (ev.usage) usage = ev.usage;
    }
    emit(filter.flush());
    const input = usage?.prompt_tokens ?? estimateTokens(messages.map((m) => m.content).join('\n'));
    const output = usage?.completion_tokens ?? estimateTokens(text);
    return { text: text.trim(), usage: [this.usage(this.o.partnerModel, input, output)] };
  }

  async tutor(req: TutorRequest) {
    const system = `${tutorSystemPrompt(req.session)}\n\n## Output\nReply with ONLY a JSON object (no prose, no code fence) that matches this JSON Schema:\n${JSON.stringify(TUTOR_SCHEMA)}`;
    const user = tutorUserMessage(req);
    const res = await this.post(
      {
        model: this.o.tutorModel,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.2,
        max_tokens: 1500,
        response_format: { type: 'json_object' },
        ...(this.o.reasoningEffort ? { reasoning_effort: this.o.reasoningEffort } : {}),
      },
      req.signal,
    );
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    const output = parseTutorOutput(extractJson(content));
    const input = data.usage?.prompt_tokens ?? estimateTokens(system + user);
    const out = data.usage?.completion_tokens ?? estimateTokens(content);
    return { output, usage: [this.usage(this.o.tutorModel, input, out)] };
  }
}
