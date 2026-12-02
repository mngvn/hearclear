// Very rough grapheme→phoneme rules, used ONLY by the mock pronunciation engine so it has
// plausible target phones. Real scoring gets target phones from the engine.
import type { AccentId, Lang } from '../../../shared/types';

type Rule = [RegExp, string];

const FR: Rule[] = [
  [/^h/, ''], [/eaux?$/, 'o'], [/eau/, 'o'], [/aux?$/, 'o'], [/au/, 'o'], [/oi/, 'wa'], [/ou/, 'u'],
  [/(ai|ei)/, 'ɛ'], [/(er|ez|et)$/, 'e'], [/es$/, ''], [/eu/, 'ø'],
  [/(ain|ein|in|im)(?![aeiouy])/, 'ɛ̃'], [/(an|am|en|em)(?![aeiouy])/, 'ɑ̃'], [/(on|om)(?![aeiouy])/, 'ɔ̃'],
  [/un(?![aeiouy])/, 'œ̃'], [/ch/, 'ʃ'], [/gn/, 'ɲ'], [/qu/, 'k'], [/ph/, 'f'], [/th/, 't'], [/ll/, 'l'],
  [/ss/, 's'], [/[éê]/, 'e'], [/è/, 'ɛ'], [/[àâ]/, 'a'], [/[îï]/, 'i'], [/[ôö]/, 'o'], [/[ûù]/, 'y'],
  [/ç/, 's'], [/c(?=[eiy])/, 's'], [/g(?=[eiy])/, 'ʒ'], [/j/, 'ʒ'], [/(?<=[aeiouy])s(?=[aeiouy])/, 'z'],
  [/x/, 'ks'], [/u/, 'y'], [/r/, 'ʁ'], [/c/, 'k'], [/y/, 'i'], [/e$/, ''], [/[stdxzp]$/, ''], [/e/, 'ə'], [/'/, ''],
];

const ES: Rule[] = [
  [/^h/, ''], [/ch/, 'tʃ'], [/ll/, 'ʝ'], [/rr/, 'r'], [/^r/, 'r'], [/qu/, 'k'], [/gu(?=[ei])/, 'ɡ'],
  [/ñ/, 'ɲ'], [/j/, 'x'], [/g(?=[ei])/, 'x'], [/[áà]/, 'a'], [/[éè]/, 'e'], [/í/, 'i'], [/ó/, 'o'], [/[úü]/, 'u'],
  [/h/, ''], [/v/, 'b'], [/y$/, 'i'], [/y/, 'ʝ'], [/r/, 'ɾ'], [/c(?=[ei])/, 'Θ'], [/z/, 'Θ'], [/c/, 'k'], [/'/, ''],
];

/**
 * Split a word into IPA phones. Single left-to-right pass: at each position the first rule
 * that matches (sticky regex on the original spelling) emits its phones; otherwise the
 * letter is copied.
 */
export function g2p(word: string, lang: Lang, accent: AccentId): string[] {
  const w = word.toLowerCase().replace(/[^\p{L}']/gu, '');
  const rules = lang === 'fr' ? FR : ES;
  const phones: string[] = [];
  for (let i = 0; i < w.length; ) {
    let matched = false;
    for (const [re, rep] of rules) {
      const sticky = new RegExp(re.source, 'yu');
      sticky.lastIndex = i;
      const m = sticky.exec(w);
      if (m && m[0].length > 0) {
        phones.push(...splitPhones(rep.replace(/Θ/g, accent === 'es-ES' ? 'θ' : 's')));
        i += m[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      phones.push(w[i]);
      i++;
    }
  }
  return phones.filter((p) => p.trim() && p !== "'");
}

const MULTI = ['ɛ̃', 'ɑ̃', 'ɔ̃', 'œ̃', 'tʃ'];

function splitPhones(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; ) {
    const multi = MULTI.find((m) => s.startsWith(m, i));
    out.push(multi ?? s[i]);
    i += multi ? multi.length : 1;
  }
  return out;
}
