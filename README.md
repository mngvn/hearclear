# HearClear

Voice-first French and Spanish practice (A1–A2). You talk hands-free with an AI partner who
answers in character at your level and, in the same message, gives you one or two direct
corrections: phoneme-level pronunciation (what you said vs. the target in IPA, plus a
mouth/tongue tip), grammar, vocabulary, formality (tu/vous, tú/usted) and fluency (pauses,
fillers). Each pronunciation correction has native audio at 1× and 0.75×, a pitch overlay
of your curve against the native one, and **Try again**, which re-scores just that phrase.

Around the conversation there's a Duolingo-style layer: a hand-written path of 9 units per
language, guided lessons with mini-goals detected live, role-play, free chat, XP, levels,
streaks, a daily goal, searchable transcripts with inline corrections, and a cost meter per
session and per day.

**Out there** takes it off the screen: conversation groups, book clubs and language exchanges
(with searches near your city, and the Twin Cities' own groups), plus podcasts, video and
reading at your level, with links checked. The last unit, *Dans la vraie vie / En la vida
real*, rehearses a first conversation group, a book club and a language-exchange call.

**It runs free.** A setup wizard in the app (Settings → *Set up AI providers*) needs one free
Groq key for the brain and the ears, uses free neural voices, and turns paid pronunciation
scoring off. It can also run the brain on your own graphics card with Ollama. See
[docs/MAKING-THE-PARTNER-BETTER.md](docs/MAKING-THE-PARTNER-BETTER.md) for how to make the
partner improve over time without paying for it.

Target accents: **Paris / Québec** for French, **Spain / Mexico** for Spanish. The accent
picks both the scoring dialect and the partner's voice.

## Quick start

Requires Node 22+ and a Chromium-based browser or Firefox (microphone + Web Audio).

```bash
npm install
npm install --prefix server
cp server/.env.example server/.env      # add keys, or leave blank for mock mode
npm run dev                             # server on :8787 + Expo web on :8081
```

Open http://localhost:8081, pick a lesson and press **Start talking**. Then just talk: the
turn ends when you pause (700 ms by default, adjustable in Settings).

To leave practice mode, tap **Set up for free** on the Learn tab (or Settings → *Set up AI
providers*). The quick path is: open Groq, create a free key, paste it, press **Test & save**.
The wizard checks the key with a real request and writes it to `server/.env`. The server
switches providers without a restart, and keys are never sent back to the app.

With no keys, every provider runs as an offline **mock**, and the dev overlay shows
"MOCK MODE". The mock speech-to-text replays scripted learner lines, the mock TTS hums, and
the mock tutor and scorer produce plausible corrections. You can exercise the whole loop
this way, then add real keys one provider at a time.

To run the two halves separately: `npm run server` and `npm run web`.

## Environment variables (`server/.env`)

The keys live only on the server. The app only ever talks to the local proxy, and no key
is shipped to the client.

| Variable | Needed for | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | partner + tutor LLM | Without it: mock LLM |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | streaming STT + neural TTS | Without them: mock STT/TTS |
| `SPEECHACE_API_KEY` | phoneme-level pronunciation scoring | Without it: mock scorer |
| `SPEECHACE_API_URL` | | default `https://api.speechace.co` (use your region's host if different) |
| `LLM_MODEL_PARTNER`, `LLM_MODEL_TUTOR` | | default `claude-opus-5-5` |
| `LLM_EFFORT_PARTNER`, `LLM_EFFORT_TUTOR` | | default `low` (keeps first-token latency down) |
| `TTS_VOICE_FR_FR`, `TTS_VOICE_FR_CA`, `TTS_VOICE_ES_ES`, `TTS_VOICE_ES_MX` | | default Denise, Sylvie, Elvira, Dalia |
| `LLM_PROVIDER=openai`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_PRESET` | partner + tutor via any OpenAI-compatible API | Groq, Gemini, Mistral, OpenRouter, Ollama, LM Studio… (the wizard sets these) |
| `LLM_REASONING_EFFORT`, `LLM_PRICE_INPUT_PER_M`, `LLM_PRICE_OUTPUT_PER_M` | | `low` for Gemini; prices default to 0 (free) |
| `STT_PROVIDER=openai`, `STT_BASE_URL`, `STT_API_KEY`, `STT_MODEL` | Whisper speech recognition | Groq's free `whisper-large-v3-turbo`, or a local server |
| `TTS_PROVIDER=edge` | free neural voices, no key | Edge Read Aloud; unofficial (D13) |
| `PRONUNCIATION_PROVIDER=off` | no phoneme scoring | grammar/vocab/formality/fluency feedback still works |
| `LLM_PROVIDER`, `STT_PROVIDER`, `TTS_PROVIDER`, `PRONUNCIATION_PROVIDER` | | force a provider, e.g. `mock` even when a key is set |
| `SETUP_WIZARD=off` | | makes the in-app wizard read-only |
| `PRICE_STT_PER_HOUR`, `PRICE_TTS_PER_M_CHARS`, `SPEECHACE_COST_PER_CALL` | cost meter | USD; set to your contract prices |
| `PORT`, `HOST` | | default `8787`, `127.0.0.1` |
| `ALLOWED_ORIGINS` | websites that may use the server, comma-separated | default: only the app on localhost, on this machine's tailnet name or on its LAN address. Set it if you host the web app somewhere else |

App side (optional): `EXPO_PUBLIC_API_URL` (default `http://localhost:8787`). It's a URL,
not a secret.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | server + web together |
| `npm test` | unit tests (feedback mapping, goal detection, XP/streaks, VAD, chunker, pitch, cost, curriculum, search, server pipeline with mocks) |
| `npm run typecheck` | app + server TypeScript |
| `npm run build:web` | static web build into `dist/` |
| `npm run e2e` | needs a running server and a fresh `build:web`. Serves `dist/` and drives a lesson in headless Chromium with a fake microphone; prints the overlay and saves screenshots |

## How a turn works

```
mic ─► VAD (client) ─► PCM16 16 kHz over WebSocket ─► server
                                              │  streaming STT (during speech)
                       end of turn ───────────┤
                                              ├─► partner LLM (stream) ─► sentence chunker ─► TTS ─► audio chunks ─► client plays
                                              └─► pronunciation scoring ∥ fluency ─► tutor LLM ─► 1–2 corrections + goal updates
```

* Speech-to-text runs while you speak, so it's ready about 100 ms after the VAD ends the turn.
* The partner's tokens are cut into speakable chunks. The first chunk ends at the first
  clause, and every chunk is synthesized in parallel but played in order.
* Scoring and the tutor run alongside the reply and never block it. Their corrections
  arrive a moment later and attach to the partner's bubble.
* The dev overlay (toggle it in Settings) shows each turn's time from end of speech to
  partner audio against the 1.5 s target, with the VAD wait, STT, LLM first token,
  first audio and feedback times, plus the session's cost by provider.

## Layout

```
shared/       pure TypeScript used by app and server: feedback mapping, goals, XP/streak,
              VAD, pitch (YIN), sentence chunker, IPA tables, articulation tips, cost, protocol,
              setup.ts (the wizard's providers and model ranking), resources.ts (Out there links)
server/       Node proxy: /ws conversation pipeline, /api/tts, /api/score, /api/setup*, /health
  prompts/    partner.md, tutor.md (version-controlled system prompts)
  src/llm/    LlmProvider: anthropic.ts, openai-compat.ts, mock.ts
  src/speech/ SttProvider (Azure, Whisper API, mock), TtsProvider (Azure, Edge, mock),
              PronunciationEngine (Speechace, off, mock)
  src/setup/  the wizard's routes and the server/.env editor
curriculum/   fr.json, es.json: units → lessons → scenario, goals, vocab, phrases
src/          Expo Router app: (tabs) Learn / Practice / Out there / History / Settings,
              conversation, transcript, setup
tests/        Vitest suites for the shared logic
docs/         PLAN.md (architecture, data model, build order), DECISIONS.md
```

## Key decisions (details in `docs/DECISIONS.md`)

* **Pronunciation: Speechace.** It's the only hosted engine I found with per-phoneme scores
  *and* the phoneme actually produced for fr-FR, fr-CA, es-ES and es-MX. Azure scores
  phonemes in all four locales, but its "what you said" phoneme and prosody are en-US only.
  The engine sits behind `PronunciationEngine`.
* **LLM: Claude**, behind `LlmProvider`, with prompts in `server/prompts/`. The partner
  reply streams; the tutor returns structured JSON. Server-side fallbacks are enabled. For
  lower latency, set `LLM_MODEL_PARTNER` to a smaller model.
* **STT/TTS: Azure Speech.** Streaming recognition with word timings, and four neural
  voices matching the four accents.
* **A small Node proxy**, not Expo API routes. It keeps the keys and holds the WebSocket.
* **Client energy VAD**, half-duplex. The mic is muted while the partner speaks, so
  there's no barge-in yet.
* **Storage: IndexedDB** behind a `Store` interface (expo-sqlite on web is still alpha).
* **XP comes only from goals and lessons**: 10 per goal, +30 per lesson, half for replays.
  Level n needs 25·n·(n−1) XP. The daily goal counts goals and lessons.
* **Same repo**: this session could only push to this repository (D9).

## Known limitations

* **Web only for now.** The native mic and player are stubs behind the same interfaces (D10).
* **Speechace phoneme notation.** The phoneme-to-IPA table for fr/es (`shared/ipa.ts`) was
  built from their published docs. I couldn't call the API from the build environment, so
  verify it with a real key. Unknown codes pass through unchanged and are listed at
  `/health` (`unknownPhoneCodes`), so gaps are easy to spot.
* **Pitch reference.** The native pitch curve comes from the TTS voice, not a human recording.
* **No barge-in** while the partner is speaking.
* **Deep links.** `expo serve` doesn't fall back to `index.html` for deep links, so a static
  host needs an SPA rewrite to `index.html` for routes like `/history`.
* **Cost meter.** It uses list-price estimates from env, not billing data.
