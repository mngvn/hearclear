import { describe, expect, it } from 'vitest';
import { parseTutorOutput } from '../llm/anthropic';
import { fill } from '../llm/prompts';
import { g2p } from './g2p';
import { parseSpeechace } from './pronunciation';
import { buildSsml } from './tts';

describe('parseSpeechace', () => {
  it('maps phones to IPA with sound_most_like as the said phone', () => {
    const r = parseSpeechace(
      {
        status: 'success',
        text_score: {
          speechace_score: { pronunciation: 74, fluency: 60 },
          word_score_list: [
            {
              word: 'rue',
              quality_score: 50,
              phone_score_list: [
                { phone: 'r', quality_score: 40, sound_most_like: 'w', extent: [10, 20] },
                { phone: 'uy', quality_score: 60, sound_most_like: 'uw', extent: [20, 35] },
              ],
            },
          ],
        },
      },
      'fr-FR',
    );
    expect(r.overall).toBe(74);
    expect(r.fluency).toBe(60);
    expect(r.words[0].phones).toEqual([
      { target: 'ʁ', said: 'w', score: 40 },
      { target: 'y', said: 'u', score: 60 },
    ]);
    expect(r.words[0].startMs).toBe(100);
    expect(r.words[0].endMs).toBe(350);
  });

  it('throws on an error status', () => {
    expect(() => parseSpeechace({ status: 'error', short_message: 'bad key' }, 'es-MX')).toThrow(/bad key/);
  });
});

describe('parseTutorOutput', () => {
  it('keeps valid corrections and drops junk', () => {
    const out = parseTutorOutput(
      JSON.stringify({
        corrections: [
          { kind: 'grammar', said: 'je suis allé', target: 'Je suis allée', saidIpa: '', targetIpa: '', tip: 't', note: 'n', impact: 0.7 },
          { kind: 'nonsense' },
        ],
        goalUpdates: [{ goalId: 'g', met: true, evidence: 'x' }],
      }),
    );
    expect(out.corrections).toHaveLength(1);
    expect(out.corrections[0].saidIpa).toBeUndefined();
    expect(out.goalUpdates).toEqual([{ goalId: 'g', met: true, evidence: 'x' }]);
    expect(parseTutorOutput('not json')).toEqual({ corrections: [], goalUpdates: [] });
  });
});

describe('prompts', () => {
  it('fills placeholders and blanks unknown ones', () => {
    expect(fill('{{a}}-{{b}}', { a: 'x' })).toBe('x-');
  });
});

describe('buildSsml', () => {
  it('escapes text and slows the rate', () => {
    const s = buildSsml("L'eau & <toi>", 'fr-FR', 'fr-FR-DeniseNeural', 0.75);
    expect(s).toContain('<prosody rate="-25%">L&apos;eau &amp; &lt;toi&gt;</prosody>');
    expect(buildSsml('a', 'fr-FR', 'v')).not.toContain('prosody');
  });
});

describe('mock g2p', () => {
  it('produces plausible phones', () => {
    expect(g2p('tu', 'fr', 'fr-FR')).toEqual(['t', 'y']);
    expect(g2p('bonjour', 'fr', 'fr-FR')).toEqual(['b', 'ɔ̃', 'ʒ', 'u', 'ʁ']);
    expect(g2p('cerveza', 'es', 'es-ES')).toContain('θ');
    expect(g2p('cerveza', 'es', 'es-MX')).not.toContain('θ');
  });
});
