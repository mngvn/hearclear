// Pitch (F0) tracking with YIN, and contour normalisation for the "you vs native" overlay.

export interface PitchOptions {
  sampleRate: number;
  /** Hop between frames, ms. */
  hopMs?: number;
  /** Analysis window, ms. */
  windowMs?: number;
  minHz?: number;
  maxHz?: number;
  /** YIN aperiodicity threshold. */
  threshold?: number;
  /** Frames below this RMS are unvoiced. */
  minRms?: number;
}

/** F0 in Hz per hop (null = unvoiced). */
export function trackPitch(samples: Float32Array, opts: PitchOptions): Array<number | null> {
  const sr = opts.sampleRate;
  const hop = Math.round(((opts.hopMs ?? 10) / 1000) * sr);
  const win = Math.round(((opts.windowMs ?? 40) / 1000) * sr);
  const minHz = opts.minHz ?? 65;
  const maxHz = opts.maxHz ?? 450;
  const th = opts.threshold ?? 0.15;
  const minRms = opts.minRms ?? 0.01;
  const tauMin = Math.floor(sr / maxHz);
  const tauMax = Math.min(Math.floor(sr / minHz), Math.floor(win / 2));
  const d = new Float32Array(tauMax + 1);
  const out: Array<number | null> = [];

  for (let start = 0; start + win <= samples.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < win; i++) energy += samples[start + i] ** 2;
    if (Math.sqrt(energy / win) < minRms) {
      out.push(null);
      continue;
    }
    const n = win - tauMax;
    d[0] = 1;
    let running = 0;
    let found = -1;
    for (let tau = 1; tau <= tauMax; tau++) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const diff = samples[start + i] - samples[start + i + tau];
        sum += diff * diff;
      }
      running += sum;
      d[tau] = running > 0 ? (sum * tau) / running : 1;
    }
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau] < th) {
        while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++;
        found = tau;
        break;
      }
    }
    if (found < 0) {
      out.push(null);
      continue;
    }
    // Parabolic interpolation around the minimum for sub-sample accuracy.
    const a = d[found - 1] ?? d[found];
    const b = d[found];
    const c = d[found + 1] ?? d[found];
    const denom = a + c - 2 * b;
    const shift = denom !== 0 ? (a - c) / (2 * denom) : 0;
    out.push(sr / (found + shift));
  }
  return out;
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Turn raw F0 into a comparable contour: semitones relative to the speaker's median,
 * leading/trailing silence trimmed, octave jumps and single-frame blips removed,
 * resampled to `points` values (null where unvoiced).
 */
export function normalizeContour(f0: Array<number | null>, points = 100): Array<number | null> {
  const first = f0.findIndex((x) => x !== null);
  let last = f0.length - 1;
  while (last >= 0 && f0[last] === null) last--;
  if (first < 0) return new Array(points).fill(null);
  const seg = f0.slice(first, last + 1);
  const voiced = seg.filter((x): x is number => x !== null);
  const med = median(voiced);
  let st = seg.map((x) => (x === null ? null : 12 * Math.log2(x / med)));
  // Fold octave errors (|Δ| > 9 st from median) back toward the median.
  st = st.map((x) => (x === null ? null : Math.abs(x) > 9 ? x - 12 * Math.sign(x) : x));
  // Drop isolated voiced frames (likely noise).
  st = st.map((x, i) => (x !== null && st[i - 1] == null && st[i + 1] == null ? null : x));
  // 3-point median smoothing.
  const sm = st.map((x, i) => {
    if (x === null) return null;
    const win = [st[i - 1], x, st[i + 1]].filter((v): v is number => v != null);
    return median(win);
  });
  const out: Array<number | null> = [];
  for (let k = 0; k < points; k++) {
    const pos = (k / (points - 1)) * (sm.length - 1);
    const i = Math.round(pos);
    out.push(sm[i] ?? null);
  }
  return out;
}

/** Mean absolute difference in semitones over frames voiced in both contours (null if no overlap). */
export function contourDistance(a: Array<number | null>, b: Array<number | null>): number | null {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x != null && y != null) {
      sum += Math.abs(x - y);
      n++;
    }
  }
  return n ? sum / n : null;
}

/**
 * Cut the part of a turn recording that covers `phrase`, using word timings from STT.
 * Falls back to the whole recording when the words can't be located.
 */
export function cropForPhrase(
  samples: Float32Array,
  sampleRate: number,
  words: Array<{ word: string; startMs: number; endMs: number }>,
  phrase: string,
  padMs = 80,
): Float32Array {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}']+/gu, ' ')
      .trim();
  const target = new Set(norm(phrase).split(' ').filter(Boolean));
  const idx = words.map((w, i) => (target.has(norm(w.word)) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return samples;
  const start = Math.max(0, Math.floor(((words[idx[0]].startMs - padMs) / 1000) * sampleRate));
  const end = Math.min(samples.length, Math.ceil(((words[idx[idx.length - 1]].endMs + padMs) / 1000) * sampleRate));
  return end > start ? samples.slice(start, end) : samples;
}
