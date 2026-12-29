// HearClear API proxy: holds the API keys, serves the conversation WebSocket and two REST routes.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { WebSocketServer } from 'ws';
import { ACCENTS, isAccent } from '../../shared/accents';
import { addCost, zeroCost } from '../../shared/cost';
import { pronunciationCandidates, prioritizeCorrections } from '../../shared/feedback';
import { unknownPhoneCodes } from '../../shared/ipa';
import type { ClientMessage, ProviderInfo, ScoreRequest, ScoreResponse, TtsRequest } from '../../shared/protocol';
import { ttsCost } from '../../shared/cost';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { base64ToBytes } from '../../shared/wav';
import { config, reloadConfig } from './config';
import { createLlmProvider } from './llm';
import { originAllowed } from './origin';
import { ConversationSession, errorText } from './pipeline/session';
import { handleSetup } from './setup/routes';
import { createPronunciation, createStt, createTts } from './speech';

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args);

// Rebuilt when the setup wizard saves; conversations already open keep the ones they started with.
let llm = createLlmProvider();
let stt = createStt();
let tts = createTts();
let pronunciation = createPronunciation();
let providers = providerInfo();

function providerInfo(): ProviderInfo {
  return {
    llm: llm.name,
    stt: stt.name,
    tts: tts.name,
    pronunciation: pronunciation.name,
    mock: [llm.name, stt.name, tts.name, pronunciation.name].some((n) => n === 'mock'),
  };
}

function rebuildProviders() {
  reloadConfig();
  llm = createLlmProvider();
  stt = createStt();
  tts = createTts();
  pronunciation = createPronunciation();
  providers = providerInfo();
  log('providers:', providers);
}

/** Sets the CORS headers; false for a web page that may not use this server. */
function cors(req: IncomingMessage, res: ServerResponse): boolean {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  if (!origin) return true;
  if (!originAllowed(origin, req.headers.host, config.allowedOrigins)) return false;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-HearClear-Setup');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  return true;
}

/** A request that is the caller's mistake: answered with its own status, not a 500. */
class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function readJson<T>(req: IncomingMessage, limit = 8_000_000): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new RequestError(413, 'Request too large');
    chunks.push(c as Buffer);
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'The request body is not JSON');
  }
  if (!body || typeof body !== 'object') throw new RequestError(400, 'The request body is not a JSON object');
  return body as T;
}

const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

const server = createServer(async (req, res) => {
  // Refused outright, not just left without CORS headers: those only stop the page from reading
  // the answer, and by then the request has been carried out and paid for.
  if (!cors(req, res)) {
    json(res, 403, { error: 'This website may not use the HearClear server (see ALLOWED_ORIGINS).' });
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }
  try {
    if (req.method === 'GET' && req.url === '/health') {
      json(res, 200, { ok: true, providers, unknownPhoneCodes: unknownPhoneCodes() });
      return;
    }
    if (req.method === 'POST' && req.url === '/api/tts') {
      const body = await readJson<TtsRequest>(req);
      if (!isText(body.text) || !isAccent(body.accent)) return json(res, 400, { error: 'text and a valid accent are required' });
      const text = body.text.slice(0, 400);
      const rate = Math.min(1.5, Math.max(0.5, Number(body.rate ?? 1) || 1));
      const audio = await tts.synthesize(text, body.accent, rate);
      res.writeHead(200, {
        'Content-Type': audio.mime,
        'X-Cost-Usd': String(ttsCost(text.length, config.prices)),
      });
      res.end(Buffer.from(audio.audio));
      return;
    }
    if (
      await handleSetup(req, res, {
        envPath: join(SERVER_DIR, '.env'),
        examplePath: join(SERVER_DIR, '.env.example'),
        onSaved: rebuildProviders,
        log,
      })
    ) {
      return;
    }
    if (req.method === 'POST' && req.url === '/api/score') {
      if (pronunciation.name === 'off') return json(res, 409, { error: 'Pronunciation scoring is off. Turn it on in Setup.' });
      const body = await readJson<ScoreRequest>(req);
      if (!isText(body.audio) || !isText(body.text) || !isAccent(body.accent)) {
        return json(res, 400, { error: 'audio, text and a valid accent are required' });
      }
      const result = await pronunciation.score(base64ToBytes(body.audio), body.text, body.accent);
      const out: ScoreResponse = {
        pronunciation: result,
        corrections: prioritizeCorrections(pronunciationCandidates(result, ACCENTS[body.accent].lang)),
        cost: addCost(zeroCost(), { scoring: config.prices.scoringPerCall }),
      };
      json(res, 200, out);
      return;
    }
    json(res, 404, { error: 'not found' });
  } catch (e) {
    if (e instanceof RequestError) return json(res, e.status, { error: e.message });
    log('http error', e);
    json(res, 500, { error: errorText(e) });
  }
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 2_000_000 });

server.on('upgrade', (req, socket, head) => {
  if (!req.url?.startsWith('/ws')) {
    socket.destroy();
    return;
  }
  if (!originAllowed(req.headers.origin, req.headers.host, config.allowedOrigins)) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

wss.on('connection', (ws) => {
  const session = new ConversationSession({
    llm,
    stt,
    tts,
    pronunciation,
    prices: config.prices,
    send: (m) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
    },
    log,
  });
  ws.send(JSON.stringify({ type: 'ready', providers }));
  // Without a listener, a broken frame or one over maxPayload would take the whole server down.
  // The socket closes itself afterwards.
  ws.on('error', (e) => log('socket error', errorText(e)));
  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      const buf = data as Buffer;
      const even = buf.byteLength - (buf.byteLength % 2);
      const copy = buf.buffer.slice(buf.byteOffset, buf.byteOffset + even) as ArrayBuffer;
      session.handleAudio(new Int16Array(copy));
      return;
    }
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data.toString()) as ClientMessage;
    } catch {
      return;
    }
    session.handle(msg).catch((e) => {
      log('session error', e);
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'error', message: errorText(e) }));
    });
  });
  ws.on('close', () => session.close());
});

server.listen(config.port, config.host, () => {
  log(`HearClear server on http://${config.host}:${config.port}`);
  log('providers:', providers);
  if (providers.mock) log('Some providers are mocks: open the app and go to Settings → Set up (free keys), or edit server/.env.');
});
