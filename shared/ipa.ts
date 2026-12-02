import type { Lang } from './types';

/**
 * Engine phone codes → IPA.
 *
 * Speechace reports phones in an ARPAbet-style notation extended for French/Spanish.
 * This table is PROVISIONAL (see docs/DECISIONS.md D1): verify it against Speechace's
 * "Phonetic notation" pages with a real key. Unknown codes are passed through unchanged
 * and reported via `unknownPhoneCodes` so a mismatch is visible rather than silent.
 */
const COMMON: Record<string, string> = {
  p: 'p', b: 'b', t: 't', d: 'd', k: 'k', g: 'ɡ',
  f: 'f', v: 'v', s: 's', z: 'z', sh: 'ʃ', zh: 'ʒ',
  m: 'm', n: 'n', ng: 'ŋ', l: 'l', w: 'w', y: 'j', j: 'j', hh: 'h', h: 'h',
  ch: 'tʃ', jh: 'dʒ', th: 'θ', dh: 'ð',
  iy: 'i', i: 'i', ih: 'ɪ', ey: 'e', e: 'e', eh: 'ɛ', ae: 'æ',
  aa: 'a', a: 'a', ah: 'ə', ax: 'ə', ao: 'ɔ', oh: 'ɔ', ow: 'o', o: 'o',
  uw: 'u', u: 'u', uh: 'ʊ',
};

const FRENCH: Record<string, string> = {
  r: 'ʁ', rr: 'ʁ',
  uy: 'y', yy: 'y', ux: 'y',
  eu: 'ø', oe: 'œ', ew: 'ø',
  an: 'ɑ̃', on: 'ɔ̃', in: 'ɛ̃', en: 'ɛ̃', un: 'œ̃',
  gn: 'ɲ', ny: 'ɲ', nj: 'ɲ',
  hy: 'ɥ', uj: 'ɥ',
};

const SPANISH: Record<string, string> = {
  r: 'ɾ', rr: 'r', dx: 'ɾ',
  ny: 'ɲ', gn: 'ɲ', nj: 'ɲ',
  ll: 'ʝ', x: 'x', kh: 'x',
  bh: 'β', b2: 'β', dh: 'ð', gh: 'ɣ',
};

const IPA_CHARS = /[ɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑ̃]/;

const unknown = new Set<string>();

/** Map one engine phone code to IPA for the given language. */
export function phoneToIpa(code: string, lang: Lang): string {
  if (!code) return '';
  if (IPA_CHARS.test(code)) return code; // already IPA
  const table = lang === 'fr' ? FRENCH : SPANISH;
  const lookup = (k: string) => table[k] ?? COMMON[k];
  const key = code.toLowerCase();
  // ARPAbet-style codes may carry a stress digit (ah0, iy1).
  const hit = lookup(key) ?? lookup(key.replace(/[0-9]+$/, ''));
  if (hit) return hit;
  unknown.add(`${lang}:${code}`);
  return code;
}

/** Codes seen that weren't in the table (for logs/diagnostics). */
export function unknownPhoneCodes(): string[] {
  return [...unknown];
}

export function joinIpa(phones: string[]): string {
  return phones.join('');
}

/** Learner-facing hint for an IPA symbol, as a spelling they'd recognise. */
export const IPA_SPELLING: Record<Lang, Record<string, string>> = {
  fr: {
    y: "'u' (tu)", u: "'ou' (tout)", ø: "'eu' (deux)", œ: "'eu' (heure)", ə: "'e' (le)",
    e: "'é' (été)", ɛ: "'è' (mère)", o: "'o/eau' (beau)", ɔ: "'o' (porte)", a: "'a'",
    i: "'i'", 'ɑ̃': "'an/en' (temps)", 'ɔ̃': "'on' (bon)", 'ɛ̃': "'in/ain' (pain)",
    'œ̃': "'un' (brun)", ʁ: "French 'r'", ɲ: "'gn' (montagne)", ʒ: "'j/ge' (je)",
    ʃ: "'ch' (chat)", ɥ: "'u' glide (huit)", j: "'y/ill' (fille)", l: "'l'",
  },
  es: {
    ɾ: "single 'r' (pero)", r: "'rr' (perro)", x: "'j/ge' (jamón)", θ: "'z/ce' (zapato, Spain)",
    β: "soft 'b/v' (lobo)", ð: "soft 'd' (nada)", ɣ: "soft 'g' (lago)", ɲ: "'ñ' (año)",
    ʝ: "'ll/y' (calle)", e: "'e'", o: "'o'", u: "'u'", i: "'i'", a: "'a'", s: "'s'",
    p: "'p'", t: "'t'", k: "'c/qu'", l: "'l'",
  },
};
