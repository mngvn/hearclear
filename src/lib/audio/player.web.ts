// Gapless playback of streamed reply chunks + one-off clips, via Web Audio.
import { base64ToBytes } from '../../../shared/wav';
import type { Player, PlayerCallbacks } from './types';

export function createPlayer(cb: PlayerCallbacks = {}): Player {
  let ctx: AudioContext | null = null;
  let nextStart = 0;
  let active = 0;
  /** Chunks enqueued but not finished (decoding, scheduled or playing). */
  let queued = 0;
  let decodeChain: Promise<void> = Promise.resolve();
  const started = new Set<string>();
  const sources = new Set<AudioBufferSourceNode>();

  const audio = () => (ctx ??= new AudioContext());

  const decode = async (bytes: ArrayBuffer) => {
    const buf = await audio().decodeAudioData(bytes.slice(0));
    return { buffer: buf, samples: buf.getChannelData(0).slice(), sampleRate: buf.sampleRate };
  };

  const play = (buffer: AudioBuffer, key?: string) =>
    new Promise<void>((resolve) => {
      const c = audio();
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.connect(c.destination);
      const at = Math.max(c.currentTime + 0.02, nextStart);
      nextStart = at + buffer.duration;
      active++;
      sources.add(src);
      if (key && !started.has(key)) {
        started.add(key);
        const delay = Math.max(0, (at - c.currentTime) * 1000);
        setTimeout(() => cb.onStart?.(key), delay);
      }
      src.onended = () => {
        sources.delete(src);
        active--;
        resolve();
        if (key) queued--;
        if (active === 0 && queued <= 0) cb.onIdle?.();
      };
      src.start(at);
    });

  return {
    get playing() {
      return active > 0 || queued > 0;
    },
    async unlock() {
      const c = audio();
      if (c.state === 'suspended') await c.resume();
    },
    enqueue(key, b64) {
      const bytes = base64ToBytes(b64);
      const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      queued++;
      // Decode in arrival order so chunks are scheduled in sequence.
      decodeChain = decodeChain.then(async () => {
        try {
          const { buffer } = await decode(ab);
          void play(buffer, key);
        } catch (e) {
          console.warn('audio decode failed', e);
          queued--;
          if (active === 0 && queued <= 0) cb.onIdle?.();
        }
      });
    },
    async decode(bytes) {
      const { samples, sampleRate } = await decode(bytes);
      return { samples, sampleRate };
    },
    async playClip(bytes) {
      const { buffer, samples, sampleRate } = await decode(bytes);
      await play(buffer);
      return { samples, sampleRate };
    },
    async playSamples(samples, sampleRate) {
      const c = audio();
      const buf = c.createBuffer(1, samples.length, sampleRate);
      buf.copyToChannel(new Float32Array(samples), 0);
      await play(buf);
    },
    stop() {
      for (const s of sources) {
        try {
          s.stop();
        } catch {
          /* not started */
        }
      }
      sources.clear();
      active = 0;
      queued = 0;
      nextStart = 0;
    },
  };
}
