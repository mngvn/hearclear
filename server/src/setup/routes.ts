// The in-app setup wizard's API: what is configured, test a key / list models, save to server/.env.
//
// Safety:
// - Keys are written to server/.env and never sent back (status says only whether one is stored).
// - Changes are accepted only from the app itself: a browser request must come from localhost or
//   from this machine's own tailnet (*.<tailnet>.ts.net); other websites can't make them.
// - A stored key is only ever re-sent to the address it was saved for. Changing a provider's
//   address without typing the key again clears it, so a key can't be redirected elsewhere.
// - SETUP_WIZARD=off makes all of this read-only.
import { readFile, rename, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  LLM_PRESETS,
  rankModels,
  SCORING_OPTIONS,
  STT_PRESETS,
  TTS_OPTIONS,
  type LlmPresetId,
  type SaveRequest,
  type SetupStatus,
  type SttPresetId,
  type TestRequest,
  type TestResult,
} from '../../../shared/setup';
import { encodeWav } from '../../../shared/wav';
import { config, type Config } from '../config';
import { parseEnv, updateEnv, validEnvValue } from './envfile';

export interface SetupDeps {
  /** Absolute path of server/.env. */
  envPath: string;
  /** server/.env.example, copied when .env doesn't exist yet. */
  examplePath: string;
  /** Rebuild the providers from the reloaded config. */
  onSaved: () => void;
  fetchImpl?: typeof fetch;
  log?: (...args: unknown[]) => void;
}

export class SetupError extends Error {}

// ---------- Who may change the setup ----------

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Sent by the app on every change. A custom header makes a browser ask first (a CORS preflight),
 * and a preflighted request always carries its Origin — so a web page can't hide where it's from. */
export const SETUP_HEADER = 'x-hearclear-setup';

/** "pc.tail1234.ts.net:8443" → "pc.tail1234.ts.net" if it is a tailnet name, else null. */
function tailnetHost(hostname: string): string | null {
  const h = hostname.toLowerCase().replace(/:\d+$/, '');
  const parts = h.split('.');
  return parts.length >= 4 && parts.at(-2) === 'ts' && parts.at(-1) === 'net' ? h : null;
}

/**
 * Allowed: no Origin (not a web page: curl or a script — only possible because SETUP_HEADER
 * already forced browsers to send one), the app on localhost, or the app on THIS machine's own
 * tailnet name (the same name the request was sent to; other tailnet devices are not trusted).
 */
export function setupOriginAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  let o: URL;
  try {
    o = new URL(origin);
  } catch {
    return false;
  }
  if (LOCAL_HOSTS.has(o.hostname)) return true;
  const mine = tailnetHost(host ?? '');
  return !!mine && o.protocol === 'https:' && o.hostname.toLowerCase() === mine;
}

