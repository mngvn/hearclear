import { describe, expect, it } from 'vitest';
import type { SessionSpec } from '../../../shared/types';
import { parseWhisper, stripPhantoms, WhisperApiStt } from '../speech/stt';
import { extractJson, OpenAiCompatProvider, ThinkFilter, toChatMessages } from './openai-compat';

const spec: SessionSpec = {
  sessionId: 's1',
  lang: 'fr',
  accent: 'fr-FR',
  mode: 'free',
  level: 'A1',
  scenario: { setting: 'Un café', partner: 'Léa', role: 'Chat', register: 'informal' },
  goals: [],
  vocab: [],
};

function sse(events: unknown[]): Response {
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

describe('ThinkFilter', () => {
  it('drops <think> blocks even when the tags are split across deltas', () => {
    // Arrange
    const f = new ThinkFilter();

    // Act
    const out = ['Sal', '<thi', 'nk>hmm</th', 'ink>ut ', '!', ' <b>'].map((d) => f.push(d)).join('') + f.flush();

    // Assert
    expect(out).toBe('Salut ! <b>');
  });
});

describe('extractJson', () => {
  it('finds the object inside fences or prose', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(extractJson('<think>x</think>Here: {"a":{"b":2}} done')).toBe('{"a":{"b":2}}');
  });
});

describe('toChatMessages', () => {
  it('starts with the system prompt and a user turn', () => {
    const m = toChatMessages('SYS', [{ speaker: 'partner', text: 'Salut !' }]);
    expect(m.map((x) => x.role)).toEqual(['system', 'user', 'assistant']);
  });
});

describe('OpenAiCompatProvider', () => {
  it('streams the partner reply and prices a free model at $0', async () => {
    // Arrange
    const calls: Array<{ url: string; body: Record<string, unknown>; auth?: string }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>).Authorization });
      return sse([
        { choices: [{ delta: { content: 'Bonjour' } }] },
        { choices: [{ delta: { content: ' !' } }] },
        { choices: [], usage: { prompt_tokens: 120, completion_tokens: 4 } },
      ]);
    }) as unknown as typeof fetch;
    const p = new OpenAiCompatProvider({ baseUrl: 'https://x/v1', apiKey: 'k', partnerModel: 'm', tutorModel: 'm', label: 'groq', fetchImpl });
    const deltas: string[] = [];

    // Act
    const out = await p.streamPartner({ session: spec, history: [] }, (d) => deltas.push(d));

    // Assert
    expect(out.text).toBe('Bonjour !');
    expect(deltas.join('')).toBe('Bonjour !');
    expect(out.usage[0]).toMatchObject({ inputTokens: 120, outputTokens: 4, costUsd: 0 });
    expect(calls[0]).toMatchObject({ url: 'https://x/v1/chat/completions', auth: 'Bearer k' });
    expect(calls[0].body).toMatchObject({ model: 'm', stream: true });
  });

  it('retries without an optional field the server rejects', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      bodies.push(body);
      if ('response_format' in body) return new Response('{"error":"response_format not supported"}', { status: 400 });
      return new Response(JSON.stringify({ choices: [{ message: { content: '```json\n{"corrections":[],"goalUpdates":[]}\n```' } }] }));
    }) as unknown as typeof fetch;
    const p = new OpenAiCompatProvider({ baseUrl: 'https://x/v1', apiKey: '', partnerModel: 'm', tutorModel: 't', label: 'ollama', fetchImpl });

    const out = await p.tutor({ session: spec, history: [], utterance: 'Bonjour', pronunciation: [], pendingGoals: [] });

    expect(out.output).toEqual({ corrections: [], goalUpdates: [] });
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).not.toHaveProperty('response_format');
    expect(bodies[1].model).toBe('t');
  });

  it('turns an HTTP error into a readable message', async () => {
    const fetchImpl = (async () => new Response('rate limited', { status: 429 })) as unknown as typeof fetch;
    const p = new OpenAiCompatProvider({ baseUrl: 'https://x/v1', apiKey: 'k', partnerModel: 'm', tutorModel: 'm', label: 'groq', fetchImpl });
    await expect(p.streamPartner({ session: spec, history: [] }, () => {})).rejects.toThrow(/429/);
  });
});

describe('Whisper speech recognition', () => {
  it('treats Whisper’s subtitle-credit hallucinations as silence', () => {
    expect(stripPhantoms('Sous-titres réalisés par la communauté d’Amara.org')).toBe('');
    expect(stripPhantoms('Je voudrais un café. Merci d’avoir regardé !')).toContain('Je voudrais un café.');
    expect(parseWhisper({ text: 'Bonjour', segments: [{ no_speech_prob: 0.9 }] }).text).toBe('');
  });

  it('keeps words with timings', () => {
    const r = parseWhisper({
      text: ' Bonjour Léa',
      words: [
        { word: 'Bonjour', start: 0.1, end: 0.5 },
        { word: 'Léa', start: 0.6, end: 0.9 },
      ],
    });
    expect(r.text).toBe('Bonjour Léa');
    expect(r.words[1]).toMatchObject({ startMs: 600, endMs: 900 });
  });

  it('sends one WAV per turn with the language, and skips clicks', async () => {
    // Arrange
    const forms: FormData[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      forms.push(init.body as FormData);
      return new Response(JSON.stringify({ text: 'Bonjour', segments: [{ no_speech_prob: 0.01 }] }));
    }) as unknown as typeof fetch;
    const stt = new WhisperApiStt('https://x/v1', 'k', 'whisper-large-v3-turbo', 'groq', fetchImpl);

    // Act
    const click = stt.start('fr-CA');
    click.write(new Int16Array(800));
    const empty = await click.finish();
    const turn = stt.start('fr-CA');
    for (let i = 0; i < 10; i++) turn.write(new Int16Array(1600).fill(500));
    const said = await turn.finish();

    // Assert
    expect(empty.text).toBe('');
    expect(said.text).toBe('Bonjour');
    expect(forms).toHaveLength(1);
    expect(forms[0].get('language')).toBe('fr');
    expect(forms[0].get('model')).toBe('whisper-large-v3-turbo');
  });
});
