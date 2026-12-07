// Client for the server's setup wizard routes (server/src/setup/routes.ts).
import type { SaveRequest, SetupStatus, TestRequest, TestResult } from '../../shared/setup';
import { API_URL } from './config';

async function asJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `Server answered ${res.status}`);
  return body;
}

export async function getSetup(): Promise<SetupStatus> {
  return asJson<SetupStatus>(await fetch(`${API_URL}/api/setup`));
}

/** The server only accepts changes that carry this header (it forces the browser's CORS check). */
const HEADERS = { 'Content-Type': 'application/json', 'X-HearClear-Setup': '1' };

export async function testProvider(req: TestRequest): Promise<TestResult> {
  const res = await fetch(`${API_URL}/api/setup/test`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify(req),
  });
  return asJson<TestResult>(res);
}

export async function saveSetup(req: SaveRequest): Promise<SetupStatus> {
  const res = await fetch(`${API_URL}/api/setup/save`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify(req),
  });
  return asJson<SetupStatus>(res);
}

/** True when the brain or the ears are still scripted (the app is in practice mode). */
export function needsSetup(s: SetupStatus | null): boolean {
  return !!s && (!s.parts.llm.ready || !s.parts.stt.ready);
}
