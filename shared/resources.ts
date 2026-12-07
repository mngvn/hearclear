// Real-world French and Spanish practice: groups, book clubs, exchanges, and things to hear, watch and read.
// Pure data + two pure helpers, shared by the app and the tests. Every URL was checked (status 2xx,
// final URL after redirects) on 2026-12-07; Twin Cities entries were checked for current activity too.
import type { AccentId, Lang } from './types';

export type ResourceKind = 'meet' | 'books' | 'exchange' | 'listen' | 'watch' | 'read';
export type ResourceLevel = 'A1' | 'A2' | 'B1';

export interface Resource {
  /** Unique, kebab-case. */
  id: string;
  title: string;
  /** https only. */
  url: string;
  kind: ResourceKind;
  langs: Lang[];
  /** Set only when the resource is tied to one variety (e.g. Québec → ['fr-CA']). */
  accents?: AccentId[];
  levels: ResourceLevel[];
  /** Usable without paying (a free tier counts). */
  free: boolean;
  /** One plain English sentence, ≤ 140 chars: what you do there. */
  description: string;
}

export interface NearbySearch {
  id: string;
  title: string;
  kind: ResourceKind;
  description: string;
  /** URL with {city} and/or {lang} placeholders ({lang} is the language's English name, e.g. "French"). */
  template: string;
}

export const KIND_LABEL: Record<ResourceKind, string> = {
  meet: 'Conversation groups',
  books: 'Book clubs',
  exchange: 'Language exchange',
  listen: 'Listen',
  watch: 'Watch',
  read: 'Read',
};

const LANG_NAME: Record<Lang, string> = { fr: 'French', es: 'Spanish' };

const ALL_LEVELS: ResourceLevel[] = ['A1', 'A2', 'B1'];

