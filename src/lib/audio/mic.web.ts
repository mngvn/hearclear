// Browser microphone → 16 kHz frames → VAD → turn events + PCM stream.
import { frameDb, Vad } from '../../../shared/vad';
import { floatToPcm16, SAMPLE_RATE } from '../../../shared/wav';
import type { Mic, MicOptions } from './types';

const FRAME = 480; // 30 ms at 16 kHz
const PREROLL_FRAMES = 10; // 300 ms kept before onset so the first syllable isn't clipped

export function createMic(opts: MicOptions): Mic {
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let proc: ScriptProcessorNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let muted = false;
  let running = false;
  let ratio = 1;
  let carry = new Float32Array(0);
  let pending = new Float32Array(0);
  let preroll: Float32Array[] = [];
  let turn: Float32Array[] | null = null;
  const vad = new Vad({ frameMs: 30, silenceMs: opts.silenceMs, sensitivity: opts.sensitivity });

  const concat = (parts: Float32Array[]) => {
    const n = parts.reduce((a, p) => a + p.length, 0);
    const out = new Float32Array(n);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  };

  const downsample = (input: Float32Array) => {
    const data = carry.length ? concat([carry, input]) : input;
    if (ratio === 1) {
      carry = new Float32Array(0);
      return data.slice();
    }
    const n = Math.floor(data.length / ratio);
    const out = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const s = Math.round(k * ratio);
      const e = Math.min(data.length, Math.round((k + 1) * ratio));
      let acc = 0;
      for (let i = s; i < e; i++) acc += data[i];
      out[k] = acc / Math.max(1, e - s);
    }
    carry = data.slice(Math.round(n * ratio));
    return out;
  };

  const onFrame = (frame: Float32Array) => {
    if (muted) return;
    const ev = vad.push(frameDb(frame));
    if (turn) {
      turn.push(frame);
      opts.onAudio(floatToPcm16(frame));
    } else {
      preroll.push(frame);
      if (preroll.length > PREROLL_FRAMES) preroll.shift();
    }
    if (!ev) return;
    if (ev.type === 'start') {
      turn = [...preroll];
      preroll = [];
      opts.onTurnStart();
      for (const f of turn) opts.onAudio(floatToPcm16(f));
    } else if (ev.type === 'end') {
      const samples = concat(turn ?? []);
      turn = null;
      opts.onTurnEnd(ev, samples);
    } else {
      turn = null;
      opts.onDiscard?.();
    }
  };

  const onAudio = (input: Float32Array) => {
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    opts.onLevel?.(muted ? 0 : Math.min(1, Math.sqrt(sum / input.length) * 6));
    const down = downsample(input);
    const buf = pending.length ? concat([pending, down]) : down;
    let off = 0;
    while (off + FRAME <= buf.length) {
      onFrame(buf.slice(off, off + FRAME));
      off += FRAME;
    }
    pending = buf.slice(off);
  };

  return {
    get running() {
      return running;
    },
    async start() {
      if (running) return;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      ctx = new AudioContext();
      if (ctx.state === 'suspended') await ctx.resume();
      ratio = ctx.sampleRate / SAMPLE_RATE;
      source = ctx.createMediaStreamSource(stream);
      // ScriptProcessor is deprecated but universal and needs no separate worklet file.
      proc = ctx.createScriptProcessor(2048, 1, 1);
      proc.onaudioprocess = (e) => onAudio(e.inputBuffer.getChannelData(0));
      const sink = ctx.createGain();
      sink.gain.value = 0;
      source.connect(proc);
      proc.connect(sink);
      sink.connect(ctx.destination);
      running = true;
    },
    stop() {
      running = false;
      try {
        proc?.disconnect();
        source?.disconnect();
      } catch {
        /* already disconnected */
      }
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => {});
      turn = null;
      vad.reset();
    },
    setMuted(m) {
      muted = m;
      if (m) {
        if (turn) opts.onDiscard?.();
        turn = null;
        preroll = [];
        vad.reset();
      }
    },
    update(o) {
      if (o.silenceMs !== undefined) vad.opts.silenceMs = o.silenceMs;
      if (o.sensitivity !== undefined) vad.opts.sensitivity = o.sensitivity;
    },
  };
}
