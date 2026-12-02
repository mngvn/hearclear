import type { Lang } from './types';

/**
 * One-line articulation tips. Lookup order: `target<-said` substitution pair, then target alone.
 * Written for an English speaker. Keep each under ~110 characters.
 */
const TIPS: Record<Lang, Record<string, string>> = {
  fr: {
    'y<-u': "Your 'u' was an English 'oo'. Say 'ee', then round your lips without moving your tongue.",
    'u<-y': "That was French 'u'. For 'ou', pull your tongue back, as in English 'food'.",
    y: "Tongue forward as for 'ee', lips tightly rounded as for 'oo'.",
    u: "Tongue far back, lips small and round — tighter than English 'oo'.",
    'ø<-u': "Too far back. Say 'é' and round your lips into a small 'o'.",
    ø: "Say 'é' (as in 'été'), keep the tongue there and round your lips.",
    œ: "Say 'è' (as in 'mère') with rounded lips; jaw a little open.",
    'ə<-ɛ': "Too open. The French 'e' in 'le' is short and relaxed, lips slightly rounded.",
    ə: "Short, relaxed, lips slightly rounded — like 'eu' but lighter.",
    'e<-ɛ': "Too open. 'é' is tense: smile slightly, jaw almost closed.",
    'e<-eɪ': "No glide: hold a pure 'é', don't slide into 'ay'.",
    e: "Pure, tense 'é': smile slightly, no 'ay' glide at the end.",
    ɛ: "Open 'è': drop your jaw a bit more than for 'é'.",
    'o<-oʊ': "No glide: hold a pure 'o', don't slide into 'oo'.",
    o: "Closed, tense 'o' with rounded lips and no glide.",
    ɔ: "Open 'o': jaw lower, lips loosely rounded.",
    'ɑ̃<-ɑn': "Don't close to an 'n'. Let air flow through the nose on an open 'a'.",
    'ɑ̃<-ɔ̃': "That was 'on'. For 'an', open your jaw more and unround the lips.",
    'ɑ̃': "Open back 'a' with air through the nose; no 'n' at the end.",
    'ɔ̃<-ɑ̃': "That was 'an'. For 'on', round your lips into a small 'o'.",
    'ɔ̃<-ɔn': "Don't close to an 'n'. Round your lips and let air through the nose.",
    'ɔ̃': "Rounded 'o' with air through the nose; tongue never touches for 'n'.",
    'ɛ̃<-ɛn': "Don't pronounce the 'n'. Spread lips, open 'è', air through the nose.",
    'ɛ̃': "Open 'è' with air through the nose; no 'n' at the end.",
    'œ̃': "Like 'in' but with rounded lips (many speakers merge it with 'in').",
    'ʁ<-ɹ': "That was an English 'r'. Tongue tip down behind your lower teeth; rasp at the back, like a soft gargle.",
    'ʁ<-r': "Not rolled. Tongue tip stays down; the friction is at the back of the throat.",
    ʁ: "Tongue tip behind the lower teeth; light friction at the back, like a soft gargle.",
    'ɥ<-w': "Start from French 'u' (lips round, tongue forward), not 'oo'.",
    ɥ: "A quick French 'u' gliding into the next vowel, as in 'huit'.",
    ɲ: "Like 'ny' in 'canyon', said as one sound.",
    'ʒ<-dʒ': "No 'd' in front: soft 'zh' as in 'measure'.",
    ʒ: "Soft 'zh' as in 'measure' — no 'd' at the start.",
    'l<-ɫ': "Too dark. French 'l' is light: tongue tip on the teeth ridge, back of tongue low.",
    l: "Light 'l' with the tongue tip forward — never the dark English 'll'.",
    'i<-ɪ': "Too lax. Smile and make 'i' tense and short, like 'ee' without the glide.",
    i: "Tense, short 'ee' with spread lips.",
    'p<-pʰ': "No puff of air after 'p' — hold a hand in front of your mouth to check.",
    't<-tʰ': "No puff of air; tongue tip on the back of the upper teeth.",
    'k<-kʰ': "No puff of air after 'k'.",
    t: "Tongue tip on the back of your upper teeth, no puff of air.",
    a: "Open front 'a', jaw down, lips relaxed.",
  },
  es: {
    'ɾ<-ɹ': "That was an English 'r'. Tap the tongue tip once on the ridge behind your teeth, like the 'tt' in 'butter'.",
    ɾ: "One quick tap of the tongue tip, like American 'tt' in 'butter'.",
    'r<-ɾ': "Single tap. 'rr' is a trill: several quick taps — relax the tongue and push air.",
    'r<-ɹ': "English 'r'. Trill: tongue tip loose on the ridge, push air until it flutters.",
    r: "Trilled: tongue tip vibrates several times against the ridge.",
    'x<-h': "Too soft. Raise the back of your tongue and add friction, like Scottish 'loch'.",
    x: "Friction at the back of the mouth, like 'ch' in Scottish 'loch'.",
    'θ<-s': "In Spain 'z/ce/ci' is like English 'th' in 'think'.",
    θ: "Tongue between the teeth, like 'th' in 'think'.",
    'β<-b': "Between vowels, don't close your lips fully — let air pass softly.",
    β: "Soft 'b': lips nearly touch but air keeps flowing.",
    'ð<-d': "Between vowels the 'd' is soft, like 'th' in 'this'.",
    ð: "Soft 'd', like 'th' in 'this', very light.",
    'ɣ<-ɡ': "Between vowels, don't close: let air pass at the back.",
    ɣ: "Soft 'g' where the back of the tongue nearly touches but air flows.",
    ɲ: "Like 'ny' in 'canyon', said as one sound.",
    ʝ: "Like a strong English 'y' with a little friction.",
    'e<-eɪ': "No glide: Spanish 'e' is short and pure, not 'ay'.",
    e: "Short and pure, between English 'bet' and 'bait', no glide.",
    'o<-oʊ': "No glide: Spanish 'o' is short and pure, not 'oh-oo'.",
    o: "Short, pure, rounded — no 'oo' glide at the end.",
    'u<-ʊ': "Too lax. Round tightly, like 'oo' in 'food' but shorter.",
    u: "Tight, short 'oo'.",
    'a<-ə': "Don't reduce unstressed vowels: every Spanish 'a' is a full open 'a'.",
    a: "Full open 'a', even when unstressed.",
    'i<-ɪ': "Too lax. Spanish 'i' is tense: 'ee', short.",
    i: "Tense, short 'ee'.",
    'p<-pʰ': "No puff of air after 'p'.",
    't<-tʰ': "No puff of air; tongue tip on the back of the upper teeth.",
    'k<-kʰ': "No puff of air after 'k'.",
    t: "Tongue tip touches the back of the upper teeth, no puff of air.",
    'l<-ɫ': "Too dark. Spanish 'l' is light, tongue tip forward.",
    l: "Light 'l', tongue tip forward.",
    's<-z': "Spanish 's' is never buzzed: keep it voiceless.",
  },
};

export function articulationTip(lang: Lang, target: string, said?: string): string {
  const t = TIPS[lang];
  if (said && said !== target) {
    const pair = t[`${target}<-${said}`];
    if (pair) return pair;
  }
  return t[target] ?? `Listen to the native audio and match the /${target}/ sound.`;
}

/**
 * Phones whose errors tend to change meaning or are very salient to natives.
 * Errors on these get a higher impact score.
 */
export const CONTRASTIVE: Record<Lang, Set<string>> = {
  fr: new Set(['y', 'u', 'ø', 'œ', 'ɑ̃', 'ɔ̃', 'ɛ̃', 'e', 'ɛ', 'ʁ', 'ə']),
  es: new Set(['ɾ', 'r', 'x', 'e', 'o', 'a']),
};
