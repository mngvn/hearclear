import type { VadEvent } from '../../../shared/vad';

export interface MicOptions {
  silenceMs: number;
  sensitivity: number;
  /** 16 kHz PCM16 frames while a turn is active (pre-roll included). */
  onAudio: (pcm: Int16Array) => void;
  onTurnStart: () => void;
  /** samples = the whole turn at 16 kHz (for pitch/retry). */
  onTurnEnd: (ev: Extract<VadEvent, { type: 'end' }>, samples: Float32Array) => void;
  onDiscard?: () => void;
  /** 0..1 input level, ~30 fps. */
  onLevel?: (level: number) => void;
}

export interface Mic {
  start(): Promise<void>;
  stop(): void;
  /** While muted (partner speaking) input is ignored and any partial turn is dropped. */
  setMuted(muted: boolean): void;
  update(opts: Partial<Pick<MicOptions, 'silenceMs' | 'sensitivity'>>): void;
  readonly running: boolean;
}

export interface PlayerCallbacks {
  /** First chunk of a reply started playing. */
  onStart?: (key: string) => void;
  /** Everything queued has finished playing. */
  onIdle?: () => void;
}

export interface Player {
  /** Resume audio output (call from a user gesture). */
  unlock(): Promise<void>;
  /** Queue an encoded audio chunk (mp3/wav, base64) under a key (turn id); played in order. */
  enqueue(key: string, base64: string): void;
  /** Play a standalone clip (e.g. native audio of a correction). Returns decoded samples for pitch. */
  playClip(bytes: ArrayBuffer): Promise<{ samples: Float32Array; sampleRate: number }>;
  decode(bytes: ArrayBuffer): Promise<{ samples: Float32Array; sampleRate: number }>;
  /** Play raw 16 kHz samples (the learner's own recording). */
  playSamples(samples: Float32Array, sampleRate: number): Promise<void>;
  stop(): void;
  /** True while reply chunks are decoding, scheduled or playing. */
  readonly playing: boolean;
}