/** A change request must be JSON, carry SETUP_HEADER, and not be a cross-site browser request. */
export function setupRequestAllowed(headers: IncomingMessage['headers']): boolean {
  const type = String(headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json' || headers[SETUP_HEADER] !== '1') return false;
  const origin = headers.origin;
  if (headers['sec-fetch-site'] === 'cross-site' && !origin) return false;
  return setupOriginAllowed(origin, headers.host);
}

// ---------- Status ----------

async function ollamaStatus(f: typeof fetch): Promise<SetupStatus['ollama']> {
  try {
    const res = await f('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(800) });
    if (!res.ok) return { running: false, models: [] };
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    const names = (data.models ?? []).map((m) => String(m.name ?? '')).filter(Boolean);
    return { running: true, models: rankModels(names, LLM_PRESETS.ollama.models) };
  } catch {
    return { running: false, models: [] };
  }
}

export function partsOf(c: Config): SetupStatus['parts'] {
  const llmPreset = LLM_PRESETS[c.llm.preset];
  const sttPreset = STT_PRESETS[c.stt.preset];
  const llmMock = c.llm.provider === 'mock' || (c.llm.provider === 'openai' && (!c.llm.baseUrl || !c.llm.partnerModel));
  return {
    llm: llmMock
      ? { provider: 'mock', label: 'Practice mode (scripted replies)', ready: false, free: true }
      : c.llm.provider === 'anthropic'
        ? { provider: 'anthropic', label: `Claude · ${c.llm.partnerModel}`, ready: true, free: false }
        : {
            provider: c.llm.preset,
            label: `${llmPreset.label} · ${c.llm.partnerModel}`,
            ready: true,
            free: llmPreset.free || c.llm.priceInput + c.llm.priceOutput === 0,
          },
    stt:
      c.stt.provider === 'azure'
        ? { provider: 'azure', label: 'Azure Speech', ready: true, free: true }
        : c.stt.provider === 'openai' && c.stt.baseUrl
          ? { provider: c.stt.preset, label: `${sttPreset.label} · ${c.stt.model}`, ready: true, free: sttPreset.free || c.prices.sttPerHour === 0 }
          : { provider: 'mock', label: 'Practice mode (scripted lines)', ready: false, free: true },
    tts: { provider: c.tts.provider, label: TTS_OPTIONS[c.tts.provider].label, ready: c.tts.provider !== 'mock', free: true },
    scoring: {
      provider: c.pronunciation.provider,
      label: SCORING_OPTIONS[c.pronunciation.provider].label,
      ready: c.pronunciation.provider !== 'mock',
      free: c.pronunciation.provider !== 'speechace',
    },
  };
}

export async function setupStatus(c: Config, f: typeof fetch = fetch): Promise<SetupStatus> {
  return {
    parts: partsOf(c),
    keys: {
      llm: !!(c.llm.provider === 'anthropic' ? process.env.ANTHROPIC_API_KEY : c.llm.apiKey),
      stt: !!c.stt.apiKey,
      azure: !!(c.azure.key && c.azure.region),
      speechace: !!c.pronunciation.speechaceKey,
    },
    ollama: await ollamaStatus(f),
    locked: c.setupLocked,
  };
}

// ---------- Testing a provider ----------

function cleanBaseUrl(raw: string | undefined): string {
  const v = (raw ?? '').trim().replace(/\/+$/, '');
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    throw new SetupError('Enter the server address, e.g. http://127.0.0.1:1234/v1');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new SetupError('The address must start with http:// or https://');
  // No query/fragment (they would swallow the /models path), no user:password@, no link-local
  // or cloud-metadata addresses.
  if (u.search || u.hash || v.includes('?') || v.includes('#') || u.username || u.password) {
    throw new SetupError('Enter just the server address, without ?, # or a user name.');
  }
  if (/^(169\.254\.|\[fe80:)/i.test(u.hostname) || u.hostname === 'metadata.google.internal') {
    throw new SetupError('That address is not allowed.');
  }
  return v;
}

/** Own keys only: a request naming "constructor" or "__proto__" is just unknown. */
function own<T extends object>(table: T, key: unknown): key is keyof T {
  return typeof key === 'string' && Object.hasOwn(table, key);
}

/** The key to use: the one typed now, else the stored one if it was stored for this same address. */
export function resolveKey(typed: string | undefined, baseUrl: string, storedUrl: string, storedKey: string): string {
  const t = (typed ?? '').trim();
  if (t) {
    if (!validEnvValue(t) || /\s/.test(t)) throw new SetupError('That key has spaces or line breaks in it. Copy it again.');
    return t;
  }
  return baseUrl === storedUrl ? storedKey : '';
}

/** A short reason for a failed call. The remote body is never echoed (it could be anything). */
function httpProblem(status: number, _body: string, host: string): string {
  if (status === 401 || status === 403) return `${host} refused the key (${status}). Copy the whole key again.`;
  if (status === 404) return `${host} doesn't have that model or address (404).`;
  if (status === 429) return `${host} says too many requests (429). Wait a minute and try again.`;
  if (status === 400) return `${host} rejected the request (400). The model name may be wrong.`;
  return `${host} answered with an error (${status}). Try again in a minute.`;
}

async function getJson(f: typeof fetch, url: string, headers: Record<string, string>, timeoutMs = 10000): Promise<unknown> {
  const host = new URL(url).host;
  let res: Response;
  try {
    res = await f(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new SetupError(`Couldn't reach ${host}. Check the address and that it's running.`);
  }
  if (!res.ok) throw new SetupError(httpProblem(res.status, '', host));
  try {
    return await res.json();
  } catch {
    throw new SetupError(`${host} didn't answer like an OpenAI-compatible server.`);
  }
}

const bearer = (key: string): Record<string, string> => (key ? { Authorization: `Bearer ${key}` } : {});

function listIds(data: unknown): string[] {
  const d = data as { data?: Array<{ id?: string }>; models?: Array<{ name?: string; id?: string }> };
  return [...(d.data ?? []).map((m) => m.id), ...(d.models ?? []).map((m) => m.id ?? m.name)].filter((x): x is string => !!x);
}

async function testLlm(r: TestRequest, f: typeof fetch): Promise<TestResult> {
  if (!own(LLM_PRESETS, r.preset)) throw new SetupError('Unknown provider');
  const preset = LLM_PRESETS[r.preset as LlmPresetId];

  if (preset.id === 'anthropic') {
    const key = resolveKey(r.apiKey, 'anthropic', config.llm.provider === 'anthropic' ? 'anthropic' : '', process.env.ANTHROPIC_API_KEY ?? '');
    if (!key) throw new SetupError('Paste your Anthropic key first.');
    const t0 = Date.now();
    const data = await getJson(f, 'https://api.anthropic.com/v1/models?limit=100', { 'x-api-key': key, 'anthropic-version': '2023-06-01' });
    const models = rankModels(listIds(data), preset.models);
    const ms = Date.now() - t0;
    return { ok: true, message: `Key works (${ms} ms).`, models, suggested: r.model || models[0], ms };
  }

  const baseUrl = preset.baseUrl || cleanBaseUrl(r.baseUrl);
  const key = resolveKey(r.apiKey, baseUrl, config.llm.baseUrl, config.llm.apiKey);
  if (preset.needsKey && !key) throw new SetupError(`Paste your ${preset.label} key first.`);
  const models = rankModels(listIds(await getJson(f, `${baseUrl}/models`, bearer(key))), preset.models);
  const model = r.model || models[0];
  if (!model) {
    const hint = preset.id === 'ollama' ? ' Run "ollama pull gemma3:12b" on the PC first.' : '';
    throw new SetupError(`No chat models found there.${hint}`);
  }

  // One tiny real request, so a key that lists models but can't chat (or a model that won't
  // load) is caught now rather than in the first conversation.
  const t0 = Date.now();
  let res: Response;
  try {
    res = await f(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...bearer(key) },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Réponds par un seul mot : bonjour.' }],
        max_tokens: 30,
        ...(preset.reasoningEffort ? { reasoning_effort: preset.reasoningEffort } : {}),
      }),
      signal: AbortSignal.timeout(preset.id === 'ollama' ? 120000 : 30000),
    });
  } catch {
    throw new SetupError(`${model} didn't answer in time.`);
  }
  if (!res.ok) throw new SetupError(httpProblem(res.status, await res.text().catch(() => ''), new URL(baseUrl).host));
  const ms = Date.now() - t0;
  const slow = ms > 4000 && preset.id === 'ollama' ? ' (the first reply loads the model; later ones are quicker)' : '';
  return { ok: true, message: `${model} answered in ${(ms / 1000).toFixed(1)} s${slow}.`, models, suggested: model, ms };
}

