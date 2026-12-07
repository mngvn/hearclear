// Reading and updating server/.env without losing the user's comments or ordering.
// Pure (string in, string out); the routes do the file I/O.

const LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

function unquote(raw: string): string {
  const v = raw.trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) return v.slice(1, -1);
  // Unquoted: a " #" starts a comment.
  const hash = v.search(/\s#/);
  return (hash >= 0 ? v.slice(0, hash) : v).trim();
}

/** KEY=value pairs of a .env file (later lines win, like Node's --env-file). */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    const m = line.match(LINE);
    if (m) out[m[1]] = unquote(m[2]);
  }
  return out;
}

/** Refuses values that could break out of their line or the file. */
export function validEnvValue(v: string): boolean {
  return v.length <= 2000 && !/[\r\n\0]/.test(v);
}

/** The value as it should be written: bare when safe, quoted otherwise. */
export function formatEnvValue(v: string): string {
  if (!validEnvValue(v)) throw new Error('Invalid value');
  if (/^[A-Za-z0-9_\-.:/@+=,]*$/.test(v)) return v;
  if (!v.includes("'")) return `'${v}'`;
  if (!v.includes('"')) return `"${v}"`;
  throw new Error('Values may not contain both kinds of quote');
}

export const WIZARD_HEADER = '# --- Set by the HearClear setup wizard ---';

/**
 * Applies `patch` to a .env file: a string sets the key (replacing its active line in place),
 * null removes it. Keys not in the file are appended under one wizard header. Comments,
 * commented-out examples and the order of everything else are kept.
 */
export function updateEnv(text: string, patch: Record<string, string | null>): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.length ? text.split(/\r?\n/) : [];
  const done = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    const m = /^\s*#/.test(line) ? null : line.match(LINE);
    if (!m || !Object.hasOwn(patch, m[1])) {
      out.push(line);
      continue;
    }
    const key = m[1];
    const value = patch[key];
    if (value === null || done.has(key)) continue; // removed, or a duplicate of a key already written
    out.push(`${key}=${formatEnvValue(value)}`);
    done.add(key);
  }
  const added = Object.entries(patch).filter(([k, v]) => v !== null && !done.has(k)) as Array<[string, string]>;
  if (added.length) {
    while (out.length && out[out.length - 1].trim() === '') out.pop();
    if (!out.includes(WIZARD_HEADER)) out.push('', WIZARD_HEADER);
    for (const [k, v] of added) out.push(`${k}=${formatEnvValue(v)}`);
  }
  return out.join(eol).replace(/\s*$/, '') + eol;
}
