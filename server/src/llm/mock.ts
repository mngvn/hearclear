// Offline stand-in so the whole loop runs without API keys. Not a language model.
import { normalize } from '../../../shared/text';
import type { Correction, Lang } from '../../../shared/types';
import type { LlmProvider, PartnerRequest, TutorRequest } from './types';

const REPLIES: Record<Lang, string[]> = {
  fr: [
    "Bonjour ! Bienvenue, qu'est-ce que je vous sers aujourd'hui ?",
    'Très bien. Vous le voulez sur place ou à emporter ?',
    "D'accord ! Ça fait quatre euros cinquante, s'il vous plaît.",
    "Je m'appelle Léa, et vous ? Vous êtes d'ici ?",
    "Ah, super ! Et qu'est-ce que vous faites dans la vie ?",
    'Merci beaucoup, bonne journée !',
  ],
  es: [
    '¡Hola! Bienvenido, ¿qué le pongo hoy?',
    'Muy bien. ¿Para tomar aquí o para llevar?',
    'Vale. Son cuatro euros con cincuenta, por favor.',
    'Me llamo Lucía, ¿y usted? ¿Es de aquí?',
    '¡Qué bien! ¿Y a qué se dedica?',
    '¡Muchas gracias, que tenga un buen día!',
  ],
};

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new Error('aborted'));
    });
  });

export class MockLlmProvider implements LlmProvider {
  readonly name = 'mock';

  async streamPartner(req: PartnerRequest, onDelta: (text: string) => void) {
    const partnerTurns = req.history.filter((t) => t.speaker === 'partner').length;
    const lines = REPLIES[req.session.lang];
    const text = lines[partnerTurns % lines.length];
    await sleep(250, req.signal); // simulated time-to-first-token
    for (const piece of text.match(/.{1,6}/gsu) ?? []) {
      onDelta(piece);
      await sleep(15, req.signal);
    }
    const usage = { model: 'mock', inputTokens: 600, outputTokens: 40 };
    return { text, usage: [usage] };
  }

  async tutor(req: TutorRequest) {
    await sleep(400, req.signal);
    const corrections: Correction[] = [...req.pronunciation];
    const formal = req.session.scenario.register === 'formal';
    const w = ` ${normalize(req.utterance)} `;
    if (req.session.lang === 'fr') {
      if (formal && / (tu|toi|ton|ta|tes) /.test(w)) {
        corrections.push({
          kind: 'formality',
          said: req.utterance,
          target: 'Comment vous appelez-vous ?',
          tip: 'Use « vous » with someone you serve or have just met.',
          note: "You used « tu » with someone you've just met here. Switch to « vous »: « Comment vous appelez-vous ? »",
          impact: 0.7,
        });
      }
      if (/ je veux /.test(w)) {
        corrections.push({
          kind: 'vocab',
          said: 'je veux',
          target: 'Je voudrais un café, s’il vous plaît.',
          tip: '« je voudrais » is the polite way to order.',
          note: 'You ordered with « je veux », which sounds blunt. A native would say « Je voudrais un café, s’il vous plaît. »',
          impact: 0.55,
        });
      }
    } else if (formal && / (tu|tienes|quieres|eres) /.test(w)) {
      corrections.push({
        kind: 'formality',
        said: req.utterance,
        target: '¿Cómo se llama usted?',
        tip: 'Use « usted » with someone you serve or have just met.',
        note: 'You used « tú » with a stranger here. Switch to « usted »: « ¿Cómo se llama usted? »',
        impact: 0.7,
      });
    }
    if (req.fluency) corrections.push(req.fluency);
    return {
      output: { corrections, goalUpdates: [] },
      usage: [{ model: 'mock', inputTokens: 900, outputTokens: 150 }],
    };
  }
}
