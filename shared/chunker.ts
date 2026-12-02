/**
 * Splits a streamed LLM reply into speakable chunks for TTS.
 * The first chunk is cut early (at a clause boundary) so audio starts sooner;
 * later chunks are whole sentences.
 */
export class SentenceChunker {
  private buf = '';
  private emitted = 0;

  constructor(
    private readonly firstMinChars = 16,
    private readonly maxChars = 160,
  ) {}

  push(delta: string): string[] {
    this.buf += delta;
    const out: string[] = [];
    for (;;) {
      const cut = this.findCut();
      if (cut < 0) break;
      const chunk = this.buf.slice(0, cut).trim();
      this.buf = this.buf.slice(cut);
      if (chunk) {
        out.push(chunk);
        this.emitted++;
      }
    }
    return out;
  }

  flush(): string[] {
    const rest = this.buf.trim();
    this.buf = '';
    if (!rest) return [];
    this.emitted++;
    return [rest];
  }

  private findCut(): number {
    const b = this.buf;
    let best = -1;
    // Sentence end: . ! ? … followed by whitespace (avoids 3.50 and "M." mid-token).
    const sentence = /[.!?…]+["»”)]?\s/g;
    let m: RegExpExecArray | null;
    while ((m = sentence.exec(b))) {
      const end = m.index + m[0].length;
      if (b.slice(0, end).trim().length >= 2 && !isAbbreviation(b, m.index)) {
        best = end;
        break;
      }
    }
    // First chunk: also allow a clause boundary, whichever comes first.
    if (this.emitted === 0) {
      const clause = /[,;:—–]\s/g;
      while ((m = clause.exec(b))) {
        const end = m.index + m[0].length;
        if (end >= this.firstMinChars) {
          if (best < 0 || end < best) best = end;
          break;
        }
      }
    }
    if (best >= 0) return best;
    if (b.length > this.maxChars) {
      const sp = b.lastIndexOf(' ', this.maxChars);
      return sp > 0 ? sp + 1 : this.maxChars;
    }
    return -1;
  }
}

const ABBREV = new Set(['m', 'mme', 'mlle', 'dr', 'sr', 'sra', 'srta', 'etc', 'p.ej', 'av', 'st']);

function isAbbreviation(b: string, dotIndex: number): boolean {
  if (b[dotIndex] !== '.') return false;
  const before = b.slice(0, dotIndex).split(/\s/).pop() ?? '';
  return ABBREV.has(before.toLowerCase());
}
