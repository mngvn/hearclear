// Native playback isn't implemented yet (web first).
import type { Player, PlayerCallbacks } from './types';

export function createPlayer(_cb: PlayerCallbacks = {}): Player {
  throw new Error('Audio playback is only implemented for web so far.');
}
