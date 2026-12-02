// Energy-based voice activity detection with an adaptive noise floor (ported from the original
// HearClear translator). Pure state machine: feed it per-frame levels, get turn events.

export interface VadOptions {
  frameMs: number;
  /** Silence after speech that ends the turn. */
  silenceMs: number;
  /** 0..100 — higher picks up quieter speech. */
  sensitivity: number;
  /** Consecutive voiced frames needed to start a turn. */
  onsetFrames?: number;
  /** Turns with less voiced time than this are discarded (coughs, clicks). */
  minSpeechMs?: number;
  /** Hard cap on a turn. */
  maxTurnMs?: number;
  /** Frames at the start used only to measure the room's noise floor. */
  calibrationFrames?: number;
}

export type VadEvent =
  | { type: 'start' }
  | {
      type: 'end';
      speechMs: number;
      /** Gaps between voiced bursts inside the turn (≥ 150 ms), ms. */
      pausesMs: number[];
      hangoverMs: number;
      reason: 'silence' | 'max';
    }
  | { type: 'discard' };

const MIN_PAUSE_MS = 150;

export class Vad {
  noiseFloor = -60;
  inTurn = false;
  private onsetRun = 0;
  private silenceRun = 0;
  private voicedMs = 0;
  private turnMs = 0;
  private pauses: number[] = [];
  private frames = 0;

  constructor(public opts: VadOptions) {}

  /** dB threshold currently used to call a frame "speech". */
  threshold(): number {
    const margin = 18 - (this.opts.sensitivity / 100) * 14;
    return Math.max(this.noiseFloor + margin, -62);
  }

  reset() {
    this.inTurn = false;
    this.onsetRun = 0;
    this.silenceRun = 0;
    this.voicedMs = 0;
    this.turnMs = 0;
    this.pauses = [];
  }

  /** Process one frame's level (dBFS). Returns an event when the turn state changes. */
  push(db: number): VadEvent | null {
    const { frameMs, silenceMs } = this.opts;
    const onset = this.opts.onsetFrames ?? 4;
    const minSpeech = this.opts.minSpeechMs ?? 250;
    const maxTurn = this.opts.maxTurnMs ?? 30000;

    const calibration = this.opts.calibrationFrames ?? 15;
    if (this.frames < calibration) {
      this.noiseFloor = this.frames === 0 ? db : (this.noiseFloor * this.frames + db) / (this.frames + 1);
      this.frames++;
      return null;
    }

    if (!this.inTurn) {
      // Noise floor adapts only outside speech: falls fast, rises slowly.
      this.noiseFloor =
        db < this.noiseFloor ? 0.7 * this.noiseFloor + 0.3 * db : this.noiseFloor + 0.01 * (db - this.noiseFloor);
    }
    const speech = db > this.threshold();

    if (!this.inTurn) {
      this.onsetRun = speech ? this.onsetRun + 1 : 0;
      if (this.onsetRun >= onset) {
        this.inTurn = true;
        this.voicedMs = this.onsetRun * frameMs;
        this.turnMs = this.onsetRun * frameMs;
        this.silenceRun = 0;
        this.pauses = [];
        return { type: 'start' };
      }
      return null;
    }

    this.turnMs += frameMs;
    if (speech) {
      const gap = this.silenceRun * frameMs;
      if (gap >= MIN_PAUSE_MS) this.pauses.push(gap);
      this.silenceRun = 0;
      this.voicedMs += frameMs;
    } else {
      this.silenceRun++;
    }

    const hangover = this.silenceRun * frameMs;
    const ended = hangover >= silenceMs ? 'silence' : this.turnMs >= maxTurn ? 'max' : null;
    if (!ended) return null;

    const ev: VadEvent =
      this.voicedMs < minSpeech
        ? { type: 'discard' }
        : { type: 'end', speechMs: this.voicedMs, pausesMs: [...this.pauses], hangoverMs: hangover, reason: ended };
    this.reset();
    return ev;
  }
}

/** dBFS of a frame of float samples. */
export function frameDb(frame: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
  return 10 * Math.log10(sum / frame.length + 1e-10);
}
