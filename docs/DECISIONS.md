# Decisions

Each entry: what was chosen, why, and how to undo it.

## D1. Pronunciation engine: Speechace (behind `PronunciationEngine`)

**Requirement:** phoneme-level scoring for French and Spanish, with the target accent
(Paris vs. Québec, Spain vs. Mexico) driving the model, and "what you said vs. the target"
at the phoneme level.

**What I checked (Dec 2026):**

| Engine | fr-FR | fr-CA | es-ES | es-MX | Phoneme score | Phoneme *name* / what you actually said | Notes |
|---|---|---|---|---|---|---|---|
| Azure Speech pronunciation assessment | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ — the "supported features per locale" table lists phoneme name (IPA) and spoken phoneme (`NBestPhonemeCount`) for **en-US only** (SAPI names also zh-CN). Other locales return a score with no name. Prosody is en-US only. | Good STT/TTS, but you can't tell the learner *which* sound they produced. |
| **Speechace** | ✅ `fr-fr` | ✅ `fr-ca` | ✅ `es-es` | ✅ `es-mx` | ✅ `quality_score` per phone | ✅ `sound_most_like` per phone (substitution detection), plus phone extents and fluency | Dialect-specific models for exactly our four accents. For fr/es it returns pronunciation + fluency only (grammar/vocab scoring is English-only — we don't need it, the LLM does that). |
| wav2vec2 phoneme CTC (`facebook/wav2vec2-lv-60-espeak-cv-ft`, `xlsr-53-espeak-cv-ft`) | ✅ | ~ | ✅ | ~ | via alignment | ✅ free-form IPA of what was said | Open source (Apache-2.0), but needs a self-hosted Python/GPU-ish service, a G2P for the target (espeak-ng has no Québec voice), and its own calibration; no published fr/es accuracy numbers for learner speech. |
| SpeechSuper | ✅ | ? | ✅ | ? | claimed | unclear | Couldn't confirm accent-specific models or phoneme detail for fr/es. |

**Choice:** Speechace as the scoring engine. It is the only option I could verify that
covers phoneme-level scoring *and* the produced phone for all four target accents.
Azure is still used for STT and TTS (D3).

**Caveats to verify with a real key** (the docs host was blocked from this build
environment, so these come from search-indexed copies of the docs):
- `sound_most_like` population for fr/es phones — the field is documented for the phone
  list endpoint, which lists fr-fr/fr-ca/es-es/es-mx.
- Speechace's fr/es phone notation → IPA table (`shared/ipa.ts`). Unknown codes pass through
  unchanged and are logged, so a mismatch degrades gracefully.
- Pricing (set `SPEECHACE_COST_PER_CALL`).

**Swap it:** implement `PronunciationEngine` (`server/src/speech/pronunciation.ts`) — e.g. a
wav2vec2 service — and set `PRONUNCIATION_PROVIDER`. The rest of the app only sees
`PronunciationResult` (words → phones with target IPA, said IPA, score).

**How scoring is called:** the STT transcript is used as the reference text for Speechace's
scripted scoring (`/api/scoring/text/v9/json`). If STT mis-hears a word, that word's
phones are scored against the wrong target. Acceptable for MVP; noted for later.

Sources: Microsoft Learn "Use pronunciation assessment" (supported features per locale),
Speechace API docs (score-text, score-phone-list, score-speech, phonetic notation fr/es),
Hugging Face model cards for the wav2vec2 espeak checkpoints.

## D2. LLM: Anthropic Claude behind `LlmProvider`, Opus 5.5 by default

- Two roles: **partner** (streamed, in character, short) and **tutor** (JSON: corrections +
  goal updates). Prompts live in `server/prompts/*.md`.
- Default model `claude-opus-5-5` with `effort: low` for both roles to keep time-to-first-token
  down. Override with `LLM_MODEL_PARTNER` / `LLM_MODEL_TUTOR`. If the partner TTFT is too slow
  for the 1.5 s budget, `claude-haiku-5-5` is the obvious lever — your call (watch the dev
  overlay).
- Server-side refusal fallbacks are enabled (`fallbacks: "default"`), so a rare policy
  decline is retried on another model instead of breaking the turn.
- Adding OpenAI/self-hosted: implement `LlmProvider` (two methods) and register it in
  `server/src/llm/index.ts`.

## D3. STT + TTS: Azure Speech

- STT: Azure streaming recognition via the Speech SDK on the server (push stream). Audio is
  streamed while you speak, so the final transcript arrives ~0.2–0.4 s after the turn ends.
  Locale = accent (`fr-FR`, `fr-CA`, `es-ES`, `es-MX`).
- TTS: Azure neural voices per accent (`fr-FR-DeniseNeural`, `fr-CA-SylvieNeural`,
  `es-ES-ElviraNeural`, `es-MX-DaliaNeural`; overridable). 0.75× audio uses SSML `prosody rate`.
- One key covers both. Swap via `SttProvider` / `TtsProvider`.

## D4. Proxy: minimal Node server (http + ws), not Expo Router API routes

Expo API routes need a server-output build and a host adapter; a plain Node server is
simpler to run locally, works for the future native apps unchanged, and holds a WebSocket
for streaming both ways. Keys never reach the client.

## D5. Turn-taking: client-side energy VAD, half-duplex

- Adaptive-noise-floor energy VAD (ported from the old HearClear code), 30 ms frames, a turn
  ends after `silenceMs` (default 700 ms) of silence. Tunable in Settings.
- The mic is muted while the partner speaks (no barge-in yet) to avoid the partner hearing
  itself on laptop speakers. Barge-in is a later improvement.
- Latency is measured from the moment the VAD declares end-of-turn; the hangover itself is
  shown separately in the overlay.

## D6. Storage: IndexedDB on web behind a `Store` interface

expo-sqlite on web needs cross-origin-isolation headers and is still alpha; IndexedDB is
solid in every browser. The `Store` interface is small (sessions, turns, progress, usage,
settings) so a native expo-sqlite adapter can be dropped in for iOS/Android.
Search is a client-side scan — fine for one user's transcripts.

## D7. Feedback is a two-stage pipeline

1. Deterministic (`shared/feedback.ts`): phone results → pronunciation candidates with
   IPA (said vs. target) + a mouth/tongue tip from a hand-written table; transcript + VAD
   pauses → fluency candidates. Each gets an impact score.
2. The tutor LLM gets these candidates plus the transcript and scenario, adds
   grammar/vocab/formality issues, and returns at most 2 corrections, prioritised by impact.
   If the tutor call fails, the deterministic top-2 is shown.

The correction text is shown, not spoken (spoken IPA/English mid-dialogue is jarring);
only the in-character reply is voiced.

## D8. Gamification rules

- XP: 10 per mini-goal met, +30 when a lesson's goals are all met; replays of a lesson
  already completed earn half. No XP for time spent.
- Level n needs 25·n·(n−1) total XP (L2 = 50, L3 = 150, L4 = 300, …).
- Daily goal counts *units*: each goal met = 1, lesson completion = +1. Default target 3.
- Streak = consecutive local days on which the daily goal was met; today counts once met,
  and an unfinished today doesn't break yesterday's streak.

## D9. Repo

You asked both to "change this project" and to "create a new GitHub repo". This session can
only push to `mngvn/hearclear`, so the app replaces the old HearClear translator in place
(the useful VAD logic was ported). Moving it to a fresh repo later is a `git push` to a new
remote.

## D10. Web first; native audio is a stub

The brief targets Expo + React Native Web, and the latency budget depends on Web Audio
(gapless chunk scheduling) and `getUserMedia`. `src/lib/audio/mic.ts` / `player.ts` are
native stubs behind the same `Mic` / `Player` interfaces; everything else (store aside,
see D6) is platform-neutral. A native port is an `expo-audio` (or a PCM-streaming module)
adapter for those two interfaces plus an expo-sqlite `Store`.

## D11. Every provider has an offline mock

Each provider (LLM, STT, TTS, scoring) falls back to a deterministic mock when its key is
missing, and the overlay says so ("MOCK MODE"). This keeps the whole loop runnable and
testable without accounts (`npm run e2e` drives it in Chromium with a fake mic), and lets
you add keys one at a time. Mocks never pretend to be real: the mock STT replays scripted
learner lines and the mock TTS hums.

## D12. Smaller defaults

- Mic sensitivity defaults to 55/100 (speech onset ≈ noise floor + 10 dB after calibration; 0 → +18 dB, 100 → +4 dB).
- Free chat uses an informal café scenario; role-play reuses each lesson's scenario
  without goals, guided mode adds the goals and goal detection.
- Cost meter prices are list-price estimates from env (see `server/.env.example`); the
  server reports the cost of each call, the client sums per session and per local day.

## D13. A free setup: OpenAI-compatible brains, Whisper ears, Edge voices, scoring off

**Requirement (Dec 2026):** set the app up with free keys and models through a simple wizard.

- **Brain**: one `OpenAiCompatProvider` (`server/src/llm/openai-compat.ts`) instead of a class
  per vendor. Groq, Google Gemini (its `/v1beta/openai` endpoint), Mistral, OpenRouter, Ollama
  and LM Studio all speak `/chat/completions`. The partner streams over SSE; the tutor asks
  for `response_format: json_object` with the schema in the prompt, and the reply is parsed
  defensively (fences, `<think>` blocks). A 400 naming an optional field (`response_format`,
  `stream_options`, `reasoning_effort`) is retried once without it. Models are picked from the
  provider's live `/models` list by preset rules (`shared/setup.ts`), never hard-coded, so a
  retired model doesn't break setup.
- **Ears**: `WhisperApiStt` sends the turn's audio when the VAD ends it, so there are no live
  captions while you speak. Groq's `whisper-large-v3-turbo` answers in a fraction of a second.
  Whisper's subtitle-credit hallucinations on silence ("Sous-titres réalisés par… Amara.org")
  are stripped.
- **Voice**: `EdgeTts`, the same Microsoft neural voices as Azure through the Edge browser's
  Read Aloud service (the `msedge-tts` package). It's free and needs no key, but it's
  **unofficial**: Microsoft has changed its handshake before, and could stop it. Azure's free
  F0 tier (0.5 M characters a month) is the official fallback. One connection per chunk,
  because requests on a shared connection are served one at a time. Measured from this PC:
  0.8–1.5 s per chunk.
- **Pronunciation**: `off`. No free hosted engine returns the produced phone for fr/es (D1).
  The pipeline skips scoring, `/api/score` answers 409, and the tutor already drops
  pronunciation notes the engine didn't find.
- **Cost meter**: free providers cost $0 (`LlmUsage.costUsd`; speech prices default to 0
  unless the provider is Azure or Speechace).

**The wizard** (`server/src/setup/routes.ts`, `src/app/setup.tsx`) tests each key with a real
request, then writes `server/.env` (comments and order kept) and rebuilds the providers
without a restart. Safety:
- keys are never returned;
- changes are accepted only from localhost or the machine's own tailnet (the `Origin` check);
- a stored key is only re-sent to the address it was saved for;
- `SETUP_WIZARD=off` makes the wizard read-only.

**Measured on this PC** (Ollama gemma3:12b + Edge, scripted ears): first audio 1.2 s after the
turn ended, model already loaded; the first request after a pause loads the model (~15 s).

**Undo**: put the keys back in `server/.env` by hand; with `ANTHROPIC_API_KEY` set and no
`LLM_PROVIDER`, the app behaves exactly as before.
