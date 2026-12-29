import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';
import { originAllowed } from './origin';

const HOST = '127.0.0.1:8787';

describe('originAllowed', () => {
  it('by default lets in the app, not other websites', () => {
    const { allowedOrigins } = loadConfig({});
    const ok = (origin: string | undefined, host = HOST) => originAllowed(origin, host, allowedOrigins);
    expect(ok(undefined)).toBe(true);
    expect(ok('http://localhost:8081')).toBe(true);
    expect(ok('http://127.0.0.1:8090')).toBe(true);
    expect(ok('https://pc.tail1234.ts.net', 'pc.tail1234.ts.net')).toBe(true);
    expect(ok('https://evil.example')).toBe(false);
    expect(ok('http://localhost.evil.example')).toBe(false);
    expect(ok('null')).toBe(false); // sandboxed iframe, file://
    expect(ok('https://other.tail1234.ts.net', 'pc.tail1234.ts.net')).toBe(false);
  });

  it('lets in the same IP address, but not a name that merely resolves here', () => {
    expect(originAllowed('http://192.168.1.5:8081', '192.168.1.5:8787', [])).toBe(true);
    expect(originAllowed('http://192.168.1.6:8081', '192.168.1.5:8787', [])).toBe(false);
    expect(originAllowed('http://rebound.example:8787', 'rebound.example:8787', [])).toBe(false);
  });

  it('follows ALLOWED_ORIGINS when it is set', () => {
    const list = loadConfig({ ALLOWED_ORIGINS: 'https://app.example, https://b.example' }).allowedOrigins;
    expect(originAllowed('https://app.example', HOST, list)).toBe(true);
    expect(originAllowed('https://b.example', HOST, list)).toBe(true);
    expect(originAllowed('http://localhost:8081', HOST, list)).toBe(false);
    expect(originAllowed(undefined, HOST, list)).toBe(false);
    expect(originAllowed('https://evil.example', HOST, loadConfig({ ALLOWED_ORIGINS: '*' }).allowedOrigins)).toBe(true);
  });
});
