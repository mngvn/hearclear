import { describe, expect, it } from 'vitest';
import { LLM_PRESETS, pickModel, rankModels, STT_PRESETS } from '../../../shared/setup';
import { loadConfig } from '../config';
import { formatEnvValue, parseEnv, updateEnv, WIZARD_HEADER } from './envfile';
import { partsOf, resolveKey, savePatch, setupOriginAllowed, setupRequestAllowed } from './routes';

describe('.env editing', () => {
  const example = ['# LLM', 'ANTHROPIC_API_KEY=', '# LLM_MODEL_PARTNER=claude-opus-5-5', '', '# Network', '# PORT=8787', ''].join('\n');

  it('replaces a key in place and keeps comments and order', () => {
    // Arrange / Act
    const out = updateEnv(example, { ANTHROPIC_API_KEY: 'sk-ant-123' });

    // Assert
    expect(out.split('\n').slice(0, 3)).toEqual(['# LLM', 'ANTHROPIC_API_KEY=sk-ant-123', '# LLM_MODEL_PARTNER=claude-opus-5-5']);
    expect(out).toContain('# PORT=8787');
    expect(out).not.toContain(WIZARD_HEADER);
  });

  it('appends new keys once under the wizard header, and removes keys set to null', () => {
    const first = updateEnv(example, { LLM_PROVIDER: 'openai', LLM_BASE_URL: 'https://api.groq.com/openai/v1' });
    const second = updateEnv(first, { LLM_PROVIDER: 'mock', STT_MODEL: 'whisper-large-v3-turbo', ANTHROPIC_API_KEY: null });

    expect(second.split(WIZARD_HEADER)).toHaveLength(2);
    expect(parseEnv(second)).toMatchObject({
      LLM_PROVIDER: 'mock',
      LLM_BASE_URL: 'https://api.groq.com/openai/v1',
      STT_MODEL: 'whisper-large-v3-turbo',
    });
    expect(parseEnv(second).ANTHROPIC_API_KEY).toBeUndefined();
  });

  it('keeps Windows line endings', () => {
    expect(updateEnv('A=1\r\nB=2\r\n', { B: '3' })).toBe('A=1\r\nB=3\r\n');
  });

  it('quotes values that need it and refuses line breaks', () => {
    expect(formatEnvValue('gsk_abc-123')).toBe('gsk_abc-123');
    expect(formatEnvValue('a b#c')).toBe("'a b#c'");
    expect(parseEnv(`K=${formatEnvValue('a b#c')}`).K).toBe('a b#c');
    expect(() => formatEnvValue('x\nEVIL=1')).toThrow();
  });

  it('reads quoted values and strips trailing comments', () => {
    expect(parseEnv('A="x y"\nB=z # note\n#C=1\nexport D=4')).toEqual({ A: 'x y', B: 'z', D: '4' });
  });
});

describe('who may change the setup', () => {
  it('allows requests that are not from a web page, and the app on localhost', () => {
    expect(setupOriginAllowed(undefined, '127.0.0.1:8787')).toBe(true);
    expect(setupOriginAllowed('http://localhost:8081', '127.0.0.1:8787')).toBe(true);
  });

  it('allows the app on this machine’s tailnet name only', () => {
    const host = 'desktop-obvn0ej.taila0996d.ts.net:8443';
    expect(setupOriginAllowed('https://desktop-obvn0ej.taila0996d.ts.net', host)).toBe(true);
    expect(setupOriginAllowed('https://other-pc.taila0996d.ts.net', host)).toBe(false);
    expect(setupOriginAllowed('https://evil.tailffff.ts.net', host)).toBe(false);
    expect(setupOriginAllowed('https://example.com', host)).toBe(false);
    expect(setupOriginAllowed('https://ts.net.example.com', host)).toBe(false);
    expect(setupOriginAllowed('null', host)).toBe(false);
  });

  it('refuses a web form or no-cors request (no JSON type, no setup header)', () => {
    const app = { 'content-type': 'application/json', 'x-hearclear-setup': '1', origin: 'http://localhost:8081', host: '127.0.0.1:8787' };
    expect(setupRequestAllowed(app)).toBe(true);
    // A hidden <form enctype="text/plain"> with Referrer-Policy: no-referrer sends no Origin.
    expect(setupRequestAllowed({ 'content-type': 'text/plain', host: '127.0.0.1:8787', 'sec-fetch-site': 'cross-site' })).toBe(false);
    expect(setupRequestAllowed({ ...app, 'x-hearclear-setup': undefined })).toBe(false);
    expect(setupRequestAllowed({ ...app, origin: undefined, 'sec-fetch-site': 'cross-site' })).toBe(false);
    // curl / a script on this PC: no Origin, no Sec-Fetch headers.
    expect(setupRequestAllowed({ ...app, origin: undefined })).toBe(true);
  });
});

describe('addresses the wizard will call', () => {
  const c = loadConfig({});
  const custom = (baseUrl: string) => () => savePatch({ llm: { preset: 'custom', baseUrl, model: 'm' } }, c, {});

  it('refuses query strings, user names, link-local and unknown presets', () => {
    expect(custom('http://127.0.0.1:9000/admin?x=')).toThrow(/without/);
    expect(custom('http://user:pw@example.com/v1')).toThrow(/without/);
    expect(custom('http://169.254.169.254/latest')).toThrow(/not allowed/);
    expect(() => savePatch({ tts: { preset: 'constructor' as never } }, c, {})).toThrow(/Unknown/);
    expect(() => savePatch({ llm: { preset: '__proto__' as never, model: 'm' } }, c, {})).toThrow(/Unknown/);
  });

  it('accepts an ordinary local server', () => {
    expect(custom('http://127.0.0.1:1234/v1')().LLM_BASE_URL).toBe('http://127.0.0.1:1234/v1');
  });
});