/** 0.6 s of very quiet noise: a real transcription request that costs next to nothing. */
function probeWav(): Uint8Array {
  const pcm = new Int16Array(9600);
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.round((Math.random() - 0.5) * 40);
  return encodeWav(pcm);
}

async function testStt(r: TestRequest, f: typeof fetch): Promise<TestResult> {
  if (r.preset === 'azure') {
    const region = (r.region ?? config.azure.region).trim().toLowerCase();
    if (!/^[a-z0-9]+$/.test(region)) throw new SetupError('Enter the Azure region, e.g. eastus.');
    const key = (r.apiKey ?? '').trim() || (region === config.azure.region ? config.azure.key : '');
    if (!key) throw new SetupError('Paste your Azure Speech key first.');
    const t0 = Date.now();
    const res = await f(`https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': key },
      signal: AbortSignal.timeout(10000),
    }).catch(() => {
      throw new SetupError(`Couldn't reach Azure in region "${region}".`);
    });
    if (!res.ok) throw new SetupError(httpProblem(res.status, '', 'Azure'));
    const ms = Date.now() - t0;
    return { ok: true, message: `Azure key works (${ms} ms).`, models: [], ms };
  }

  if (!own(STT_PRESETS, r.preset)) throw new SetupError('Unknown provider');
  const preset = STT_PRESETS[r.preset as SttPresetId];
  const baseUrl = preset.baseUrl || cleanBaseUrl(r.baseUrl);
  // A Groq key stored for the brain also works for the ears.
  const sameAsLlm = baseUrl === config.llm.baseUrl ? config.llm.apiKey : '';
  const key = resolveKey(r.apiKey, baseUrl, config.stt.baseUrl, config.stt.apiKey) || sameAsLlm;
  if (preset.needsKey && !key) throw new SetupError(`Paste your ${preset.label} key first.`);

  let models: string[] = [];
  try {
    const ids = listIds(await getJson(f, `${baseUrl}/models`, bearer(key)));
    models = rankModels(ids.filter((id) => /whisper|transcri|speech|stt/i.test(id)), preset.models);
  } catch (e) {
    if (preset.id !== 'custom') throw e; // some local servers have no /models
  }
  const model = r.model || models[0] || 'whisper-1';
  const form = new FormData();
  form.set('file', new Blob([probeWav() as BlobPart], { type: 'audio/wav' }), 'probe.wav');
  form.set('model', model);
  form.set('language', 'fr');
  const t0 = Date.now();
  const res = await f(`${baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: bearer(key),
    body: form,
    signal: AbortSignal.timeout(30000),
  }).catch(() => {
    throw new SetupError(`Couldn't reach ${new URL(baseUrl).host}.`);
  });
  if (!res.ok) throw new SetupError(httpProblem(res.status, await res.text().catch(() => ''), new URL(baseUrl).host));
  const ms = Date.now() - t0;
  return { ok: true, message: `${model} transcribed a test clip in ${(ms / 1000).toFixed(1)} s.`, models, suggested: model, ms };
}

