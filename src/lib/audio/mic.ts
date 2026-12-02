// Native microphone capture isn't implemented yet (web first). See docs/DECISIONS.md.
import type { Mic, MicOptions } from './types';

export function createMic(_opts: MicOptions): Mic {
  throw new Error('Microphone capture is only implemented for web so far.');
}