describe('model ranking', () => {
  it('prefers the preset’s conversational models and drops speech/safety models', () => {
    const ids = ['whisper-large-v3-turbo', 'llama-guard-4-12b', 'llama-3.1-8b-instant', 'llama-3.3-70b-versatile', 'playai-tts'];
    expect(rankModels(ids, LLM_PRESETS.groq.models)).toEqual(['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']);
  });

  it('picks the newest Gemini flash and strips the models/ prefix', () => {
    const ids = [
      'models/gemini-2.5-flash',
      'models/gemini-3.5-flash',
      'models/gemini-3.5-flash-lite',
      'models/text-embedding-004',
      'models/gemini-3.5-flash-image',
    ];
    expect(pickModel(ids, LLM_PRESETS.gemini.models)).toBe('gemini-3.5-flash');
  });

  it('picks the turbo whisper for speech', () => {
    expect(pickModel(['whisper-large-v3', 'whisper-large-v3-turbo'], STT_PRESETS.groq.models)).toBe('whisper-large-v3-turbo');
  });

  it('returns undefined for an empty list', () => {
    expect(pickModel([], LLM_PRESETS.ollama.models)).toBeUndefined();
  });
});

describe('saving the setup', () => {
  const groqUrl = LLM_PRESETS.groq.baseUrl;

  it('quick setup: one Groq key for brain and ears, free voices, scoring off', () => {
    // Arrange
    const c = loadConfig({});

    // Act
    const p = savePatch(
      {
        llm: { preset: 'groq', apiKey: 'gsk_123', model: 'llama-3.3-70b-versatile' },
        stt: { preset: 'groq', model: 'whisper-large-v3-turbo' },
        tts: { preset: 'edge' },
        scoring: { preset: 'off' },
      },
      c,
      {},
    );

    // Assert
    expect(p).toMatchObject({
      LLM_PROVIDER: 'openai',
      LLM_BASE_URL: groqUrl,
      LLM_API_KEY: 'gsk_123',
      LLM_MODEL_PARTNER: 'llama-3.3-70b-versatile',
      STT_PROVIDER: 'openai',
      STT_API_KEY: 'gsk_123',
      TTS_PROVIDER: 'edge',
      PRONUNCIATION_PROVIDER: 'off',
    });
    const env = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== null)) as Record<string, string>;
    const parts = partsOf(loadConfig(env));
    expect(Object.values(parts).every((x) => x.ready && x.free)).toBe(true);
  });

  it('re-saving without typing the key keeps the stored key for the same address', () => {
    const c = loadConfig({ LLM_PROVIDER: 'openai', LLM_BASE_URL: groqUrl, LLM_API_KEY: 'gsk_old', LLM_MODEL_PARTNER: 'a' });
    expect(savePatch({ llm: { preset: 'groq', model: 'b' } }, c, {}).LLM_API_KEY).toBe('gsk_old');
  });

  it('never sends a stored key to a different address', () => {
    const c = loadConfig({ LLM_PROVIDER: 'openai', LLM_BASE_URL: groqUrl, LLM_API_KEY: 'gsk_old', LLM_MODEL_PARTNER: 'a' });
    const p = savePatch({ llm: { preset: 'custom', baseUrl: 'https://attacker.example/v1', model: 'x' } }, c, {});
    expect(p.LLM_API_KEY).toBeNull();
    expect(resolveKey('', 'https://attacker.example/v1', groqUrl, 'gsk_old')).toBe('');
  });

  it('refuses a key-less save for a provider that needs one, and bad input', () => {
    const c = loadConfig({});
    expect(() => savePatch({ llm: { preset: 'gemini', model: 'gemini-3.5-flash' } }, c, {})).toThrow(/key/);
    expect(() => savePatch({ llm: { preset: 'groq', apiKey: 'gsk 1', model: 'm' } }, c, {})).toThrow(/spaces/);
    expect(() => savePatch({ llm: { preset: 'custom', baseUrl: 'file:///etc/passwd', model: 'm' } }, c, {})).toThrow(/http/);
    expect(() => savePatch({ tts: { preset: 'azure' } }, c, {})).toThrow(/Azure/);
  });

  it('a local Ollama needs no key; the reasoning setting is recorded only where it applies', () => {
    const p = savePatch({ llm: { preset: 'ollama', model: 'gemma3:12b' } }, loadConfig({}), {});
    expect(p).toMatchObject({ LLM_BASE_URL: 'http://127.0.0.1:11434/v1', LLM_API_KEY: null, LLM_REASONING_EFFORT: null });
    const g = savePatch({ llm: { preset: 'gemini', apiKey: 'AIza1', model: 'gemini-3.5-flash' } }, loadConfig({}), {});
    expect(g.LLM_REASONING_EFFORT).toBe('low');
  });
});

describe('config', () => {
  it('prices free speech services at zero and keeps Azure priced', () => {
    expect(loadConfig({ STT_BASE_URL: 'https://x/v1', TTS_PROVIDER: 'edge', PRONUNCIATION_PROVIDER: 'off' }).prices).toEqual({
      sttPerHour: 0,
      ttsPerMillionChars: 0,
      scoringPerCall: 0,
    });
    expect(loadConfig({ AZURE_SPEECH_KEY: 'k', AZURE_SPEECH_REGION: 'eastus' }).prices.sttPerHour).toBeGreaterThan(0);
  });

  it('keeps the Anthropic-only setup working as before', () => {
    const c = loadConfig({ ANTHROPIC_API_KEY: 'sk' });
    expect(c.llm.provider).toBe('anthropic');
    expect(c.llm.partnerModel).toBe('claude-opus-5-5');
    expect(partsOf(loadConfig({})).llm.ready).toBe(false);
  });
});
