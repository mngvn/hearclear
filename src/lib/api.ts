import type { ScoreRequest, ScoreResponse, TtsRequest } from '../../shared/protocol';
import { API_URL } from './config';

export async function fetchTts(req: TtsRequest): Promise<{ audio: ArrayBuffer; cost: number }> {
  const res = await fetch(`${API_URL}/api/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw new Error(`TTS failed (${res.status})`);
  return { audio: await res.arrayBuffer(), cost: Number(res.headers.get('X-Cost-Usd') ?? 0) };
}

export async function scorePhrase(req: ScoreRequest): Promise<ScoreResponse> {
  const res = await fetch(`${API_URL}/api/score`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw new Error(`Scoring failed (${res.status})`);
  return (await res.json()) as ScoreResponse;
}
