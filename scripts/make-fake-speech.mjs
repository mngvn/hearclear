// Writes a WAV that alternates silence and speech-like voiced bursts, for Chromium's fake mic.
import { writeFileSync } from 'node:fs';

const sr = 48000;
const plan = [
  [3.0, false], [1.6, true], [0.25, false], [0.9, true], [5.5, false],
  [1.4, true], [4.5, false], [1.8, true], [5.0, false],
];
const total = Math.round(plan.reduce((a, [d]) => a + d, 0) * sr);
const pcm = new Int16Array(total);
let o = 0;
let phase = 0;
for (const [dur, voiced] of plan) {
  const n = Math.round(dur * sr);
  for (let i = 0; i < n; i++, o++) {
    if (!voiced) {
      pcm[o] = Math.round((Math.random() - 0.5) * 60);
      continue;
    }
    const t = i / sr;
    const f0 = 140 + 30 * Math.sin(2 * Math.PI * 0.8 * t);
    phase += (2 * Math.PI * f0) / sr;
    const syll = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t);
    const env = Math.min(1, i / 800, (n - i) / 800);
    const v = 0.35 * syll * env * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase));
    pcm[o] = Math.round(Math.max(-1, Math.min(1, v)) * 32767);
  }
}
const buf = Buffer.alloc(44 + pcm.length * 2);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + pcm.length * 2, 4); buf.write('WAVE', 8);
buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(pcm.length * 2, 40);
Buffer.from(pcm.buffer).copy(buf, 44);
const out = process.argv[2] ?? 'fake-speech.wav';
writeFileSync(out, buf);
console.log(`wrote ${out}`);