// ---------- Saving ----------

/** The .env changes a save request makes, checked against what is stored now. */
export function savePatch(
  s: SaveRequest,
  c: Config,
  env: Record<string, string | undefined> = process.env,
): Record<string, string | null> {
  const p: Record<string, string | null> = {};
  const model = (m: string | undefined, what: string) => {
    const v = (m ?? '').trim();
    if (!v || !validEnvValue(v) || /\s/.test(v)) throw new SetupError(`Choose a ${what} model.`);
    return v;
  };
  let llmKey = '';
  let llmUrl = '';

  if (s.llm) {
    if (!own(LLM_PRESETS, s.llm.preset)) throw new SetupError('Unknown brain provider');
    const preset = LLM_PRESETS[s.llm.preset];
    const partner = model(s.llm.model, 'conversation');
    const tutor = s.llm.tutorModel ? model(s.llm.tutorModel, 'tutor') : partner;
    if (preset.id === 'anthropic') {
      const key = resolveKey(s.llm.apiKey, 'anthropic', c.llm.provider === 'anthropic' ? 'anthropic' : '', env.ANTHROPIC_API_KEY ?? '');
      if (!key) throw new SetupError('Paste your Anthropic key.');
      Object.assign(p, {
        LLM_PROVIDER: 'anthropic',
        LLM_PRESET: 'anthropic',
        ANTHROPIC_API_KEY: key,
        LLM_MODEL_PARTNER: partner,
        LLM_MODEL_TUTOR: tutor,
        LLM_REASONING_EFFORT: null,
      });
    } else {
      const baseUrl = preset.baseUrl || cleanBaseUrl(s.llm.baseUrl);
      const key = resolveKey(s.llm.apiKey, baseUrl, c.llm.baseUrl, c.llm.apiKey);
      if (preset.needsKey && !key) throw new SetupError(`Paste your ${preset.label} key.`);
      Object.assign(p, {
        LLM_PROVIDER: 'openai',
        LLM_PRESET: preset.id,
        LLM_BASE_URL: baseUrl,
        LLM_API_KEY: key || null,
        LLM_MODEL_PARTNER: partner,
        LLM_MODEL_TUTOR: tutor,
        LLM_REASONING_EFFORT: preset.reasoningEffort ?? null,
      });
      llmKey = key;
      llmUrl = baseUrl;
    }
  }

  if (s.azure) {
    const region = s.azure.region.trim().toLowerCase();
    if (!/^[a-z0-9]+$/.test(region)) throw new SetupError('Enter the Azure region, e.g. eastus.');
    const key = (s.azure.key ?? '').trim() || (region === c.azure.region ? c.azure.key : '');
    if (!key || !validEnvValue(key) || /\s/.test(key)) throw new SetupError('Paste your Azure Speech key.');
    Object.assign(p, { AZURE_SPEECH_KEY: key, AZURE_SPEECH_REGION: region });
  }
  const azureReady = !!((p.AZURE_SPEECH_KEY ?? c.azure.key) && (p.AZURE_SPEECH_REGION ?? c.azure.region));

  if (s.stt) {
    if (s.stt.preset === 'azure') {
      if (!azureReady) throw new SetupError('Add your Azure Speech key and region first.');
      p.STT_PROVIDER = 'azure';
      p.STT_PRESET = 'azure';
    } else {
      if (!own(STT_PRESETS, s.stt.preset)) throw new SetupError('Unknown speech recognition provider');
      const preset = STT_PRESETS[s.stt.preset];
      const baseUrl = preset.baseUrl || cleanBaseUrl(s.stt.baseUrl);
      // A key typed for the brain at the same address (one Groq key for both) is reused.
      const key =
        resolveKey(s.stt.apiKey, baseUrl, c.stt.baseUrl, c.stt.apiKey) ||
        (baseUrl === llmUrl ? llmKey : '') ||
        (baseUrl === c.llm.baseUrl ? c.llm.apiKey : '');
      if (preset.needsKey && !key) throw new SetupError(`Paste your ${preset.label} key.`);
      Object.assign(p, {
        STT_PROVIDER: 'openai',
        STT_PRESET: preset.id,
        STT_BASE_URL: baseUrl,
        STT_API_KEY: key || null,
        STT_MODEL: model(s.stt.model || 'whisper-large-v3-turbo', 'speech'),
      });
    }
  }

  if (s.tts) {
    if (!own(TTS_OPTIONS, s.tts.preset)) throw new SetupError('Unknown voice option');
    if (s.tts.preset === 'azure' && !azureReady) throw new SetupError('Add your Azure Speech key and region first.');
    p.TTS_PROVIDER = s.tts.preset;
  }

  if (s.scoring) {
    if (!own(SCORING_OPTIONS, s.scoring.preset)) throw new SetupError('Unknown pronunciation option');
    if (s.scoring.preset === 'speechace') {
      const key = (s.scoring.apiKey ?? '').trim() || c.pronunciation.speechaceKey;
      if (!key || !validEnvValue(key) || /\s/.test(key)) throw new SetupError('Paste your Speechace key.');
      p.SPEECHACE_API_KEY = key;
    }
    p.PRONUNCIATION_PROVIDER = s.scoring.preset;
  }
  return p;
}

