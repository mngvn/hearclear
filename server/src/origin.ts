// Which web pages may use this server.
//
// Binding to 127.0.0.1 doesn't keep web pages out: any site open in the same browser can send
// requests to localhost, and a WebSocket isn't covered by CORS at all. Without this check a
// stranger's page could hold conversations on your API keys.
import { isIP } from 'node:net';
import { setupOriginAllowed } from './setup/routes';

/** "192.168.1.5:8787" → "192.168.1.5"; "[::1]:8787" → "::1". */
const bareHost = (host: string) => host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();

/**
 * `allowed` is ALLOWED_ORIGINS. Empty (the default) means the app itself: a page on localhost, on
 * this machine's own tailnet name, or on the same IP address the request was sent to (the dev app
 * opened from a phone on the LAN). Same-*name* isn't enough there: a site can point its own DNS
 * name at your machine, but it can't have your IP address as its origin.
 *
 * No Origin means the request isn't from a web page's script (curl, a native app).
 */
export function originAllowed(origin: string | undefined, host: string | undefined, allowed: readonly string[]): boolean {
  if (allowed.includes('*')) return true;
  if (allowed.length) return !!origin && allowed.includes(origin);
  if (setupOriginAllowed(origin, host)) return true;
  try {
    const from = bareHost(new URL(origin!).hostname);
    return isIP(from) !== 0 && from === bareHost(host ?? '');
  } catch {
    return false;
  }
}
