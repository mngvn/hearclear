import { describe, expect, it } from 'vitest';
import { Vad, type VadEvent } from '../shared/vad';

const QUIET = -70;
const LOUD = -25;

function run(vad: Vad, pattern: Array<[number, number]>): VadEvent[] {
  const events: VadEvent[] = [];
  for (const [db, frames] of pattern) {
    for (let i = 0; i < frames; i++) {
      const e = vad.push(db);
      if (e) events.push(e);
    }
  }
  return events;
}

const make = (silenceMs = 600) => new Vad({ frameMs: 30, silenceMs, sensitivity: 50 });

describe('Vad', () => {
  it('starts a turn after the onset frames and ends it after the silence hangover', () => {
    const vad = make();
    const ev = run(vad, [[QUIET, 50], [LOUD, 30], [QUIET, 25]]);
    expect(ev.map((e) => e.type)).toEqual(['start', 'end']);
    const end = ev[1] as Extract<VadEvent, { type: 'end' }>;
    expect(end.speechMs).toBe(900);
    expect(end.hangoverMs).toBe(600);
    expect(end.reason).toBe('silence');
  });

  it('records mid-turn pauses shorter than the hangover', () => {
    const vad = make(900);
    const ev = run(vad, [[QUIET, 50], [LOUD, 20], [QUIET, 10], [LOUD, 10], [QUIET, 2], [LOUD, 10], [QUIET, 40]]);
    const end = ev.find((e) => e.type === 'end') as Extract<VadEvent, { type: 'end' }>;
    expect(end.pausesMs).toEqual([300]); // the 60 ms dip is below the pause minimum
  });

  it('discards blips that are too short', () => {
    const vad = new Vad({ frameMs: 30, silenceMs: 300, sensitivity: 50, minSpeechMs: 400 });
    expect(run(vad, [[QUIET, 50], [LOUD, 5], [QUIET, 20]]).map((e) => e.type)).toEqual(['start', 'discard']);
  });

  it('ignores steady background noise by adapting the floor', () => {
    const vad = make();
    expect(run(vad, [[-45, 400]])).toEqual([]);
    expect(vad.noiseFloor).toBeGreaterThan(-50);
  });

  it('caps very long turns', () => {
    const vad = new Vad({ frameMs: 30, silenceMs: 600, sensitivity: 50, maxTurnMs: 3000 });
    const ev = run(vad, [[QUIET, 50], [LOUD, 200]]);
    expect(ev.find((e) => e.type === 'end')).toMatchObject({ reason: 'max' });
  });
});
