import type { AccentId, Lang } from './types';

export interface AccentConfig {
  id: AccentId;
  lang: Lang;
  label: string;
  /** Azure STT/TTS locale. */
  locale: string;
  /** Speechace dialect parameter. */
  scoringDialect: string;
  /** Default Azure neural voice (overridable via env on the server). */
  ttsVoice: string;
  /** Notes for the partner prompt so it sounds regional, not generic. */
  regionalNotes: string;
}

export const ACCENTS: Record<AccentId, AccentConfig> = {
  'fr-FR': {
    id: 'fr-FR',
    lang: 'fr',
    label: 'Paris (France)',
    locale: 'fr-FR',
    scoringDialect: 'fr-fr',
    ttsVoice: 'fr-FR-DeniseNeural',
    regionalNotes:
      'Metropolitan French as spoken in Paris. Use "on" for "nous" in casual speech, "le petit-déjeuner, le déjeuner, le dîner", euros, "soixante-dix / quatre-vingt-dix".',
  },
  'fr-CA': {
    id: 'fr-CA',
    lang: 'fr',
    label: 'Québec (Canada)',
    locale: 'fr-CA',
    scoringDialect: 'fr-ca',
    ttsVoice: 'fr-CA-SylvieNeural',
    regionalNotes:
      'Québécois French. Use "le déjeuner, le dîner, le souper" for breakfast/lunch/dinner, dollars, "magasiner", "un dépanneur", "c\'est correct", "bienvenue" for "you\'re welcome". Tutoiement is common, even with strangers in casual settings. Keep it standard enough for an A1–A2 learner.',
  },
  'es-ES': {
    id: 'es-ES',
    lang: 'es',
    label: 'Spain (Madrid)',
    locale: 'es-ES',
    scoringDialect: 'es-es',
    ttsVoice: 'es-ES-ElviraNeural',
    regionalNotes:
      'Peninsular Spanish. Use "vosotros" for plural you, "vale", "el ordenador", "coger el metro", euros. Distinción (z/ce/ci = /θ/).',
  },
  'es-MX': {
    id: 'es-MX',
    lang: 'es',
    label: 'Mexico (CDMX)',
    locale: 'es-MX',
    scoringDialect: 'es-mx',
    ttsVoice: 'es-MX-DaliaNeural',
    regionalNotes:
      'Mexican Spanish. Use "ustedes" (never vosotros), "¿mande?", "ahorita", "la computadora", "tomar el metro", "camión" for bus, pesos. Seseo (z/ce/ci = /s/).',
  },
};

/** Whether a value from outside is one of the accents (and not, say, 'constructor'). */
export const isAccent = (v: unknown): v is AccentId => typeof v === 'string' && Object.hasOwn(ACCENTS, v);

export const ACCENTS_BY_LANG: Record<Lang, AccentId[]> = {
  fr: ['fr-FR', 'fr-CA'],
  es: ['es-ES', 'es-MX'],
};

export const LANG_LABEL: Record<Lang, string> = { fr: 'French', es: 'Spanish' };

export function accentConfig(id: AccentId): AccentConfig {
  return ACCENTS[id];
}