async function writeEnv(deps: SetupDeps, patch: Record<string, string | null>) {
  let text: string;
  try {
    text = await readFile(deps.envPath, 'utf8');
  } catch {
    text = await readFile(deps.examplePath, 'utf8').catch(() => '');
  }
  const next = updateEnv(text, patch);
  const tmp = `${deps.envPath}.tmp`;
  await writeFile(tmp, next, { encoding: 'utf8', mode: 0o600 });
  await rename(tmp, deps.envPath);
  // Apply to this process too: Node read .env only at start.
  const now = parseEnv(next);
  for (const k of Object.keys(patch)) {
    if (now[k] === undefined) delete process.env[k];
    else process.env[k] = now[k];
  }
}

// ---------- HTTP ----------

async function readBody<T>(req: IncomingMessage, limit = 64_000): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new SetupError('Request too large');
    chunks.push(c as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as T;
  } catch {
    throw new SetupError('Bad JSON');
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

/** One provider test at a time (a local model's test can take a minute). */
let testing = false;

/** Handles /api/setup*; returns false for any other URL. */
export async function handleSetup(req: IncomingMessage, res: ServerResponse, deps: SetupDeps): Promise<boolean> {
  const url = (req.url ?? '').split('?')[0];
  if (!url.startsWith('/api/setup')) return false;
  const f = deps.fetchImpl ?? fetch;
  try {
    if (req.method === 'GET' && url === '/api/setup') {
      send(res, 200, await setupStatus(config, f));
      return true;
    }
    if (req.method !== 'POST' || (url !== '/api/setup/test' && url !== '/api/setup/save')) {
      send(res, 404, { error: 'not found' });
      return true;
    }
    if (!setupRequestAllowed(req.headers)) {
      send(res, 403, { error: 'Setup can only be changed from the HearClear app itself.' });
      return true;
    }
    if (url === '/api/setup/test') {
      const body = await readBody<TestRequest>(req);
      if (testing) throw new SetupError('Another test is still running. Try again in a moment.');
      testing = true;
      try {
        send(res, 200, body.part === 'stt' ? await testStt(body, f) : await testLlm(body, f));
      } finally {
        testing = false;
      }
      return true;
    }
    if (config.setupLocked) {
      send(res, 403, { error: 'Setup is locked on the server (SETUP_WIZARD=off).' });
      return true;
    }
    const patch = savePatch(await readBody<SaveRequest>(req), config);
    await writeEnv(deps, patch);
    deps.onSaved();
    const shown = Object.keys(patch)
      .filter((k) => !/KEY/.test(k))
      .map((k) => `${k}=${patch[k] ?? '(removed)'}`);
    deps.log?.('setup saved:', shown.join(' '));
    send(res, 200, await setupStatus(config, f));
    return true;
  } catch (e) {
    if (e instanceof SetupError) {
      // A failed test is an answer, not a server error: the wizard shows the message.
      if (url === '/api/setup/test') send(res, 200, { ok: false, message: e.message, models: [] } satisfies TestResult);
      else send(res, 400, { error: e.message });
    } else {
      deps.log?.('setup error', e);
      send(res, 500, { error: e instanceof Error ? e.message : String(e) });
    }
    return true;
  }
}