export const RESOURCES: Resource[] = [
  // ── Conversation groups ─────────────────────────────────────────────────────
  {
    id: 'af-msp-conversation-groups',
    title: 'Alliance Française Mpls/St Paul: conversation groups',
    url: 'https://www.afmsp.org/conversation-groups',
    kind: 'meet',
    langs: ['fr'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Drop in to the monthly French coffee morning or apéritif in the Twin Cities, or pick from its list of other local groups.',
  },
  {
    id: 'meetup-parlons-francais',
    title: 'Parlons français! (Minneapolis Meetup)',
    url: 'https://www.meetup.com/french-language-conversation-meetup/',
    kind: 'meet',
    langs: ['fr'],
    levels: ['A2', 'B1'],
    free: true,
    description: 'Join a weekly open conversation in French on Tuesday evenings at Lunds & Byerlys in Uptown Minneapolis.',
  },
  {
    id: 'meetup-st-paul-french-group',
    title: 'St. Paul French Group (Meetup)',
    url: 'https://www.meetup.com/st-paul-french-group-old-ninas/',
    kind: 'meet',
    langs: ['fr'],
    levels: ['A2', 'B1'],
    free: true,
    description: 'Walk up and introduce yourself at a Monday-evening French table at the Finnish Bistro on Como Ave, St Paul.',
  },
  {
    id: 'hclib-french-club',
    title: 'Hennepin County Library: French Club',
    url: 'https://hclib.bibliocommons.com/v2/events?q=French%20Club',
    kind: 'meet',
    langs: ['fr'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Practise French with other adults at a free library conversation club led by volunteers or staff.',
  },
  {
    id: 'af-usa-find-a-chapter',
    title: 'Alliance Française USA: find your local chapter',
    url: 'https://www.afusa.org/',
    kind: 'meet',
    langs: ['fr'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Find the Alliance Française nearest you for French classes, conversation groups, book clubs and film nights.',
  },
  {
    id: 'meetup-minneapolis-active-spanish',
    title: 'Minneapolis Active Spanish Speakers (Meetup)',
    url: 'https://www.meetup.com/twin-cities-active-spanish-speakers/',
    kind: 'meet',
    langs: ['es'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Chat in Spanish over coffee or on a walk at Saturday-morning meetups in Minneapolis with learners and native speakers.',
  },
  {
    id: 'meetup-saint-paul-spanish',
    title: 'Saint Paul Spanish Conversation Group (Meetup)',
    url: 'https://www.meetup.com/saint-paul-spanish-conversation-group/',
    kind: 'meet',
    langs: ['es'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Sit in on a small Sunday-morning Spanish table in Saint Paul; beginners are welcome to listen and ask.',
  },
  {
    id: 'hclib-spanish-events',
    title: 'Hennepin County Library: events in Spanish',
    url: 'https://hclib.bibliocommons.com/v2/events?languages=56d5cec51b08aeb52b000012',
    kind: 'meet',
    langs: ['es'],
    levels: ['A2', 'B1'],
    free: true,
    description: 'Find free library events held in Spanish, from coffee-and-conversation hours to a monthly book club.',
  },
  {
    id: 'instituto-cervantes-chicago',
    title: 'Instituto Cervantes Chicago',
    url: 'https://chicago.cervantes.es/en/',
    kind: 'meet',
    langs: ['es'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Join online events and mostly free cultural evenings at the nearest Instituto Cervantes, which also runs Spanish courses.',
  },
  {
    id: 'intl-cafe-minneapolis',
    title: "INT'L CAFE Minneapolis (Meetup)",
    url: 'https://www.meetup.com/intlcafe_minneapolis/',
    kind: 'meet',
    langs: ['fr', 'es'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Sit at the French or Spanish table of a multilingual language café held at Utepils Brewing in Minneapolis.',
  },
  {
    id: 'concordia-lac-du-bois',
    title: 'Concordia Language Villages: Lac du Bois (French)',
    url: 'https://www.concordialanguagevillages.org/languages/french/',
    kind: 'meet',
    langs: ['fr'],
    levels: ALL_LEVELS,
    free: false,
    description: 'Spend an immersion week living in French at the adult programme of the French village near Bemidji, Minnesota.',
  },
  {
    id: 'concordia-el-lago-del-bosque',
    title: 'Concordia Language Villages: El Lago del Bosque (Spanish)',
    url: 'https://www.concordialanguagevillages.org/languages/spanish/',
    kind: 'meet',
    langs: ['es'],
    levels: ALL_LEVELS,
    free: false,
    description: 'Spend an immersion week living in Spanish at the adult programme of the Spanish village near Bemidji, Minnesota.',
  },

  // ── Book clubs ──────────────────────────────────────────────────────────────
  {
    id: 'af-msp-book-club',
    title: 'Alliance Française Mpls/St Paul: Les Navigateurs book club',
    url: 'https://www.afmsp.org/events',
    kind: 'books',
    langs: ['fr'],
    levels: ['B1'],
    free: true,
    description: 'Read a novel each month and discuss it in French on Zoom at a free club for intermediate readers.',
  },
  {
    id: 'cervantes-chicago-book-club',
    title: 'Instituto Cervantes Chicago: Library Book Club',
    url: 'https://chicago.cervantes.es/en/library_spanish/book_club_spanish.htm',
    kind: 'books',
    langs: ['es'],
    levels: ['B1'],
    free: true,
    description: 'Read a Spanish-language book each month and talk it over on Zoom with the Instituto Cervantes library club.',
  },
  {
    id: 'hclib-club-de-lectura',
    title: 'Hennepin County Library: Club de Lectura',
    url: 'https://hclib.bibliocommons.com/v2/events?q=Club%20de%20Lectura',
    kind: 'books',
    langs: ['es'],
    levels: ['B1'],
    free: true,
    description: 'Discuss new books written in Spanish with fluent speakers at a monthly club at East Lake Library, Minneapolis.',
  },

  // ── Language exchange ───────────────────────────────────────────────────────
  {
    id: 'tandem',
    title: 'Tandem',
    url: 'https://tandem.net/en',
    kind: 'exchange',
    langs: ['fr', 'es'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Find a native speaker who is learning English and swap texts, voice notes and video calls.',
  },
  {
    id: 'hellotalk',
    title: 'HelloTalk',
    url: 'https://www.hellotalk.com/',
    kind: 'exchange',
    langs: ['fr', 'es'],
    levels: ALL_LEVELS,
    free: true,
    description: "Chat by text and voice with native speakers learning English, and correct each other's messages.",
  },
  {
    id: 'conversation-exchange',
    title: 'ConversationExchange',
    url: 'https://www.conversationexchange.com/',
    kind: 'exchange',
    langs: ['fr', 'es'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Search for a partner in your city or online, then meet face to face, chat, or talk on a call.',
  },
  {
    id: 'twin-cities-language-exchange',
    title: 'Twin Cities Language Exchange Group (Meetup)',
    url: 'https://www.meetup.com/twin-cities-language-exchange-group/',
    kind: 'exchange',
    langs: ['fr', 'es'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Trade practice time with native speakers at weekly and monthly language-exchange meetups around the Twin Cities.',
  },

  // ── Listen ──────────────────────────────────────────────────────────────────
  {
    id: 'rfi-journal-en-francais-facile',
    title: 'RFI: Journal en français facile',
    url: 'https://francaisfacile.rfi.fr/fr/podcasts/journal-en-fran%C3%A7ais-facile/',
    kind: 'listen',
    langs: ['fr'],
    levels: ['A2', 'B1'],
    free: true,
    description: 'Listen to a ten-minute daily news bulletin in clear, slower French, with the transcript to read along.',
  },
  {
    id: 'coffee-break-french',
    title: 'Coffee Break French',
    url: 'https://coffeebreaklanguages.com/coffeebreakfrench/',
    kind: 'listen',
    langs: ['fr'],
    levels: ['A1', 'A2'],
    free: true,
    description: 'Follow a teacher and a learner through short, step-by-step French lessons as a podcast, starting from zero.',
  },
  {
    id: 'innerfrench',
    title: 'InnerFrench podcast',
    url: 'https://innerfrench.com/podcast/',
    kind: 'listen',
    langs: ['fr'],
    levels: ['B1'],
    free: true,
    description: 'Listen to French teachers talk about culture and society in clear, natural French; start with the oldest episodes.',
  },
  {
    id: 'radio-canada-ohdio',
    title: 'Radio-Canada OHdio',
    url: 'https://ici.radio-canada.ca/ohdio',
    kind: 'listen',
    langs: ['fr'],
    accents: ['fr-CA'],
    levels: ['B1'],
    free: true,
    description: "Stream Radio-Canada's radio shows and podcasts to tune your ear to French as it is spoken in Québec.",
  },
  {
    id: 'coffee-break-spanish',
    title: 'Coffee Break Spanish',
    url: 'https://coffeebreaklanguages.com/coffeebreakspanish/',
    kind: 'listen',
    langs: ['es'],
    levels: ['A1', 'A2'],
    free: true,
    description: 'Follow a teacher and a learner through short, step-by-step Spanish lessons as a podcast, starting from zero.',
  },
  {
    id: 'mextalki-podcast',
    title: 'Mextalki: Cafecito con Mextalki',
    url: 'https://mextalki.com/podcast',
    kind: 'listen',
    langs: ['es'],
    accents: ['es-MX'],
    levels: ['A1', 'A2'],
    free: true,
    description: 'Listen to Mexican stories, legends and everyday culture told slowly and clearly for beginners.',
  },
  {
    id: 'notes-in-spanish',
    title: 'Notes in Spanish',
    url: 'https://www.notesinspanish.com/',
    kind: 'listen',
    langs: ['es'],
    accents: ['es-ES'],
    levels: ['A2', 'B1'],
    free: true,
    description: 'Listen to a couple in Madrid chat about real life in Spain, starting with the Inspired Beginner series.',
  },
  {
    id: 'duolingo-spanish-podcast',
    title: 'Duolingo Spanish Podcast',
    url: 'https://podcast.duolingo.com/spanish',
    kind: 'listen',
    langs: ['es'],
    levels: ['A2', 'B1'],
    free: true,
    description: 'Hear true stories told in easy Spanish, with a short English narration filling in the gaps.',
  },
  {
    id: 'radio-ambulante',
    title: 'Radio Ambulante',
    url: 'https://radioambulante.org/',
    kind: 'listen',
    langs: ['es'],
    levels: ['B1'],
    free: true,
    description: 'Listen to true Latin American stories told as radio documentaries, with transcripts, once you reach B1.',
  },

  // ── Watch ───────────────────────────────────────────────────────────────────
  {
    id: 'tv5monde-apprendre',
    title: 'TV5MONDE: Apprendre le français',
    url: 'https://apprendre.tv5monde.com/fr',
    kind: 'watch',
    langs: ['fr'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Watch short news clips and videos with exercises, sorted by level from A1 up.',
  },
  {
    id: 'alice-ayel',
    title: 'Alice Ayel (YouTube)',
    url: 'https://www.youtube.com/@AliceAyel',
    kind: 'watch',
    langs: ['fr'],
    levels: ['A1', 'A2'],
    free: true,
    description: 'Watch slow French stories and lessons told with drawings and gestures, made for beginners.',
  },
  {
    id: 'easy-french',
    title: 'Easy French (YouTube)',
    url: 'https://www.youtube.com/@EasyFrench',
    kind: 'watch',
    langs: ['fr'],
    levels: ['A2', 'B1'],
    free: true,
    description: 'Watch street interviews about everyday topics with French and English subtitles on screen.',
  },
  {
    id: 'ici-tou-tv',
    title: 'ICI TOU.TV',
    url: 'https://ici.tou.tv/',
    kind: 'watch',
    langs: ['fr'],
    accents: ['fr-CA'],
    levels: ['B1'],
    free: true,
    description: "Stream Radio-Canada's Québec series and films for free; some shows may be blocked outside Canada.",
  },
  {
    id: 'dreaming-spanish',
    title: 'Dreaming Spanish',
    url: 'https://www.dreaming.com/spanish',
    kind: 'watch',
    langs: ['es'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Watch videos sorted by difficulty where native speakers use only Spanish, helped by pictures and gestures.',
  },
  {
    id: 'easy-spanish',
    title: 'Easy Spanish (YouTube)',
    url: 'https://www.youtube.com/@EasySpanish',
    kind: 'watch',
    langs: ['es'],
    levels: ['A2', 'B1'],
    free: true,
    description: 'Watch street interviews in Latin America and Spain with Spanish and English subtitles on screen.',
  },
  {
    id: 'rtve-play',
    title: 'RTVE Play',
    url: 'https://www.rtve.es/play/internacional/portada/',
    kind: 'watch',
    langs: ['es'],
    accents: ['es-ES'],
    levels: ['B1'],
    free: true,
    description: "Watch series, news and documentaries from Spain's public broadcaster, free and often with subtitles.",
  },
  {
    id: 'canal-once',
    title: 'Canal Once',
    url: 'https://canalonce.mx/',
    kind: 'watch',
    langs: ['es'],
    accents: ['es-MX'],
    levels: ['B1'],
    free: true,
    description: "Watch Mexico's public channel live or on demand: news, documentaries and children's shows.",
  },

  // ── Read ────────────────────────────────────────────────────────────────────
  {
    id: 'the-french-experiment',
    title: 'The French Experiment',
    url: 'https://www.thefrenchexperiment.com/',
    kind: 'read',
    langs: ['fr'],
    levels: ['A1', 'A2'],
    free: true,
    description: "Read well-known children's stories in simple French, with audio and an English translation alongside.",
  },
  {
    id: 'lingua-french-reading',
    title: 'Lingua.com: French reading',
    url: 'https://lingua.com/french/reading/',
    kind: 'read',
    langs: ['fr'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Read short French texts sorted by level, each followed by comprehension questions.',
  },
  {
    id: '1jour1actu',
    title: '1jour1actu',
    url: 'https://www.1jour1actu.com/',
    kind: 'read',
    langs: ['fr'],
    levels: ['A2', 'B1'],
    free: true,
    description: "Read the day's news explained for French children in short articles and one-minute videos.",
  },
  {
    id: 'the-spanish-experiment',
    title: 'The Spanish Experiment',
    url: 'https://www.thespanishexperiment.com/',
    kind: 'read',
    langs: ['es'],
    levels: ['A1', 'A2'],
    free: true,
    description: "Read well-known children's stories in simple Spanish, with audio and an English translation alongside.",
  },
  {
    id: 'cvc-lecturas-paso-a-paso',
    title: 'Centro Virtual Cervantes: Lecturas paso a paso',
    url: 'https://cvc.cervantes.es/aula/lecturas/',
    kind: 'read',
    langs: ['es'],
    levels: ['A2', 'B1'],
    free: true,
    description: 'Read short graded texts from the Instituto Cervantes, sorted by level, each with activities.',
  },
  {
    id: 'lingua-spanish-reading',
    title: 'Lingua.com: Spanish reading',
    url: 'https://lingua.com/spanish/reading/',
    kind: 'read',
    langs: ['es'],
    levels: ALL_LEVELS,
    free: true,
    description: 'Read short Spanish texts sorted by level, each followed by comprehension questions.',
  },
  {
    id: 'news-in-slow-spanish',
    title: 'News in Slow Spanish',
    url: 'https://www.newsinslowspanish.com/',
    kind: 'read',
    langs: ['es'],
    levels: ['A2', 'B1'],
    free: false,
    description: 'Read and listen to weekly news in slowed-down Spanish with full transcripts, on a paid subscription.',
  },
];

export const NEARBY_SEARCHES: NearbySearch[] = [
  {
    id: 'meetup-conversation',
    title: 'Conversation groups on Meetup',
    kind: 'meet',
    description: 'Find Meetup groups near you that get together to talk in the language.',
    // Meetup's own search ignores a typed city (it wants its internal place ids), so ask a search engine.
    template: 'https://www.google.com/search?q=site%3Ameetup.com%20{lang}%20conversation%20{city}',
  },
  {
    id: 'eventbrite-conversation',
    title: 'Conversation events on Eventbrite',
    kind: 'meet',
    description: 'Browse upcoming conversation tables, language cafés and cultural events near you.',
    template: 'https://www.eventbrite.com/d/{city}/{lang}-conversation/',
  },
  {
    id: 'library-conversation',
    title: 'Library conversation groups',
    kind: 'meet',
    description: 'Look for free conversation circles run by public libraries near you.',
    template: 'https://www.google.com/search?q={lang}%20conversation%20group%20public%20library%20{city}',
  },
  {
    id: 'meetup-book-club',
    title: 'Book clubs on Meetup',
    kind: 'books',
    description: 'Find Meetup book clubs near you that read and talk about books in the language.',
    template: 'https://www.google.com/search?q=site%3Ameetup.com%20{lang}%20book%20club%20{city}',
  },
  {
    id: 'maps-book-club',
    title: 'Book clubs on Google Maps',
    kind: 'books',
    description: 'See bookshops, libraries and cultural centres near you that host book clubs in the language.',
    template: 'https://www.google.com/maps/search/?api=1&query={lang}%20book%20club%20near%20{city}',
  },
  {
    id: 'language-exchange-search',
    title: 'Language exchanges near you',
    kind: 'exchange',
    description: 'Find in-person language exchanges where you swap practice time with native speakers.',
    template: 'https://www.google.com/search?q={lang}%20English%20language%20exchange%20{city}',
  },
];

function tier(r: Resource, accent: AccentId, level: 'A1' | 'A2'): number {
  if (r.accents?.includes(accent)) return 0;
  if (r.accents && r.accents.length > 0) return 3; // tied to another variety of the language
  return r.levels.includes(level) ? 1 : 2;
}

/** Resources for a language, best matches first: the learner's accent-specific ones, then ones at their level, then the rest. */
export function resourcesFor(lang: Lang, accent: AccentId, level: 'A1' | 'A2'): Resource[] {
  return RESOURCES.filter((r) => r.langs.includes(lang))
    .map((r, i) => ({ r, i, t: tier(r, accent, level) }))
    .sort((a, b) => a.t - b.t || a.i - b.i)
    .map((x) => x.r);
}

/** Search links for meetups/book clubs near a city; city trimmed and URL-encoded; empty/blank city → []. */
export function nearbyLinks(
  lang: Lang,
  city: string,
): Array<{ id: string; title: string; kind: ResourceKind; description: string; url: string }> {
  const place = city.trim();
  if (!place) return [];
  const fill = (s: string) =>
    s.replace(/\{city\}/g, encodeURIComponent(place)).replace(/\{lang\}/g, encodeURIComponent(LANG_NAME[lang]));
  return NEARBY_SEARCHES.map((s) => ({
    id: s.id,
    title: s.title,
    kind: s.kind,
    description: s.description,
    url: fill(s.template),
  }));
}
